// bc#161 Option A, slice S3: canticle_ack and the heard predicate. A continuing-reader result carries a per-result
// nonce (the ledger keeps only its sha256). A later model action names that nonce with one released item's idem and
// rendered sha256; the ledger records it as `echoed` (`echo_kind: "canticle_ack"`), RFC-0002 §0.5's prince-encountered
// layer for that token only. An ack is never evidence that anything reached model input: it writes no `offered_*` or
// `seen_*`, and it is refused (`not_seen`) until host settlement (S5) has recorded the item as model-seen. heard() is
// claimed ∧ seen (that item included) ∧ echoed, in one incarnation.
//
// S3 builds no writer of `offered_*`/`seen_*` (that is S5's host settlement). `standInSeen` below plays S5's part for
// these tests only, writing what S5's settlement would; no src path writes those fields.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Binding } from "../src/binding.ts";
import { parseConfig } from "../src/config.ts";
import { type PayloadSource, payloadSource, sha256 } from "../src/exposure.ts";
import * as ledgerModule from "../src/exposure-ledger.ts";
import { type ClaimRequest, type ExposureRow, ExposureLedger, type Incarnation } from "../src/exposure-ledger.ts";
import { type HeardFrame, type Obj, heardFrameOf } from "../src/records.ts";
import { renderFrame } from "../src/render.ts";
import { WriteOutcomeUnknown, writeJsonAtomic } from "../src/store.ts";
import { READ_TOOLS, TOOL_NAMES, type Tool, type ToolResult, createTool } from "../src/tools.ts";
import { Clock, FakeDaemon, KEY_CAEL, frameFields, makeBinding, removeDir, tempDir, waitFor } from "./helpers.ts";

const T0 = 1_790_000_000_000;
const SECRET = "payload-bytes-that-must-never-reach-the-ledger";
const A: Incarnation = { sessionKey: "agent:rune:discord:channel:room", sessionId: "s-1", lifecycleRevision: "r-1" };
const NONCE = `canticle-nonce:${"5a".repeat(16)}`;
const H = "ab".repeat(32);

type Echo = Incarnation & { capId: string; runId: string; nonce: string; idem: string; renderedSha256: string };
type Ledger = ExposureLedger & {
  echo(r: Echo, now: number): { claimId: string; idem: string; already: boolean };
  echoTarget(r: Echo): ExposureRow;
  markReleased(claimId: string): void;
  heard(k: Incarnation & { idem: string }): boolean;
};
type Row = ExposureRow & { nonce_sha256: string };

// ------------------------------------------------------------------ ledger fixtures

function source(seq: number): { source: PayloadSource; rendered: string } {
  const frame = heardFrameOf(frameFields({ station: "cael", key_id: KEY_CAEL, stream: "chatter", seq, issued_at: T0 - 1_000, text: `${SECRET} ${seq}` })) as HeardFrame;
  const rendered = renderFrame(frame, T0);
  return { source: payloadSource(frame, rendered, { run: "run-1", source: "live", journalSequence: seq, recordSequence: seq }), rendered };
}

function request(over: Partial<ClaimRequest> & { nonceSha256?: string } = {}, seqs: number[] = [1, 2]): ClaimRequest {
  const items = seqs.map(source);
  const text = items.map((i) => i.rendered).join("\n");
  return {
    ...A, capId: "cap-1", runId: "run-wake-1", toolCallId: "call-1", nonceSha256: sha256(NONCE),
    resultSha256: sha256(text), resultBytes: Buffer.byteLength(text), sources: items.map((i) => i.source), ...over,
  } as ClaimRequest;
}

type Writes = { n: number; fail: ((n: number) => Error | null) | null };
function open(root: string, writes?: Writes): Ledger {
  const write = writes === undefined ? undefined : (path: string, value: unknown): void => {
    writes.n += 1;
    const f = writes.fail?.(writes.n) ?? null;
    if (f !== null) throw f;
    writeJsonAtomic(path, value);
  };
  const ledger = new ExposureLedger(root, "rune", write ? { write } : {});
  ledger.load();
  return ledger as Ledger;
}

const fileOf = (root: string): string => join(root, "exposure-ledger.json");

/** Plays S5's host settlement for these tests only: marks the named rows of a claim offered and model-seen, in memory
 * and on disk, as S5's writer will. S3 has no such writer. */
function standInSeen(ledger: ExposureLedger, root: string, claimId: string, idems?: string[], at = T0 + 1): void {
  const inner = ledger as unknown as { data: { rows: ExposureRow[] } };
  inner.data = {
    ...inner.data,
    rows: inner.data.rows.map((r) => r.claim_id === claimId && (idems === undefined || idems.includes(r.idem))
      ? { ...r, offered_at: at, seen_at: at, seen_known: 1 as const, model_input_sha256: H, layer: "model_seen" as const }
      : r),
  };
  writeJsonAtomic(fileOf(root), inner.data);
}

