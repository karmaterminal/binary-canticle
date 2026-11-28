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
import socket
import unittest
from unittest import mock

from canticle import runner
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
        health detail. The tap's printed output carries none either."""
        orig = asyncio.StreamReader.feed_data
        seen = []

        def tee(reader, data):
            seen.append(bytes(data))
            return orig(reader, data)

        async def scenario(d, port):
            st = self.station()
            self.payload(d, st)
            with mock.patch.object(asyncio.StreamReader, "feed_data", tee):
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
        received = b"".join(seen)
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
        orig = asyncio.StreamReader.feed_data
        seen = []

        def tee(reader, data):
            seen.append(bytes(data))
            return orig(reader, data)

        async def scenario(d, port):
            self.payload(d, self.station())
            accepted = d.counts["accepted"]
            self.assertFalse(os.path.exists(metadata_path(d)))
            with mock.patch.object(asyncio.StreamReader, "feed_data", tee):
                with self.assertRaises(TapError) as cm:
                    await tap(d.cfg.socket_path, TapView(), io.StringIO(), as_json=True, metadata=True, timeout_s=2)
                await asyncio.sleep(0.3)    # let the daemon's loop accept anything that did connect, before counting
            return cm.exception, d.counts["accepted"] - accepted

        (err, connects), _ = self.run_with(scenario, metadata_socket_path=None)   # a daemon that never serves it
        self.assertEqual((err.reason, err.code), ("no_metadata_socket", 1))
        self.assertIn("never falls back", err.detail)
        self.assertEqual(connects, 0, "no connection to the full socket")
        self.assertEqual(b"".join(seen), b"")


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
