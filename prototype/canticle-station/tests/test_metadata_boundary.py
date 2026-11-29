"""The metadata-only boundary (#201 review): a metadata-only reader's process never receives payload bytes.

The daemon's metadata socket (``daemon.metadata.sock`` beside ``daemon.sock``) carries a projection of every record,
built field by field before the line is queued for that connection. These tests read what crosses the socket, not
what ``tap`` prints: the raw bytes on a plain socket, and every byte any stream reader in this process is fed while
``tap --metadata-only`` runs. The fixture's payload (body text, purpose, state key, body reference) carries one marker,
so a leak of any of them shows as that marker.

The whitelist below is written out here on purpose, not imported, so a change to the daemon's whitelist has to change
this file too.
"""

import asyncio
import io
import json
import os
import random
import socket
import unittest
from pathlib import Path
from unittest import mock

from canticle import runner, wire
from canticle.records import RECORD_V
from canticle.tap import REQUEST, TapError, TapView, tap

from test_daemon import until
from test_join_snapshot import SnapshotCase

MARK = "PAYLOAD_SECRET"
BODY = f"{MARK} body text: the lighthouse says"
PURPOSE = f"{MARK} purpose"
STATE_KEY = f"{MARK}-sk"            # at most 32 bytes (§9.6)
REF_URL = f"https://example.invalid/{MARK}"

ENVELOPE = {"v", "type", "rec_seq", "run"}
FRAME = {"ref", "station", "stream", "class", "scope", "frame", "times", "admission", "disposition", "dedup"}
FRAME_ID = {"epoch", "stream_id", "seq", "kind"}
TIMES = {"issued_at", "expires_at", "heard_at", "local_expiry_at", "offset_ms"}
PRESENCE = {"ref", "station", "state"}
WHITELIST = {
    "hello": {"metadata_only", "join_snapshot", "manifest_sha256"},
    "landing_state": set(),
    "frame": FRAME,
    "retract": {"ref", "reason"},
    "presence": PRESENCE,
    "health": {"state", "reasons", "last_datagram_at"},
    "snapshot": {"snap_seq", "entry"},
    "snapshot_end": {"watermark", "count", "truncated", "omitted"},
    "bye": set(),
    "fatal": {"reason"},
}
# Words that only the full record v1 shapes carry: idem, key ids, lineage, body, the health detail.
FULL_ONLY = ('"idem"', '"key_id"', '"body"', '"body_ref"', '"purpose"', '"state_key"', '"lens"', '"lineage"', '"hop"',
             '"principal"', '"counters"', '"unverified"', '"beacon_age_ms"', '"quarantined"', '"dedup":{', '"pid"',
             '"bind"', '"versions"', "canticle:")


def metadata_path(d) -> str:
    return os.path.join(os.path.dirname(d.cfg.socket_path), "daemon.metadata.sock")


class Capture:
    """Every byte this process reads from any socket while active: what stream readers are fed, and what plain
    ``socket.recv`` returns (a tap may read before it hands a socket to a stream reader)."""

    def __init__(self):
        self.seen = []
        self._feed, self._recv = asyncio.StreamReader.feed_data, socket.socket.recv
        cap = self

        def feed(reader, data):
            cap.seen.append(bytes(data))
            return cap._feed(reader, data)

        def recv(sock, *a, **kw):
            data = cap._recv(sock, *a, **kw)
            cap.seen.append(bytes(data))
            return data

        self._patches = [mock.patch.object(asyncio.StreamReader, "feed_data", feed),
                         mock.patch.object(socket.socket, "recv", recv)]

    def __enter__(self):
        for p in self._patches:
            p.start()
        return self

    def __exit__(self, *exc):
        for p in self._patches:
            p.stop()

    @property
    def data(self) -> bytes:
        return b"".join(self.seen)


