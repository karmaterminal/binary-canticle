"""#175: what a receiver keeps across a restart, so a captured old stream can't come back as fresh,
and why a rise in δ̂ can't re-admit an item it already heard."""
import random
import tempfile
import unittest
from pathlib import Path

from canticle import wire
from canticle import listener
from canticle.ids import stream_id
from canticle.listener import Listener
from canticle.station import Station, StreamConfig

from test_listener import SK, T0, setup

HOUR = 3_600_000


def kind(lst, frame, now):
    return wire.parse(frame, lst.manifest.resolve, now, 0).kind


class RestartReplayTest(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.path = Path(d.name) / "listener.json"
        self.st, eph = setup()
        self.manifest = eph.manifest

    def listener(self):
        return Listener(self.manifest, state_path=self.path)

    def heard_then_quiet(self, lst, frames, start):
        """Hear ``frames`` at ``start``, then two quiet minutes, then stop (the state is saved)."""
        events = [e.kind for f in frames for e in lst.hear(f, start)]
        for t in range(start, start + 120_000, 1_000):
            lst.tick(t)
        lst._save_if_dirty(force=True)
        return events

    def test_a_captured_beacon_and_item_do_not_land_fresh_after_a_restart(self):
        self.st.sing(T0, "chatter", text="an hour old", ttl_s=60)
        captured = self.st.poll(T0)
        lst = self.listener()
        self.assertIn("item", self.heard_then_quiet(lst, captured, T0))
        before = lst.stations[SK_ID()].offset_ms
        fresh = self.listener()                                      # restart
        evs = [e for f in captured for e in fresh.hear(f, T0 + HOUR)]
        self.assertNotIn("item", [e.kind for e in evs])
        self.assertEqual(fresh.stations[SK_ID()].offset_ms, before)  # the replay did not move δ̂

    def test_a_restart_keeps_the_beacon_mark(self):
        captured = self.st.poll(T0)
        self.assertEqual([kind(self.listener(), f, T0) for f in captured], [wire.KIND_BEACON])
        lst = self.listener()
        self.heard_then_quiet(lst, captured, T0)
        fresh = self.listener()
        self.assertEqual(fresh.stations[SK_ID()].bseq, lst.stations[SK_ID()].bseq)
        fresh.hear(captured[0], T0 + HOUR)
        self.assertEqual(fresh.last_dedup, "duplicate")              # the same beacon again, not a new one
        self.assertIsNone(fresh.stations[SK_ID()].last_beacon)       # and it does not make the station present

    def test_a_beacon_of_an_epoch_it_missed_cannot_raise_the_offset(self):
        lst = self.listener()
        self.heard_then_quiet(lst, self.st.poll(T0), T0)
        floor = lst.stations[SK_ID()].offset_ms
        # The station restarts while the receiver is down; what it sang then is captured, not heard.
        later = Station(SK, [StreamConfig("chatter"), StreamConfig("root", cls="root")], epoch=2,
                        rng=random.Random(2), now_ms=T0 + 200_000)
        later.sing(T0 + 200_000, "chatter", text="from an epoch it missed", ttl_s=60)
        captured = later.poll(T0 + 200_000)
        fresh = self.listener()
        evs = [e for f in captured for e in fresh.hear(f, T0 + HOUR)]
        self.assertNotIn("item", [e.kind for e in evs])
        self.assertEqual(fresh.stations[SK_ID()].offset_ms, floor)

    def test_honest_beacons_after_a_restart_still_count(self):
        lst = self.listener()
        self.heard_then_quiet(lst, self.st.poll(T0), T0)
        fresh = self.listener()
        t = T0 + 130_000
        self.st.sing(t, "chatter", text="after the restart", ttl_s=60)
        evs = [e.kind for f in self.st.poll(t) for e in fresh.hear(f, t)]
        self.assertIn("item", evs)
        self.assertIsNotNone(fresh.stations[SK_ID()].last_beacon)


    def test_residual_a_full_run_of_a_missed_epoch_rolls_the_floor_out(self):
        """🪨 on #175: what this does not close. δ̂ is the minimum of the last 16 samples, so 16 captured beacons
        of an epoch the receiver never heard push the honest floor out, and with no skew bound an old item
        then lands. The same as a first join; `max_skew_ms` is the bound for that. If this ever fails, the
        residual is closed: say so on #175."""
        lst = self.listener()
        self.heard_then_quiet(lst, self.st.poll(T0), T0)
        later = Station(SK, [StreamConfig("chatter"), StreamConfig("root", cls="root")], epoch=2,
                        rng=random.Random(2), now_ms=T0 + 200_000)
        start = T0 + 200_000
        later.sing(start + 20_000, "chatter", text="after a full run", ttl_s=60)
        captured = []
        for t in range(start, start + 20_001, 100):
            captured += later.poll(t)
        beacons = [f for f in captured if kind(lst, f, t) == wire.KIND_BEACON]
        self.assertGreaterEqual(len(beacons), 17)
        fresh = self.listener()
        evs = [e for f in captured for e in fresh.hear(f, T0 + HOUR)]
        self.assertIn("item", [e.kind for e in evs])
        self.assertGreater(fresh.stations[SK_ID()].offset_ms, HOUR - 300_000)

    def test_a_crash_loses_at_most_the_last_beacons_of_the_mark(self):
        lst = self.listener()
        beacons = []
        for t in range(T0, T0 + 30_000, 100):
            for f in self.st.poll(t):
                if kind(lst, f, t) == wire.KIND_BEACON:
                    beacons.append((t, f))
                lst.hear(f, t)
            lst.tick(t)
        # no clean save: a crash
        fresh = self.listener()
        old = [f for t, f in beacons if t <= T0 + 30_000 - listener.MARK_SAVE_MS - 1_000]
        self.assertTrue(old)
        for f in old:
            fresh.hear(f, T0 + HOUR)
            self.assertEqual(fresh.last_dedup, "duplicate")

    def test_a_lowered_offset_is_saved_before_the_next_datagram(self):
        """A station an hour behind, then corrected: the lower δ̂ is saved on the beacon that lowers it, so a
        crash before the next mark save can't bring the receiver back at +1 h, where an item an hour old
        would land as fresh (the #175 replay again)."""
        behind = Station(SK, [StreamConfig("chatter"), StreamConfig("root", cls="root")], epoch=1,
                         rng=random.Random(1), now_ms=T0 - HOUR)
        lst = self.listener()
        for f in behind.poll(T0 - HOUR):
            if kind(lst, f, T0) == wire.KIND_BEACON:
                lst.hear(f, T0)                                  # sample +1 h
        self.assertEqual(lst.stations[SK_ID()].offset_ms, HOUR)
        t = T0 + 2_000
        behind.sing(t, "chatter", text="sung after the correction, never heard", ttl_s=60)
        frames = behind.poll(t)
        beacons = [f for f in frames if kind(lst, f, t) == wire.KIND_BEACON]
        items = [f for f in frames if kind(lst, f, t) == wire.KIND_ITEM]
        self.assertTrue(beacons and items)
        lst.hear(beacons[-1], t)                                 # the clock is corrected: δ̂ drops to 0
        self.assertEqual(lst.stations[SK_ID()].offset_ms, 0)
        fresh = self.listener()                                  # a crash: no tick, no forced save
        self.assertEqual(fresh.stations[SK_ID()].offset_ms, 0)
        self.assertNotIn("item", [e.kind for f in items for e in fresh.hear(f, t + HOUR)])

    def test_a_resurfaced_item_keeps_its_local_expiry_not_the_cap(self):
        """An item first heard late in its life has its dedup entry kept to the cap (first hearing + its
        life), past its local expiry. Resurfaced after a restart, it must still expire at its local expiry,
        worked out with the kept δ̂, not at the cap."""
        self.st.sing(T0, "chatter", text="heard late", ttl_s=60)
        self.st.poll(T0)                                         # its first loop is not heard
        lst = self.listener()
        frames = self.st.poll(T0 + 50_000)
        items = [f for f in frames if kind(lst, f, T0 + 50_000) == wire.KIND_ITEM]
        self.assertTrue(items)
        for f in frames:
            lst.hear(f, T0 + 50_000)
        ident = [i for i in lst.current if i[3] == 1][0]
        self.assertEqual(lst.current[ident].local_expiry, T0 + 60_000)
        self.assertGreater(lst.dedup[ident][1], T0 + 100_000)   # the entry is kept to the cap
        lst._save_if_dirty(force=True)
        fresh = self.listener()
        fresh.hear(items[0], T0 + 52_000)                        # a loop copy: the same bytes
        self.assertEqual(fresh.last_dedup, "resurfaced")
        self.assertEqual(fresh.current[ident].local_expiry, T0 + 60_000)
        self.assertIn("expired", [e.kind for e in fresh.tick(T0 + 61_000)])

    def worst_crash(self, period_ms, run_ms=40_000, poll_ms=50, tick_ms=250):
        """Run a station at ``period_ms`` into a listener that saves, polling every ``poll_ms`` and ticking every
        ``tick_ms`` (the daemon's TICK_MS). Return the moment with the most beacons heard since the state file was
        last written, the file as it was then, those beacons, and the number of writes and beacons in the run."""
        st = Station(SK, [StreamConfig("chatter"), StreamConfig("root", cls="root")], epoch=1,
                     rng=random.Random(1), now_ms=T0, beacon_period_ms=period_ms)
        self.path = self.path.with_name(f"run-{period_ms}-{run_ms}.json")   # each run starts with no state
        lst = self.listener()
        on_disk, window, worst = None, [], (-1, None, None, [])
        writes = beacons = 0
        def check(t):
            nonlocal on_disk, window, worst, writes
            now = self.path.read_bytes() if self.path.exists() else None
            if now != on_disk:
                writes += 1
                on_disk, window = now, []
            elif len(window) > len(worst[3]):
                worst = (len(window), t, on_disk, list(window))
        for t in range(T0, T0 + run_ms, tick_ms):
            for u in range(t, t + tick_ms, poll_ms):
                for f in st.poll(u):
                    lst.hear(f, u)
                    if kind(lst, f, u) == wire.KIND_BEACON and lst.last_dedup == "first":
                        window.append(f)
                        beacons += 1
                    check(u)
            lst.tick(t + tick_ms - 1)
            check(t + tick_ms - 1)
        return worst, writes, beacons

    def crash_and_replay(self, period_ms):
        """Crash at the worst moment of ``worst_crash``, restart from the file as it was, and play the beacons it
        lost plus an item sung at the crash and captured, all an hour later. Returns (lost beacons, kinds, δ̂)."""
        (n, t, state, lost), _, _ = self.worst_crash(period_ms)
        self.path.write_bytes(state)                              # the crash: what was on disk then
        fresh = self.listener()
        captured = wire.encode_item(SK, wire.Item(epoch=1, stream=stream_id("chatter"), seq=10_000, issued_at=t,
                                                  expires_at=t + 60_000, cls=1, ctype=1, scope=1, body=b"captured"))
        kinds = [e.kind for f in lost + [captured] for e in fresh.hear(f, t + HOUR)]
        return n, kinds, fresh.stations[SK_ID()].offset_ms

    def test_a_crash_at_a_short_beacon_period_cannot_roll_the_floor_out(self):
        """§8.3 allows a 500 ms period. With a mark saved only every MARK_SAVE_MS, a crash just before a save loses
        16 or more beacons, and played back an hour later they replace every kept δ̂ sample: a captured item then
        lands as fresh. Bounding the unsaved beacons by count as well (MARK_SAVE_BEACONS < 16) keeps an honest
        sample in the window."""
        n, kinds, offset = self.crash_and_replay(500)
        self.assertLess(n, listener.OFFSET_SAMPLES)
        self.assertNotIn("item", kinds)
        self.assertEqual(offset, 0)

    def test_a_crash_at_longer_beacon_periods_cannot_roll_the_floor_out(self):
        for period in (1_000, 625):
            with self.subTest(period=period):
                n, kinds, offset = self.crash_and_replay(period)
                self.assertNotIn("item", kinds)
                self.assertEqual(offset, 0)

    def test_marks_are_not_saved_on_every_beacon(self):
        """The count bound costs one save per MARK_SAVE_BEACONS advances of a key's mark, not one per beacon."""
        for period in (500, 1_000):
            with self.subTest(period=period):
                (n, _, _, _), writes, beacons = self.worst_crash(period, run_ms=60_000)
                k = getattr(listener, "MARK_SAVE_BEACONS", 16)
                self.assertLessEqual(n, k - 1)                     # never K unsaved beacons ...
                self.assertLessEqual(writes, beacons // k + 60_000 // listener.MARK_SAVE_MS + 2)   # ... nor a save each
                self.assertLess(writes, beacons / 2)

    def test_a_state_file_without_marks_still_loads_and_says_so(self):
        lst = self.listener()
        self.heard_then_quiet(lst, self.st.poll(T0), T0)
        import json
        state = json.loads(self.path.read_text())
        state["version"] = 3
        del state["beacons"]
        self.path.write_text(json.dumps(state))
        fresh = self.listener()
        self.assertTrue(fresh.loaded_without_marks)
        self.assertEqual(fresh.stations[SK_ID()].bseq, 0)


class SkewBoundTest(unittest.TestCase):
    """The opt-in bound (#175): what it refuses, and that a refusal leaves no trace."""

    def setUp(self):
        self.st, eph = setup()
        self.manifest = eph.manifest

    def test_off_by_default_so_a_clock_an_hour_wrong_still_delivers(self):
        lst = Listener(self.manifest, ephemeral=True)
        self.st.sing(T0, "chatter", text="from a slow clock", ttl_s=60)
        evs = [e.kind for f in self.st.poll(T0) for e in lst.hear(f, T0 + HOUR)]
        self.assertIn("item", evs)

    def test_a_first_join_refuses_a_stream_older_than_the_bound(self):
        lst = Listener(self.manifest, ephemeral=True, max_skew_ms=300_000)
        self.st.sing(T0, "chatter", text="an hour old", ttl_s=60)
        evs = [e for f in self.st.poll(T0) for e in lst.hear(f, T0 + HOUR)]
        self.assertNotIn("item", [e.kind for e in evs])
        self.assertIn("clock-skew", [e.data.get("reason") for e in evs if e.kind == "evidence"])
        st = lst.stations.get(SK_ID())                       # nothing was kept about the station at all
        self.assertTrue(st is None or (st.epoch_hwm, st.bseq, list(st.offsets), st.last_beacon) == (0, 0, [], None))

    def test_inside_the_bound_a_skewed_clock_still_delivers(self):
        lst = Listener(self.manifest, ephemeral=True, max_skew_ms=300_000)
        self.st.sing(T0, "chatter", text="two minutes slow", ttl_s=60)
        evs = [e.kind for f in self.st.poll(T0) for e in lst.hear(f, T0 + 120_000)]
        self.assertIn("item", evs)
        self.assertEqual(lst.stations[SK_ID()].offset_ms, 120_000)

    def test_a_negative_bound_is_refused(self):
        with self.assertRaises(ValueError):
            Listener(self.manifest, ephemeral=True, max_skew_ms=-1)


class ReceptorBatchTest(unittest.TestCase):
    """The count bound holds on the receptor's group-commit path (records.py hear_all) too: a batch carrying more
    than MARK_SAVE_BEACONS beacons of one key saves the mark inside the batch, not only at its end."""

    def test_a_batch_of_beacons_saves_the_mark_every_k(self):
        from unittest import mock
        from canticle.records import Emitter, Receptor
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        _, eph = setup()
        lst = Listener(eph.manifest, state_path=Path(d.name) / "listener.json", receptor_mode=True)
        r = Receptor(lst, Emitter(), bind="127.0.0.1:9", now_ms=T0)
        r.start(T0)
        saved = []
        real = listener.atomic_write_json
        def spy(path, state):
            saved.extend(m[1] for m in state.get("beacons", {}).values())
            return real(path, state)
        batch = [(wire.encode_beacon(SK, wire.Beacon(epoch=1, bseq=n, wallclock=T0 + n, next_beacon_ms=500,
                                                     profile="canticle-regulation/1", streams=(), b_station=16_000)),
                  T0 + n) for n in range(1, 21)]
        with mock.patch.object(listener, "atomic_write_json", spy):
            r.hear_all(batch, T0 + 20)
        k = listener.MARK_SAVE_BEACONS
        marks = saved + [lst.stations[SK_ID()].bseq]            # what was saved, then where the mark is now
        self.assertEqual(marks[-1], 20)
        self.assertLessEqual(max(b - a for a, b in zip([0] + marks, marks)), k)   # never K past the saved mark
        self.assertLess(marks[-1] - saved[-1], k)               # the rest waits for MARK_SAVE_MS, under K
        self.assertLess(len(saved), 20 // 2)                    # and not a save per beacon


class OffsetRiseTest(unittest.TestCase):
    """🌿's case on #175: a station clock 20 s behind, its item heard before any beacon."""

    def test_a_rise_in_the_offset_does_not_readmit_an_item_it_heard(self):
        behind = 20_000
        st, lst = setup()
        st.sing(T0, "chatter", text="once", ttl_s=60)
        frames = st.poll(T0)
        beacons = [f for f in frames if kind(lst, f, T0 + behind) == wire.KIND_BEACON]
        items = [f for f in frames if kind(lst, f, T0 + behind) == wire.KIND_ITEM]
        self.assertEqual((len(beacons), len(items)), (1, 1))
        first = [e.kind for e in lst.hear(items[0], T0 + behind)]   # δ̂ is 0: it expires 20 s early here
        self.assertEqual(first, ["item"])
        lst.hear(beacons[0], T0 + behind + 1_000)                   # δ̂ rises to 20 s
        self.assertGreaterEqual(lst.stations[SK_ID()].offset_ms, behind)
        evs = []
        for t in range(T0 + behind + 1_000, T0 + behind + 55_000, 1_000):
            evs.extend(lst.tick(t))
        self.assertIn("expired", [e.kind for e in evs])
        again = [e.kind for e in lst.hear(items[0], T0 + behind + 50_000)]   # its ordinary loop, still in its life
        self.assertNotIn("item", again)


def SK_ID():
    return wire.key_id(wire.public_key_bytes(SK))


if __name__ == "__main__":
    unittest.main()
