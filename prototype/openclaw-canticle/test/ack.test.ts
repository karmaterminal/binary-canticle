// bc#161 Option A, slice S3: canticle_ack and the heard predicate. A continuing-reader result carries a per-result
// nonce (the ledger keeps only its sha256). A later model action names that nonce with one released item's idem and
// rendered sha256. The ledger then writes one separate token-scoped encounter receipt for that result (frond-ear#172's
// shape: `layer: "prince_encountered"`, `scope: "token"`, bound to the nonce's sha256, the claim, the generation and
// the capability, with no item or byte field). The item rows are untouched: each keeps its own item-level layer
// (durable_queued, host_returned, model_seen from S5), never prince_encountered (🌿's ruling, 12-01). An ack is never
// evidence that anything reached model input, and it is refused (`not_seen`) until host settlement (S5) has some row of
// its result model-seen (claimSeen, claim-level, whichever item it names). heard() is claimed ∧ seen (that item
// included) ∧ echoed (the result's token receipt, no earlier than that item's own seen), in one incarnation.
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
type Encounter = Record<string, unknown> & { id: string; claim_id: string; layer: string; scope: string };
type Ledger = ExposureLedger & {
  echo(r: Echo, now: number): { claimId: string; encounterId: string; already: boolean };
  encountersFor(k: Incarnation): Encounter[];
  echoTarget(r: Echo, now: number): ExposureRow;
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
/** A token receipt's fields: frond-ear#172's canticle_encounters names where they fit, and no item or byte field. */
const ENCOUNTER_FIELDS = [
  "id", "layer", "scope", "session_key", "session_id", "lifecycle_revision", "cap_id", "run_id", "claim_id", "nonce_sha256",
  "ordered_by", "echoed_at", "echo_kind", "echo_boundary", "echo_boundary_known",
].sort();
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

test("a correct ack (idem + renderedSha256 + nonce) → one token receipt, echo_kind canticle_ack, with its bindings", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { claimId, rows } = await released(ledger, root);
    const first = rows[0]!;
    const r = ledger.echo(echoOf(first), T0 + 5);
    assert.equal(r.claimId, claimId);
    assert.equal(r.already, false);
    assert.match(r.encounterId, /^canticle-encounter:[0-9a-f-]{36}$/);
    const enc = ledger.encountersFor(A);
    assert.equal(enc.length, 1, "exactly one token receipt");
    assert.deepEqual(Object.keys(enc[0]!).sort(), ENCOUNTER_FIELDS);
    assert.deepEqual(enc[0], {
      id: r.encounterId, layer: "prince_encountered", scope: "token",
      session_key: A.sessionKey, session_id: A.sessionId, lifecycle_revision: A.lifecycleRevision,
      cap_id: "cap-1", run_id: "run-wake-1", claim_id: claimId, nonce_sha256: sha256(NONCE),
      ordered_by: "released_seen", echoed_at: T0 + 5, echo_kind: "canticle_ack", echo_boundary: null, echo_boundary_known: 0,
    });
    // No item or byte claim: the receipt names no item, rendered hash or source.
    const text = JSON.stringify(enc);
    for (const row of rows) {
      assert.equal(text.includes(row.idem), false, "the receipt names an item");
      assert.equal(text.includes(row.source.renderedSha256), false, "the receipt names an item's bytes");
    }
    assert.equal(text.includes(NONCE), false, "the receipt keeps only the nonce's sha256");
    // Durable: a fresh instance reads it back; another incarnation never sees it.
    assert.deepEqual(open(root).encountersFor(A), enc);
    assert.deepEqual(ledger.encountersFor({ ...A, lifecycleRevision: "r-2" }), []);
  } finally { removeDir(root); }
});