class MetadataBoundaryCase(SnapshotCase):
    def cfg(self, name="d", **kw):
        """The daemon as ``canticle daemon`` starts it: the metadata socket beside the full one."""
        kw.setdefault("metadata_socket_path", os.path.join(self.dir, name, "run", "daemon.metadata.sock"))
        return super().cfg(name, **kw)

    def kid(self, d) -> str:
        return next(iter(d.receptor.lst.manifest)).key_id.hex()

    def payload(self, d, st):
        """Items carrying the marker in every payload field the fixture can set: two surfaced (one keyed) and one the
        listener keeps ringbuffer_only (a lens stream), whose full record carries its body too."""
        self.sing(d, st, text=BODY, purpose=PURPOSE, body_ref=(REF_URL, b"\x11" * 32, 5))
        self.sing(d, st, stream="alarms", text=BODY, purpose=PURPOSE, state_key=STATE_KEY)
        self.sing(d, st, stream="lens.threat", text=BODY, purpose=PURPOSE, state_key=STATE_KEY)

    def assert_no_payload(self, data: bytes, kid: str, what: str):
        text = data.decode("ascii", "replace")
        self.assertNotIn(MARK, text, f"{what}: payload marker received")
        self.assertNotIn(kid, text, f"{what}: a key id received")
        for word in FULL_ONLY:
            self.assertNotIn(word, text, f"{what}: {word} received")


class RawSocketTest(MetadataBoundaryCase):
    def test_metadata_socket_bytes_are_whitelisted_metadata_only(self):
        """A plain socket on the metadata socket: every line, bootstrap, snapshot and live, is the whitelist's fields
        and nothing else, and no byte of the payload, a key id, an idem or the health detail crosses."""
        async def scenario(d, port):
            st = self.station()
            self.beacon(d, st)
            self.payload(d, st)
            r, w = await asyncio.open_unix_connection(metadata_path(d))
            w.write(REQUEST)
            await w.drain()
            buf = bytearray()

            async def read_until(pred, what):
                while not pred(buf):
                    chunk = await asyncio.wait_for(r.read(65536), 5)
                    self.assertTrue(chunk, f"connection closed before {what}")
                    buf.extend(chunk)

            await read_until(lambda b: b'"type":"snapshot_end"' in b, "snapshot_end")
            res = self.sing(d, st, text=BODY + " live", purpose=PURPOSE)
            self.pluck(d, st, res)
            d.receptor.health(runner.now_ms())
            await read_until(lambda b: b.count(b'"type":"retract"') >= 1 and b'"type":"health"' in b, "live tail")
            w.close()
            return bytes(buf), self.kid(d)

        (data, kid), _ = self.run_with(scenario)
        self.assert_no_payload(data, kid, "metadata socket")
        lines = [json.loads(x) for x in data.splitlines()]
        types = [x["type"] for x in lines]
        self.assertEqual(types[:2], ["hello", "landing_state"])
        self.assertIn("snapshot", types)
        self.assertIn("frame", types)
        self.assertIn("retract", types)
        for rec in lines:
            self.assertNotEqual(rec["v"], RECORD_V, "a metadata line is not record v1")
            self.assertEqual(set(rec), ENVELOPE | WHITELIST[rec["type"]], rec["type"])
            entries = [rec["entry"]] if rec["type"] == "snapshot" else []
            if rec["type"] == "frame":
                entries = [{"frame": rec}]
            if rec["type"] == "presence":
                entries = [{"presence": rec}]
            for e in entries:
                (kind, body), = e.items()
                keys = set(body) - ENVELOPE
                self.assertEqual(keys, FRAME if kind == "frame" else PRESENCE, kind)
                self.assertEqual(set(body["station"]), {"name"})
                if kind == "frame":
                    self.assertEqual(set(body["frame"]), FRAME_ID)
                    self.assertEqual(set(body["times"]), TIMES)
        self.assertTrue(lines[0]["metadata_only"])
        self.assertEqual({x["reason"] for x in lines if x["type"] == "retract"}, {"plucked"})

    def test_a_record_the_projection_refuses_closes_the_connection_without_echoing_it(self):
        """A record the projection cannot build (here a malformed one put on the fan-out by hand) is never written to a
        metadata connection, and no part of it is: the connection is closed. The full socket is not affected."""
        async def scenario(d, port):
            r, w = await asyncio.open_unix_connection(metadata_path(d))
            w.write(REQUEST)
            await w.drain()
            full = await self.connect(d)
            buf = bytearray()
            while b'"type":"snapshot_end"' not in buf:
                buf.extend(await asyncio.wait_for(r.read(65536), 5))
            bad = (json.dumps({"v": RECORD_V, "type": "frame", "rec_seq": d.emitter.rec_seq + 1, "run": d.emitter.run,
                               "station": f"{MARK} not a station", "body": {"text": BODY}}) + "\n").encode()
            d.emitter.rec_seq += 1
            d.publish("frame", bad)
            while True:
                chunk = await asyncio.wait_for(r.read(65536), 5)
                if not chunk:
                    break
                buf.extend(chunk)
            await until(lambda: any(MARK.encode() in x for x in full.lines), what="full binding got the record")
            return bytes(buf), self.kid(d), list(self.logs), dict(d.counts)

        (data, kid, logs, counts), _ = self.run_with(scenario)
        self.assert_no_payload(data, kid, "metadata socket after a refused record")
        self.assertFalse(any(MARK in x for x in logs), "the daemon's log does not echo the record")
        self.assertEqual(counts.get("closed_projection_error"), 1)


