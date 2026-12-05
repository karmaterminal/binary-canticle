// bc#161 Option A, slice S2: the continuing-reader mode of canticle_listen. A session enters it only with a
// host-prepared capability (canticle.continuing-reader/1, minted by the host in S4; a fake here). Without one, every
// caller keeps the #145/#154 behaviour exactly: payload refused, digests only for subscribed sessions. With one,
// payload is released only for items that are confirmed on air, unexpired at release and not withdrawn; every item is
// claimed in the S1 exposure ledger first, and the claim is checked releasable immediately before the return.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Binding } from "../src/binding.ts";
import { ConfigError, parseConfig } from "../src/config.ts";
import { sha256 } from "../src/exposure.ts";
import type { ExposureLedger, ExposureRow } from "../src/exposure-ledger.ts";
import type { Obj } from "../src/records.ts";
import { WriteOutcomeUnknown, writeJsonAtomic } from "../src/store.ts";
import { PUBLISH_TOOLS, type Tool, type ToolResult, createTool } from "../src/tools.ts";
import { ceilingSha256 } from "../src/continuing-reader.ts";
import { Clock, FakeDaemon, KEY_CAEL, makeBinding, removeDir, tempDir, waitFor } from "./helpers.ts";

const DISCORD = "agent:rune:discord:channel:room";
const READER = "agent:rune:reader";
const V = "canticle.continuing-reader/1";
const T0 = 1_790_000_000_000;
const HERE = join(import.meta.dirname, "..");

type Hooks = { revalidate?: (n: number) => void | Promise<void>; assertCurrent?: () => void };
type Fake = { cap: Obj; calls: string[] };

function deepFreeze<T>(v: T): T {
  if (typeof v === "object" && v !== null) {
    for (const x of Object.values(v)) deepFreeze(x);
    Object.freeze(v);
  }
  return v;
}

/** The ceiling's sha256 as the contract defines it: over the JSON of the station:stream list, in its order. */
const ceilingSha = (tune: string[]): string => sha256(JSON.stringify(tune));

function descriptor(over: Obj = {}): Obj {
  const tune = (over.tune as string[] | undefined) ?? ["*:*"];
  const { tune: _t, ...rest } = over;
  return {
    version: V,
    capId: "cap-1",
    pluginId: "canticle",
    pluginGeneration: "gen-1",
    agentId: "rune",
    sessionKey: DISCORD,
    sessionId: "s-1",
    lifecycleRevision: "r-1",
    runId: "run-wake-1",
    election: { chainId: "chain-1", hop: 1, electedAt: T0 - 1_000, originRunId: "run-0" },
    bindingRevision: "bind-1",
    scope: { tool: "canticle_listen", view: "items" },
    ceiling: { tune, sha256: ceilingSha(tune) },
    expiresAt: T0 + 3_600_000,
    ...rest,
  };
}

function fake(over: Obj = {}, hooks: Hooks = {}): Fake {
  const calls: string[] = [];
  let n = 0;
  const cap = {
    descriptor: deepFreeze(descriptor(over)),
    async revalidate(): Promise<void> {
      n += 1;
      calls.push("revalidate");
      await hooks.revalidate?.(n);
    },
    assertCurrent(): void {
      calls.push("assertCurrent");
      hooks.assertCurrent?.();
    },
  };
  return { cap: Object.freeze(cap), calls };
}

type Env = {
  dir: string;
  daemon: FakeDaemon;
  clock: Clock;
  binding: Binding;
  ledger: () => ExposureLedger;
  writes: { n: number; fail: ((n: number) => Error | null) | null; onWrite: ((n: number) => void) | null };
  close: () => Promise<void>;
};

async function setup(o: { continuing?: boolean; listen?: Obj; extra?: Obj; clock?: Clock } = {}): Promise<Env> {
  const dir = tempDir();
  const daemon = new FakeDaemon(dir);
  await daemon.start();
  const clock = o.clock ?? new Clock(T0);
  const listen = o.listen ?? {
    payloadSessions: [READER],
    subscriptions: [{ sessionKey: DISCORD, tune: ["*:*"] }, { sessionKey: READER, tune: ["*:*"] }],
    ...(o.continuing === false ? {} : { continuingReader: { sessionKey: DISCORD } }),
  };
  let cfg;
  try {
    cfg = parseConfig({ binding: "rune", daemon: { socket: daemon.path }, stateDir: join(dir, "state"), listen, ...o.extra });
  } catch (e) {
    await daemon.stop();
    removeDir(dir);
    throw e;
  }
  const writes: Env["writes"] = { n: 0, fail: null, onWrite: null };
  const write = (path: string, value: unknown): void => {
    writes.n += 1;
    const failure = writes.fail?.(writes.n) ?? null;
    if (failure !== null) throw failure;
    writeJsonAtomic(path, value);
    writes.onWrite?.(writes.n);
  };
  // #1509: a Discord key is not a host-local route; the local reader is.
  const binding = makeBinding(cfg, clock, {
    routeProof: async (sessionKey: string) => ({ sessionKey, exists: true, onHost: sessionKey !== DISCORD }),
    exposure: { write },
  });
  try {
    await binding.start();
    await waitFor(() => daemon.accepted === 1 && binding.receiver.current(), "the daemon connection");
  } catch (e) {
    await binding.stop();
    await daemon.stop();
    removeDir(dir);
    throw e;
  }
  return {
    dir, daemon, clock, binding, writes,
    ledger: () => (binding as unknown as { exposure: ExposureLedger }).exposure,
    async close() {
      await binding.stop();
      await daemon.stop();
      removeDir(dir);
    },
  };
}