async function released(ledger: Ledger, root: string, over: Partial<ClaimRequest> = {}, seen = true): Promise<{ claimId: string; rows: Row[] }> {
  const { claimId } = await ledger.claim(request(over), T0);
  ledger.markReleased(claimId);
  if (seen) standInSeen(ledger, root, claimId);
  return { claimId, rows: ledger.rowsFor(A) as Row[] };
}

const echoOf = (row: ExposureRow, over: Partial<Echo> = {}): Echo => ({
  ...A, capId: "cap-1", runId: "run-wake-1", nonce: NONCE, idem: row.idem, renderedSha256: row.source.renderedSha256, ...over,
});

const ECHO_FIELDS = ["echoed_at", "echo_kind", "echo_boundary", "echo_boundary_known", "layer"] as const;
const SETTLED_FIELDS = ["offered_at", "offer_boundary", "offer_boundary_known", "seen_at", "seen_known", "model_input_sha256"] as const;
const pick = (r: ExposureRow, keys: readonly string[]): unknown[] => keys.map((k) => (r as unknown as Obj)[k]);

// ------------------------------------------------------------------ ledger: the workorder's RED

test("the ledger stores only the nonce's sha256, never the nonce", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    await ledger.claim(request(), T0);
    const rows = ledger.rowsFor(A) as Row[];
    assert.equal(rows.length, 2);
    for (const r of rows) assert.equal(r.nonce_sha256, sha256(NONCE));
    const disk = readFileSync(fileOf(root), "utf8");
    assert.equal(disk.includes(NONCE), false, "the nonce itself reached the ledger");
    assert.equal(disk.includes(NONCE.slice("canticle-nonce:".length)), false);
  } finally { removeDir(root); }
});

test("ack before seen → not_seen: nothing written", async () => {
  const root = tempDir();
  try {
    const writes: Writes = { n: 0, fail: null };
    const ledger = open(root, writes);
    const { rows } = await released(ledger, root, {}, false);
    const before = readFileSync(fileOf(root), "utf8");
    const n = writes.n;
    assert.throws(() => ledger.echo(echoOf(rows[0]!), T0 + 5), /\bnot_seen\b/);
    assert.equal(writes.n, n, "a refused ack writes nothing");
    assert.equal(readFileSync(fileOf(root), "utf8"), before);
    assert.equal(ledger.rowsFor(A)[0]?.echoed_at, null);
  } finally { removeDir(root); }
});

test("a correct ack (idem + renderedSha256 + nonce) → echoed, echo_kind canticle_ack; it writes no offer or seen", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { claimId, rows } = await released(ledger, root);
    const [first, second] = rows as [Row, Row];
    const settled = pick(first, SETTLED_FIELDS);
    const r = ledger.echo(echoOf(first), T0 + 5);
    assert.deepEqual(r, { claimId, idem: first.idem, already: false });
    const after = ledger.rowsFor(A).find((x) => x.idem === first.idem)!;
    assert.deepEqual(pick(after, ECHO_FIELDS), [T0 + 5, "canticle_ack", null, 0, "prince_encountered"]);
    assert.deepEqual(pick(after, SETTLED_FIELDS), settled, "an ack never writes offered_* or seen_*");
    assert.equal(after.status, "claimed");
    // Only the named item: its sibling in the same result is untouched.
    assert.deepEqual(ledger.rowsFor(A).find((x) => x.idem === second.idem), second);
    // Durable: a fresh instance reads the echo back.
    assert.deepEqual(pick(open(root).rowsFor(A).find((x) => x.idem === first.idem)!, ECHO_FIELDS), [T0 + 5, "canticle_ack", null, 0, "prince_encountered"]);
  } finally { removeDir(root); }
});

test("heard() ⇔ claimed ∧ seen (item included) ∧ echoed, in one incarnation", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { claimId } = await ledger.claim(request(), T0);
    const [a, b] = ledger.rowsFor(A) as [Row, Row];
    const heard = (idem: string, k: Incarnation = A): boolean => ledger.heard({ ...k, idem });
    assert.equal(heard(a.idem), false, "claimed only");
    ledger.markReleased(claimId);
    standInSeen(ledger, root, claimId, [a.idem]); // b was not included in model input
    assert.equal(heard(a.idem), false, "claimed and seen, not echoed");
    ledger.echo(echoOf(a), T0 + 5);
    assert.equal(heard(a.idem), true, "claimed, seen and echoed");
    assert.equal(heard(b.idem), false, "an item not included in model input is never heard");
    assert.throws(() => ledger.echo(echoOf(b), T0 + 6), /\bnot_seen\b/);
    assert.equal(heard(b.idem), false);
    assert.equal(heard(a.idem, { ...A, lifecycleRevision: "r-2" }), false, "another incarnation never sees it heard");
    assert.equal(heard(a.idem, { ...A, sessionId: "s-2" }), false);
    assert.equal(heard("no-such-item"), false);
    // heardOf is the same predicate over one row.
    const rows = ledger.rowsFor(A);
    assert.deepEqual(rows.map((r) => ledgerModule.heardOf(r)), rows.map((r) => r.idem === a.idem));
    assert.equal(ledgerModule.heardOf({ ...rows.find((r) => r.idem === a.idem)!, seen_known: 0 }), false);
  } finally { removeDir(root); }
});

