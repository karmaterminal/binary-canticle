"""The standalone host daemon (RFC-0001 §4.2, §11.1, §14.18.2; amendment BC-1a, D35).

One process per host owns the UDP listener and carries receptor record v1
(``records.py``) to every harness binding on the host over a unix ``SOCK_STREAM``
socket:

- the socket lives in a directory of mode 0700 and has mode 0600; every accepted
  connection's ``SO_PEERCRED`` uid must be an allowed one (default: the daemon's own);
- each connection opens with the run's ``hello`` and latest ``landing_state``, byte for
  byte as first emitted, then carries the live stream. Taking the two and attaching the
  connection happen in one step of the event loop, so no record falls between them;
- connections are accepted only after the run's first ``landing_state``;
- per-connection isolation: a bounded queue each (1 024 records). A ``frame``,
  ``presence`` or ``health`` record that does not fit is dropped for that connection
  only, and counted; its ``rec_seq`` is not reused. A ``retract``, ``landing_state``,
  ``hello``, ``fatal`` or ``bye`` that does not fit, or is not accepted by the kernel
  within 2 s, closes that connection only. At most 16 connections; more are refused at
  accept. The receive path never waits on a connection;
- join snapshot (amendment BC-1b, D36): ``hello`` says ``join_snapshot: true``. A binding asks with
  ``{"op":"join_snapshot","v":"canticle-receptor-record/1"}`` as its first line; every other inbound
  line is ignored and counted. The cut (watermark *W* = the run's last ``rec_seq``, dropped records
  included; the entries; queuing them behind what the connection already holds) is one synchronous
  step of the event loop. ``snapshot`` records carry ``rec_seq`` *W* and ``snap_seq`` 1..n, then
  ``snapshot_end`` {watermark, count, truncated, omitted}. At most ``min(511, free − 513)`` entries and
  1 MiB of entry lines, so 512 slots stay free for the live tail. With N = ``min(511, live entries)``,
  the cut is taken as soon as ``free − 513 ≥ N`` (at once on an idle connection); until then it is
  deferred, for at most 2 s (#86). At the bound it is taken with what fits if there is room for at least
  one entry (514 free; 513 when nothing is live), and the connection is closed as stalled otherwise.
  Snapshot records are never dropped: one unwritten for 2 s closes the connection;
- metadata-only connections (#201): with ``metadata_socket_path`` set, a second socket beside the first, made and
  checked the same way, with the same uid check and queue rules, and a connection cap of its own (16). Every record
  is projected by ``metadata.Projector`` (a whitelist by type and field, values checked against their closed sets,
  station names against the manifest's) before its line is queued for a connection on that socket, so no payload,
  key id, idem or health detail is ever written to one. A record the projection refuses closes every metadata
  connection and is written to none of them (``closed_projection_error``); full connections are not affected;
- a clean stop emits ``bye``; a failure to start emits ``fatal`` (on stderr: no
  connection exists yet) and exits non-zero;
- fair admission (#171): datagrams wait in ``intake.py``'s queues, filled by a thread that only reads the
  socket, and are heard in its order, at most 32 per turn of the event loop;
- write-ahead: the records of a turn's datagrams, or of a tick, go out only after the safety state they
  imply is saved. A failed save sends none of them and ends the run with ``fatal``
  (``state_not_durable``) and exit 1; the binding's supervision restarts it (§14.18.2).

The daemon binds its UDP port without ``SO_REUSEADDR``, so no other socket can share it
(proof case 1, §14.18.2), and holds a lease on its state directory, so a second daemon
on the same state refuses to start. Publishing (sing/hush over this socket, §15) is not
implemented: bytes a peer sends are read, counted and discarded.
"""

from __future__ import annotations

import asyncio
import fcntl
import hashlib
import json
import os
import socket
import stat
import sys
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Callable, Optional

from . import runner
from .intake import RCVBUF, Intake
from .listener import Listener
from .manifest import Manifest
from .metadata import ProjectionError, Projector
from .records import (DROPPABLE, HEALTH_INTERVAL_MS, MAX_DEPTH, MAX_LINE, RECORD_V, Emitter, Receptor,
                      StateNotDurable, _depth, encode_line)