function surface(env: Env, seq: number, text: string, ttl = 60_000): string {
  const f = env.daemon.surface({ station: "cael", key_id: KEY_CAEL, stream: "chatter", seq, issued_at: env.clock.t, text, ttl_ms: ttl });
  return f.idem as string;
}

async function heard(env: Env, idem: string): Promise<void> {
  await waitFor(() => env.binding.receiver.items.has(idem), `item ${idem}`);
}

const ctxOf = (cap?: unknown, over: Obj = {}): Obj => ({
  sessionKey: DISCORD, sessionId: "s-1", lifecycleRevision: "r-1", agentId: "rune",
  ...(cap === undefined ? {} : { continuingReader: cap }), ...over,
});

function tool(env: Env, name: "canticle_listen" | "canticle_status" | "canticle_mute", ctx: Obj): Tool {
  const t = createTool(name, ctx, () => ({ binding: env.binding, failure: null, publish: false }));
  assert.ok(t);
  return t;
}

const listen = (env: Env, ctx: Obj, params: Obj = {}, call = "call-1"): Promise<ToolResult> =>
  tool(env, "canticle_listen", ctx).execute(call, params);

function noPayload(r: unknown, ...texts: string[]): void {
  const all = JSON.stringify(r);
  for (const t of texts) assert.equal(all.includes(t), false, `payload ${t} appeared in a result that releases nothing`);
}

function refusedAs(r: ToolResult, reason: string): void {
  assert.equal(r.details.ok, false, JSON.stringify(r.details));
  assert.equal(r.details.canticle.refused, reason, JSON.stringify(r.details));
  assert.match(r.content[0]?.text ?? "", new RegExp(`^\\[canticle:refused\\] canticle_listen: ${reason}: `));
}

const counts = (r: ToolResult): Obj => r.details.canticle.counts as Obj;
const rows = (env: Env): ExposureRow[] =>
  env.ledger().rowsFor({ sessionKey: DISCORD, sessionId: "s-1", lifecycleRevision: "r-1" });

// ------------------------------------------------------------------ the fossil

test("fossil: Discord continuing session without capability → payload_not_allowed (green today, green forever)", async () => {
  const env = await setup({ continuing: false });
  try {
    const idem = surface(env, 1, "FOSSIL-PAYLOAD");
    await heard(env, idem);
    for (const params of [{ view: "items" }, { what: "journal", view: "items" }, { what: "on_air", view: "items" }]) {
      const r = await listen(env, ctxOf(), params);
      refusedAs(r, "payload_not_allowed");
      noPayload(r, "FOSSIL-PAYLOAD");
    }
    const digest = await listen(env, ctxOf(), { what: "journal" });
    assert.equal(digest.details.ok, true);
    assert.match(digest.content[0]?.text ?? "", /\[canticle:heard\] cael:chatter/);
    noPayload(digest, "FOSSIL-PAYLOAD");
    assert.match(digest.content[0]?.text ?? "", /heard text is not shown to this session/);
  } finally { await env.close(); }
});