// ------------------------------------------------------------------ ledger: negative controls

test("negative: a wrong nonce, hash or item, or a guessed ack, is ack_unmatched and writes nothing", async () => {
  const root = tempDir();
  try {
    const writes: Writes = { n: 0, fail: null };
    const ledger = open(root, writes);
    const { rows } = await released(ledger, root);
    const row = rows[0]!;
    const n = writes.n;
    const other = source(9);
    for (const [name, over] of [
      ["wrong nonce", { nonce: `canticle-nonce:${"00".repeat(16)}` }],
      ["the nonce's hash in place of the nonce", { nonce: sha256(NONCE) }],
      ["wrong rendered hash", { renderedSha256: "cd".repeat(32) }],
      ["another item's hash", { renderedSha256: rows[1]!.source.renderedSha256 }],
      ["an item not in the result", { idem: other.source.idem, renderedSha256: sha256(other.rendered) }],
      ["a guessed ack", { nonce: "canticle-nonce:guess", idem: "guess", renderedSha256: "00".repeat(32) }],
    ] as [string, Partial<Echo>][]) {
      assert.throws(() => ledger.echo(echoOf(row, over), T0 + 5), /\back_unmatched\b/, name);
    }
    assert.equal(writes.n, n);
    assert.ok(ledger.rowsFor(A).every((r) => r.echoed_at === null));
  } finally { removeDir(root); }
});

test("negative: another session, incarnation, capability or run is ack_unmatched", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { rows } = await released(ledger, root);
    const row = rows[0]!;
    for (const [name, over] of [
      ["another session key", { sessionKey: "agent:rune:other" }],
      ["another session id", { sessionId: "s-2" }],
      ["another lifecycle revision (same capability and run)", { lifecycleRevision: "r-2" }],
      ["another capability", { capId: "cap-2" }],
      ["another run", { runId: "run-wake-2" }],
    ] as [string, Partial<Echo>][]) {
      assert.throws(() => ledger.echo(echoOf(row, over), T0 + 5), /\back_unmatched\b/, name);
    }
    assert.ok(ledger.rowsFor(A).every((r) => r.echoed_at === null));
  } finally { removeDir(root); }
});

test("negative: a duplicate ack is idempotent: one record, no second write or encounter", async () => {
  const root = tempDir();
  try {
    const writes: Writes = { n: 0, fail: null };
    const ledger = open(root, writes);
    const { claimId, rows } = await released(ledger, root);
    const row = rows[0]!;
    assert.deepEqual(ledger.echo(echoOf(row), T0 + 5), { claimId, idem: row.idem, already: false });
    const n = writes.n;
    const disk = readFileSync(fileOf(root), "utf8");
    assert.deepEqual(ledger.echo(echoOf(row), T0 + 9), { claimId, idem: row.idem, already: true });
    assert.equal(writes.n, n, "a duplicate writes nothing");
    assert.equal(readFileSync(fileOf(root), "utf8"), disk);
    assert.equal(ledger.rowsFor(A).find((r) => r.idem === row.idem)?.echoed_at, T0 + 5, "the first echo stands");
  } finally { removeDir(root); }
});

test("negative: a claim never released is claim_not_released, even with a seen receipt", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { claimId } = await ledger.claim(request(), T0); // claimed and acknowledged, never marked released
    standInSeen(ledger, root, claimId);
    const row = ledger.rowsFor(A)[0]!;
    assert.throws(() => ledger.echo(echoOf(row), T0 + 5), /\bclaim_not_released\b/);
    assert.equal(ledger.rowsFor(A)[0]?.echoed_at, null);
    assert.throws(() => ledger.markReleased(`canticle-claim:${"0".repeat(8)}-0000-0000-0000-${"0".repeat(12)}`), /claim_not_acknowledged/);
  } finally { removeDir(root); }
});

test("negative: after a reload or a restart (the acknowledged set is gone) the ack is claim_not_acknowledged", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { rows } = await released(ledger, root);
    ledger.reload();
    assert.throws(() => ledger.echo(echoOf(rows[0]!), T0 + 5), /\bclaim_not_acknowledged\b/);
    assert.throws(() => open(root).echo(echoOf(rows[0]!), T0 + 5), /\bclaim_not_acknowledged\b/);
    assert.ok(open(root).rowsFor(A).every((r) => r.echoed_at === null));
  } finally { removeDir(root); }
});