class TapProcessBoundaryTest(MetadataBoundaryCase):
    def test_tap_metadata_only_process_never_receives_payload(self):
        """Every byte any stream reader in this process is fed while ``tap --json --metadata-only`` runs, one-shot
        and followed through an item, a pluck, a presence change and health: no payload, no key id, no idem, no
        health detail. The tap's printed output carries none either. (Since 🌿's S4 the tap reads the hello with
        socket.recv before a stream reader takes over, so ``Capture`` watches both.)"""
        cap = Capture()

        async def scenario(d, port):
            st = self.station()
            self.payload(d, st)
            with cap:
                one = io.StringIO()
                code = await tap(d.cfg.socket_path, TapView(), one, as_json=True, metadata=True, timeout_s=3)
                out = io.StringIO()
                stop = asyncio.Event()
                task = asyncio.create_task(tap(d.cfg.socket_path, TapView(), out, follow=True, as_json=True,
                                               timeout_s=3, metadata=True, stop=stop))
                await until(lambda: '"tap"' in out.getvalue(), what="tap header")
                res = self.sing(d, st, text=BODY + " followed", purpose=PURPOSE)
                await until(lambda: '"change": "item"' in out.getvalue(), what="followed item")
                self.pluck(d, st, res)
                await until(lambda: '"change": "withdrawn"' in out.getvalue(), what="followed withdrawn")
                self.beacon(d, st)
                await until(lambda: '"change": "presence"' in out.getvalue(), what="followed presence")
                d.receptor.health(runner.now_ms())
                await until(lambda: '"change": "health"' in out.getvalue(), what="followed health")
                stop.set()
                follow_code = await asyncio.wait_for(task, 5)
            return code, one.getvalue(), follow_code, out.getvalue(), self.kid(d)

        (code, one, follow_code, followed, kid), _ = self.run_with(scenario)
        self.assertEqual((code, follow_code), (0, 0))
        received = cap.data
        self.assert_no_payload(received, kid, "bytes the tap process received")
        self.assertIn(b'"metadata_only"', received, "the tap read the metadata socket")
        self.assert_no_payload((one + followed).encode(), kid, "what the tap printed")
        item = json.loads(one)["items"]
        self.assertEqual(len(item), 2)
        self.assertTrue(all(i["eligible"] and i["sig"] == "valid" for i in item))
        changes = [json.loads(x) for x in followed.splitlines()[1:]]
        withdrawn = [c for c in changes if c["change"] == "withdrawn"][0]
        self.assertEqual(set(withdrawn), {"change", "ref", "reason", "station", "stream"})
        health = [c for c in changes if c["change"] == "health"][0]
        self.assertEqual(set(health), {"change", "state", "reasons"})

    def test_tap_metadata_only_refuses_a_daemon_without_the_metadata_socket(self):
        """Fail closed: a daemon that serves no metadata socket (an older daemon, or one started without it) is
        refused, and the tap never connects to the full socket instead."""
        cap = Capture()

        async def scenario(d, port):
            self.payload(d, self.station())
            accepted = d.counts["accepted"]
            self.assertFalse(os.path.exists(metadata_path(d)))
            with cap:
                with self.assertRaises(TapError) as cm:
                    await tap(d.cfg.socket_path, TapView(), io.StringIO(), as_json=True, metadata=True, timeout_s=2)
                await asyncio.sleep(0.3)    # let the daemon's loop accept anything that did connect, before counting
            return cm.exception, d.counts["accepted"] - accepted

        (err, connects), _ = self.run_with(scenario, metadata_socket_path=None)   # a daemon that never serves it
        self.assertEqual((err.reason, err.code), ("no_metadata_socket", 1))
        self.assertIn("never falls back", err.detail)
        self.assertEqual(connects, 0, "no connection to the full socket")
        self.assertEqual(cap.data, b"")