test("fossil: configuring continuingReader changes nothing for any caller without the capability", async () => {
  // The same calls against a binding with and without listen.continuingReader return the same bytes (journal and
  // wrapper ids are random per binding, so they are normalized).
  const outputs: string[] = [];
  for (const continuing of [false, true]) {
    const env = await setup({ continuing, clock: new Clock(T0) });
    try {
      const idem = surface(env, 1, "PARITY-PAYLOAD");
      await heard(env, idem);
      const seen: unknown[] = [];
      for (const [ctx, params] of [
        [ctxOf(), { view: "items" }],
        [ctxOf(), { what: "journal" }],
        [ctxOf(), { what: "on_air" }],
        [ctxOf(), {}],
        [ctxOf(undefined, { sessionKey: READER }), { what: "journal", view: "items" }],
        [ctxOf(undefined, { sessionKey: "agent:rune:outsider" }), { what: "journal", view: "items" }],
        [{ agentId: "rune" }, { what: "journal" }],
      ] as [Obj, Obj][]) seen.push(await listen(env, ctx, params));
      seen.push(await tool(env, "canticle_status", ctxOf()).execute("st", {}));
      outputs.push(JSON.stringify(seen).replace(/j:rune:[0-9a-f]{16}:/g, "j:rune:J:").replace(/id=\\"[0-9a-f]{12}\\"/g, "id=W"));
    } finally { await env.close(); }
  }
  assert.equal(outputs[1], outputs[0]);
  assert.match(outputs[0] ?? "", /PARITY-PAYLOAD/, "positive control: the listed reader still reads payload");
});

// ------------------------------------------------------------------ the mode

test("payload only for on_air: carried, expired and withdrawn are metadata with honest counts", async () => {
  const env = await setup();
  try {
    const carried = surface(env, 1, "CARRIED-PAYLOAD");
    await heard(env, carried);
    env.daemon.truncateTo = 0; // the rejoin snapshot omits it: heard before a gap, never confirmed again
    env.daemon.dropAll();
    await waitFor(() => env.daemon.accepted === 2 && env.binding.receiver.current(), "the rejoin");
    const expired = surface(env, 2, "EXPIRED-PAYLOAD", 1_000);
    const withdrawn = surface(env, 3, "WITHDRAWN-PAYLOAD");
    const live = surface(env, 4, "ONAIR-PAYLOAD");
    for (const i of [expired, withdrawn, live]) await heard(env, i);
    env.daemon.retract({ key_id: KEY_CAEL, stream: "chatter", seq: 3 });
    await waitFor(() => !env.binding.receiver.items.has(withdrawn), "the retract");
    env.clock.advance(2_000);
    const { cap, calls } = fake();
    const r = await listen(env, ctxOf(cap));
    assert.equal(r.details.ok, true, r.content[0]?.text);
    const text = r.content[0]?.text ?? "";
    assert.match(text, /ONAIR-PAYLOAD/);
    assert.match(text, /<<<EXTERNAL_UNTRUSTED_CONTENT id=/);
    noPayload(r, "CARRIED-PAYLOAD", "EXPIRED-PAYLOAD", "WITHDRAWN-PAYLOAD");
    assert.deepEqual(counts(r), {
      released: 1, expired_before_pull: 1, withdrawn: 1, carried: 1, gap: 0,
      expired_at_release: 0, withdrawn_at_release: 0, carried_at_release: 0, gap_at_release: 0,
    });
    assert.equal(r.details.canticle.untrusted, true);
    assert.deepEqual(calls, ["revalidate", "revalidate", "assertCurrent"]);
    // Claimed in the ledger before release: one row, for the released item only, bound to the capability and call.
    const claimed = rows(env);
    assert.equal(claimed.length, 1);
    const [row] = claimed as [ExposureRow];
    assert.equal(row.idem, live);
    assert.equal(row.status, "claimed");
    assert.equal(row.layer, "durable_queued");
    assert.deepEqual([row.cap_id, row.run_id, row.tool_call_id], ["cap-1", "run-wake-1", "call-1"]);
    assert.equal(row.result_sha256, sha256(text), "the claim covers the exact bytes returned");
    assert.equal(row.offered_at, null, "a tool return is not an offer: that is host settlement (S5)");
    // Reading payload taints the session, and the reader's checkpoint moved: the next pull is empty.
    const status = await tool(env, "canticle_status", ctxOf()).execute("st", {});
    assert.equal((status.details.canticle.session as Obj).tainted, true);
    const again = await listen(env, ctxOf(fake({ capId: "cap-2" }).cap), {}, "call-2");
    assert.equal(again.details.ok, true);
    assert.equal(counts(again).released, 0);
    noPayload(again, "ONAIR-PAYLOAD");
  } finally { await env.close(); }
});

test("revalidate ×2 + assertCurrent ×1, in order: consume, claim, release", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "ORDER-PAYLOAD"));
    const seen: string[] = [];
    const { cap, calls } = fake({}, {
      revalidate: (n) => { seen.push(`revalidate ${n}: ${rows(env).length} row(s)`); },
      assertCurrent: () => { seen.push(`assertCurrent: ${rows(env).length} row(s)`); },
    });
    const r = await listen(env, ctxOf(cap));
    assert.equal(r.details.ok, true);
    assert.deepEqual(calls, ["revalidate", "revalidate", "assertCurrent"]);
    assert.deepEqual(seen, ["revalidate 1: 0 row(s)", "revalidate 2: 1 row(s)", "assertCurrent: 1 row(s)"]);
  } finally { await env.close(); }
});