test("negative: after supersede, reset or capability death the ack is claim_closed", async () => {
  for (const close of ["supersede", "reset", "endCapability"] as const) {
    const root = tempDir();
    try {
      const ledger = open(root);
      // A superseded claim closes before any offer, so it has no seen receipt to stand on: it is closed whatever.
      const { claimId, rows } = await released(ledger, root, {}, close !== "supersede");
      if (close === "supersede") ledger.supersede(claimId, T0 + 2);
      else if (close === "reset") ledger.reset(A, T0 + 2);
      else ledger.endCapability("cap-1", T0 + 2); // the rows were offered, so they stay claimed: the capability ended
      assert.throws(() => ledger.echo(echoOf(rows[0]!), T0 + 5), /\bclaim_closed\b/, close);
      assert.ok(ledger.rowsFor(A).every((r) => r.echoed_at === null), close);
    } finally { removeDir(root); }
  }
});

test("negative: a stopped ledger refuses (ledger_not_durable) and writes nothing; an unknown echo write stops it", async () => {
  const root = tempDir();
  try {
    const writes: Writes = { n: 0, fail: null };
    const ledger = open(root, writes);
    const { rows } = await released(ledger, root);
    const [a, b] = rows as [Row, Row];
    // A failed write (known not to have landed) refuses that ack and keeps the instance usable.
    writes.fail = () => new Error("EIO");
    assert.throws(() => ledger.echo(echoOf(a), T0 + 5), /write failed/);
    assert.equal(ledger.rowsFor(A).find((r) => r.idem === a.idem)?.echoed_at, null, "memory keeps what the disk has");
    // A write of unknown outcome stops the instance: every later ack refuses, writing nothing.
    writes.fail = () => new WriteOutcomeUnknown("rename unknown");
    assert.throws(() => ledger.echo(echoOf(a), T0 + 6), /\bledger_not_durable\b/);
    writes.fail = null;
    const n = writes.n;
    assert.throws(() => ledger.echo(echoOf(b), T0 + 7), /\bledger_not_durable\b/);
    assert.throws(() => ledger.echoTarget(echoOf(b)), /\bledger_not_durable\b/);
    assert.equal(writes.n, n, "a stopped ledger writes nothing");
  } finally { removeDir(root); }
});

test("negative: an ack cannot raise model_seen or any other field: the request is exactly five ids and three tokens", async () => {
  const root = tempDir();
  try {
    const writes: Writes = { n: 0, fail: null };
    const ledger = open(root, writes);
    const { claimId } = await ledger.claim(request(), T0);
    ledger.markReleased(claimId); // not seen
    const row = ledger.rowsFor(A)[0]!;
    const n = writes.n;
    for (const extra of [{ seen_known: 1 }, { layer: "model_seen" }, { model_seen: true }, { seen_at: T0 }, { model_input_sha256: H }, { offered_at: T0 }]) {
      assert.throws(() => ledger.echo({ ...echoOf(row), ...extra } as Echo, T0 + 5), /canticle exposure ack refused: bad ack/, JSON.stringify(extra));
    }
    assert.equal(writes.n, n);
    const after = ledger.rowsFor(A)[0]!;
    assert.deepEqual(pick(after, [...SETTLED_FIELDS, ...ECHO_FIELDS]), pick(row, [...SETTLED_FIELDS, ...ECHO_FIELDS]));
    assert.equal(after.layer, "durable_queued");
  } finally { removeDir(root); }
});

test("load refuses a row echoed with no model-seen receipt: an echo never stands above an unknown model_seen", async () => {
  const root = tempDir();
  try {
    await open(root).claim(request({}, [1]), T0);
    const file = JSON.parse(readFileSync(fileOf(root), "utf8")) as { rows: Record<string, unknown>[] };
    const put = (over: Obj): void => writeFileSync(fileOf(root), JSON.stringify({ ...file, rows: [{ ...file.rows[0], ...over }] }));
    put({ offered_at: T0 + 1, echoed_at: T0 + 3, echo_kind: "canticle_ack", layer: "prince_encountered" });
    assert.throws(() => open(root), /invalid canticle exposure ledger/);
    put({ nonce_sha256: "not-a-hash" });
    assert.throws(() => open(root), /invalid canticle exposure ledger/);
    put({ offered_at: T0 + 1, seen_at: T0 + 2, seen_known: 1, model_input_sha256: H, echoed_at: T0 + 3, echo_kind: "canticle_ack", layer: "prince_encountered" });
    assert.equal(open(root).rowsFor(A)[0]?.layer, "prince_encountered", "control: the same echo with its seen receipt loads");
  } finally { removeDir(root); }
});

// ------------------------------------------------------------------ binding and tool

const DISCORD = A.sessionKey;
const READER = "agent:rune:reader";
const V = "canticle.continuing-reader/1";