class MisdirectedMetadataSocketTest(MetadataBoundaryCase):
    """🌿's S4 on 05f098f: a --metadata-socket that is not a metadata socket must cost nothing. The tap requests nothing
    until it has read a hello that says metadata_only, and refuses a path that is the full socket before connecting."""

    def test_metadata_socket_aimed_at_the_full_socket_receives_no_payload(self):
        """🌿's repro: --metadata-socket names daemon.sock (directly, and through a symlink). Exit 1, no snapshot
        requested, no connection accepted, and no payload byte read."""
        async def scenario(d, port):
            self.payload(d, self.station())
            link = os.path.join(self.dir, "elsewhere.sock")
            os.symlink(d.cfg.socket_path, link)
            errors = []
            accepted = d.counts["accepted"]
            with Capture() as cap:
                for target in (d.cfg.socket_path, link):
                    with self.assertRaises(TapError) as cm:
                        await tap(d.cfg.socket_path, TapView(), io.StringIO(), as_json=True, metadata=True,
                                  timeout_s=2, metadata_socket=target)
                    errors.append(cm.exception)
                await asyncio.sleep(0.3)
            return errors, cap.data, d.counts["accepted"] - accepted, d.snapshots["requested"], self.kid(d)

        (errors, data, accepted, requested, kid), _ = self.run_with(scenario)
        self.assert_no_payload(data, kid, "bytes read with --metadata-socket aimed at the full socket")
        self.assertEqual([e.code for e in errors], [1, 1])
        self.assertEqual((accepted, requested), (0, 0))

    def test_an_endpoint_whose_hello_is_not_metadata_gets_no_request(self):
        """An endpoint at the metadata path that speaks record v1 (here a stand-in that pushes a full hello, landing
        and a payload frame at once): the tap reads the hello line only, sends nothing, and exits 1."""
        async def main():
            d = os.path.join(self.dir, "fake")
            os.mkdir(d, 0o700)
            path = os.path.join(d, "daemon.metadata.sock")
            inbound = bytearray()
            lines = [{"v": RECORD_V, "type": "hello", "rec_seq": 1, "run": "ab", "join_snapshot": True},
                     {"v": RECORD_V, "type": "landing_state", "rec_seq": 2, "run": "ab"},
                     {"v": RECORD_V, "type": "frame", "rec_seq": 3, "run": "ab", "body": {"text": BODY},
                      "purpose": PURPOSE}]
            done = asyncio.Event()

            async def serve(r, w):
                w.write(b"".join(json.dumps(x).encode() + b"\n" for x in lines))
                await w.drain()
                try:
                    while chunk := await asyncio.wait_for(r.read(65536), 2):
                        inbound.extend(chunk)
                except (asyncio.TimeoutError, ConnectionError):
                    pass
                w.close()
                done.set()

            server = await asyncio.start_unix_server(serve, path=path)
            with Capture() as cap:
                with self.assertRaises(TapError) as cm:
                    await tap(os.path.join(d, "daemon.sock"), TapView(), io.StringIO(), as_json=True, metadata=True,
                              timeout_s=2, metadata_socket=path)
            await asyncio.wait_for(done.wait(), 5)
            server.close()
            return cm.exception, cap.data, bytes(inbound)

        err, data, inbound = asyncio.run(main())
        self.assertNotIn(MARK.encode(), data, "nothing past the hello line was read")
        self.assertEqual(inbound, b"", "no request was sent")
        self.assertEqual(err.code, 1)