test("expiry during the awaited claim: withheld, counted expired_at_release, claim superseded, re-claimed once", async () => {
  const env = await setup();
  try {
    const short = surface(env, 1, "SHORT-PAYLOAD", 5_000);
    const long = surface(env, 2, "LONG-PAYLOAD");
    await heard(env, short);
    await heard(env, long);
    const { cap } = fake({}, { revalidate: (n) => { if (n === 2) env.clock.advance(6_000); } });
    const r = await listen(env, ctxOf(cap));
    assert.equal(r.details.ok, true, r.content[0]?.text);
    assert.match(r.content[0]?.text ?? "", /LONG-PAYLOAD/);
    noPayload(r, "SHORT-PAYLOAD");
    assert.equal(counts(r).expired_at_release, 1);
    assert.equal(counts(r).released, 1);
    const all = rows(env);
    const first = all.filter((x) => x.status === "superseded");
    const second = all.filter((x) => x.status === "claimed");
    assert.deepEqual(first.map((x) => x.idem).sort(), [short, long].sort(), "the first claim is superseded");
    assert.ok(first.every((x) => x.offered_at === null && x.abandoned_at !== null), "a superseded claim is never offered");
    assert.deepEqual(second.map((x) => x.idem), [long], "the reduced result is re-claimed");
    assert.equal(second[0]?.result_sha256, sha256(r.content[0]?.text ?? ""));
    assert.notEqual(first[0]?.claim_id, second[0]?.claim_id);
  } finally { await env.close(); }
});

test("a second change during the re-claim withholds everything", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "A-PAYLOAD", 5_000);
    const b = surface(env, 2, "B-PAYLOAD", 10_000);
    await heard(env, a);
    await heard(env, b);
    let claims = 0;
    env.writes.onWrite = () => {
      claims += 1;
      if (claims === 2) env.clock.advance(6_000); // the supersede's write lands, then b expires before the re-claim's recheck
    };
    const { cap } = fake({}, { revalidate: (n) => { if (n === 2) env.clock.advance(6_000); } });
    const r = await listen(env, ctxOf(cap));
    assert.equal(r.details.ok, true, r.content[0]?.text);
    noPayload(r, "A-PAYLOAD", "B-PAYLOAD");
    assert.equal(counts(r).released, 0);
    assert.equal(counts(r).expired_at_release, 2);
    assert.equal(r.details.canticle.untrusted, false);
    assert.ok(rows(env).every((x) => x.status === "superseded"), "no claim is left open to offer");
  } finally { await env.close(); }
});

test("an item withdrawn between selection and release is withheld and counted", async () => {
  const env = await setup();
  try {
    const gone = surface(env, 1, "GONE-PAYLOAD");
    const kept = surface(env, 2, "KEPT-PAYLOAD");
    await heard(env, gone);
    await heard(env, kept);
    const { cap } = fake({}, {
      revalidate: async (n) => {
        if (n !== 2) return;
        env.daemon.retract({ key_id: KEY_CAEL, stream: "chatter", seq: 1 });
        await waitFor(() => !env.binding.receiver.items.has(gone), "the retract");
      },
    });
    const r = await listen(env, ctxOf(cap));
    assert.equal(r.details.ok, true);
    assert.match(r.content[0]?.text ?? "", /KEPT-PAYLOAD/);
    noPayload(r, "GONE-PAYLOAD");
    assert.equal(counts(r).withdrawn_at_release, 1);
  } finally { await env.close(); }
});

test("claim before bytes: a claim the ledger rejects → exposure_unavailable, nothing released, checkpoint kept", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "CLAIM-PAYLOAD"));
    env.writes.fail = () => new Error("disk full");
    const r = await listen(env, ctxOf(fake().cap));
    refusedAs(r, "exposure_unavailable");
    noPayload(r, "CLAIM-PAYLOAD");
    env.writes.fail = null;
    const later = await listen(env, ctxOf(fake({ capId: "cap-2" }).cap), {}, "call-2");
    assert.match(later.content[0]?.text ?? "", /CLAIM-PAYLOAD/, "a refused pull does not consume the item");
  } finally { await env.close(); }
});

// ------------------------------------------------------------------ negative controls

test("negative: no capability → refused exactly as today, and nothing is claimed", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "NOCAP-PAYLOAD"));
    for (const ctx of [ctxOf(), ctxOf(undefined, { continuingReader: undefined })]) {
      const r = await listen(env, ctx, { view: "items" });
      refusedAs(r, "payload_not_allowed");
      noPayload(r, "NOCAP-PAYLOAD");
    }
    assert.equal(rows(env).length, 0);
  } finally { await env.close(); }
});