function deepFreeze<T>(v: T): T {
  if (typeof v === "object" && v !== null) {
    for (const x of Object.values(v)) deepFreeze(x);
    Object.freeze(v);
  }
  return v;
}

type Hooks = { revalidate?: (n: number) => void | Promise<void>; assertCurrent?: () => void };
function fake(over: Obj = {}, hooks: Hooks = {}): { cap: Obj; calls: string[] } {
  const calls: string[] = [];
  let n = 0;
  const tune = ["*:*"];
  const cap = {
    descriptor: deepFreeze({
      version: V, capId: "cap-1", pluginId: "canticle", pluginGeneration: "gen-1", agentId: "rune",
      sessionKey: DISCORD, sessionId: "s-1", lifecycleRevision: "r-1", runId: "run-wake-1",
      election: { chainId: "chain-1", hop: 1, electedAt: T0 - 1_000, originRunId: "run-0" },
      bindingRevision: "bind-1", scope: { tool: "canticle_listen", view: "items" },
      ceiling: { tune, sha256: sha256(JSON.stringify(tune)) }, expiresAt: T0 + 3_600_000, ...over,
    }),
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
  dir: string; daemon: FakeDaemon; clock: Clock; binding: Binding; ledger: () => Ledger; writes: Writes;
  nonces: string[]; close: () => Promise<void>;
};

async function setup(o: { nonce?: () => string } = {}): Promise<Env> {
  const dir = tempDir();
  const daemon = new FakeDaemon(dir);
  await daemon.start();
  const clock = new Clock(T0);
  const cfg = parseConfig({
    binding: "rune", daemon: { socket: daemon.path }, stateDir: join(dir, "state"),
    listen: {
      payloadSessions: [READER],
      subscriptions: [{ sessionKey: DISCORD, tune: ["*:*"] }, { sessionKey: READER, tune: ["*:*"] }],
      continuingReader: { sessionKey: DISCORD },
    },
  });
  const writes: Writes = { n: 0, fail: null };
  const write = (path: string, value: unknown): void => {
    writes.n += 1;
    const f = writes.fail?.(writes.n) ?? null;
    if (f !== null) throw f;
    writeJsonAtomic(path, value);
  };
  const nonces: string[] = [];
  const binding = makeBinding(cfg, clock, {
    routeProof: async (sessionKey: string) => ({ sessionKey, exists: true, onHost: sessionKey !== DISCORD }),
    exposure: { write },
    ...(o.nonce ? { nonce: () => { const n = o.nonce!(); nonces.push(n); return n; } } : {}),
  } as Obj);
  await binding.start();
  await waitFor(() => daemon.accepted === 1 && binding.receiver.current(), "the daemon connection");
  return {
    dir, daemon, clock, binding, writes, nonces,
    ledger: () => (binding as unknown as { exposure: Ledger }).exposure,
    async close() {
      await binding.stop();
      await daemon.stop();
      removeDir(dir);
    },
  };
}

function surface(env: Env, seq: number, text: string, ttl = 60_000): string {
  return env.daemon.surface({ station: "cael", key_id: KEY_CAEL, stream: "chatter", seq, issued_at: env.clock.t, text, ttl_ms: ttl }).idem as string;
}

const ctxOf = (cap?: unknown, over: Obj = {}): Obj => ({
  sessionKey: DISCORD, sessionId: "s-1", lifecycleRevision: "r-1", agentId: "rune",
  ...(cap === undefined ? {} : { continuingReader: cap }), ...over,
});

function toolOf(env: Env, name: string, ctx: Obj): Tool | null {
  return createTool(name as never, ctx, () => ({ binding: env.binding, failure: null, publish: false }));
}

async function pull(env: Env, cap: Obj, call = "call-1"): Promise<{ r: ToolResult; nonce: string; acks: { idem: string; renderedSha256: string }[] }> {
  const t = toolOf(env, "canticle_listen", ctxOf(cap));
  assert.ok(t);
  const r = await t.execute(call, {});
  assert.equal(r.details.ok, true, r.content[0]?.text);
  const text = r.content[0]?.text ?? "";
  const nonce = /nonce=(canticle-nonce:[0-9a-f]{32})\b/.exec(text)?.[1];
  assert.ok(nonce, "the result carries a per-result nonce");
  const acks = [...text.matchAll(/^ack idem=(\S+) renderedSha256=([0-9a-f]{64})$/gm)].map((m) => ({ idem: m[1]!, renderedSha256: m[2]! }));
  return { r, nonce, acks };
}

async function ack(env: Env, cap: unknown, params: Obj, over: Obj = {}, call = "ack-1"): Promise<ToolResult> {
  const t = toolOf(env, "canticle_ack", ctxOf(cap, over));
  assert.ok(t, "canticle_ack is offered with a capability");
  return t.execute(call, params);
}

function refusedAs(r: ToolResult, reason: string): void {
  assert.equal(r.details.ok, false, JSON.stringify(r.details));
  assert.equal(r.details.canticle.refused, reason, JSON.stringify(r.details));
  assert.match(r.content[0]?.text ?? "", new RegExp(`^\\[canticle:refused\\] canticle_ack: ${reason}: .*Nothing changed\\.$`, "s"));
}

const rowsOf = (env: Env): Row[] => env.ledger().rowsFor(A) as Row[];
const seenAll = (env: Env): void => {
  for (const id of new Set(rowsOf(env).filter((r) => r.status === "claimed").map((r) => r.claim_id))) standInSeen(env.ledger(), env.binding.root, id);
};
const noEcho = (env: Env): void => assert.ok(rowsOf(env).every((r) => r.echoed_at === null), "no row was echoed");

test("the result carries a per-result nonce; the ledger stores only its sha256; each item's ack line names its row", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "NONCE-A");
    const b = surface(env, 2, "NONCE-B");
    await waitFor(() => env.binding.receiver.items.has(a) && env.binding.receiver.items.has(b), "the items");
    const first = await pull(env, fake().cap);
    assert.equal(JSON.stringify(first.r.details).includes(first.nonce), false, "the nonce is in the text only, never in details");
    const rows = rowsOf(env);
    assert.equal(rows.length, 2);
    for (const r of rows) assert.equal(r.nonce_sha256, sha256(first.nonce));
    assert.deepEqual(first.acks.map((x) => x.idem).sort(), [a, b].sort());
    for (const x of first.acks) assert.equal(rows.find((r) => r.idem === x.idem)?.source.renderedSha256, x.renderedSha256);
    assert.equal(readFileSync(fileOf(env.binding.root), "utf8").includes(first.nonce), false, "the nonce reached the ledger");
    const c = surface(env, 3, "NONCE-C");
    await waitFor(() => env.binding.receiver.items.has(c), "item c");
    const second = await pull(env, fake({ capId: "cap-2" }).cap, "call-2");
    assert.notEqual(second.nonce, first.nonce, "each result has its own nonce");
  } finally { await env.close(); }
});