test("an ack leaves every item row unchanged: its layer stays model_seen, never prince_encountered, and no echo_* on it", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { rows } = await released(ledger, root);
    const before = ledger.rowsFor(A);
    assert.ok(before.every((row) => row.layer === "model_seen"), "control: S5's stand-in made the rows model_seen");
    ledger.echo(echoOf(rows[0]!), T0 + 5);
    assert.deepEqual(ledger.rowsFor(A), before, "layer, offered_*, seen_* and echo_* as they were");
    for (const row of open(root).rowsFor(A)) {
      assert.equal(row.layer, "model_seen");
      assert.deepEqual(pick(row, ECHO_FIELDS), [null, null, null, 0, "model_seen"]);
    }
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
    // b's ack names the same token: the result's receipt exists already, and b is still not seen.
    assert.equal(ledger.echo(echoOf(b), T0 + 6).already, true);
    assert.equal(heard(b.idem), false);
    assert.equal(heard(a.idem, { ...A, lifecycleRevision: "r-2" }), false, "another incarnation never sees it heard");
    assert.equal(heard(a.idem, { ...A, sessionId: "s-2" }), false);
    assert.equal(heard("no-such-item"), false);
    // heardOf is the same predicate over one row and the receipts.
    const rows = ledger.rowsFor(A);
    const enc = ledger.encountersFor(A);
    const heardOf = ledgerModule.heardOf as unknown as (row: ExposureRow, encounters: readonly Encounter[]) => boolean;
    assert.deepEqual(rows.map((r) => heardOf(r, enc)), rows.map((r) => r.idem === a.idem));
    assert.equal(heardOf({ ...rows.find((r) => r.idem === a.idem)!, seen_known: 0 }, enc), false);
    assert.equal(heardOf(rows.find((r) => r.idem === a.idem)!, []), false, "no receipt, not heard");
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
    assert.deepEqual(ledger.encountersFor(A), []);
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
    assert.deepEqual(ledger.encountersFor(A), []);
  } finally { removeDir(root); }
});

test("negative: a duplicate ack is idempotent: one token receipt, no second write or encounter", async () => {
  const root = tempDir();
  try {
    const writes: Writes = { n: 0, fail: null };
    const ledger = open(root, writes);
    const { claimId, rows } = await released(ledger, root);
    const [row, sibling] = rows as [Row, Row];
    const first = ledger.echo(echoOf(row), T0 + 5);
    assert.equal(first.already, false);
    const n = writes.n;
    const disk = readFileSync(fileOf(root), "utf8");
    assert.deepEqual(ledger.echo(echoOf(row), T0 + 9), { claimId, encounterId: first.encounterId, already: true });
    // An ack naming another item of the same result names the same token: still one receipt.
    assert.deepEqual(ledger.echo(echoOf(sibling), T0 + 10), { claimId, encounterId: first.encounterId, already: true });
    assert.equal(writes.n, n, "a duplicate writes nothing");
    assert.equal(readFileSync(fileOf(root), "utf8"), disk);
    const enc = ledger.encountersFor(A);
    assert.equal(enc.length, 1, "one receipt");
    assert.equal(enc[0]?.echoed_at, T0 + 5, "the first stands");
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
    assert.deepEqual(ledger.encountersFor(A), []);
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
    assert.deepEqual(open(root).encountersFor(A), []);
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
      assert.deepEqual(ledger.encountersFor(A), [], close);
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
    assert.deepEqual(ledger.encountersFor(A), [], "memory keeps what the disk has");
    assert.deepEqual(open(root).encountersFor(A), []);
    // A write of unknown outcome stops the instance: every later ack refuses, writing nothing.
    writes.fail = () => new WriteOutcomeUnknown("rename unknown");
    assert.throws(() => ledger.echo(echoOf(a), T0 + 6), /\bledger_not_durable\b/);
    writes.fail = null;
    const n = writes.n;
    assert.throws(() => ledger.echo(echoOf(b), T0 + 7), /\bledger_not_durable\b/);
    assert.throws(() => ledger.echoTarget(echoOf(b), T0 + 7), /\bledger_not_durable\b/);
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
    assert.deepEqual(ledger.encountersFor(A), []);
  } finally { removeDir(root); }
});