test("negative: a malformed capability is refused with no fallback, and never revalidated", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "MALFORMED-PAYLOAD"));
    const good = fake();
    const bad: unknown[] = [
      null,
      "cap",
      { ...good.cap },
      Object.freeze({ ...good.cap, revalidate: undefined }),
      Object.freeze({ ...good.cap, assertCurrent: "yes" }),
      fake({ version: "canticle.continuing-reader/2" }).cap,
      fake({ scope: { tool: "canticle_listen", view: "digest" } }).cap,
      fake({ pluginId: "other" }).cap,
      fake({ ceiling: { tune: ["*:*"], sha256: "00".repeat(32) } }).cap,
      fake({ capId: "" }).cap,
      Object.freeze({ ...good.cap, descriptor: { ...(good.cap.descriptor as Obj) } }), // not frozen
    ];
    for (const cap of bad) {
      const r = await listen(env, ctxOf(cap));
      refusedAs(r, "capability_invalid");
      noPayload(r, "MALFORMED-PAYLOAD");
    }
    assert.deepEqual(good.calls, []);
    assert.equal(rows(env).length, 0);
  } finally { await env.close(); }
});

test("negative: a capability for another session or generation → refused", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "GEN-PAYLOAD"));
    const cases: [Obj, Obj][] = [
      [fake({ sessionKey: READER }).cap, ctxOf()],
      [fake({ sessionId: "s-0" }).cap, ctxOf()],
      [fake({ lifecycleRevision: "r-0" }).cap, ctxOf()],
      [fake({ agentId: "other" }).cap, ctxOf()],
      [fake().cap, ctxOf(undefined, { sessionId: "s-2" })],
      [fake().cap, ctxOf(undefined, { lifecycleRevision: "r-2" })],
      [fake().cap, ctxOf(undefined, { lifecycleRevision: undefined })],
      [fake().cap, ctxOf(undefined, { sessionKey: READER })], // presented by another session
      [fake({ sessionKey: READER }).cap, ctxOf(undefined, { sessionKey: READER })], // a key that is not the configured reader
    ];
    for (const [cap, ctx] of cases) {
      const r = await listen(env, { ...ctx, continuingReader: cap });
      assert.equal(r.details.ok, false, JSON.stringify(ctx));
      assert.ok(["capability_mismatch", "continuing_reader_not_configured"].includes(String(r.details.canticle.refused)), String(r.details.canticle.refused));
      noPayload(r, "GEN-PAYLOAD");
    }
    assert.equal(rows(env).length, 0);
  } finally { await env.close(); }
});

test("negative: revalidate rejects at consume or at release → refused, nothing released", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "REVOKED-PAYLOAD"));
    for (const when of [1, 2]) {
      const { cap } = fake({ capId: `cap-r${when}` }, { revalidate: (n) => { if (n === when) throw new Error("ended invocation"); } });
      const r = await listen(env, ctxOf(cap), {}, `call-r${when}`);
      refusedAs(r, "capability_not_current");
      noPayload(r, "REVOKED-PAYLOAD");
    }
    assert.ok(rows(env).every((x) => x.status === "claimed" && x.offered_at === null), "a refused release leaves its claim unoffered");
  } finally { await env.close(); }
});

test("negative: assertCurrent throws → refused, nothing released", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "CURRENT-PAYLOAD"));
    const { cap } = fake({}, { assertCurrent: () => { throw new Error("plugin invocation is no longer current"); } });
    const r = await listen(env, ctxOf(cap));
    refusedAs(r, "capability_not_current");
    noPayload(r, "CURRENT-PAYLOAD");
  } finally { await env.close(); }
});

test("negative: an expired capability → refused", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "EXPCAP-PAYLOAD"));
    const r = await listen(env, ctxOf(fake({ expiresAt: T0 }).cap));
    refusedAs(r, "capability_not_current");
    noPayload(r, "EXPCAP-PAYLOAD");
    const { cap } = fake({ capId: "cap-late", expiresAt: T0 + 1_000 }, { revalidate: (n) => { if (n === 2) env.clock.advance(2_000); } });
    const late = await listen(env, ctxOf(cap), {}, "call-late");
    refusedAs(late, "capability_not_current");
    noPayload(late, "EXPCAP-PAYLOAD");
  } finally { await env.close(); }
});