test("end to end: listen → (S5 stand-in: seen) → canticle_ack → echoed, token-only; revalidate then assertCurrent", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "E2E-PAYLOAD");
    await waitFor(() => env.binding.receiver.items.has(a), "the item");
    const { nonce, acks } = await pull(env, fake().cap);
    seenAll(env);
    const { cap, calls } = fake();
    const r = await ack(env, cap, { nonce, ...acks[0]! });
    assert.equal(r.details.ok, true, r.content[0]?.text);
    assert.deepEqual(calls, ["revalidate", "assertCurrent"]);
    assert.match(r.content[0]?.text ?? "", /^\[canticle:ack\] /);
    assert.match(r.content[0]?.text ?? "", /token/);
    assert.match(r.content[0]?.text ?? "", /not that it was in model input/);
    assert.equal(r.details.canticle.already, false);
    assert.equal(r.details.canticle.echo_kind, "canticle_ack");
    assert.equal(JSON.stringify(r).includes("E2E-PAYLOAD"), false, "an ack result carries no payload");
    const row = rowsOf(env)[0]!;
    assert.deepEqual(pick(row, ECHO_FIELDS), [T0, "canticle_ack", null, 0, "prince_encountered"]);
    assert.equal(env.ledger().heard({ ...A, idem: a }), true);
  } finally { await env.close(); }
});

test("ack before seen → not_seen through the tool: nothing written", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "UNSEEN-PAYLOAD");
    await waitFor(() => env.binding.receiver.items.has(a), "the item");
    const { nonce, acks } = await pull(env, fake().cap);
    const n = env.writes.n;
    refusedAs(await ack(env, fake().cap, { nonce, ...acks[0]! }), "not_seen");
    assert.equal(env.writes.n, n);
    noEcho(env);
  } finally { await env.close(); }
});