class HealthReasonsTest(MetadataBoundaryCase):
    """🌿's S2: main added socket_drops and datagrams_refused; the metadata allowlist must pass every reason the
    receptor can emit, by construction rather than by a copied list."""

    REASONS = ["no_datagrams", "records_lost", "clock_skew", "socket_drops", "datagrams_refused"]

    def test_every_health_reason_reaches_a_metadata_client(self):
        async def scenario(d, port):
            r, w = await asyncio.open_unix_connection(metadata_path(d))
            w.write(REQUEST)
            await w.drain()
            buf = bytearray()
            while b'"type":"snapshot_end"' not in buf:
                buf.extend(await asyncio.wait_for(r.read(65536), 5))
            d.emitter.emit("health", state="degraded", reasons=list(self.REASONS), last_datagram_at=None)
            while b'"type":"health"' not in buf:
                buf.extend(await asyncio.wait_for(r.read(65536), 5))
            w.close()
            return bytes(buf)

        data, _ = self.run_with(scenario)
        [health] = [json.loads(x) for x in data.splitlines() if b'"type":"health"' in x]
        self.assertEqual((health["state"], health["reasons"]), ("degraded", self.REASONS))

    def test_the_allowlist_holds_every_reason_records_emits(self):
        """Every reason records.py appends is in the metadata allowlist, which is records.py's own set."""
        import re
        from canticle import metadata, records
        src = Path(records.__file__).read_text()
        emitted = set(re.findall(r'reasons\.append\("([a-z_]+)"\)', src))
        self.assertGreaterEqual(emitted, set(self.REASONS))
        self.assertLessEqual(emitted, set(metadata.HEALTH_REASONS))
        self.assertIs(metadata.HEALTH_REASONS, records.HEALTH_REASONS)


class MetadataCapTest(MetadataBoundaryCase):
    def test_metadata_clients_do_not_lock_out_a_binding(self):
        """🌿's S3: 16 metadata connections, then a full binding still connects and gets its bootstrap. A 17th metadata
        connection is refused; the full socket's own cap is unchanged."""
        async def scenario(d, port):
            metas = [await asyncio.open_unix_connection(metadata_path(d)) for _ in range(16)]
            await until(lambda: sum(p.metadata for p in d.peers) == 16, what="16 metadata peers")
            full = await self.connect(d)
            await until(lambda: len(full.lines) == 2, what="the binding's bootstrap")
            extra_r, extra_w = await asyncio.open_unix_connection(metadata_path(d))
            closed = await asyncio.wait_for(extra_r.read(), 5)
            for _, w in metas + [(extra_r, extra_w)]:
                w.close()
            return [json.loads(x)["type"] for x in full.lines], closed, dict(d.counts)

        (types, closed, counts), _ = self.run_with(scenario)
        self.assertEqual(types, ["hello", "landing_state"])
        self.assertEqual(closed, b"", "the 17th metadata connection is refused at accept")
        self.assertEqual(counts["accepted"], 1)