test("negative: a ceiling wider than the configured tune → refused", async () => {
  const env = await setup({ listen: {
    subscriptions: [{ sessionKey: DISCORD, tune: ["cael:chatter", "rune:alerts.*"] }],
    continuingReader: { sessionKey: DISCORD },
  } });
  try {
    await heard(env, surface(env, 1, "CEILING-PAYLOAD"));
    for (const tune of [["*:*"], ["cael:*"], ["*:chatter"], ["rune:*"], ["cael:chatter", "rune:alerts"]]) {
      const r = await listen(env, ctxOf(fake({ tune }).cap));
      refusedAs(r, "ceiling_too_wide");
      noPayload(r, "CEILING-PAYLOAD");
    }
    const ok = await listen(env, ctxOf(fake({ tune: ["cael:chatter", "rune:alerts.x"] }).cap));
    assert.match(ok.content[0]?.text ?? "", /CEILING-PAYLOAD/, "positive control: a ceiling inside the tune reads");
  } finally { await env.close(); }
});

test("negative: the binding stops (config reload revokes the subscription) between consume and release → refused", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "RELOAD-PAYLOAD"));
    const { cap } = fake({}, { revalidate: async (n) => { if (n === 2) await env.binding.stop(); } });
    const r = await listen(env, ctxOf(cap));
    assert.equal(r.details.ok, false);
    noPayload(r, "RELOAD-PAYLOAD");
  } finally { await env.close(); }
});

test("negative: a capId reused after rotation → refused", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "ROTATE-PAYLOAD"));
    const first = await listen(env, ctxOf(fake().cap));
    assert.equal(first.details.ok, true);
    const rotated = await listen(env, ctxOf(fake({ lifecycleRevision: "r-2" }).cap, { lifecycleRevision: "r-2" }), {}, "call-2");
    refusedAs(rotated, "capability_reused");
  } finally { await env.close(); }
});

test("negative: a ledger stopped (ledger_not_durable) → refused, nothing released", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "STOPPED-PAYLOAD"));
    // Stopped between the claim and the release: another write's outcome is unknown.
    const { cap } = fake({}, {
      revalidate: async (n) => {
        if (n !== 2) return;
        const [row] = rows(env);
        env.writes.fail = () => new WriteOutcomeUnknown("rename failed");
        await assert.rejects(env.ledger().claim({
          sessionKey: DISCORD, sessionId: "s-1", lifecycleRevision: "r-1", capId: "cap-x", runId: "run-x", toolCallId: "call-x", nonceSha256: "11".repeat(32),
          resultSha256: "00".repeat(32), resultBytes: 0, sources: [{ ...(row as ExposureRow).source, sourceBody: null, bodyRef: null } as never],
        }, env.clock.t), /ledger_not_durable/);
      },
    });
    const r = await listen(env, ctxOf(cap));
    refusedAs(r, "ledger_not_durable");
    noPayload(r, "STOPPED-PAYLOAD");
    // Stopped before the call: the claim itself is refused.
    env.writes.fail = null;
    const before = await listen(env, ctxOf(fake({ capId: "cap-2" }).cap), {}, "call-2");
    refusedAs(before, "exposure_unavailable");
    assert.match(before.content[0]?.text ?? "", /ledger_not_durable/);
    noPayload(before, "STOPPED-PAYLOAD");
  } finally { await env.close(); }
});

test("negative: a claim not acknowledged (the ledger reloaded) or closed (capability ended) → refused", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "ACK-PAYLOAD"));
    const reload = fake({ capId: "cap-reload" }, { revalidate: (n) => { if (n === 2) env.ledger().reload(); } });
    const r1 = await listen(env, ctxOf(reload.cap), {}, "call-reload");
    refusedAs(r1, "claim_not_acknowledged");
    noPayload(r1, "ACK-PAYLOAD");
    const ended = fake({ capId: "cap-ended" }, { revalidate: (n) => { if (n === 2) env.ledger().endCapability("cap-ended", env.clock.t); } });
    const r2 = await listen(env, ctxOf(ended.cap), {}, "call-ended");
    refusedAs(r2, "claim_closed");
    noPayload(r2, "ACK-PAYLOAD");
  } finally { await env.close(); }
});

test("negative: status and mute ignore the capability", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "STATUS-PAYLOAD"));
    for (const name of ["canticle_status", "canticle_mute"] as const) {
      const { cap, calls } = fake();
      const params = name === "canticle_mute" ? { station: "cael" } : {};
      const without = await tool(env, name, ctxOf()).execute("x", params);
      const withCap = await tool(env, name, ctxOf(cap)).execute("x", params);
      assert.deepEqual(withCap, without);
      assert.deepEqual(calls, []);
      noPayload(withCap, "STATUS-PAYLOAD");
    }
  } finally { await env.close(); }
});

// ------------------------------------------------------------------ config