test("load refuses an item row reading prince_encountered or carrying an echo, and a malformed token receipt", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { rows } = await released(ledger, root);
    ledger.echo(echoOf(rows[0]!), T0 + 5);
    const file = JSON.parse(readFileSync(fileOf(root), "utf8")) as { rows: Record<string, unknown>[]; encounters: Record<string, unknown>[] };
    assert.equal(file.encounters.length, 1, "the receipt is in the ledger file, beside the rows");
    const put = (row: Obj, enc: Obj | null = {}): void => writeFileSync(fileOf(root), JSON.stringify({
      ...file, rows: [{ ...file.rows[0], ...row }, file.rows[1]], encounters: enc === null ? [] : [{ ...file.encounters[0], ...enc }],
    }));
    const seen = { offered_at: T0 + 1, seen_at: T0 + 1, seen_known: 1, model_input_sha256: H };
    const refused: [string, Obj, Obj | null][] = [
      ["an item row reading prince_encountered", { ...seen, layer: "prince_encountered" }, {}],
      ["an item row with an echo, even seen", { ...seen, echoed_at: T0 + 3, echo_kind: "canticle_ack", layer: "model_seen" }, {}],
      ["an echo on an unseen row", { seen_at: null, seen_known: 0, model_input_sha256: null, offered_at: T0 + 1, echoed_at: T0 + 3, echo_kind: "canticle_ack", layer: "host_returned" }, {}],
      ["a bad nonce hash on a row", { nonce_sha256: "not-a-hash" }, {}],
      ["a receipt with an item-level layer", {}, { layer: "model_seen" }],
      ["a receipt with an item scope", {}, { scope: "item" }],
      ["a receipt naming an item", {}, { idem: rows[0]!.idem }],
      ["a receipt missing a binding", {}, { nonce_sha256: undefined }],
      ["a receipt for no claim in the ledger", {}, { claim_id: `canticle-claim:${"0".repeat(8)}-0000-0000-0000-${"0".repeat(12)}` }],
      ["a receipt whose bindings differ from its claim's", {}, { lifecycle_revision: "r-2" }],
      ["a receipt with another nonce", {}, { nonce_sha256: "cd".repeat(32) }],
      ["a receipt with another echo kind", {}, { echo_kind: "hear" }],
    ];
    for (const [name, row, enc] of refused) {
      put(row, enc);
      assert.throws(() => open(root), /invalid canticle exposure ledger/, name);
    }
    writeFileSync(fileOf(root), JSON.stringify({ ...file, encounters: [file.encounters[0], { ...file.encounters[0], id: "canticle-encounter:00000000-0000-0000-0000-000000000000" }] }));
    assert.throws(() => open(root), /invalid canticle exposure ledger/, "two receipts for one claim");
    const { encounters: _e, ...noEncounters } = file;
    writeFileSync(fileOf(root), JSON.stringify(noEncounters));
    assert.throws(() => open(root), /invalid canticle exposure ledger/, "a file with no encounters list");
    writeFileSync(fileOf(root), JSON.stringify(file));
    assert.equal(open(root).encountersFor(A).length, 1, "control: the genuine file loads");
  } finally { removeDir(root); }
});

// 🪨's hold on df4b1ca4: a receipt must not load beside a claim that nothing seen. The predicate, the same at load and
// at ack time: the receipt's claim has at least one row S5 settled model-seen. The receipt names no item, so "the row
// the ack named" cannot be checked at load; the token's receipt stands on the result having reached model input
// (some item of it seen), and heard() still needs each item's own seen.
test("load: a token receipt beside a claim whose rows are all unseen is refused; one seen row of that claim loads", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { claimId } = await ledger.claim(request(), T0);
    ledger.markReleased(claimId);
    const [a, b] = ledger.rowsFor(A) as [Row, Row];
    standInSeen(ledger, root, claimId, [a.idem]);
    ledger.echo(echoOf(a), T0 + 5);
    // A second claim, all seen, in the same incarnation: its seen rows never stand in for the first claim's.
    const other = `canticle-nonce:${"77".repeat(16)}`;
    const { claimId: c2 } = await ledger.claim(request({ nonceSha256: sha256(other), toolCallId: "call-2" }, [3, 4]), T0);
    standInSeen(ledger, root, c2);
    const file = JSON.parse(readFileSync(fileOf(root), "utf8")) as { rows: ExposureRow[] } & Obj;
    const unseen = (r: ExposureRow): ExposureRow => ({ ...r, seen_at: null, seen_known: 0, model_input_sha256: null, layer: r.offered_at === null ? "durable_queued" : "host_returned" });
    const seen = (r: ExposureRow): ExposureRow => ({ ...r, offered_at: T0 + 1, seen_at: T0 + 1, seen_known: 1, model_input_sha256: H, layer: "model_seen" });
    const withRows = (f: (r: ExposureRow) => ExposureRow): void => writeFileSync(fileOf(root), JSON.stringify({ ...file, rows: file.rows.map(f) }));
    // The acked row unseen too: every row of the receipt's claim is unseen.
    withRows((r) => (r.claim_id === claimId ? unseen(r) : r));
    assert.throws(() => open(root), /invalid canticle exposure ledger/, "a receipt beside an all-unseen claim");
    // Control: the file as written (the acked row seen) loads.
    writeFileSync(fileOf(root), JSON.stringify(file));
    assert.equal(open(root).encountersFor(A).length, 1);
    // Control for the predicate: the acked row unseen but its sibling seen loads (some row of the claim is seen).
    withRows((r) => (r.idem === a.idem ? unseen(r) : r.idem === b.idem ? seen(r) : r));
    assert.equal(open(root).encountersFor(A).length, 1, "one seen row of the claim is enough");
  } finally { removeDir(root); }
});