QUEUE_MAX = 1024          # records per connection (§14.18.2 [PROPOSED DEFAULT])
MAX_PEERS = 16            # connections (§14.18.2 [PROPOSED DEFAULT])
MAX_METADATA_PEERS = 16   # metadata-socket connections, a cap of their own (🌿's S3 on #201)
WRITE_BOUND_S = 2.0       # a non-droppable record unwritten this long closes its connection
WATCH_S = 0.05            # how often the write bound is checked
TICK_MS = 250
SHUTDOWN_FLUSH_S = 2.0    # how long a clean stop waits for `bye` to reach each connection
HEAR_BATCH = 32           # datagrams of the queues heard per write-ahead batch and per turn of the event loop, and half as many of the slots
RETRY_S = 0.02            # how soon what waits for a budget is looked at again
SWITCH_S = 0.0005         # the interpreter's thread switch interval: how long a busy event loop may hold up the reader
LOG_TYPES = ("hello", "fatal", "bye")   # records copied to stderr (no item text in any of them)
SNAPSHOT_ENTRIES_MAX = 511          # entries per join snapshot (§14.18.3 BC-1b [PROPOSED DEFAULT])
SNAPSHOT_BYTES_MAX = 1 << 20        # bytes of entry lines per join snapshot ([PROPOSED DEFAULT])
SNAPSHOT_RESERVE = 512              # queue slots kept free for the live tail at the cut
SNAPSHOT_DEFER_S = 2.0              # the longest a cut waits for the whole live state to fit (#86)
SNAPSHOT_COUNTERS = ("requested", "served", "truncated", "deferred", "closed", "ignored")


def default_socket_path() -> Optional[str]:
    base = os.environ.get("XDG_RUNTIME_DIR")
    return os.path.join(base, "canticle", "daemon.sock") if base else None


def default_state_dir() -> str:
    base = os.environ.get("XDG_STATE_HOME") or os.path.join(os.path.expanduser("~"), ".local", "state")
    return os.path.join(base, "canticle", "daemon")


@dataclass
class DaemonConfig:
    manifest: str
    bind: str
    socket_path: str
    state_dir: str
    metadata_socket_path: Optional[str] = None               # None: no metadata-only socket (#201)
    multicast: bool = False
    allowed_uids: frozenset = field(default_factory=lambda: frozenset({os.getuid()}))
    max_peers: int = MAX_PEERS
    max_metadata_peers: int = MAX_METADATA_PEERS
    queue_max: int = QUEUE_MAX
    write_bound_s: float = WRITE_BOUND_S
    snapshot_entries_max: int = SNAPSHOT_ENTRIES_MAX
    snapshot_bytes_max: int = SNAPSHOT_BYTES_MAX
    snapshot_reserve: int = SNAPSHOT_RESERVE
    snapshot_defer_s: float = SNAPSHOT_DEFER_S
    health_interval_ms: Optional[int] = HEALTH_INTERVAL_MS   # None: no periodic health (tests)
    tick_ms: Optional[int] = TICK_MS                         # None: no periodic tick (tests)
    rcvbuf: int = RCVBUF
    log: Callable[[str], None] = field(default=lambda s: print(s, file=sys.stderr, flush=True))


class StartError(Exception):
    def __init__(self, reason: str, detail: str):
        super().__init__(f"{reason}: {detail}")
        self.reason, self.detail = reason, detail