test("config: continuingReader needs one exact subscription, no publish, no ambient, no payload grant, no sub-agent", () => {
  const base = { binding: "rune", daemon: { socket: "/d.sock" } };
  const sub = { sessionKey: DISCORD, tune: ["*:*"] };
  const ok = parseConfig({ ...base, listen: { subscriptions: [sub], continuingReader: { sessionKey: DISCORD } } });
  assert.deepEqual((ok.listen as Obj).continuingReader, { sessionKey: DISCORD });
  assert.equal((parseConfig(base).listen as Obj).continuingReader, null);
  const refused: Obj[] = [
    { listen: { subscriptions: [], continuingReader: { sessionKey: DISCORD } } },
    { listen: { subscriptions: [{ sessionKey: READER, tune: ["*:*"] }], continuingReader: { sessionKey: DISCORD } } },
    { listen: { subscriptions: [sub], payloadSessions: [DISCORD], continuingReader: { sessionKey: DISCORD } } },
    { listen: { subscriptions: [sub], continuingReader: { sessionKey: DISCORD } }, station: { name: "rune", keyId: "1111111111111111" }, publish: { enabled: true, socket: "/s.ctl" } },
    { listen: { subscriptions: [sub], continuingReader: { sessionKey: DISCORD } }, delivery: { subscriptions: [{ id: "f", targets: [{ sessionKey: READER }] }] } },
    { listen: { subscriptions: [{ sessionKey: "agent:rune:main", tune: ["*:*"] }], continuingReader: { sessionKey: "agent:rune:main" } } },
    { listen: { subscriptions: [{ sessionKey: "agent:rune:subagent:x", tune: ["*:*"] }], continuingReader: { sessionKey: "agent:rune:subagent:x" } } },
    { listen: { subscriptions: [sub], continuingReader: { sessionKey: DISCORD, extra: 1 } } },
    { listen: { subscriptions: [sub], continuingReader: DISCORD } },
  ];
  for (const c of refused) assert.throws(() => parseConfig({ ...base, ...c }), ConfigError, JSON.stringify(c));
  const manifest = JSON.parse(readFileSync(join(HERE, "openclaw.plugin.json"), "utf8")) as Obj;
  const listenSchema = ((manifest.configSchema as Obj).properties as Obj).listen as Obj;
  const cr = (listenSchema.properties as Obj).continuingReader as Obj;
  assert.equal(cr.type, "object");
  assert.equal(cr.additionalProperties, false);
  assert.deepEqual(cr.required, ["sessionKey"]);
});

// ------------------------------------------------------------------ the re-claim path (🌿's B1 on #214)

/** Sets up the re-claim: SHORT expires at the second revalidate, so the first claim is superseded and LONG is claimed
 * again (ledger write 3). `during` runs inside that re-claim's write, after it lands. */
async function reclaim(env: Env, over: Obj, during: () => void, hooks: Hooks = {}): Promise<{ r: ToolResult; calls: string[] }> {
  await heard(env, surface(env, 1, "RC-SHORT", 5_000));
  await heard(env, surface(env, 2, "RC-LONG"));
  env.writes.onWrite = (n) => { if (n === 3) during(); };
  const { cap, calls } = fake(over, {
    ...hooks,
    revalidate: async (n) => {
      if (n === 2) env.clock.advance(6_000);
      await hooks.revalidate?.(n);
    },
  });
  const r = await listen(env, ctxOf(cap));
  assert.equal(env.writes.n >= 3, true, "the re-claim happened");
  return { r, calls };
}

test("re-claim (B1 P1): the capability expires during the re-claim → refused, nothing released", async () => {
  const env = await setup();
  try {
    const { r } = await reclaim(env, { expiresAt: T0 + 7_000 }, () => env.clock.advance(1_500));
    refusedAs(r, "capability_not_current");
    noPayload(r, "RC-LONG", "RC-SHORT");
  } finally { await env.close(); }
});

test("re-claim (B1 P2): the capability is revoked during the re-claim → refused, nothing released", async () => {
  const env = await setup();
  try {
    let revoked = false;
    const { r, calls } = await reclaim(env, {}, () => { revoked = true; }, {
      revalidate: () => { if (revoked) throw new Error("revoked"); },
    });
    refusedAs(r, "capability_not_current");
    noPayload(r, "RC-LONG", "RC-SHORT");
    assert.equal(calls.filter((c) => c === "revalidate").length, 3, "the re-claim is revalidated like the first claim");
  } finally { await env.close(); }
});

test("re-claim (B1 P3): the binding stops during the re-claim → refused, nothing released", async () => {
  const env = await setup();
  let stopping: Promise<void> | null = null;
  try {
    const { r } = await reclaim(env, {}, () => { stopping = env.binding.stop(); });
    assert.equal(r.details.ok, false, JSON.stringify(r.details));
    refusedAs(r, "not_running");
    noPayload(r, "RC-LONG", "RC-SHORT");
  } finally {
    await stopping;
    await env.close();
  }
});