test("ack: the same predicate at ack time: a result with a seen item takes the ack; one with none is not_seen", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { claimId } = await ledger.claim(request(), T0);
    ledger.markReleased(claimId);
    const [a, b] = ledger.rowsFor(A) as [Row, Row];
    assert.throws(() => ledger.echo(echoOf(b), T0 + 4), /\bnot_seen\b/, "no item of the result seen");
    standInSeen(ledger, root, claimId, [a.idem]);
    // The ack names b, which was not included in model input; a was. The token's receipt is written, b is not heard.
    const r = ledger.echo(echoOf(b), T0 + 5);
    assert.equal(r.already, false);
    assert.equal(ledger.encountersFor(A).length, 1);
    assert.equal(ledger.heard({ ...A, idem: b.idem }), false, "heard() still needs the item's own seen");
    assert.equal(ledger.heard({ ...A, idem: a.idem }), true);
    assert.equal(open(root).encountersFor(A).length, 1, "and it loads");
  } finally { removeDir(root); }
});

test("load: the other invariants the ack path keeps: seen only after an offer, one nonce per claim, no receipt boundary", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { rows } = await released(ledger, root);
    ledger.echo(echoOf(rows[0]!), T0 + 5);
    const { claimId: c2 } = await ledger.claim(request({ nonceSha256: sha256(`canticle-nonce:${"77".repeat(16)}`), toolCallId: "call-2" }, [3]), T0);
    void c2;
    const file = JSON.parse(readFileSync(fileOf(root), "utf8")) as { rows: Record<string, unknown>[]; encounters: Record<string, unknown>[] } & Obj;
    const cases: [string, Obj][] = [
      // A seen row with no offer could close abandoned_unoffered or superseded and still stand under a receipt.
      ["a row seen with no offer", { rows: file.rows.map((r, i) => (i === 0 ? { ...r, offered_at: null } : r)) }],
      // claim() refuses a duplicate nonce; a file holding one could bind one receipt's token to two claims.
      ["two claims with one nonce hash", { rows: file.rows.map((r) => ({ ...r, nonce_sha256: sha256(NONCE) })) }],
      // canticle_ack never knows a boundary, so a receipt never carries one.
      ["a receipt with a known boundary", { encounters: [{ ...file.encounters[0], echo_boundary: "c-7", echo_boundary_known: 1 }] }],
      ["a receipt with a known, empty boundary", { encounters: [{ ...file.encounters[0], echo_boundary_known: 1 }] }],
    ];
    for (const [name, over] of cases) {
      writeFileSync(fileOf(root), JSON.stringify({ ...file, ...over }));
      assert.throws(() => open(root), /invalid canticle exposure ledger/, name);
    }
    writeFileSync(fileOf(root), JSON.stringify(file));
    assert.equal(open(root).encountersFor(A).length, 1, "control: the genuine file loads");
  } finally { removeDir(root); }
});

// 🌿's N1 on df4b1ca4: heard() orders the echo after the item's own seen. A token receipt written before a sibling was
// seen never makes that sibling heard; at load and at ack time, the seen row a receipt stands on was seen no later
// than the receipt (seen_at <= echoed_at).
test("N1: heard() needs the item seen no later than the receipt: a sibling seen after it is not heard", async () => {
  for (const [name, bSeenAt, heardB] of [["b seen after the receipt", T0 + 9, false], ["b seen before the receipt", T0 + 2, true], ["b seen at the receipt", T0 + 5, true]] as const) {
    const root = tempDir();
    try {
      const ledger = open(root);
      const { claimId } = await ledger.claim(request(), T0);
      ledger.markReleased(claimId);
      const [a, b] = ledger.rowsFor(A) as [Row, Row];
      standInSeen(ledger, root, claimId, [a.idem], T0 + 1);
      if (bSeenAt <= T0 + 5) standInSeen(ledger, root, claimId, [b.idem], bSeenAt);
      ledger.echo(echoOf(a), T0 + 5);
      if (bSeenAt > T0 + 5) standInSeen(ledger, root, claimId, [b.idem], bSeenAt);
      assert.equal(ledger.heard({ ...A, idem: a.idem }), true, name);
      assert.equal(ledger.heard({ ...A, idem: b.idem }), heardB, name);
      const rows = ledger.rowsFor(A);
      const heardOf = ledgerModule.heardOf as unknown as (row: ExposureRow, encounters: readonly Encounter[]) => boolean;
      assert.equal(heardOf(rows.find((r) => r.idem === b.idem)!, ledger.encountersFor(A)), heardB, `${name}: heardOf`);
      // The later seen is still a valid file: the receipt stands on a, seen before it.
      assert.equal(open(root).heard({ ...A, idem: b.idem }), heardB, `${name}: after a reload`);
    } finally { removeDir(root); }
  }
});