class Peer:
    """One connection: a bounded queue of encoded lines and one writer task."""

    def __init__(self, daemon: "Daemon", writer: asyncio.StreamWriter, bootstrap: list, metadata: bool = False):
        self.daemon, self.writer = daemon, writer
        self.metadata = metadata         # a metadata-only connection: only projected lines are queued for it
        self.queue: deque = deque()      # (droppable, line, is_snapshot)
        self.unwritten: deque = deque()  # monotonic enqueue times of non-droppable lines not yet written
        self.wake = asyncio.Event()
        self.dropped = 0
        self.inbound_bytes = 0
        self.snap_state: Optional[str] = None   # None | "deferred" | "served"
        self.snap_deferred_at: Optional[float] = None
        self.snap_unwritten = 0          # snapshot / snapshot_end lines queued and not yet written
        self.closed = False
        self.tasks: list = []
        for type_, line in bootstrap:
            self.offer(type_, line)

    def free(self) -> int:
        return self.daemon.cfg.queue_max - len(self.queue)

    def offer(self, type_: str, line: bytes) -> bool:
        """Queue a line; False when a non-droppable one does not fit (the caller closes this peer)."""
        droppable = type_ in DROPPABLE
        if len(self.queue) >= self.daemon.cfg.queue_max:
            if droppable:
                self.dropped += 1
                return True
            return False
        snap = type_ in ("snapshot", "snapshot_end")
        if snap:
            self.snap_unwritten += 1
        self.queue.append((droppable, line, snap))
        if not droppable:
            self.unwritten.append(time.monotonic())
        self.wake.set()
        return True

    def overdue(self, now: float) -> bool:
        return bool(self.unwritten) and now - self.unwritten[0] > self.daemon.cfg.write_bound_s

    def deferral_overdue(self, now: float) -> bool:
        return self.snap_state == "deferred" and now - self.snap_deferred_at > self.daemon.cfg.snapshot_defer_s

    async def write_loop(self) -> None:
        try:
            while True:
                while not self.queue:
                    self.wake.clear()
                    await self.wake.wait()
                droppable, line, snap = self.queue.popleft()
                if self.snap_state == "deferred":
                    self.daemon.try_cut(self)   # the queue just gained a slot: one synchronous step
                self.writer.write(line)
                await self.writer.drain()   # returns once the kernel holds the line (write buffer limit 0)
                if not droppable:
                    self.unwritten.popleft()
                if snap:
                    self.snap_unwritten -= 1
        except (ConnectionError, OSError):
            self.daemon.close_peer(self, "write_error")

    async def read_loop(self, reader: asyncio.StreamReader) -> None:
        """The first line may be a join-snapshot request (BC-1b); it is acted on the moment its newline is read.
        Every other line is ignored and counted. Publishing requests (§15) are not served in this slice."""
        first = bytearray()      # the first line, until its newline; dropped once over MAX_LINE
        first_done = over = False
        try:
            while data := await reader.read(65536):
                self.inbound_bytes += len(data)
                if first_done:
                    self._ignore_lines(data.count(b"\n"))
                    continue
                nl = data.find(b"\n")
                if nl < 0:
                    if not over:
                        first += data
                        if len(first) >= MAX_LINE:     # over-long: discarded up to its newline (§14.18.2)
                            over, first = True, bytearray()
                    continue
                first_done = True
                if not over:
                    first += data[:nl]
                if over or not self.daemon.request_snapshot(self, bytes(first)):
                    self._ignore_lines(1)
                self._ignore_lines(data.count(b"\n", nl + 1))
                first = bytearray()
        except (ConnectionError, OSError):
            pass
        self.daemon.close_peer(self, "eof")

    def _ignore_lines(self, n: int) -> None:
        """Count ``n`` inbound lines that are not served (a later request, or anything else)."""
        if n:
            self.daemon.snap_count("ignored", n)


