import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import type { Binding } from "../src/binding.ts";
import { ConfigError, parseConfig } from "../src/config.ts";
import type { Obj } from "../src/records.ts";
import { iso } from "../src/render.ts";
import { Clock, FakeDaemon, KEY_CAEL, SESSION, OTHER_SESSION, configFor, makeBinding, removeDir, tempDir, waitFor } from "./helpers.ts";

let dir: string;
let clock: Clock;
let daemon: FakeDaemon;
let binding: Binding | undefined;
beforeEach(() => { dir = tempDir(); clock = new Clock(); daemon = new FakeDaemon(dir); binding = undefined; });
afterEach(async () => { await binding?.stop(); await daemon.stop(); removeDir(dir); });

test("exact-key subscriptions are bounded, unique, and untuned by default", () => {
  const base = { binding: "rune", daemon: { socket: "/tmp/canticle.sock" } };
  assert.deepEqual(parseConfig(base).listen.subscriptions, []);
  assert.throws(() => parseConfig({ ...base, subscriptions: [{ id: "legacy" }] }), /top-level subscriptions/);
  assert.throws(() => parseConfig({ ...base, listen: { subscriptions: [{ sessionKey: SESSION.sessionKey, tune: ["*:*"], surprise: true }] } }), /unknown key surprise/);
  for (const payloadSessions of [
    ["*"],
    ["agent:main:*"],
    ["Agent:main:reader"],
    ["agent:main:main"],
    ["agent:ronan:main"],
  ]) assert.throws(() => parseConfig({ ...base, listen: { payloadSessions } }), /canonical|exact|shared|session key/i);
  for (const sessionKey of ["agent:ronan:home", "agent:rune:home", "agent:rune:main"]) {
    assert.throws(() => parseConfig({ ...base, listen: { payloadSessions: [sessionKey] } }, "home"), /non-shared/);
    assert.throws(() => parseConfig({ ...base, listen: { subscriptions: [{ sessionKey, tune: ["*:*" ] }] } }, "home"), /non-shared/);
    assert.throws(() => parseConfig({ ...base, delivery: { subscriptions: [{ id: "fleet", targets: [{ sessionKey }] }] } }, "home"), /non-shared/);
  }
  assert.throws(() => parseConfig({ ...base, listen: { payloadSessions: ["agent:rune:home:x"] } }, "home:x"), /non-shared/);
  for (const subscriptions of [
    [{ sessionKey: "agent:*", tune: ["*:*"] }],
    [{ sessionKey: "A", tune: ["*:*"] }, { sessionKey: "a", tune: ["*:*"] }],
    [{ sessionKey: "a", tune: [] }],
    [{ sessionKey: "a", tune: Array(17).fill("*:*") }],
    Array.from({ length: 65 }, (_, i) => ({ sessionKey: `s${i}`, tune: ["*:*"] })),
  ]) assert.throws(() => parseConfig({ ...base, listen: { subscriptions } }), ConfigError);
});

test("anonymous callers cannot mute and status redacts mute metadata", async () => {
  await daemon.start();
  const cfg = configFor("rune", dir, daemon, { listen: { tune: ["*:*"], payloadSessions: [SESSION.sessionKey], subscriptions: [{ sessionKey: SESSION.sessionKey, tune: ["*:*"] }] } });
  binding = makeBinding(cfg, clock);
  await binding.start();
  const anonymous = { sessionKey: "(no session)", sessionId: null, subagent: false, anonymous: true };
  const refused = await binding.mute(anonymous, { station: "cael", stream: "chatter" });
  assert.equal(refused.details.refused, "not_authorized");
  assert.deepEqual((binding.status(anonymous).details.mutes as unknown[]), []);
  assert.doesNotMatch(binding.status(anonymous).text, /mute:rune/);
  assert.match(binding.status(anonymous).text, /mutes: hidden/);

  const allowed = await binding.mute(SESSION, { station: "cael", stream: "chatter", ttlSeconds: 60 });
  assert.equal(allowed.details.ok, true);
  assert.equal((binding.status(SESSION).details.mutes as unknown[]).length, 1);
  assert.doesNotMatch(binding.status(anonymous).text, /mute:rune/);
});