class RemovedStationTest(MetadataBoundaryCase):
    def test_a_removed_stations_key_id_never_goes_out_as_its_name(self):
        """🌿's S1: a station leaves the manifest; the next run's saved state still has it, and the listener names it
        by its key id. On the metadata socket that name is null, never the key id (here one that starts with a
        letter, so it passes the station-name grammar)."""
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
        from canticle.ids import key_id
        from canticle.manifest import Manifest, StationEntry
        from canticle.station import Station, StreamConfig
        while True:
            sk = Ed25519PrivateKey.generate()
            kid = key_id(wire.public_key_bytes(sk)).hex()
            if kid[0] in "abcdef":
                break
        other = Ed25519PrivateKey.generate()

        def manifest(*entries):
            Path(self.manifest).write_text(json.dumps(Manifest(list(entries)).to_json()))

        manifest(StationEntry("leaver", wire.public_key_bytes(sk), frozenset({1}), ("chatter",)))

        async def first(d, port):
            st = Station(sk, [StreamConfig("chatter")], epoch=1, rng=random.Random(5), now_ms=runner.now_ms())
            self.beacon(d, st)
            self.sing(d, st, text="still here")

        self.run_with(first)
        manifest(StationEntry("stayer", wire.public_key_bytes(other), frozenset({1}), ("chatter",)))

        async def second(d, port):
            r, w = await asyncio.open_unix_connection(metadata_path(d))
            w.write(REQUEST)
            await w.drain()
            buf = bytearray()
            while b'"type":"snapshot_end"' not in buf:
                buf.extend(await asyncio.wait_for(r.read(65536), 5))
            d._call(d.receptor.tick, runner.now_ms() + 60_000)
            try:
                while True:
                    buf.extend(await asyncio.wait_for(r.read(65536), 1))
            except asyncio.TimeoutError:
                pass
            w.close()
            return bytes(buf)

        data, _ = self.run_with(second)
        presence = [json.loads(x) for x in data.splitlines() if b'"type":"presence"' in x]
        self.assertTrue(presence, "the removed station's presence row was sent")
        self.assertNotIn(kid, data.decode(), "the removed station's key id went out")
        self.assertEqual({p["station"]["name"] for p in presence}, {None})


class FatalTest(MetadataBoundaryCase):
    def test_fatal_reaches_a_metadata_client_as_its_reason_only(self):
        """A failed save ends the run with fatal; on the metadata socket it is the reason alone, never its detail."""
        async def scenario(d, port):
            r, w = await asyncio.open_unix_connection(metadata_path(d))
            w.write(REQUEST)
            await w.drain()
            buf = bytearray()
            while b'"type":"snapshot_end"' not in buf:
                buf.extend(await asyncio.wait_for(r.read(65536), 5))
            with mock.patch("canticle.listener.atomic_write_json", side_effect=OSError(28, f"{MARK} no space")):
                self.sing(d, self.station(), text=BODY)
            while chunk := await asyncio.wait_for(r.read(65536), 5):
                buf.extend(chunk)
            return bytes(buf), list(self.logs)

        (data, logs), code = self.run_with(scenario)
        self.assertEqual(code, 1)
        self.assertTrue(any(MARK in x for x in logs), "positive control: the full fatal's detail carries the marker")
        [fatal] = [json.loads(x) for x in data.splitlines() if b'"type":"fatal"' in x]
        self.assertEqual(set(fatal) - ENVELOPE, {"reason"})
        self.assertEqual(fatal["reason"], "state_not_durable")
        self.assertNotIn(MARK.encode(), data)