// ------------------------------------------------------------------ 🌿's nits on #214

test("ceiling hash (N1): sha256 of JSON.stringify(ceiling.tune) exactly as sent: the shared vector for S4", () => {
  const tune = ["cael:chatter", "*:alerts.*"];
  assert.equal(ceilingSha256(tune), "45001f72670b960dadc5e8439c73ba92afad573b1b70aa124436a02b5dac3c43");
  assert.equal(ceilingSha(tune), ceilingSha256(tune), "the test fixture computes it the same way");
  assert.notEqual(ceilingSha256([...tune].reverse()), ceilingSha256(tune), "order is part of the hash: no canonicalization");
});

test("ceiling hash (N1): a host that hashes a reordered list is refused, never accepted", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "ORDER-HASH-PAYLOAD"));
    const tune = ["cael:chatter", "*:*"];
    const r = await listen(env, ctxOf(fake({ tune, ceiling: { tune, sha256: ceilingSha256([...tune].sort()) } }).cap));
    refusedAs(r, "capability_invalid");
    noPayload(r, "ORDER-HASH-PAYLOAD");
  } finally { await env.close(); }
});

test("accessors (N3): a frozen capability or descriptor with a getter is refused, and the getter never runs", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "GETTER-PAYLOAD"));
    let ran = 0;
    const good = fake();
    const d = { ...(good.cap.descriptor as Obj) };
    Object.defineProperty(d, "sessionKey", { get: () => { ran += 1; return DISCORD; }, enumerable: true });
    const withGetterDescriptor = Object.freeze({ ...good.cap, descriptor: Object.freeze(d) });
    const capWithGetter = {};
    for (const [k, v] of Object.entries(good.cap)) Object.defineProperty(capWithGetter, k, k === "revalidate" ? { get: () => { ran += 1; return v; }, enumerable: true } : { value: v, enumerable: true });
    for (const cap of [withGetterDescriptor, Object.freeze(capWithGetter)]) {
      const r = await listen(env, ctxOf(cap));
      refusedAs(r, "capability_invalid");
      noPayload(r, "GETTER-PAYLOAD");
    }
    assert.equal(ran, 0);
  } finally { await env.close(); }
});

test("parallel pulls (N4): two calls under one capability never release one item twice", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "TWICE-PAYLOAD"));
    const { cap } = fake();
    const [a, b] = await Promise.all([listen(env, ctxOf(cap), {}, "call-a"), listen(env, ctxOf(cap), {}, "call-b")]);
    assert.equal(a.details.ok, true);
    assert.equal(b.details.ok, true);
    const released = [a, b].filter((r) => (r.content[0]?.text ?? "").includes("TWICE-PAYLOAD"));
    assert.equal(released.length, 1, "exactly one call releases the item");
    assert.equal(rows(env).filter((x) => x.status === "claimed").length, 1, "and exactly one claim holds it");
  } finally { await env.close(); }
});

test("unstable (N5): items withheld only by a second change are read again by the next pull", async () => {
  const env = await setup();
  try {
    await heard(env, surface(env, 1, "U-A", 5_000));
    await heard(env, surface(env, 2, "U-B", 10_000));
    await heard(env, surface(env, 3, "U-C"));
    env.writes.onWrite = (n) => { if (n === 2) env.clock.advance(6_000); }; // b expires before the re-claim's recheck
    const { cap } = fake({}, { revalidate: (n) => { if (n === 2) env.clock.advance(6_000); } });
    const r = await listen(env, ctxOf(cap));
    assert.equal(r.details.ok, true, r.content[0]?.text);
    noPayload(r, "U-A", "U-B", "U-C");
    assert.equal(r.details.canticle.withheld_unstable, 1);
    env.writes.onWrite = null;
    const next = await listen(env, ctxOf(fake({ capId: "cap-2" }).cap), {}, "call-2");
    assert.equal(next.details.ok, true);
    assert.match(next.content[0]?.text ?? "", /U-C/, "the still-valid item was not passed over");
    noPayload(next, "U-A", "U-B");
  } finally { await env.close(); }
});

test("sing control (N7): the configured reader is never offered the publish tools", async () => {
  const env = await setup();
  try {
    assert.equal(env.binding.cfg.publish.enabled, false);
    for (const name of PUBLISH_TOOLS) {
      const t = createTool(name, ctxOf(fake().cap), () => ({ binding: env.binding, failure: null, publish: env.binding.cfg.publish.enabled }));
      assert.equal(t, null, `${name} is not offered`);
    }
  } finally { await env.close(); }
});