test("new, journal, on_air and status only show a session's subscribed items", async () => {
  await daemon.start();
  daemon.surface({ station: "cael", key_id: KEY_CAEL, stream: "chatter", seq: 1, issued_at: clock.t, text: "visible-secret" });
  daemon.surface({ station: "cael", key_id: KEY_CAEL, stream: "alerts", seq: 2, issued_at: clock.t, text: "hidden-secret" });
  const cfg = configFor("rune", dir, daemon, { listen: { tune: ["*:*"], payloadSessions: [SESSION.sessionKey], subscriptions: [{ sessionKey: SESSION.sessionKey, tune: ["cael:chatter"] }] } });
  binding = makeBinding(cfg, clock);
  await binding.start();
  await waitFor(() => binding!.receiver.items.size === 2, "both items ingested globally");
  for (const what of ["new", "journal", "on_air"]) {
    const r = binding.listen(SESSION, { what, view: "items", station: "cael", includeSelf: true });
    assert.match(r.text, /visible-secret/);
    if (what === "on_air") {
      const entries = r.details.entries as { station: string; stream: string }[];
      assert.deepEqual(entries.map((e) => `${e.station}:${e.stream}`), ["cael:chatter"]);
    }
    if (what !== "on_air") assert.equal(r.details.filtered, 0);
    assert.doesNotMatch(JSON.stringify(r), /hidden-secret|alerts/);
    const other = binding.listen(OTHER_SESSION, { what, view: "digest", includeSelf: true });
    assert.doesNotMatch(JSON.stringify(other), /visible-secret|hidden-secret|chatter|alerts/);
  }
  const cursor = binding.listen(SESSION, { what: "journal" }).details.from;
  const replay = binding.listen(OTHER_SESSION, { what: "journal", since: cursor, stream: "alerts", includeSelf: true });
  assert.doesNotMatch(JSON.stringify(replay), /hidden-secret|alerts/);
  assert.equal((binding.status(SESSION).details.on_air as { current: number }).current, 1);
  const status = binding.status(OTHER_SESSION);
  assert.equal((status.details.on_air as { current: number }).current, 0);
  assert.equal((status.details.journal as { new_for_this_session: number }).new_for_this_session, 0);
  assert.doesNotMatch(JSON.stringify(status), /visible-secret|hidden-secret|chatter|alerts/);
});