test("canticle_ack is offered only with the capability: without it, today's tool surface is unchanged", () => {
  const get = () => ({ binding: null, failure: "not started", publish: false });
  assert.ok((TOOL_NAMES as readonly string[]).includes("canticle_ack"), "canticle_ack is a registered tool name");
  assert.equal((READ_TOOLS as readonly string[]).includes("canticle_ack"), false, "and not one of today's read tools");
  for (const ctx of [{}, { sessionKey: DISCORD, sessionId: "s-1" }, { sessionKey: "agent:main:main" }, { agentId: "rune" }]) {
    assert.equal(createTool("canticle_ack" as never, ctx, get), null, JSON.stringify(ctx));
    for (const name of READ_TOOLS) assert.ok(createTool(name, ctx, get), `${name} still offered for ${JSON.stringify(ctx)}`);
  }
  const cap = fake().cap;
  assert.ok(createTool("canticle_ack" as never, ctxOf(cap), get), "offered with a capability");
  for (const ctx of [{ continuingReader: cap }, ctxOf(cap, { sessionKey: "agent:rune:subagent:x" }), ctxOf(cap, { sessionKey: "" })]) {
    assert.equal(createTool("canticle_ack" as never, ctx, get), null, `not offered to ${JSON.stringify((ctx as Obj).sessionKey ?? null)}`);
  }
  const t = createTool("canticle_ack" as never, ctxOf(cap), get)!;
  assert.equal(t.resultContentSource, undefined, "an ack returns host text only");
  assert.equal(t.parameters.additionalProperties, false);
  assert.deepEqual([...(t.parameters.required as string[])].sort(), ["idem", "nonce", "renderedSha256"]);
  const manifest = JSON.parse(readFileSync(join(import.meta.dirname, "..", "openclaw.plugin.json"), "utf8")) as Obj;
  assert.ok(((manifest.contracts as Obj).tools as string[]).includes("canticle_ack"));
  assert.deepEqual((manifest.toolMetadata as Obj).canticle_ack, { optional: true });
});

test("negative (tool): another session's, a malformed, an expired, a revoked or a stale capability is refused, writing nothing", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "CAP-PAYLOAD");
    await waitFor(() => env.binding.receiver.items.has(a), "the item");
    const { nonce, acks } = await pull(env, fake().cap);
    seenAll(env);
    const p = { nonce, ...acks[0]! };
    const n = env.writes.n;
    refusedAs(await ack(env, fake({ sessionKey: "agent:rune:other" }).cap, p), "capability_mismatch");
    refusedAs(await ack(env, fake().cap, p, { sessionId: "s-2" }), "capability_mismatch");
    refusedAs(await ack(env, { ...fake().cap }, p), "capability_invalid");
    refusedAs(await ack(env, fake({ expiresAt: T0 }).cap, p), "capability_not_current");
    refusedAs(await ack(env, fake({}, { revalidate: () => { throw new Error("revoked"); } }).cap, p), "capability_not_current");
    refusedAs(await ack(env, fake({}, { assertCurrent: () => { throw new Error("ended"); } }).cap, p), "capability_not_current");
    // Another generation presenting the same capability id: refused as reuse before the ledger is read.
    refusedAs(await ack(env, fake({ lifecycleRevision: "r-2" }).cap, p, { lifecycleRevision: "r-2" }), "capability_reused");
    // Another capability or run, or another generation with its own capability: the ledger has no such claim.
    refusedAs(await ack(env, fake({ capId: "cap-other" }).cap, p), "ack_unmatched");
    refusedAs(await ack(env, fake({ capId: "cap-run2", runId: "run-wake-2" }).cap, p), "ack_unmatched");
    refusedAs(await ack(env, fake({ capId: "cap-r2", lifecycleRevision: "r-2" }).cap, p, { lifecycleRevision: "r-2" }), "ack_unmatched");
    assert.equal(env.writes.n, n);
    noEcho(env);
  } finally { await env.close(); }
});

test("negative (tool): a wrong nonce, hash or item, or a guess, is ack_unmatched; a duplicate records one echo", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "DUP-A");
    const b = surface(env, 2, "DUP-B");
    await waitFor(() => env.binding.receiver.items.has(a) && env.binding.receiver.items.has(b), "the items");
    const { nonce, acks } = await pull(env, fake().cap);
    seenAll(env);
    const [x, y] = acks as [{ idem: string; renderedSha256: string }, { idem: string; renderedSha256: string }];
    const n = env.writes.n;
    refusedAs(await ack(env, fake().cap, { nonce: `canticle-nonce:${"00".repeat(16)}`, ...x }), "ack_unmatched");
    refusedAs(await ack(env, fake().cap, { nonce, idem: x.idem, renderedSha256: y.renderedSha256 }), "ack_unmatched");
    refusedAs(await ack(env, fake().cap, { nonce, idem: x.idem, renderedSha256: "cd".repeat(32) }), "ack_unmatched");
    refusedAs(await ack(env, fake().cap, { nonce, idem: "j-guess", renderedSha256: x.renderedSha256 }), "ack_unmatched");
    assert.equal(env.writes.n, n);
    noEcho(env);
    const first = await ack(env, fake().cap, { nonce, ...x });
    assert.equal(first.details.ok, true, first.content[0]?.text);
    const m = env.writes.n;
    env.clock.advance(1_000);
    const again = await ack(env, fake().cap, { nonce, ...x }, {}, "ack-2");
    assert.equal(again.details.ok, true, again.content[0]?.text);
    assert.equal(again.details.canticle.already, true);
    assert.equal(env.writes.n, m, "a duplicate ack writes nothing");
    assert.equal(rowsOf(env).find((r) => r.idem === x.idem)?.echoed_at, T0, "one record: the first echo stands");
    assert.equal(rowsOf(env).find((r) => r.idem === y.idem)?.echoed_at, null);
  } finally { await env.close(); }
});

