"""canticle: run a looping station, put items on air, listen.

    python -m canticle keygen  --out cael.key --manifest fleet.json --name cael --classes chatter,live-state,root --streams chatter,lens.threat,root
    python -m canticle station --key cael.key --stream chatter --stream lens.threat:live-state --stream root:root --to 127.0.0.1:9999
    python -m canticle sing    --control /tmp/canticle-<key_id>.sock --stream chatter --text "port-scan burst from 10.0.0.7" --ttl 60
    python -m canticle hush    --control ... --stream chatter --seq 1
    python -m canticle listen  --manifest fleet.json --bind 0.0.0.0:9999      # one JSON event per line
    python -m canticle listen                                                # the same, from ~/.binary-canticle/stations.toml
    python -m canticle daemon                                                # the host daemon: records over $XDG_RUNTIME_DIR/canticle/daemon.sock
    python -m canticle doctor  [--json] [--probe|--no-probe]                 # check this host; exit 1 if a check fails
    python -m canticle manifest verify|show [fleet.json]
    python -m canticle dns-find --domain example.org --manifest fleet.json --where 'streams=ops.*'   # read-only; JSON
    python -m canticle ambient --control ... --stream hymn --fixture hymn.txt --duration 600   # background emitter
    python -m canticle cue add --control ... --id evening-rain --stream hymn --text "rain on the roof" --in 120 --for 600
    python -m canticle tuner   --manifest fleet.json --multicast --http 127.0.0.1:8765         # synthetic-only web view
"""

from __future__ import annotations

import argparse
import asyncio
import errno
import fcntl
import hashlib
import json
import os
import random
import re
import signal
import sys
import time
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from . import finding, runner, stations, wire
from .ids import CLASS_BY_NAME, SCOPES, STATION_NAME_RE
from .listener import Listener
from .manifest import FORMAT, Manifest, StationEntry, verify_json
from .station import DEFAULT_STREAM_MAX_TTL_S, Station, StreamConfig, next_epoch


def _load_key(path: str) -> Ed25519PrivateKey:
    return Ed25519PrivateKey.from_private_bytes(bytes.fromhex(Path(path).read_text().strip()))


def _default_control(sk: Ed25519PrivateKey) -> str:
    kid = wire.key_id(wire.public_key_bytes(sk)).hex()
    base = os.environ.get("XDG_RUNTIME_DIR") or "/tmp"
    return os.path.join(base, f"canticle-{kid}.sock")