test("a read ceiling narrowed across a restart hides an item the session could read before, and leaves another session's read and the journal as they were (#120)", async () => {
  // 🩸's negative control on #120 (issuecomment-7211385050), on the real class. S and C are both tuned to
  // cael:chatter, ringbuffer only. One item lands with a 300 s TTL. 60 s later the binding restarts on the same state
  // dir with S narrowed to cael:alerts, as a live config change reloads the plugin (index.ts `reload`). Every read
  // re-checks the caller's ceiling (Binding.subscribed), so S reads nothing of the item, with or without the cursor
  // it held before, and C still reads it with its original times. Only S's read ceiling changes: the ringbuffer_only
  // delivery entry is the same in both configs, and it grants no read.
  await daemon.start();
  const S = SESSION;
  const C = OTHER_SESSION;
  const TTL_MS = 300_000;
  const cfg = (tuneS: string) =>
    configFor("rune", dir, daemon, {
      listen: {
        tune: ["*:*"],
        payloadSessions: [S.sessionKey, C.sessionKey],
        subscriptions: [{ sessionKey: S.sessionKey, tune: [tuneS] }, { sessionKey: C.sessionKey, tune: ["cael:chatter"] }],
      },
      delivery: { subscriptions: [{ id: "quiet", targets: [{ sessionKey: S.sessionKey }, { sessionKey: C.sessionKey }], stations: ["cael"], streams: ["chatter"], delivery: "ringbuffer_only" }] },
    });
  const up = async (tuneS: string): Promise<Binding> => {
    const b = makeBinding(cfg(tuneS), clock);
    await b.start();
    await waitFor(() => b.receiver.current(), "the binding to join");
    return b;
  };
  type Heard = { kind: string; idem?: string };
  const heardOf = (r: { details: Obj }, idem: string) => ((r.details.entries ?? []) as Heard[]).filter((e) => e.kind === "heard" && e.idem === idem);
  const entryOf = (r: { details: Obj }, idem: string) => heardOf(r, idem)[0];

  binding = await up("cael:chatter");
  const issued = clock.t;
  const frame = daemon.surface({ station: "cael", key_id: KEY_CAEL, stream: "chatter", seq: 1, issued_at: issued, ttl_ms: TTL_MS, text: "quiet-approach" });
  const idem = frame.idem as string;
  await waitFor(() => binding!.receiver.items.size === 1, "the item ingested");
  const times = new RegExp(`issued=${iso(issued)} heard=\\S+ delivered=\\S+ expires=${iso(issued + TTL_MS)}`);

  // Before the restart both sessions read the item. S reads no `new`, so it has no checkpoint past the item.
  const sJournal = binding.listen(S, { what: "journal" });
  assert.equal(heardOf(sJournal, idem).length, 1);
  const sCursor = sJournal.details.from as string;
  assert.match(binding.listen(S, { what: "on_air", view: "items" }).text, /quiet-approach/);
  const sStatus = binding.status(S).details;
  assert.equal((sStatus.on_air as { current: number }).current, 1);
  assert.equal((sStatus.journal as { new_for_this_session: number }).new_for_this_session, 1);
  const cBefore = entryOf(binding.listen(C, { what: "journal" }), idem);
  assert.ok(cBefore !== undefined);
  assert.equal((cBefore as Obj).air, "on_air");
  assert.match(binding.listen(C, { what: "journal", view: "items" }).text, times);

  // 60 s later, the restart with S narrowed. The item is still on air, 240 s before its expiry.
  await binding.stop();
  clock.advance(60_000);
  binding = await up("cael:alerts");
  const b = binding;

  // S: nothing of the item, by any read. Every read is answered (not refused), so the absence is the ceiling's.
  const hidden = (r: { text: string; details: Obj }, what: string) => {
    assert.equal(r.details.ok, true, `${what} is answered`);
    assert.equal(heardOf(r, idem).length, 0, `${what} lists no entry for the item`);
    assert.doesNotMatch(JSON.stringify(r), new RegExp(`quiet-approach|chatter|${idem}`), `${what} names nothing of the item`);
  };
  for (const view of ["digest", "items"]) {
    hidden(b.listen(S, { what: "new", view }), `new (${view}) without a cursor`);
    hidden(b.listen(S, { what: "new", view, since: sCursor }), `new (${view}) from the pre-restart cursor`);
    hidden(b.listen(S, { what: "journal", view }), `journal (${view}) without a cursor`);
    hidden(b.listen(S, { what: "journal", view, since: sCursor }), `journal (${view}) from the pre-restart cursor`);
    const air = b.listen(S, { what: "on_air", view });
    hidden(air, `on_air (${view})`);
    assert.equal(air.details.current, 0);
    assert.equal(air.details.carried, 0);
    // on_air takes no cursor: one is refused, and the refusal names nothing of the item either.
    const withCursor = b.listen(S, { what: "on_air", view, since: sCursor });
    assert.equal(withCursor.details.refused, "bad_param");
    assert.doesNotMatch(JSON.stringify(withCursor), new RegExp(`quiet-approach|chatter|${idem}`));
  }
  const status = b.status(S);
  assert.equal(status.details.ok, true);
  assert.equal((status.details.on_air as { current: number; carried: number }).current, 0);
  assert.equal((status.details.on_air as { current: number; carried: number }).carried, 0);
  assert.equal((status.details.journal as { new_for_this_session: number }).new_for_this_session, 0);
  assert.doesNotMatch(JSON.stringify(status), new RegExp(`quiet-approach|chatter|${idem}`));
  assert.deepEqual(status.details.delivery, { mode: "explicit", pushes: 0 });

  // C: still reads it, by every read, with the original issued and expiry times, and from S's old cursor too
  // (the cursor is live after the restart; only S's ceiling hides the item from S).
  assert.equal(heardOf(b.listen(C, { what: "new" }), idem).length, 1);
  assert.equal(heardOf(b.listen(C, { what: "journal", since: sCursor }), idem).length, 1);
  assert.match(b.listen(C, { what: "journal", view: "items" }).text, times);
  assert.match(b.listen(C, { what: "on_air", view: "items" }).text, times);
  const cStatus = b.status(C).details;
  assert.equal((cStatus.on_air as { current: number }).current, 1);
  // The journal entry and its mark are as they were: one entry, same seq, disposition, source, times and air mark.
  const cJournal = b.listen(C, { what: "journal" });
  assert.equal(heardOf(cJournal, idem).length, 1);
  assert.deepEqual(entryOf(cJournal, idem), cBefore);
  assert.equal((cBefore as Obj).heard_at, issued + 1);
  assert.equal((cBefore as Obj).expires_at, issued + TTL_MS);
});