test("N1: at load and at ack, the seen row a receipt stands on was seen no later than the receipt", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { claimId } = await ledger.claim(request(), T0);
    ledger.markReleased(claimId);
    const [a] = ledger.rowsFor(A) as [Row, Row];
    // At ack time: the only seen row was seen after now (a clock step back, or a settlement from the future).
    standInSeen(ledger, root, claimId, [a.idem], T0 + 9);
    assert.throws(() => ledger.echo(echoOf(a), T0 + 5), /\bnot_seen\b/, "seen after the ack's own time");
    ledger.echo(echoOf(a), T0 + 9);
    const file = JSON.parse(readFileSync(fileOf(root), "utf8")) as { encounters: Record<string, unknown>[] } & Obj;
    // At load: the receipt predates every seen row of its claim.
    writeFileSync(fileOf(root), JSON.stringify({ ...file, encounters: [{ ...file.encounters[0], echoed_at: T0 + 8 }] }));
    assert.throws(() => open(root), /invalid canticle exposure ledger/, "a receipt before any seen");
    writeFileSync(fileOf(root), JSON.stringify({ ...file, encounters: [{ ...file.encounters[0], echoed_at: T0 + 9 }] }));
    assert.equal(open(root).encountersFor(A).length, 1, "control: seen at the receipt's own time loads");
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
      // 🪨's ruling (12-01): listen alone never authorizes an ack. These capabilities name both operations.
      bindingRevision: "bind-1", scope: { tool: "canticle_listen", view: "items", ack: "canticle_ack" },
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
  // Settled at the binding's clock now, so before any ack that follows (🌿's N1: an echo counts only after a seen).
  for (const id of new Set(rowsOf(env).filter((r) => r.status === "claimed").map((r) => r.claim_id))) standInSeen(env.ledger(), env.binding.root, id, undefined, env.clock.t);
};
const noEcho = (env: Env): void => {
  assert.ok(rowsOf(env).every((r) => r.echoed_at === null), "no row was echoed");
  assert.deepEqual(env.ledger().encountersFor(A), [], "no token receipt was written");
};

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
    assert.match(r.content[0]?.text ?? "", /not that the item was in model input/);
    assert.equal(r.details.canticle.already, false);
    assert.equal(r.details.canticle.echo_kind, "canticle_ack");
    assert.equal(r.details.canticle.scope, "token");
    assert.equal(JSON.stringify(r).includes("E2E-PAYLOAD"), false, "an ack result carries no payload");
    const row = rowsOf(env)[0]!;
    assert.deepEqual(pick(row, ECHO_FIELDS), [null, null, null, 0, "model_seen"], "the item row keeps its own layer");
    const enc = env.ledger().encountersFor(A);
    assert.equal(enc.length, 1);
    assert.deepEqual([enc[0]?.layer, enc[0]?.scope, enc[0]?.claim_id, enc[0]?.nonce_sha256, enc[0]?.echoed_at, enc[0]?.id],
      ["prince_encountered", "token", row.claim_id, sha256(nonce), T0, r.details.canticle.encounter_id]);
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