class ProjectorValueTest(unittest.TestCase):
    """Each kept value is checked, not only each kept key (🌿's untested list on 05f098f)."""

    KEY = b"k" * 32

    def p(self, **kw):
        from canticle.metadata import Projector
        return Projector(self.KEY, names={"cael"}, **kw)

    def rec(self, type_, **f):
        return {"v": RECORD_V, "type": type_, "rec_seq": 3, "run": "0a1b", **f}

    def good_frame(self, **over):
        r = {"idem": "canticle:00:1:1:1", "station": {"name": "cael", "principal": None}, "stream": "chatter",
             "class": "chatter", "scope": "lan",
             "frame": {"key_id": "00" * 8, "epoch": 1, "stream_id": 7, "seq": 3, "kind": "item"},
             "times": {"issued_at": 1, "expires_at": 2, "heard_at": 3, "local_expiry_at": 4, "offset_ms": 0},
             "admission": "verified", "disposition": "surface", "dedup": "first"}
        r.update(over)
        return r

    def test_ref_is_keyed(self):
        import hashlib
        import hmac
        from canticle.metadata import Projector
        idem = "canticle:0011223344556677:1:00000007:3"
        a, b = Projector(b"a" * 32), Projector(b"b" * 32)
        want = hmac.new(b"a" * 32, f"frame\0{idem}".encode(), hashlib.sha256).hexdigest()[:16]
        self.assertEqual(a.ref("frame", idem), want)
        self.assertNotEqual(a.ref("frame", idem), b.ref("frame", idem))
        self.assertNotEqual(Projector().ref("frame", idem), Projector().ref("frame", idem), "a fresh key per run")
        for unkeyed in (idem, f"frame\0{idem}"):
            self.assertNotEqual(a.ref("frame", idem), hashlib.sha256(unkeyed.encode()).hexdigest()[:16])
        self.assertNotEqual(a.ref("frame", idem), a.ref("presence", idem), "kinds do not collide")
        with self.assertRaises(Exception):
            a.fields("frame", self.good_frame(idem=None))

    def test_frame_values_outside_their_sets_are_null(self):
        good = self.p().fields("frame", self.good_frame())
        self.assertEqual((good["station"], good["stream"], good["class"], good["scope"], good["admission"],
                          good["disposition"], good["dedup"], good["frame"]["kind"]),
                         ({"name": "cael"}, "chatter", "chatter", "lan", "verified", "surface", "first", "item"))
        bad = {"station": {"name": "rune"}, "stream": "Not A Stream", "class": MARK, "scope": MARK, "admission": MARK,
               "disposition": MARK, "dedup": MARK}
        for k, v in bad.items():
            got = self.p().fields("frame", self.good_frame(**{k: v}))[k]
            self.assertIn(got, (None, {"name": None}), k)
        for k, v in {"epoch": MARK, "stream_id": "7", "seq": [3], "kind": MARK}.items():
            fr = {**self.good_frame()["frame"], k: v}
            self.assertIsNone(self.p().fields("frame", self.good_frame(frame=fr))["frame"][k], k)
        times = {k: MARK for k in TIMES}
        self.assertEqual(self.p().fields("frame", self.good_frame(times=times))["times"], dict.fromkeys(TIMES))
        self.assertEqual(self.p().fields("frame", self.good_frame(scope=2))["scope"], 2, "a raw scope number is kept")
        self.assertIsNone(self.p().fields("frame", self.good_frame(scope=True))["scope"])

    def test_other_record_values_outside_their_sets(self):
        p = self.p()
        h = p.record(self.rec("health", state=MARK, reasons=["records_lost", MARK, 3], last_datagram_at=MARK))
        self.assertEqual((h["state"], h["reasons"], h["last_datagram_at"]), (None, ["records_lost"], None))
        pr = p.record(self.rec("presence", station={"name": "cael"}, key_id="00" * 8, state=MARK))
        self.assertIsNone(pr["state"])
        self.assertIsNone(p.record(self.rec("retract", idem="x", reason=MARK))["reason"])
        he = p.record(self.rec("hello", manifest_sha256=MARK, join_snapshot="yes", pid=1, bind=MARK))
        self.assertEqual(set(he) - ENVELOPE, set(WHITELIST["hello"]))
        self.assertEqual((he["manifest_sha256"], he["join_snapshot"], he["metadata_only"]), (None, False, True))
        end = p.record(self.rec("snapshot_end", watermark=MARK, count=1, truncated="yes", omitted=None))
        self.assertEqual((end["watermark"], end["count"], end["truncated"], end["omitted"]), (None, 1, False, None))
        fatal = p.record(self.rec("fatal", reason=f"{MARK} here", detail=MARK))
        self.assertEqual(set(fatal) - ENVELOPE, {"reason"})
        self.assertIsNone(fatal["reason"])
        self.assertEqual(p.record(self.rec("fatal", reason="state_not_durable"))["reason"], "state_not_durable")
        for bad_run in (MARK, 7, None):
            with self.assertRaises(Exception):
                p.record({**self.rec("bye"), "run": bad_run})

    def test_a_name_is_a_manifest_name_and_never_the_key_id(self):
        p = self.p()
        p.names = frozenset({"cael", "abcdef0123456789"})
        for station, kid, want in ((("cael"), "00" * 8, "cael"), ("rune", "00" * 8, None),
                                   ("abcdef0123456789", "abcdef0123456789", None)):
            pr = p.record(self.rec("presence", station={"name": station}, key_id=kid, state="ROOT_UNKNOWN"))
            self.assertEqual(pr["station"], {"name": want}, station)
        from canticle.metadata import Projector
        self.assertEqual(Projector(self.KEY).fields("frame", self.good_frame())["station"], {"name": None},
                         "no manifest names: every name is null")

    def test_presence_states_are_the_listeners(self):
        import inspect
        import re
        from canticle import metadata
        from canticle.listener import Listener
        words = set(re.findall(r'return "([A-Za-z_:]+)"', inspect.getsource(Listener.presence_state)))
        self.assertTrue(words)
        self.assertLessEqual(words, set(metadata.PRESENCE_STATES))
        self.assertIs(metadata.PRESENCE_STATES, Listener.PRESENCE_STATES)