test("negative (tool): after the item is withdrawn or expires, the ack is item_not_on_air", async () => {
  const env = await setup();
  try {
    const gone = surface(env, 1, "GONE-PAYLOAD");
    const short = surface(env, 2, "SHORT-PAYLOAD", 5_000);
    await waitFor(() => env.binding.receiver.items.has(gone) && env.binding.receiver.items.has(short), "the items");
    const { nonce, acks } = await pull(env, fake().cap);
    seenAll(env);
    env.daemon.retract({ key_id: KEY_CAEL, stream: "chatter", seq: 1 });
    await waitFor(() => !env.binding.receiver.items.has(gone), "the retract");
    env.clock.advance(6_000);
    const n = env.writes.n;
    for (const x of acks) refusedAs(await ack(env, fake().cap, { nonce, ...x }), "item_not_on_air");
    assert.equal(env.writes.n, n);
    noEcho(env);
  } finally { await env.close(); }
});

test("negative (tool): a claim whose release was refused is never ackable, even with its nonce and a seen receipt", async () => {
  let k = 0;
  const env = await setup({ nonce: () => `canticle-nonce:${(++k).toString(16).padStart(32, "0")}` });
  try {
    const a = surface(env, 1, "WITHHELD-PAYLOAD");
    await waitFor(() => env.binding.receiver.items.has(a), "the item");
    const t = toolOf(env, "canticle_listen", ctxOf(fake({}, { assertCurrent: () => { throw new Error("ended"); } }).cap))!;
    const r = await t.execute("call-1", {});
    assert.equal(r.details.ok, false);
    assert.equal(JSON.stringify(r).includes("WITHHELD-PAYLOAD"), false);
    assert.equal(env.nonces.length, 1, "the claim was made under one nonce");
    const row = rowsOf(env)[0]!;
    assert.equal(row.status, "claimed");
    seenAll(env); // even if a host wrongly settled it as seen
    refusedAs(await ack(env, fake().cap, { nonce: env.nonces[0], idem: row.idem, renderedSha256: row.source.renderedSha256 }), "claim_not_released");
    noEcho(env);
  } finally { await env.close(); }
});

test("negative (tool): a stopped ledger is ledger_not_durable; after its reload the claim is claim_not_acknowledged", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "STOP-A");
    const b = surface(env, 2, "STOP-B");
    await waitFor(() => env.binding.receiver.items.has(a) && env.binding.receiver.items.has(b), "the items");
    const { nonce, acks } = await pull(env, fake().cap);
    seenAll(env);
    env.writes.fail = () => new WriteOutcomeUnknown("rename unknown");
    // The ack whose own write stopped the ledger says its outcome is unknown, never "nothing changed".
    const unknown = await ack(env, fake().cap, { nonce, ...acks[0]! });
    assert.equal(unknown.details.canticle.refused, "ledger_not_durable");
    assert.match(unknown.content[0]?.text ?? "", /^\[canticle:refused\] canticle_ack: ledger_not_durable: .*may or may not be recorded/);
    assert.equal(/Nothing changed/.test(unknown.content[0]?.text ?? ""), false);
    env.writes.fail = null;
    const n = env.writes.n;
    refusedAs(await ack(env, fake().cap, { nonce, ...acks[1]! }), "ledger_not_durable");
    assert.equal(env.writes.n, n, "nothing written while stopped");
    env.ledger().reload();
    refusedAs(await ack(env, fake().cap, { nonce, ...acks[1]! }), "claim_not_acknowledged");
    assert.equal(rowsOf(env).find((r) => r.idem === acks[1]!.idem)?.echoed_at, null);
  } finally { await env.close(); }
});

test("negative (tool): an ack naming model_seen or any other layer is bad_param; the row keeps its receipts", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "LAYER-PAYLOAD");
    await waitFor(() => env.binding.receiver.items.has(a), "the item");
    const { nonce, acks } = await pull(env, fake().cap);
    const before = rowsOf(env)[0]!;
    const n = env.writes.n;
    for (const extra of [{ layer: "model_seen" }, { model_seen: true }, { seen: true }, { seen_known: 1 }, { echo_kind: "model_input" }, { layer: "prince_encountered" }]) {
      refusedAs(await ack(env, fake().cap, { nonce, ...acks[0]!, ...extra }), "bad_param");
    }
    for (const bad of [{}, { nonce }, { nonce: 1, ...acks[0]! }, { nonce, idem: acks[0]!.idem, renderedSha256: "XYZ" }]) {
      refusedAs(await ack(env, fake().cap, bad), "bad_param");
    }
    assert.equal(env.writes.n, n);
    assert.deepEqual(rowsOf(env)[0], before);
    assert.equal(before.seen_known, 0, "model_seen stays unknown: nothing in S3 writes it");
  } finally { await env.close(); }
});