// What the model reads must match the claim-level rule (claimSeen): the ack stands on its result having reached model
// input, never on the named item, and it is never itself evidence that any item did (🌿's nit on #215).
test("the model-facing ack text says the claim-level seen rule: result reached model input, not the item; refused until then", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "TEXT-PAYLOAD");
    await waitFor(() => env.binding.receiver.items.has(a), "the item");
    const { r, nonce, acks } = await pull(env, fake().cap);
    const refusal = await ack(env, fake().cap, { nonce, ...acks[0]! });
    refusedAs(refusal, "not_seen");
    const t = toolOf(env, "canticle_ack", ctxOf(fake().cap));
    assert.ok(t);
    const texts = {
      description: t.description,
      line: /^\[canticle:ack\] .*$/m.exec(r.content[0]?.text ?? "")?.[0] ?? "",
      refusal: refusal.content[0]?.text ?? "",
    };
    for (const [where, text] of Object.entries(texts)) {
      assert.doesNotMatch(text, /(the|this) item (was )?in model input|model-input receipt holds this item|recorded it seen/, `${where} still names the item's own seen`);
    }
    for (const where of ["description", "line"] as const) {
      assert.match(texts[where], /not that any item or byte reached your model input/, `${where}: an ack is not model_seen`);
      assert.match(texts[where], /refused \(not_seen\) until the host has recorded that this result reached your model input/, `${where}: claim-level, refused until seen`);
    }
    assert.match(texts.description, /after you have read it/);
    assert.match(texts.description, /an item counts as heard only once its own seen time is no later than the ack/i);
    assert.match(texts.refusal, /the host has not yet recorded that this result reached your model input/);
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

const LISTEN_ONLY = { tool: "canticle_listen", view: "items" };

test("ack authority: a listen-only capability still pulls (S2 unchanged) but canticle_ack refuses it; one naming both acks", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "SCOPE-PAYLOAD");
    await waitFor(() => env.binding.receiver.items.has(a), "the item");
    const listenOnly = fake({ scope: LISTEN_ONLY });
    const { nonce, acks } = await pull(env, listenOnly.cap);
    assert.deepEqual(listenOnly.calls, ["revalidate", "revalidate", "assertCurrent"], "the S2 pull path, unchanged");
    seenAll(env);
    const n = env.writes.n;
    const refused = fake({ scope: LISTEN_ONLY });
    refusedAs(await ack(env, refused.cap, { nonce, ...acks[0]! }), "capability_scope");
    assert.deepEqual(refused.calls, [], "refused before the host is asked: listen does not authorize ack");
    assert.equal(env.writes.n, n);
    noEcho(env);
    // The same run's capability, naming both operations, acks.
    const both = await ack(env, fake().cap, { nonce, ...acks[0]! });
    assert.equal(both.details.ok, true, both.content[0]?.text);
    assert.equal(env.ledger().encountersFor(A).length, 1);
  } finally { await env.close(); }
});

test("ack authority: the scope's ack field is exactly \"canticle_ack\"; anything else is a malformed capability", async () => {
  const env = await setup();
  try {
    const a = surface(env, 1, "SCOPEBAD-PAYLOAD");
    await waitFor(() => env.binding.receiver.items.has(a), "the item");
    const { nonce, acks } = await pull(env, fake().cap);
    seenAll(env);
    for (const scope of [
      { ...LISTEN_ONLY, ack: true }, { ...LISTEN_ONLY, ack: "canticle_listen" }, { ...LISTEN_ONLY, ack: ["canticle_ack"] },
      { ...LISTEN_ONLY, ack: "canticle_ack", extra: 1 }, { tool: "canticle_ack", view: "items" },
    ]) {
      refusedAs(await ack(env, fake({ scope }).cap, { nonce, ...acks[0]! }), "capability_invalid");
      // The pull refuses the same malformed scope: there is no fallback either way.
      const t = toolOf(env, "canticle_listen", ctxOf(fake({ scope, capId: "cap-bad" }).cap))!;
      const r = await t.execute("call-bad", {});
      assert.equal(r.details.canticle.refused, "capability_invalid", JSON.stringify(scope));
    }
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
    const other = await ack(env, fake().cap, { nonce, ...y }, {}, "ack-3");
    assert.equal(other.details.canticle.already, true, "another item of the same result names the same token");
    assert.equal(env.writes.n, m, "a duplicate ack writes nothing");
    const enc = env.ledger().encountersFor(A);
    assert.equal(enc.length, 1, "one token receipt");
    assert.equal(enc[0]?.echoed_at, T0, "the first stands");
    assert.ok(rowsOf(env).every((r) => r.echoed_at === null && r.layer === "model_seen"), "no item row moved");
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
    assert.ok(env.ledger().encountersFor(A).length <= 1, "at most the receipt whose write outcome was unknown");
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