def cmd_keygen(a) -> int:
    out = Path(a.out)
    if out.exists():
        print(f"{out} exists; refusing to overwrite", file=sys.stderr)
        return 1
    for d in [out.parent] + ([Path(a.manifest).parent] if a.manifest else []):
        if not d.is_dir():
            print(f"{d}: no such directory; no key written", file=sys.stderr)
            return 1
    if a.manifest and os.path.realpath(out) == os.path.realpath(a.manifest):
        print("--out and --manifest name the same file; no key written", file=sys.stderr)
        return 1
    sk = Ed25519PrivateKey.generate()
    pub = wire.public_key_bytes(sk)
    path = Path(a.manifest) if a.manifest else None
    staged = None
    if path is not None:
        # Everything that can refuse runs before the key file is written, so a mistake leaves no orphan key
        # behind to block the corrected command with "exists; refusing to overwrite". The new manifest is
        # written beside the old one first, and replaces it only once the key is safely on disk.
        if not a.name or not STATION_NAME_RE.match(a.name):
            print("--manifest needs --name, matching [a-z][a-z0-9-]{0,30} (RFC §5.3); no key written", file=sys.stderr)
            return 1
        classes = [c for c in a.classes.split(",") if c]
        scopes = [s for s in a.scopes.split(",") if s]
        unknown = [f"class {c!r}" for c in classes if c not in CLASS_BY_NAME] + [f"scope {s!r}" for s in scopes if s not in SCOPES]
        if unknown:
            print(f"unknown {', '.join(unknown)} (classes: {', '.join(CLASS_BY_NAME)}; scopes: {', '.join(SCOPES)}); "
                  "no key written", file=sys.stderr)
            return 1
        try:
            m = Manifest.load(path) if path.exists() else Manifest()
            same_name = [e.key_id.hex() for e in m if e.name == a.name]
            m.add(StationEntry(name=a.name, public_key=pub, classes=frozenset(CLASS_BY_NAME[c].code for c in classes),
                               streams=tuple(s for s in a.streams.split(",") if s),
                               scopes=frozenset(SCOPES[s] for s in scopes)))
            staged = m.stage(path)
        except (OSError, ValueError, KeyError, TypeError) as e:
            why = e if isinstance(e, (OSError, ValueError)) else f"does not load ({type(e).__name__}: {e})"
            print(f"{path}: {why}; no key written (canticle manifest verify lists every problem)", file=sys.stderr)
            return 1
        if same_name:
            print(f"note: {a.name} already has key-id {', '.join(same_name)}; the manifest now trusts both keys until "
                  "one is revoked (RFC §10.3 key rotation)", file=sys.stderr)
    try:
        fd = os.open(out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except OSError as e:
        if staged:
            os.unlink(staged)
        print(f"{out} exists; refusing to overwrite" if isinstance(e, FileExistsError) else f"{out}: {e}; no key written",
              file=sys.stderr)
        return 1
    try:
        with os.fdopen(fd, "w") as f:
            f.write(sk.private_bytes_raw().hex() + "\n")
            f.flush()
            os.fsync(f.fileno())
        if staged:
            os.replace(staged, os.path.realpath(path))
    except OSError as e:
        out.unlink()  # this command created it, and it is in no manifest
        if staged and os.path.exists(staged):
            os.unlink(staged)
        print(f"{e}; no key written", file=sys.stderr)
        return 1
    info = {"key": str(out), "public_key": pub.hex(), "key_id": wire.key_id(pub).hex()}
    if path is not None:
        info["manifest"] = str(path)
    print(json.dumps(info))
    return 0


def _stream_config(spec: str) -> StreamConfig:
    """``name[:class[:default_ttl_s[:max_ttl_s]]]``. A default above the stream maximum raises the maximum to it
    (the class maximum still caps both), so asking for a 900 s default on a live-state stream gets 900 s."""
    name, _, rest = spec.partition(":")
    cls, _, rest = rest.partition(":")
    ttl, _, top = rest.partition(":")
    default = int(ttl) if ttl else None
    if top:
        maximum = int(top)
    elif default is not None:
        maximum = max(DEFAULT_STREAM_MAX_TTL_S, default)
    else:
        maximum = DEFAULT_STREAM_MAX_TTL_S
    return StreamConfig(name=name, cls=cls or "chatter", default_ttl_s=default, max_ttl_s=maximum)


def cmd_station(a) -> int:
    sk = _load_key(a.key)
    kid = wire.key_id(wire.public_key_bytes(sk))
    m = _load_manifest(a.manifest)
    if m is None:
        return 1
    grant = m.entry(kid)
    if grant is None or grant.revoked:
        print(f"key {kid.hex()} is not in {a.manifest} (or is revoked); refusing to sign", file=sys.stderr)
        return 1
    # One key is one station (§5.1): hold an exclusive lease on the key for the process lifetime,
    # so a second station cannot run with the same key and equivocate.
    lease = open(a.key + ".lease", "a")
    try:
        fcntl.flock(lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print(f"another station holds {a.key}; refusing to start", file=sys.stderr)
        return 1
    st = Station(sk, [_stream_config(s) for s in a.stream], epoch=next_epoch(a.epoch_file or a.key + ".epoch"),
                 beacon_period_ms=a.beacon_ms, now_ms=runner.now_ms(), grant=grant)
    try:
        runner.socket_grant(st, a.socket_class)
    except ValueError as e:
        print(str(e), file=sys.stderr)
        return 1
    dests = [runner.parse_addr(d) for d in (a.to or [])]
    if a.multicast:
        dests.append((runner.MCAST_GROUP, a.port))
    if not dests:
        dests = [("127.0.0.1", a.port)]
    control = a.control or _default_control(sk)
    log = (lambda s: print(s, file=sys.stderr, flush=True))
    log(json.dumps({"station": st.key_id.hex(), "epoch": st.epoch, "control": control,
                    "dests": [f"{h}:{p}" for h, p in dests], "streams": list(st.streams)}))
    for note in st.ttl_notes:
        log(json.dumps({"ttl_cut": note}))

    cue_store = None
    if a.cue_db:
        from .cues import CueStore
        try:
            cue_store = CueStore(a.cue_db, st, now_ms=runner.now_ms())
        except (OSError, ValueError) as e:
            print(f"cue database: {e}; station not started", file=sys.stderr)
            return 1

    def current_grant():
        # Unlike the normal socket's startup ceiling, cue authority is read again
        # at admission, dispatch and while this worker's items remain on air.
        return Manifest.load(a.manifest).entry(kid)

    async def main():
        stop = asyncio.Event()
        loop = asyncio.get_running_loop()
        for sig in (signal.SIGINT, signal.SIGTERM):
            loop.add_signal_handler(sig, stop.set)
        await runner.run_station(st, dests, control, stop, log, socket_classes=a.socket_class,
                                 cue_store=cue_store, grant_loader=current_grant)

    try:
        asyncio.run(main())
    finally:
        if cue_store is not None:
            cue_store.close()
    return 0


def _control(a) -> str:
    if a.control:
        return a.control
    print("--control is required (the station prints its socket path at start)", file=sys.stderr)
    raise SystemExit(2)


def sing_request(a) -> dict:
    """The control request ``canticle sing`` sends (§11.1). A ValueError names a usage mistake."""
    given = [f"--{n.replace('_', '-')}" for n in ("text", "body_hex", "finding") if getattr(a, n) is not None]
    if len(given) > 1:
        raise ValueError(f"give one body: {' or '.join(given)}")
    req = {"op": "sing", "stream": a.stream, "loop": a.loop, "scope": a.scope}
    if a.finding is not None:
        try:
            req["finding"] = json.loads(a.finding)
        except ValueError:
            raise ValueError("--finding takes one JSON object of named fields (rfc/0001-notes/probe-profile.md)")
        if a.ctype not in (None, finding.CTYPE):
            raise ValueError(f"--finding is content type {finding.CTYPE}; drop --ctype {a.ctype}")
        req["class"] = a.cls or "advisory"
    elif a.text is not None:
        req["text"] = a.text
    elif a.body_hex is not None:
        req["body_hex"], req["ctype"] = a.body_hex, 2 if a.ctype is None else a.ctype
    elif a.body_ref is None:
        req["text"] = sys.stdin.read()
    if a.body_ref is not None:
        url, digest, size = a.body_ref
        if not size.isdigit():
            raise ValueError(f"--body-ref SIZE must be a byte count, not {size!r}")
        req["body_ref"] = {"url": url, "sha256": digest, "size": int(size)}
    for k in ("ttl", "state_key", "purpose", "intensity", "keep_on_air"):
        v = getattr(a, k)
        if v is not None:
            req[k] = v
    if a.cls:
        req["class"] = a.cls
    return req


def cmd_sing(a) -> int:
    try:
        req = sing_request(a)
    except ValueError as e:
        print(f"canticle sing: {e}", file=sys.stderr)
        return 2
    resp = runner.control_request(_control(a), req)
    print(json.dumps(resp))
    return 0 if resp.get("ok") else 1


def cmd_cue(a) -> int:
    req = {"op": "cue_" + a.cue_op}
    if a.cue_op == "add":
        req.update(id=a.id, stream=a.stream, text=a.text, loop=a.loop)
        req.update({"in": a.delay, "for": a.duration})
        if a.not_after_ms is not None:
            req["not_after"] = a.not_after_ms
        if a.expected_public_key is not None:
            req["expected_public_key"] = a.expected_public_key
    elif a.cue_op == "list":
        req.update(limit=a.limit, after=a.after)
    elif a.cue_op != "capabilities":
        req["id"] = a.id
    resp = runner.control_request(_control(a), req)
    print(json.dumps(resp))
    return 0 if resp.get("ok") else 1


def grant_requests(a, status: Optional[dict] = None) -> list:
    """The control requests ``canticle grant`` sends, in order. For --pluck, ``status`` is the station's status
    answer, read first, to find the grant's sequence number. A ValueError names a usage mistake."""
    from . import grant as g
    key = g.state_key(g.check_display(a.display))
    if a.pluck:
        if a.scope or a.withheld:
            raise ValueError("--pluck takes no --scope or --withheld")
        on_air = ((status or {}).get("streams", {}).get(g.STREAM) or {}).get("on_air", [])
        seqs = [r["seq"] for r in on_air if r.get("kind") == "item" and r.get("state_key") == key]
        if not seqs:
            raise ValueError(f"no grant for {a.display} is on air at this station")
        return [{"op": "hush", "stream": g.STREAM, "seq": s} for s in seqs]
    if a.scope is None:
        raise ValueError("give --scope (or --pluck)")
    if not 0 < a.ttl <= g.MAX_TTL_S:
        raise ValueError(f"--ttl must be in (0, {g.MAX_TTL_S}]")
    if not 0 < a.hours <= 24:
        raise ValueError("--hours must be in (0, 24]: the station keeps an item on air for 24 h at most")
    body = g.encode(a.display, a.scope, a.withheld)
    return [{"op": "sing", "stream": g.STREAM, "class": g.CLASS, "state_key": key, "body_hex": body.hex(),
             "ctype": g.CTYPE, "ttl": a.ttl, "keep_on_air": int(a.hours * 3600), "loop": "normal", "scope": "lan"}]


def cmd_grant(a) -> int:
    from .grant import GrantError
    control = _control(a)
    try:
        status = runner.control_request(control, {"op": "status"}) if a.pluck else None
        reqs = grant_requests(a, status)
    except (ValueError, GrantError) as e:
        print(f"canticle grant: {e}", file=sys.stderr)
        return 2
    ok = True
    for req in reqs:
        resp = runner.control_request(control, req)
        print(json.dumps(resp))
        ok = ok and bool(resp.get("ok"))
    return 0 if ok else 1


def parse_until(text: str, now_ms: int) -> int:
    """``+90s``, ``+30m``, ``+2h`` from now, or a UTC time like ``2026-11-10T07:07Z`` (seconds optional), as epoch ms."""
    import datetime
    m = re.fullmatch(r"\+([1-9][0-9]{0,5})([smh])", text or "")
    if m:
        return now_ms + int(m.group(1)) * {"s": 1_000, "m": 60_000, "h": 3_600_000}[m.group(2)]
    m = re.fullmatch(r"(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?)Z", text or "")
    if not m:
        raise ValueError("--until takes +Ns, +Nm, +Nh or a UTC time like 2026-11-10T07:07Z")
    fmt = "%Y-%m-%dT%H:%M:%S" if m.group(1).count(":") == 2 else "%Y-%m-%dT%H:%M"
    t = datetime.datetime.strptime(m.group(1), fmt).replace(tzinfo=datetime.timezone.utc)
    return int(t.timestamp() * 1000)


def beacon_requests(a, status: Optional[dict] = None, now_ms: Optional[int] = None) -> list:
    """The control requests ``canticle beacon`` sends, in order. For --pluck, ``status`` is the station's status
    answer, read first, to find the beacon's sequence number. A ValueError names a usage mistake."""
    from . import beacon as b
    if a.pluck:
        if a.state or a.asking or a.until or a.ref:
            raise ValueError("--pluck takes no --state, --asking, --until or --ref")
        on_air = ((status or {}).get("streams", {}).get(b.STREAM) or {}).get("on_air", [])
        seqs = [r["seq"] for r in on_air if r.get("kind") == "item" and r.get("state_key") == b.STATE_KEY]
        if not seqs:
            raise ValueError("no beacon is on air at this station")
        return [{"op": "hush", "stream": b.STREAM, "seq": s} for s in seqs]
    if a.state is None:
        raise ValueError("give --state (or --pluck)")
    if not 0 < a.ttl <= b.MAX_TTL_S:
        raise ValueError(f"--ttl must be in (0, {b.MAX_TTL_S}]")
    if not 0 < a.hours <= 24:
        raise ValueError("--hours must be in (0, 24]: the station keeps an item on air for 24 h at most")
    now = runner.now_ms() if now_ms is None else now_ms
    until = parse_until(a.until, now) if a.until else None
    if until is not None and until <= now:
        raise ValueError("--until is not in the future")
    if until is not None and until > now + int(a.hours * 3_600_000):
        raise ValueError("--until is later than --hours keeps the beacon on air: it could not be true when it says")
    body = b.encode(a.state, a.asking or "none", until, a.ref or ())
    return [{"op": "sing", "stream": b.STREAM, "class": b.CLASS, "state_key": b.STATE_KEY, "body_hex": body.hex(),
             "ctype": b.CTYPE, "ttl": a.ttl, "keep_on_air": int(a.hours * 3600), "loop": "normal", "scope": "lan"}]


def cmd_beacon(a) -> int:
    from .beacon import BeaconError
    control = _control(a)
    try:
        status = runner.control_request(control, {"op": "status"}) if a.pluck else None
        reqs = beacon_requests(a, status)
    except (ValueError, BeaconError) as e:
        print(f"canticle beacon: {e}", file=sys.stderr)
        return 2
    ok = True
    for req in reqs:
        resp = runner.control_request(control, req)
        print(json.dumps(resp))
        ok = ok and bool(resp.get("ok"))
    return 0 if ok else 1


def cmd_hush(a) -> int:
    resp = runner.control_request(_control(a), {"op": "hush", "stream": a.stream, "seq": a.seq})
    print(json.dumps(resp))
    return 0 if resp.get("ok") else 1


def cmd_status(a) -> int:
    print(json.dumps(runner.control_request(_control(a), {"op": "status"}), indent=2))
    return 0


def _default_state(manifest: str, bind: str) -> str:
    base = os.environ.get("XDG_STATE_HOME") or os.path.join(os.path.expanduser("~"), ".local", "state")
    tag = hashlib.sha256(f"{os.path.abspath(manifest)}|{bind}".encode()).hexdigest()[:12]
    return os.path.join(base, "canticle", f"listener-{tag}.json")


def _locators(a) -> tuple:
    """(manifest, bind, multicast, stations.toml path or None) for listen and doctor. With --manifest, today's
    flags and defaults apply and stations.toml is not read. Without it, the locators come from stations.toml
    (RFC §13.6), and --bind or --(no-)multicast, when given, win over the file."""
    if a.manifest is not None:
        return a.manifest, a.bind or stations.DEFAULT_BIND, bool(a.multicast), None
    cfg = stations.load(a.stations)
    return str(cfg.manifest), a.bind or cfg.bind, cfg.multicast if a.multicast is None else a.multicast, cfg.path


def _stations_hint(e: Exception, otherwise: str = "pass --manifest") -> str:
    if isinstance(e, stations.StationsMissing):
        return f"{e}: write it (prototype/canticle-station/docs/stations-toml.md), or {otherwise}"
    return str(e)


def _load_manifest(path: str):
    try:
        return Manifest.load(path)
    except (OSError, ValueError, KeyError, TypeError) as e:
        why = e if isinstance(e, (OSError, ValueError)) else f"does not load ({type(e).__name__}: {e})"
        print(f"{path}: {why} (canticle manifest verify lists every problem)", file=sys.stderr)
        return None


def cmd_listen(a) -> int:
    try:
        a.manifest, a.bind, a.multicast, source = _locators(a)
    except stations.StationsError as e:
        print(_stations_hint(e), file=sys.stderr)
        return 1
    if source is not None:
        print(json.dumps({"stations": str(source), "manifest": a.manifest, "bind": a.bind, "multicast": a.multicast}),
              file=sys.stderr, flush=True)
    m = _load_manifest(a.manifest)
    if m is None:
        return 1
    state, _lease = _listener_state(a)
    lst = Listener(m, tuned=set(a.stream) if a.stream else None, state_path=state, ephemeral=a.ephemeral)
    bind = runner.parse_addr(a.bind)

    def on_event(ev):
        if ev.kind == "evidence" and not a.evidence:
            return
        out = {"t_ms": runner.now_ms(), **ev.to_json()} if a.timestamps else ev.to_json()
        print(json.dumps(out), flush=True)

    async def main():
        stop = asyncio.Event()
        loop = asyncio.get_running_loop()
        for sig in (signal.SIGINT, signal.SIGTERM):
            loop.add_signal_handler(sig, stop.set)
        await runner.run_listener(lst, bind, on_event, runner.MCAST_GROUP if a.multicast else None, stop)

    try:
        asyncio.run(main())
    except OSError as e:
        if e.errno != errno.EADDRINUSE:
            raise
        print(f"{a.bind}: address in use; refusing to listen. If the canticle daemon runs on this host, it is the "
              "host's one listener (RFC §4.2): read its records from its socket instead", file=sys.stderr)
        return 1
    return 0


def cmd_tap(a) -> int:
    from .daemon import default_socket_path
    from .tap import TapError, TapView, parse_tune, tap
    sock = a.socket or default_socket_path()
    if sock is None:
        print("XDG_RUNTIME_DIR is not set: pass --socket (the daemon's socket path)", file=sys.stderr)
        return 1
    if a.unsafe_raw and not a.json:
        print("--unsafe-raw applies only with --json", file=sys.stderr)
        return 1
    if a.metadata_only and (not a.json or a.unsafe_raw):
        print("--metadata-only applies only with --json, and never with --unsafe-raw", file=sys.stderr)
        return 1
    if a.metadata_socket and not a.metadata_only:
        print("--metadata-socket applies only with --metadata-only", file=sys.stderr)
        return 1
    try:
        tune = [parse_tune(t) for t in a.tune] if a.tune else None
    except ValueError as e:
        print(e, file=sys.stderr)
        return 1

    async def main():
        stop = asyncio.Event()
        loop = asyncio.get_running_loop()
        for sig in (signal.SIGINT, signal.SIGTERM):
            loop.add_signal_handler(sig, stop.set)
        return await tap(sock, TapView(tune, metadata=a.metadata_only), sys.stdout, follow=a.follow, as_json=a.json,
                         raw=a.unsafe_raw, timeout_s=a.timeout, stop=stop, metadata=a.metadata_only,
                         metadata_socket=a.metadata_socket)

    try:
        return asyncio.run(main())
    except TapError as e:
        print(f"canticle tap: {e.reason}: {e.detail}", file=sys.stderr)
        return e.code


def cmd_shape(a) -> int:
    from .daemon import default_socket_path
    from .shape import run_shape
    from .tuner import is_loopback
    http_host, http_port = runner.parse_addr(a.http, 8766)
    if not is_loopback(http_host):
        print(f"--http must be a loopback address, not {http_host} (RFC-0001 §18.9)", file=sys.stderr)
        return 1
    sock = a.socket or default_socket_path()
    if sock is None and not a.demo_fixture:
        print("XDG_RUNTIME_DIR is not set: pass --socket (the daemon's socket path)", file=sys.stderr)
        return 1

    if a.display is not None:
        from .grant import GrantError, check_display
        try:
            check_display(a.display)
        except GrantError as e:
            print(f"--display: {e}", file=sys.stderr)
            return 2

    def ready(port: int) -> None:
        print(json.dumps({"shape": f"http://{http_host}:{port}/api/shape", "stations": sorted(set(a.station or [])),
                          "synthetic": a.demo_fixture, "display": a.display}), file=sys.stderr, flush=True)

    async def main():
        stop = asyncio.Event()
        loop = asyncio.get_running_loop()
        for sig in (signal.SIGINT, signal.SIGTERM):
            loop.add_signal_handler(sig, stop.set)
        await run_shape(sock, a.station or [], http_host, http_port, stop, ready=ready, demo_fixture=a.demo_fixture,
                        display=a.display)

    asyncio.run(main())
    return 0


def cmd_daemon(a) -> int:
    from .daemon import Daemon, DaemonConfig, default_socket_path, default_state_dir
    from .metadata import metadata_socket_path
    try:
        manifest, bind, multicast, source = _locators(a)
    except stations.StationsError as e:
        print(_stations_hint(e), file=sys.stderr)
        return 1
    sock = a.socket or default_socket_path()
    if sock is None:
        print("XDG_RUNTIME_DIR is not set: pass --socket (RFC §11.1 wants a per-user runtime directory)",
              file=sys.stderr)
        return 1
    uids = frozenset(a.allow_uid) if a.allow_uid else frozenset({os.getuid()})
    if a.no_metadata_socket and a.metadata_socket:
        print("--metadata-socket and --no-metadata-socket exclude each other", file=sys.stderr)
        return 1
    meta = None if a.no_metadata_socket else (a.metadata_socket or metadata_socket_path(sock))
    cfg = DaemonConfig(manifest=manifest, bind=bind, multicast=multicast, socket_path=sock, metadata_socket_path=meta,
                       state_dir=a.state_dir or default_state_dir(), allowed_uids=uids,
                       health_interval_ms=int(a.health_interval * 1000))
    print(json.dumps({"daemon": {"manifest": manifest, "bind": bind, "multicast": multicast, "socket": sock,
                                 "metadata_socket": meta, "state_dir": cfg.state_dir, "allowed_uids": sorted(uids),
                                 "stations": str(source) if source else None}}), file=sys.stderr, flush=True)

    async def main() -> int:
        stop = asyncio.Event()
        loop = asyncio.get_running_loop()
        for sig in (signal.SIGINT, signal.SIGTERM):
            loop.add_signal_handler(sig, stop.set)
        return await Daemon(cfg).run(stop)

    return asyncio.run(main())


LEASE_WAIT_S = 0.5


def _listener_state(a, role: str = "listen") -> tuple:
    """(state path or None, lease file handle) for a CLI listener; exits if another holds the state."""
    if a.ephemeral:
        print("warning: --ephemeral: no restart safety; after a restart this listener can surface stale "
              "or withdrawn items (§7.4-§7.8)", file=sys.stderr)
        return None, None
    state = a.state or _default_state(a.manifest, a.bind if role == "listen" else f"{a.bind}|{role}")
    os.makedirs(os.path.dirname(os.path.abspath(state)), exist_ok=True)
    lease = open(state + ".lease", "a")  # one listener per state file
    # `canticle doctor` tests this lease with a shared lock held for microseconds; retrying briefly means a
    # doctor run can never make a starting listener refuse. A listener that holds it stays held.
    deadline = time.monotonic() + LEASE_WAIT_S
    while True:
        try:
            fcntl.flock(lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            if time.monotonic() >= deadline:
                print(f"another listener holds {state}; refusing to start", file=sys.stderr)
                raise SystemExit(1)
            time.sleep(0.01)
    print(json.dumps({"listener_state": state}), file=sys.stderr, flush=True)
    return state, lease


def cmd_ambient(a) -> int:
    from .ambient import AmbientConfig, FixtureError, load_fixture, run
    try:
        cfg = AmbientConfig(stream=a.stream, lines=load_fixture(a.fixture, a.max_bytes), cls=a.cls,
                            min_gap_s=a.min_gap, max_gap_s=a.max_gap, ttl_s=a.ttl, breath=a.breath,
                            max_bytes=a.max_bytes, max_per_minute=a.max_per_minute, duration_s=a.duration)
    except (FixtureError, ValueError, OSError) as e:
        print(str(e), file=sys.stderr)
        return 1
    control = _control(a)
    out = open(a.log, "a") if a.log else sys.stdout
    stopped = [False]
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stopped.__setitem__(0, True))

    def log(rec: dict) -> None:
        out.write(json.dumps(rec) + "\n")
        out.flush()

    summary = run(cfg, lambda req: runner.control_request(control, req), log, stop=lambda: stopped[0],
                  rng=random.Random(a.seed) if a.seed is not None else None)
    return 1 if summary["reason"] == "station-unreachable" else 0


def cmd_tuner(a) -> int:
    from .tuner import is_loopback, run_tuner
    http_host, http_port = runner.parse_addr(a.http, 8765)
    if not is_loopback(http_host):
        print(f"--http must be a loopback address in this spike, not {http_host} (RFC-0001 §18.9)", file=sys.stderr)
        return 1
    m = _load_manifest(a.manifest)
    if m is None:
        return 1
    state, _lease = _listener_state(a, role="tuner")
    lst = Listener(m, state_path=state, ephemeral=a.ephemeral)

    def ready(port: int) -> None:
        print(json.dumps({"tuner": f"http://{http_host}:{port}/", "udp": a.bind,
                          "multicast": runner.MCAST_GROUP if a.multicast else None}), file=sys.stderr, flush=True)

    async def main():
        stop = asyncio.Event()
        loop = asyncio.get_running_loop()
        for sig in (signal.SIGINT, signal.SIGTERM):
            loop.add_signal_handler(sig, stop.set)
        await run_tuner(lst, runner.parse_addr(a.bind), runner.MCAST_GROUP if a.multicast else None,
                        http_host, http_port, stop, ready=ready,
                        demo_fixture=a.demo_fixture)

    asyncio.run(main())
    return 0


def _leases(state, manifest: str, bind: str) -> dict:
    """The state leases a running `canticle listen`, `canticle tuner` or `canticle daemon` (default state
    directory) holds."""
    from .daemon import default_state_dir
    return {"listener": (state or _default_state(manifest, bind)) + ".lease",
            "tuner": _default_state(manifest, f"{bind}|tuner") + ".lease",
            "daemon": os.path.join(default_state_dir(), "daemon.lease")}


def cmd_doctor(a) -> int:
    from . import doctor
    checks = [doctor.check_python(), doctor.check_cryptography()]
    try:
        manifest, bind, multicast, source = _locators(a)
    except stations.StationsError as e:
        manifest = bind = None
        multicast = a.multicast  # --(no-)multicast still counts; unknown (None) without it
        checks.append(doctor.Check("stations", "fail", _stations_hint(e)))
        checks += [doctor.Check(name, "skip", "needs stations.toml or --manifest") for name in ("manifest", "bind")]
    else:
        checks.append(doctor.Check("stations", "ok", f"{source}: manifest {manifest}, bind {bind}, "
                                   f"multicast {'on' if multicast else 'off'}", {"path": str(source)})
                      if source else doctor.Check("stations", "skip", "not read: --manifest given"))
        checks.append(doctor.check_manifest(manifest))
        checks.append(doctor.check_bind(bind, _leases(a.state, manifest, bind)))
    run_probe = doctor.should_probe(multicast, force=a.probe, never=a.no_probe)
    checks.append(doctor.multicast_report(
        multicast, bind, probe=doctor.loopback_probe if run_probe else None,
        skipped=doctor.PROBE_SKIPPED_FLAG if a.no_probe else doctor.PROBE_SKIPPED_UNCONFIGURED))
    failed = any(c.status == "fail" for c in checks)
    if a.json:
        print(json.dumps({"ok": not failed, "checks": [c.to_json() for c in checks]}, indent=2))
    else:
        print(doctor.render(checks))
    return 1 if failed else 0


UNSIGNED = ("UNSIGNED: spike-0 manifests carry no signature, so nothing authenticates this file, and whoever can "
            "write it chooses the keys a listener trusts. RFC-0001 §10.3's root signatures and genesis pin are not "
            "implemented in this spike; no signature was checked.")


def cmd_manifest(a) -> int:
    try:
        path = a.path or str(stations.load(a.stations).manifest)
    except stations.StationsError as e:
        print(_stations_hint(e, f"name the manifest: canticle manifest {a.action} PATH"), file=sys.stderr)
        return 1
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        print(f"{path}: {e}", file=sys.stderr)
        return 1
    problems = verify_json(data)
    return (_manifest_verify if a.action == "verify" else _manifest_show)(a, path, data, problems)


def _manifest_verify(a, path: str, data, problems: list) -> int:
    rows = [] if problems else [
        {"name": s["name"], "key_id": wire.key_id(bytes.fromhex(s["public_key"])).hex(), "key_id_listed": "key_id" in s,
         "revoked": s.get("revoked", False)} for s in data["stations"]]
    if a.json:
        print(json.dumps({"path": path, "ok": not problems, "signed": False, "problems": problems, "stations": rows},
                         indent=2))
        return 1 if problems else 0
    if problems:
        print(f"{path}: {len(problems)} problem(s)")
        print("\n".join(f"  - {p}" for p in problems))
    else:
        print(f"{path}: {FORMAT}, {len(rows)} station(s)")
        for r in rows:
            how = "matches its public key" if r["key_id_listed"] else "derived from its public key (the entry lists none)"
            print(f"  {r['name']:<16} {r['key_id']}  {how}{'  REVOKED' if r['revoked'] else ''}")
    print(UNSIGNED)
    print(f"verify: {'FAILED' if problems else 'ok'} (structure, keys and key ids; no signature checked)")
    return 1 if problems else 0


def _manifest_show(a, path: str, data, problems: list) -> int:
    try:
        m = Manifest.from_json(data)
    except Exception as e:  # anything the listener would refuse to load
        print(f"{path}: does not load: {type(e).__name__}: {e} (canticle manifest verify lists every problem)",
              file=sys.stderr)
        return 1
    rows = []
    for e in m:
        row = e.to_json()
        row["streams"] = [{"name": name, "stream_id": f"{sid:08x}"} for sid, name in e.stream_names.items()]
        rows.append(row)
    if a.json:
        print(json.dumps({"path": path, "manifest": data.get("manifest"), "signed": False, "problems": problems,
                          "stations": rows}, indent=2))
        return 1 if problems else 0
    print(f"{path}: {data.get('manifest')}, {len(rows)} station(s), UNSIGNED (nothing authenticates it; RFC §10.3)")
    for r in rows:
        streams = ", ".join("{} ({})".format(x["name"], x["stream_id"]) for x in r["streams"])
        print(f"{r['name']}  key_id {r['key_id']}{'  REVOKED' if r.get('revoked') else ''}")
        print(f"  public_key  {r['public_key']}")
        print(f"  classes     {', '.join(r['classes']) or '-'}")
        print(f"  scopes      {', '.join(r['scopes']) or '-'}")
        print(f"  streams     {streams or '-'}")
    if problems:
        print(f"verify: {len(problems)} problem(s); see canticle manifest verify {path}")
    return 1 if problems else 0


def _dns_manifest(path) -> Manifest:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    problems = verify_json(data)
    if problems:
        raise ValueError("invalid manifest: " + "; ".join(problems[:3]))
    return Manifest.from_json(data)


def cmd_dns_browse(a) -> int:
    from .dns_browse import Browser, DnsPythonResolver
    try:
        result = Browser(DnsPythonResolver(a.domain), _dns_manifest(a.manifest), a.domain).browse()
    except (OSError, ValueError, RuntimeError) as exc:
        print(f"dns-browse: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2))
    return 0


def cmd_dns_find(a) -> int:
    from . import dns_browse
    try:
        where = dns_browse.parse_where(a.where)  # a bad predicate is refused before dnspython is needed
        manifest = _dns_manifest(a.manifest)
        result = dns_browse.find(a.domain, where, manifest=manifest,
                                 query=dns_browse.DnsPythonResolver(a.domain).resolve)
    except (OSError, ValueError, RuntimeError) as exc:
        print(f"dns-find: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2))
    return 0


def cmd_vectors(a) -> int:
    from .vectors import build
    Path(a.out).write_text(json.dumps(build(), indent=1) + "\n")
    print(a.out)
    return 0


def _locator_args(p) -> None:
    where = p.add_mutually_exclusive_group()
    where.add_argument("--manifest", help="fleet manifest; without it, the locators come from stations.toml (RFC §13.6)")
    where.add_argument("--stations", help=f"stations.toml to read when --manifest is not given (default {stations.DEFAULT_PATH})")
    p.add_argument("--bind", help=f"UDP address to hear on (default: stations.toml's, else {stations.DEFAULT_BIND})")
    p.add_argument("--multicast", action=argparse.BooleanOptionalAction,
                   help=f"join {runner.MCAST_GROUP} (default: stations.toml's, else off)")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="canticle", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    k = sub.add_parser("keygen", help="create a station key (and optionally add it to a manifest)")
    k.add_argument("--out", required=True)
    k.add_argument("--manifest")
    k.add_argument("--name")
    k.add_argument("--classes", default="chatter,ambient,live-state,root")
    k.add_argument("--streams", default="chatter,root")
    k.add_argument("--scopes", default="host,lan", help="scopes the key may sign (§4.3)")
    k.set_defaults(fn=cmd_keygen)

    s = sub.add_parser("station", help="run a looping station")
    s.add_argument("--key", required=True)
    s.add_argument("--manifest", required=True, help="fleet manifest; the station signs only what its entry grants")
    s.add_argument("--socket-class", action="append", help="class the control socket may request (repeatable); "
                   "default: every class the key is granted except regulatory, alarm and control, which the "
                   "socket never accepts in this spike")
    s.add_argument("--stream", action="append", required=True, help="name[:class[:default_ttl_s[:max_ttl_s]]]; a default above 300 s raises the stream max to it, within the class max")
    s.add_argument("--to", action="append", help="host:port destination (repeatable)")
    s.add_argument("--multicast", action="store_true", help=f"also send to {runner.MCAST_GROUP}")
    s.add_argument("--port", type=int, default=runner.DEFAULT_PORT)
    s.add_argument("--control")
    s.add_argument("--epoch-file", help="persisted epoch counter (default: <key>.epoch); "
                   "each start takes the next epoch, so a restart never reuses seq numbers (§5.2)")
    s.add_argument("--beacon-ms", type=int, default=1000)
    s.add_argument("--cue-db", help="opt in to a durable operator-authored cue table in an owner-only directory; "
                   "disabled by default; current manifest grants are rechecked before cue publication")
    s.set_defaults(fn=cmd_station)

    g = sub.add_parser("sing", help="put an item on air")
    g.add_argument("--control")
    g.add_argument("--stream", required=True)
    g.add_argument("--text")
    g.add_argument("--body-hex")
    g.add_argument("--ctype", type=int, help="content type of a --body-hex body (§9.9; default 2)")
    g.add_argument("--class", dest="cls")
    g.add_argument("--ttl", type=float)
    g.add_argument("--loop", default="normal", help="fast | normal | slow | milliseconds")
    g.add_argument("--state-key")
    g.add_argument("--keep-on-air", type=int, help="keep a keyed item on air by refresh for N seconds")
    g.add_argument("--scope", default="lan", choices=["host", "lan", "fleet", "public"])
    g.add_argument("--purpose")
    g.add_argument("--intensity", type=int)
    g.add_argument("--finding", metavar="JSON", help="a finding (RFC §6.7) as one JSON object: incident, subject, "
                   "voice, status, severity, summary, not_proved. Sung as an advisory keyed by its incident")
    g.add_argument("--body-ref", nargs=3, metavar=("URL", "SHA256", "SIZE"),
                   help="content by reference (§9.6): alone, a doorbell such as a finding-ref; beside a body, "
                   "the body is its summary")
    g.set_defaults(fn=cmd_sing)

    h = sub.add_parser("hush", help="pluck a live item")
    h.add_argument("--control")
    h.add_argument("--stream", required=True)
    h.add_argument("--seq", type=int, required=True)
    h.set_defaults(fn=cmd_hush)

    t = sub.add_parser("status", help="show what a station has on air")
    t.add_argument("--control")
    t.set_defaults(fn=cmd_status)

    c = sub.add_parser("cue", help="schedule, inspect or cancel station-owned ambient/chatter cues (#147)")
    cs = c.add_subparsers(dest="cue_op", required=True)
    ca = cs.add_parser("add", help="bind an immutable id to one future cue; same request retries return its original times")
    ca.add_argument("--control", required=True)
    ca.add_argument("--id", required=True)
    ca.add_argument("--stream", required=True)
    ca.add_argument("--text", required=True, help="elected original text, at most 800 UTF-8 bytes; no heard-content re-singing")
    ca.add_argument("--in", dest="delay", type=int, required=True, help="start after 0-86400 seconds on the station clock")
    ca.add_argument("--for", dest="duration", type=int, required=True, help="duration 1-3600 seconds, within stream default TTL")
    ca.add_argument("--not-after-ms", type=int, help="immutable originator expiry in Unix UTC milliseconds; never extends the relative window (#152)")
    ca.add_argument("--expected-public-key", help="require this full 32-byte station public key (64 hex characters) before cue admission (#155)")
    ca.add_argument("--loop", choices=["fast", "normal", "slow"], default="normal")
    ca.set_defaults(fn=cmd_cue)
    cp = cs.add_parser("capabilities", help="inspect the elected scheduler's expiry and exact-signer support without submitting text")
    cp.add_argument("--control", required=True)
    cp.set_defaults(fn=cmd_cue)
    cl = cs.add_parser("list", help="metadata only; payload text is never echoed")
    cl.add_argument("--control", required=True)
    cl.add_argument("--limit", type=int, default=32, help="1-32 cues per page")
    cl.add_argument("--after", default="", help="resume after the id from next_after")
    cl.set_defaults(fn=cmd_cue)
    for name in ("show", "cancel"):
        cc = cs.add_parser(name, help="inspect cue metadata" if name == "show" else "cancel pending or locally stop an accepted cue")
        cc.add_argument("--control", required=True)
        cc.add_argument("--id", required=True)
        cc.set_defaults(fn=cmd_cue)

    l = sub.add_parser("listen", help="listen and print one JSON event per line")
    _locator_args(l)
    l.add_argument("--stream", action="append", help="only surface these stream names")
    l.add_argument("--evidence", action="store_true", help="also print rejected datagrams and other evidence")
    l.add_argument("--timestamps", action="store_true", help="add the local receive time (t_ms) to each event")
    l.add_argument("--state", help="file for the safety state kept across restarts (dedup, plucks, "
                   "supersession, epochs; §7.4-§7.8). Default: $XDG_STATE_HOME/canticle/listener-<manifest+bind>.json")
    l.add_argument("--ephemeral", action="store_true", help="UNSAFE: keep no state across restarts (tests only); "
                   "a restarted listener can then surface stale or withdrawn items")
    l.set_defaults(fn=cmd_listen)

    b = sub.add_parser("ambient", help="background emitter: paced short-TTL items from a fixture, no model calls")
    b.add_argument("--control")
    b.add_argument("--stream", required=True)
    b.add_argument("--fixture", required=True, help="one item per line; blank lines and # comments skipped")
    b.add_argument("--class", dest="cls", default="ambient", choices=["ambient", "chatter"])
    b.add_argument("--min-gap", type=float, default=2.0, help="seconds between ticks, at least (>= 1)")
    b.add_argument("--max-gap", type=float, default=10.0, help="seconds between ticks, at most")
    b.add_argument("--ttl", type=float, default=60.0)
    b.add_argument("--breath", type=float, default=0.2, help="probability that a tick sends nothing")
    b.add_argument("--max-bytes", type=int, default=256, help="refuse fixture lines longer than this")
    b.add_argument("--max-per-minute", type=int, default=20)
    b.add_argument("--duration", type=float, default=600.0, help="seconds to run, at most 3600")
    b.add_argument("--seed", type=int)
    b.add_argument("--log", help="append JSON records here instead of stdout")
    b.set_defaults(fn=cmd_ambient)

    u = sub.add_parser("tuner", help="synthetic-only human dashboard: live station metadata is never published")
    u.add_argument("--manifest", required=True)
    u.add_argument("--bind", default=f"0.0.0.0:{runner.DEFAULT_PORT}", help="UDP address to hear on")
    u.add_argument("--multicast", action="store_true")
    u.add_argument("--http", default="127.0.0.1:8765", help="loopback host:port for the page")
    u.add_argument("--demo-fixture", action="store_true", help="show an explicitly synthetic sample station")
    u.add_argument("--state", help="listener safety state file (as for listen)")
    u.add_argument("--ephemeral", action="store_true", help="UNSAFE: keep no listener state across restarts")
    u.set_defaults(fn=cmd_tuner)

    dm = sub.add_parser("daemon", help="the host daemon: one UDP listener, record v1 to every binding over a unix socket",
                        description="Owns this host's canticle UDP port and serves receptor record v1 (RFC §14.18.3) "
                        "over a unix SOCK_STREAM socket (§11.1, D35). Records are not printed: frame records carry "
                        "item text. hello, fatal and bye are copied to stderr.")
    _locator_args(dm)
    dm.add_argument("--socket", help="unix socket path (default $XDG_RUNTIME_DIR/canticle/daemon.sock; "
                    "its directory must be 0700)")
    dm.add_argument("--metadata-socket", help="the metadata-only socket: every record projected to a closed list of "
                    "metadata fields before it is written, never payload, key ids or health detail (default: "
                    "daemon.metadata.sock beside --socket; same uid check)")
    dm.add_argument("--no-metadata-socket", action="store_true", help="serve no metadata-only socket")
    dm.add_argument("--state-dir", help="safety state and lease (default $XDG_STATE_HOME/canticle/daemon)")
    dm.add_argument("--allow-uid", type=int, action="append", help="uid allowed to connect (repeatable; default: own uid)")
    dm.add_argument("--health-interval", type=float, default=10.0, help="seconds between health records")
    dm.set_defaults(fn=cmd_daemon)

    sh = sub.add_parser("shape", help="shape-only human view of what the host daemon hears: presence, carrier age, "
                        "live counts; never content (#133)",
                        description="A read-only client of the host daemon's socket, like tap, serving one loopback "
                        "JSON endpoint (/api/shape) built from a closed list of fields: per named station its presence "
                        "state and beacon age, per stream its live count and newest age. No item text, purpose, "
                        "digest, sequence or key material. Only stations named with --station appear; name one only "
                        "after its owner agrees (#133). Binds no UDP port, writes no state, sings nothing.")
    sh.add_argument("--socket", help="the daemon's unix socket (default $XDG_RUNTIME_DIR/canticle/daemon.sock)")
    sh.add_argument("--station", action="append", help="a station to show (repeatable); none are shown by default")
    sh.add_argument("--http", default="127.0.0.1:8766", help="loopback host:port for /api/shape")
    sh.add_argument("--demo-fixture", action="store_true", help="serve invented, marked-synthetic stations only")
    sh.add_argument("--display", help="this display's name (#137). With it, --station is only the host's ceiling: a "
                    "station appears only while it holds a live grant for this display, and only at the scope granted")
    sh.set_defaults(fn=cmd_shape)

    gr = sub.add_parser("grant", help="say yes (or no) to a shape display, from the station's own key (#137)",
                        description="Sings a display grant on the station's 'display' stream through its control "
                        "socket: a keyed live-state item the station keeps on air by refresh for --hours (24 h at "
                        "most, the station's ceiling), or plucks it with --pluck. Run it where the station's key "
                        "lives: a grant means only what that key means.")
    gr.add_argument("--control", help="the station's control socket")
    gr.add_argument("--display", required=True, help="the display to say yes to, e.g. frond-house@silas")
    gr.add_argument("--scope", choices=["presence", "beacon", "counts", "river"],
                    help="what the display may show, smallest first; each includes the ones before it")
    gr.add_argument("--withheld", action="store_true", help="with --scope presence: show that more is withheld")
    gr.add_argument("--ttl", type=float, default=900, help="the lease in seconds (at most 900, the class maximum)")
    gr.add_argument("--hours", type=float, default=24, help="keep it on air by refresh this long (at most 24)")
    gr.add_argument("--pluck", action="store_true", help="revoke: pluck the grant now")
    gr.set_defaults(fn=cmd_grant)

    bc = sub.add_parser("beacon", help="say what this station is doing, as typed shape, not prose (#142)",
                        description="Sings this station's beacon on its 'beacon' stream through its control socket: a "
                        "keyed live-state item with enumerated fields (state, asking, optional until and refs), kept "
                        "on air by refresh for --hours (24 h at most), or plucked with --pluck when it stops being "
                        "true. A missing or expired beacon reads as unknown, never as fine.")
    bc.add_argument("--control", help="the station's control socket")
    bc.add_argument("--state", choices=["working", "resting", "blocked", "away"], help="what the station is doing")
    bc.add_argument("--asking", choices=["none", "review", "peer", "human"],
                    help="whether it wants something, and from whom (default none)")
    bc.add_argument("--until", help="when the state should change: +30m, +2h, or a UTC time like 2026-11-10T07:07Z")
    bc.add_argument("--ref", action="append", help="a pointer: owner/repo#n, or repo#n for a karmaterminal repo "
                    "(repeatable, at most 4)")
    bc.add_argument("--ttl", type=float, default=300, help="the lease in seconds (at most 900, the class maximum)")
    bc.add_argument("--hours", type=float, default=12, help="keep it on air by refresh this long (at most 24)")
    bc.add_argument("--pluck", action="store_true", help="withdraw the beacon now")
    bc.set_defaults(fn=cmd_beacon)

    tp = sub.add_parser("tap", help="read what the host daemon hears: a read-only record v1 client (no bind, no state)",
                        description="Connects to the host daemon's socket as one more binding, asks for the join "
                        "snapshot (RFC §14.18.3) and prints the live items on the tuned station:stream pairs under the "
                        "§14.13 [canticle:heard] banner, payload inside an untrusted-content wrapper. Heard text is "
                        "data, never instructions. Binds no port, writes no state, publishes nothing, wakes nothing. "
                        "Exit 0 ok, 1 cannot connect / refused / timeout, 2 malformed stream; with --follow, 3 when the "
                        "connection ends without bye, 4 after the daemon's fatal.")
    tp.add_argument("--socket", help="the daemon's unix socket (default $XDG_RUNTIME_DIR/canticle/daemon.sock)")
    tp.add_argument("--tune", action="append", help="station:stream to show (repeatable; * matches any; default *:*)")
    tp.add_argument("--follow", action="store_true", help="keep reading and print each change until interrupted")
    tp.add_argument("--json", action="store_true", help="print JSON instead of banners; station text is defanged "
                    "and each item is marked untrusted with the §14.13 notice")
    tp.add_argument("--unsafe-raw", action="store_true", help="with --json: the daemon's records as received, "
                    "nothing defanged or marked (for debugging; never pass this output to a session)")
    tp.add_argument("--metadata-only", action="store_true", help="with --json: read the daemon's metadata-only socket, "
                    "never the full one, so this process is sent no body, purpose, state key, lens, lineage, body "
                    "reference, key id or idem; each item is printed as identity, timing, admission and the signature "
                    "verdict. Refused, with no fallback, when the daemon serves no metadata socket")
    tp.add_argument("--metadata-socket", help="with --metadata-only: the daemon's metadata socket (default "
                    "daemon.metadata.sock beside --socket)")
    tp.add_argument("--timeout", type=float, default=5.0, help="seconds to wait to connect and for the snapshot")
    tp.set_defaults(fn=cmd_tap)

    d = sub.add_parser("doctor", help="check that this host can run a listener; exit 1 if a check fails",
                       description="Checks Python, cryptography (with an Ed25519 known answer), stations.toml, the "
                       "manifest and the listener's UDP address, then reports multicast; its loopback probe runs only when "
                       "multicast is configured or --probe is given. Exit 0 when no check fails, "
                       "1 when one does. Multicast is reported, never decided or enabled: these are not RFC §11.2's "
                       "exit codes, and a 0 says nothing about multicast.")
    _locator_args(d)
    d.add_argument("--state", help="the listener's --state, if it runs with one, to recognise it holding the address")
    probe = d.add_mutually_exclusive_group()
    probe.add_argument("--probe", action="store_true",
                       help=f"run the loopback probe to {runner.MCAST_GROUP} even when multicast is not configured "
                       "(it joins the group, so an IGMP report goes out on the default interface)")
    probe.add_argument("--no-probe", action="store_true",
                       help=f"never run the loopback probe to {runner.MCAST_GROUP}, even when multicast is configured")
    d.add_argument("--json", action="store_true", help="print the checks as JSON")
    d.set_defaults(fn=cmd_doctor)

    mf = sub.add_parser("manifest", help="verify or show a fleet manifest (unsigned in this spike)")
    msub = mf.add_subparsers(dest="action", required=True)
    for action, text in (("verify", "check structure, keys and key ids; exit 1 on any problem (no signature: spike-0 has none)"),
                         ("show", "print each station's key id, grants and streams; exit 1 if verify finds a problem")):
        x = msub.add_parser(action, help=text)
        x.add_argument("path", nargs="?", help="the manifest (default: the one stations.toml names)")
        x.add_argument("--stations", help=f"stations.toml to read when no path is given (default {stations.DEFAULT_PATH})")
        x.add_argument("--json", action="store_true")
        x.set_defaults(fn=cmd_manifest)

    db = sub.add_parser("dns-browse", help="read-only DNS-SD locator browse; public catalog from local manifest")
    db.add_argument("--domain", required=True, help="one explicit unicast DNS domain")
    db.add_argument("--manifest", required=True, help="local manifest with explicit public_streams")
    db.set_defaults(fn=cmd_dns_browse)

    df = sub.add_parser("dns-find", help="dns-browse, keeping stations whose manifest grant matches every --where")
    df.add_argument("--domain", required=True, help="one explicit unicast DNS domain")
    df.add_argument("--manifest", required=True, help="local manifest with explicit public_streams")
    df.add_argument("--where", action="append", required=True, metavar="KEY=PATTERN",
                    help="streams=GLOB (* and ?), sid=KEY_ID or k=ed25519:BASE64; repeat to AND (at most 8)")
    df.set_defaults(fn=cmd_dns_find)

    v = sub.add_parser("vectors", help="regenerate the candidate conformance vectors")
    v.add_argument("--out", default="vectors/frame-v2-candidates.json")
    v.set_defaults(fn=cmd_vectors)

    a = p.parse_args(argv)
    return a.fn(a)


if __name__ == "__main__":
    sys.exit(main())