class ErrorEchoTest(unittest.TestCase):
    def test_malformed_record_errors_name_structure_never_content(self):
        """A malformed record's error names what was wrong with its shape; none of the record's text is in it, in
        either mode (#201 review, P2)."""
        secret = {"v": RECORD_V, "type": "hello", "rec_seq": 1, "run": "r1", "join_snapshot": True}
        cases = [
            [{"v": MARK, "type": MARK, "text": BODY}],
            ["just a string " + MARK],
            [{"v": RECORD_V, "type": MARK, "rec_seq": 1, "run": "r1"}],
            [{"v": RECORD_V, "type": MARK, "rec_seq": MARK, "run": "r1"}],
            [secret, {"v": RECORD_V, "type": "landing_state", "rec_seq": 2, "run": MARK}],
            [secret, {"v": RECORD_V, "type": MARK, "rec_seq": 2, "run": "r1"}],
        ]
        for records in cases:
            for metadata in (False, True):
                view = TapView(metadata=True) if metadata else TapView()
                with self.assertRaises(TapError) as cm:
                    for r in records:
                        if metadata and isinstance(r, dict) and r.get("v") == RECORD_V:
                            r = {**r, "v": "canticle-receptor-metadata/1", **({"metadata_only": True}
                                                                               if r.get("type") == "hello" else {})}
                        view.apply(r)
                self.assertEqual(cm.exception.reason, "malformed_record")
                self.assertNotIn(MARK, str(cm.exception), records)
                self.assertNotIn(MARK, cm.exception.detail, records)


if __name__ == "__main__":
    unittest.main()