class Daemon:
    def __init__(self, cfg: DaemonConfig):
        self.cfg = cfg
        self.peers: set = set()
        self.hello: Optional[bytes] = None
        self.landing: Optional[bytes] = None
        self.meta_hello: Optional[bytes] = None     # the projected hello and landing_state, for metadata connections
        self.meta_landing: Optional[bytes] = None
        self.projector = Projector()
        self.ready = False
        self.counts = {"accepted": 0, "accepted_metadata": 0, "refused_uid": 0, "refused_full": 0,
                       "refused_metadata_full": 0, "refused_not_ready": 0,
                       "closed_stalled": 0, "closed_queue_full": 0, "closed_eof": 0, "closed_write_error": 0,
                       "closed_snapshot_error": 0, "closed_projection_error": 0, "dropped": 0, "receive_errors": 0}
        self.snapshots = dict.fromkeys(SNAPSHOT_COUNTERS, 0)   # reported in `health` as `snapshots`
        self.emitter = Emitter(self.publish)
        self.receptor: Optional[Receptor] = None
        self.udp: Optional[socket.socket] = None
        self.intake: Optional[Intake] = None
        self._hear_at: Optional[asyncio.Handle] = None   # when the queued datagrams are heard next
        # At most one intake turn is posted or running at a time, whoever posts it: the reader, the turn before it, or
        # the retry timer (#177). The reader may empty and reopen a lane several thousand times while the event loop
        # is busy; a callback for every reopen made those callbacks the backlog, and one beside the turn the loop
        # schedules itself put each turn ahead of the writers of the one before. The flag crosses the reader/event-loop
        # boundary under its own lock. It is set while a turn is posted or running and cleared only when a turn ends
        # with nothing for the next one to do at once, so a new ready set can wake the loop again.
        self._turn_lock = threading.Lock()
        self._turn_pending = False
        self.server: Optional[asyncio.base_events.Server] = None
        self.meta_server: Optional[asyncio.base_events.Server] = None
        self._lease = None
        self._stop: Optional[asyncio.Event] = None
        self.failed: Optional[tuple] = None   # (reason, detail) once the run must end with `fatal`

    # ------------------------------------------------------------ fan-out (never blocks)

    def publish(self, type_: str, line: bytes) -> None:
        meta = self._project(type_, line)
        if type_ == "hello":
            self.hello, self.meta_hello = line, meta
        elif type_ == "landing_state":
            self.landing, self.meta_landing = line, meta
            self.ready = True
        if type_ in LOG_TYPES:
            self.cfg.log(line.decode().rstrip("\n"))
        for peer in list(self.peers):
            out = meta if peer.metadata else line
            if out is None:                  # not reached: _project closed every metadata peer when it has no line
                self.close_peer(peer, "projection_error")
                continue
            before = peer.dropped
            if not peer.offer(type_, out):
                self.close_peer(peer, "queue_full")
            elif peer.dropped != before:
                self.counts["dropped"] += 1
                if self.receptor is not None:
                    self.receptor.records_dropped += 1

    def _project(self, type_: str, line: bytes) -> Optional[bytes]:
        """The metadata line for one record, when a metadata socket is served and anyone needs it (a metadata peer,
        or the bootstrap a later one will take). On a projection failure every metadata peer is closed, before the
        fan-out, and None is returned: nothing of the record is written to them, and nothing of it is logged."""
        if self.cfg.metadata_socket_path is None:
            return None
        if type_ not in ("hello", "landing_state") and not any(p.metadata for p in self.peers):
            return None
        try:
            return encode_line(self.projector.record(json.loads(line)))
        except (ProjectionError, ValueError, RecursionError):
            for peer in [p for p in self.peers if p.metadata]:
                self.close_peer(peer, "projection_error")
            return None

    # ------------------------------------------------------------ join snapshot (BC-1b, D36)

    def snap_count(self, what: str, n: int = 1) -> None:
        self.snapshots[what] += n

    def request_snapshot(self, peer: Peer, line: bytes) -> bool:
        """The peer's first line. True when it is a join-snapshot request (then served or deferred), False
        when it is anything else (the caller counts it as ignored)."""
        try:
            req = json.loads(line)
            ok = (_depth(req) <= MAX_DEPTH and isinstance(req, dict) and req.get("op") == "join_snapshot"
                  and req.get("v") == RECORD_V)
        except (ValueError, RecursionError):
            ok = False
        if not ok or peer.closed or self.failed is not None or peer.snap_state is not None:
            return False
        self.snap_count("requested")
        if self._fits(peer):
            self._cut(peer)
        else:
            # The live state does not fit yet: defer the cut while the peer drains; live records keep flowing.
            peer.snap_state, peer.snap_deferred_at = "deferred", time.monotonic()
            self.snap_count("deferred")
        return True

    def _fits(self, peer: Peer) -> bool:
        """``free − 513 ≥ N`` with N = min(511, live entries) (amendment BC-1b, #86): the queue has room for the
        whole snapshot (up to the entry cap), snapshot_end and the live-tail reserve."""
        n = min(self.cfg.snapshot_entries_max, self.receptor.snapshot_size(runner.now_ms()))
        return peer.free() - self.cfg.snapshot_reserve - 1 >= n

    def try_cut(self, peer: Peer) -> None:
        if peer.snap_state == "deferred" and not peer.closed and self._fits(peer):
            self._cut(peer)

    def deferral_bound(self, peer: Peer) -> None:
        """The 2 s bound of a deferred cut (#86, as tightened on #87): take it with what fits only when the queue
        has room for at least one entry beyond snapshot_end and the reserve (514 free slots; 513 when nothing is
        live), truncated when fewer than N. Otherwise the peer is not draining and is closed as stalled. So no
        empty, truncated snapshot is ever sent while anything is live."""
        live = self.receptor.snapshot_size(runner.now_ms())
        if peer.free() >= self.cfg.snapshot_reserve + 1 + (1 if live else 0):
            self._cut(peer)
        else:
            self.close_peer(peer, "stalled")

    def _cut(self, peer: Peer) -> None:
        try:
            self._cut_now(peer)
        except Exception:                   # never leave a half-served snapshot: end this connection only
            if not peer.closed and not peer.snap_unwritten:
                self.snap_count("closed")
            self.close_peer(peer, "snapshot_error")

    def _cut_now(self, peer: Peer) -> None:
        """The cut: one synchronous step, no await, no receive-path work between taking W, capturing the state
        and queuing it. Everything already queued for the peer is <= W; every later record queues behind."""
        cfg, em = self.cfg, self.emitter
        w = em.rec_seq                      # the last record the run emitted, dropped ones included
        entries = self.receptor.snapshot_entries(runner.now_ms())
        cap = min(cfg.snapshot_entries_max, peer.free() - cfg.snapshot_reserve - 1)
        lines, size = [], 0
        # A metadata peer's lines are projected before they are encoded (#201). A ProjectionError ends the cut in
        # _cut, which closes this connection with nothing of the snapshot queued.
        shape = self.projector.record if peer.metadata else (lambda r: r)
        for entry in entries[:max(cap, 0)]:
            try:
                line = encode_line(shape({"v": RECORD_V, "type": "snapshot", "rec_seq": w, "run": em.run,
                                          "snap_seq": len(lines) + 1, "entry": entry}))
            except ValueError:              # beyond the framing limits: stop here, the rest is omitted
                break
            if size + len(line) > cfg.snapshot_bytes_max:
                break
            lines.append(line)
            size += len(line)
        omitted = len(entries) - len(lines)
        end = encode_line(shape({"v": RECORD_V, "type": "snapshot_end", "rec_seq": w, "run": em.run, "watermark": w,
                                 "count": len(lines), "truncated": omitted > 0, "omitted": omitted}))
        peer.snap_state = "served"
        for line in lines + [end]:
            if not peer.offer("snapshot", line):    # cannot happen within the cap; never dropped: close
                self.close_peer(peer, "queue_full")
                return
        self.snap_count("served")
        if omitted:
            self.snap_count("truncated")

    def close_peer(self, peer: Peer, why: str) -> None:
        if peer.closed:
            return
        if peer.snap_state == "deferred" or peer.snap_unwritten:
            self.snap_count("closed")       # a snapshot that never completed on this connection
        peer.closed = True
        self.peers.discard(peer)
        self.counts[f"closed_{why}"] += 1
        if why in ("stalled", "queue_full") and self.receptor is not None:
            self.receptor.peers_closed += 1
        peer.writer.transport.abort()
        current = asyncio.current_task()
        for t in peer.tasks:
            if t is not current:
                t.cancel()

    # ------------------------------------------------------------ accept (§11.1)

    async def _accept_metadata(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        await self._accept(reader, writer, metadata=True)

    async def _accept(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter,
                      metadata: bool = False) -> None:
        try:
            uid = runner._peer_uid(writer)
        except OSError:
            uid = None
        if uid is None or uid not in self.cfg.allowed_uids:
            self.counts["refused_uid"] += 1
            writer.transport.abort()
            return
        hello, landing = (self.meta_hello, self.meta_landing) if metadata else (self.hello, self.landing)
        if not self.ready or hello is None or landing is None:
            self.counts["refused_not_ready"] += 1
            writer.transport.abort()
            return
        # Each socket has its own cap, so metadata readers can never lock a binding out of the full socket (#201).
        cap = self.cfg.max_metadata_peers if metadata else self.cfg.max_peers
        if sum(1 for p in self.peers if p.metadata == metadata) >= cap:
            self.counts["refused_metadata_full" if metadata else "refused_full"] += 1
            writer.transport.abort()
            return
        # One step, no await: the bootstrap is the latest hello and landing_state, and the peer joins the
        # fan-out before any other record can be emitted (§11.1, §14.18.3 "Joining a run").
        writer.transport.set_write_buffer_limits(high=0)
        peer = Peer(self, writer, [("hello", hello), ("landing_state", landing)], metadata=metadata)
        self.peers.add(peer)
        self.counts["accepted_metadata" if metadata else "accepted"] += 1
        peer.tasks = [asyncio.create_task(peer.write_loop()), asyncio.create_task(peer.read_loop(reader))]

    async def _watch(self) -> None:
        while True:
            await asyncio.sleep(WATCH_S)
            now = time.monotonic()
            for peer in [p for p in self.peers if p.overdue(now)]:
                self.close_peer(peer, "stalled")
            for peer in [p for p in self.peers if p.deferral_overdue(now)]:
                self.deferral_bound(peer)

    # ------------------------------------------------------------ start

    def _take_lease(self) -> None:
        os.makedirs(self.cfg.state_dir, mode=0o700, exist_ok=True)
        lease = open(os.path.join(self.cfg.state_dir, "daemon.lease"), "a")
        try:
            fcntl.flock(lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            lease.close()
            raise StartError("state_locked", f"another daemon holds {self.cfg.state_dir}") from None
        self._lease = lease

    def _load(self) -> Receptor:
        try:
            with open(self.cfg.manifest, "rb") as fh:
                raw = fh.read()
            manifest = Manifest.from_json(json.loads(raw))
            label = json.loads(raw).get("manifest", "")
        except Exception as e:
            raise StartError("manifest_invalid", f"{self.cfg.manifest}: {type(e).__name__}: {e}") from None
        try:
            lst = Listener(manifest, state_path=os.path.join(self.cfg.state_dir, "listener.json"),
                           receptor_mode=True, binding="lan")
            group = runner.MCAST_GROUP if self.cfg.multicast else None
            return Receptor(lst, self.emitter, bind=self.cfg.bind, multicast=group, transport="lan",
                            manifest_sha256=hashlib.sha256(raw).hexdigest(), manifest_label=str(label),
                            now_ms=runner.now_ms(), join_snapshot=True)
        except Exception as e:
            raise StartError("state_corrupt", f"{self.cfg.state_dir}: {type(e).__name__}: {e}") from None

    def _bind_udp(self) -> socket.socket:
        host, port = runner.parse_addr(self.cfg.bind)
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            # No SO_REUSEADDR or SO_REUSEPORT: the port is this process's alone (§4.2, §14.18.2 case 1).
            sock.bind((host, port))
            if self.cfg.multicast:
                mreq = socket.inet_aton(runner.MCAST_GROUP) + socket.inet_aton("0.0.0.0")
                sock.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, mreq)
        except OSError as e:
            sock.close()
            raise StartError("bind_failed", f"{self.cfg.bind}: {e.strerror or e}") from None
        return sock

    def _make_intake(self, loop) -> Intake:
        try:
            return Intake(self.udp, self.receptor.lst.manifest, now_ms=runner.now_ms, rcvbuf=self.cfg.rcvbuf,
                          wake=lambda: self._wake_from_reader(loop),
                          failed=lambda e: self._from_reader(loop, self._fail, "internal", type(e).__name__))
        except OSError as e:
            raise StartError("bind_failed", f"{self.cfg.bind}: {e.strerror or e}") from None

    def _prepare_socket_path(self, path: str) -> None:
        d = os.path.dirname(os.path.abspath(path))
        try:
            if not os.path.isdir(d):
                os.makedirs(os.path.dirname(d), exist_ok=True)
                os.mkdir(d, 0o700)
            st = os.lstat(d)
            if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid() or st.st_mode & 0o077:
                raise StartError("socket_failed", f"{d} must be a directory owned by uid {os.getuid()} "
                                 f"with mode 0700 (it is {stat.filemode(st.st_mode)})")
            if os.path.lexists(path):
                if not stat.S_ISSOCK(os.lstat(path).st_mode):
                    raise StartError("socket_failed", f"{path} exists and is not a socket")
                probe = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
                try:
                    probe.connect(path)
                    raise StartError("socket_failed", f"{path}: another daemon answers there")
                except (ConnectionRefusedError, FileNotFoundError):
                    os.unlink(path)  # left by a daemon that is gone
                finally:
                    probe.close()
        except OSError as e:
            raise StartError("socket_failed", f"{path}: {e.strerror or e}") from None

    async def _serve_socket(self) -> None:
        self.server = await self._serve_one(self.cfg.socket_path, self._accept)
        if self.cfg.metadata_socket_path is not None:
            self.meta_server = await self._serve_one(self.cfg.metadata_socket_path, self._accept_metadata)

    async def _serve_one(self, path: str, accept) -> asyncio.base_events.Server:
        self._prepare_socket_path(path)
        old = os.umask(0o177)
        try:
            server = await asyncio.start_unix_server(accept, path=path)
        except OSError as e:
            raise StartError("socket_failed", f"{path}: {e.strerror or e}") from None
        finally:
            os.umask(old)
        os.chmod(path, 0o600)
        return server

    # ------------------------------------------------------------ run

    async def run(self, stop: asyncio.Event, started: Optional[Callable[["Daemon"], None]] = None) -> int:
        """Run until ``stop`` is set. Returns 0 after a clean stop (`bye`), 1 after `fatal`."""
        loop = asyncio.get_running_loop()
        tasks: list = []
        try:
            self._take_lease()
            self.receptor = self._load()
            self.projector.names = frozenset(e.name for e in self.receptor.lst.manifest)
            self.receptor.snapshots = self.snapshots
            self.udp = self._bind_udp()
            self.intake = self.receptor.intake = self._make_intake(loop)
            self.receptor.bind = "%s:%d" % self.udp.getsockname()[:2]   # the port actually bound (port 0 in tests)
            try:
                self.receptor.start(runner.now_ms())   # hello, then the first landing_state, after the save
            except StateNotDurable as e:
                raise StartError("state_not_durable", str(e)) from None
            await self._serve_socket()
        except StartError as e:
            self.emitter.emit("fatal", reason=e.reason, detail=e.detail[:200])
            self._cleanup_files()
            return 1

        switch = sys.getswitchinterval()
        sys.setswitchinterval(min(switch, SWITCH_S))
        self.intake.start()
        tasks.append(asyncio.create_task(self._watch()))
        if self.cfg.tick_ms:
            tasks.append(asyncio.create_task(self._every(self.cfg.tick_ms, self._tick)))
        if self.cfg.health_interval_ms:
            tasks.append(asyncio.create_task(self._every(self.cfg.health_interval_ms, self.receptor.health)))
        self._stop = stop
        if started is not None:
            started(self)
        try:
            await stop.wait()
        finally:
            for t in tasks:
                t.cancel()
            self.intake.stop()
            if self._hear_at is not None:
                self._hear_at.cancel()
            sys.setswitchinterval(switch)
            self.server.close()
            if self.meta_server is not None:
                self.meta_server.close()
            if self.failed is None:
                try:
                    self.receptor.bye()
                except StateNotDurable as e:
                    self._fail("state_not_durable", str(e))
            await self._flush_peers()
            self._cleanup_files()
        return 1 if self.failed else 0

    @staticmethod
    def _from_reader(loop, fn, *args) -> None:
        try:
            loop.call_soon_threadsafe(fn, *args)
        except RuntimeError:
            pass    # the loop has closed: the run is over

    def _wake_from_reader(self, loop) -> None:
        """Post an intake turn, unless one is posted or running already (#177).

        ``Intake`` already wakes only when a queue changes from empty to ready.  Under a flood the event loop can
        empty that queue between reader batches, though, and each reopen used to append another
        ``call_soon_threadsafe`` turn.  Those turns ran ahead of the socket clients and made publication latency grow
        with the flood's age.  Nor may one wait beside the turn the loop schedules itself: it ran next, before the
        writers of what the turn before had published. A turn looks again when it ends (``_hear_queued``), so a
        wake while one is posted or running loses nothing.
        """
        with self._turn_lock:
            if self._turn_pending:
                return
            self._turn_pending = True
        try:
            loop.call_soon_threadsafe(self._hear_queued)
        except RuntimeError:
            with self._turn_lock:
                self._turn_pending = False

    def _retry(self) -> None:
        """The retry timer's turn, unless the reader has posted one meanwhile: that one hears instead."""
        with self._turn_lock:
            if self._turn_pending:
                return
            self._turn_pending = True
        self._hear_queued()

    def _hear_queued(self) -> None:
        """Hear one batch of what the intake has waiting, in its order, as one durable save. The loop gets its turn
        between batches, however much waits: the next batch's turn is queued behind what this one woke, the writers
        of what it published among them. Runs with ``_turn_pending`` set; that ends only when this turn has looked
        and found nothing to hear at once."""
        if self._hear_at is not None:
            self._hear_at.cancel()
            self._hear_at = None
        if not self.intake.stopped:
            self._call(self._hear_batch)
        loop = asyncio.get_running_loop()
        with self._turn_lock:     # what the reader places from now on, it wakes for itself
            more = self.failed is None and not self.intake.stopped and self.intake.waiting()
            self._turn_pending = soon = more and bool(self.intake.took)
        if soon:
            self._hear_at = loop.call_soon(self._hear_queued)
        elif more:
            self._hear_at = loop.call_later(RETRY_S, self._retry)

    def _hear_batch(self) -> None:
        batch = self.intake.take(HEAR_BATCH)
        if not batch:
            return
        heard = self.receptor.hear_all([(t.data, t.at) for t in batch], runner.now_ms())
        for t, h in zip(batch, heard):           # the save that covers them has landed
            if h.kept and t.digest is not None:
                self.intake.remember(t, h.ident, h.until, h.fresh)
            self.intake.settle(t, h.verified, h.fresh)

    def _call(self, fn, *args) -> None:
        """Run a receptor step. A failed save (or any error in the record path) ends the run with `fatal`:
        the state that guards against stale or withdrawn items is not durable, and records implied by it
        were not sent (write-ahead, #79 review). The binding's supervision restarts the daemon (§14.18.2)."""
        if self.failed is not None:
            return
        try:
            fn(*args)
        except StateNotDurable as e:
            self._fail("state_not_durable", str(e))
        except Exception as e:
            self._fail("internal", type(e).__name__)

    def _fail(self, reason: str, detail: str) -> None:
        if self.failed is not None:
            return
        self.failed = (reason, detail)
        self.counts["receive_errors"] += 1
        self.emitter.discard()
        self.emitter.emit("fatal", reason=reason, detail=detail[:200])
        if self._stop is not None:
            self._stop.set()

    def _tick(self, now_ms: int) -> None:
        self.receptor.tick(now_ms)
        self.intake.forget(now_ms)
        self.intake.lapse()

    async def _every(self, period_ms: int, fn) -> None:
        while True:
            await asyncio.sleep(period_ms / 1000)
            self._call(fn, runner.now_ms())

    async def _flush_peers(self) -> None:
        deadline = time.monotonic() + SHUTDOWN_FLUSH_S
        while any(p.queue or p.unwritten for p in self.peers) and time.monotonic() < deadline:
            await asyncio.sleep(0.01)
        for peer in list(self.peers):
            peer.closed = True
            for t in peer.tasks:
                t.cancel()
            if peer.queue or peer.unwritten:
                peer.writer.transport.abort()   # it never took `bye`: it sees an exit without bye
            else:
                peer.writer.close()
        self.peers.clear()

    def _cleanup_files(self) -> None:
        for server, path in ((self.server, self.cfg.socket_path), (self.meta_server, self.cfg.metadata_socket_path)):
            if server is not None and os.path.lexists(path):
                try:
                    os.unlink(path)
                except OSError:
                    pass
        if self.udp is not None:
            self.udp.close()
        if self._lease is not None:
            self._lease.close()
            self._lease = None
