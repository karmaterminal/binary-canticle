// bc#161 Option A, slice S1: the plugin's own pending/ack exposure ledger. A claim is the durable-queued layer of
// RFC-0002 §0.5 and nothing past it: it never synthesizes an offer, a model-input receipt or an echo, and a row
// belongs to one exact reader generation, never replayed to a successor.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { type ClaimRequest, type ExposureRow, ExposureLedger, type Incarnation } from "../src/exposure-ledger.ts";
import * as ledgerModule from "../src/exposure-ledger.ts";
import { type PayloadSource, payloadSource, sha256 } from "../src/exposure.ts";
import { type HeardFrame, heardFrameOf } from "../src/records.ts";
import { renderFrame } from "../src/render.ts";
import { writeJsonAtomic } from "../src/store.ts";
import { KEY_CAEL, frameFields, removeDir, tempDir } from "./helpers.ts";

const now = 1_790_000_000_000;
const BINDING = "rune";
const SECRET = "payload-bytes-that-must-never-reach-the-ledger";
const A: Incarnation = { sessionKey: "agent:main:discord:channel:1", sessionId: "s-a", lifecycleRevision: "r-1" };

function source(seq: number, run = "run-1"): { source: PayloadSource; rendered: string; text: string } {
  const text = `${SECRET} ${seq}`;
  const frame = heardFrameOf(frameFields({ station: "cael", key_id: KEY_CAEL, stream: "chatter", seq, issued_at: now - 1_000, text })) as HeardFrame;
  const rendered = renderFrame(frame, now);
  return { source: payloadSource(frame, rendered, { run, source: "live", journalSequence: seq, recordSequence: seq }), rendered, text };
}

function request(over: Partial<ClaimRequest> = {}, seqs: number[] = [1, 2]): ClaimRequest {
  const items = seqs.map((s) => source(s));
  const resultText = items.map((i) => i.rendered).join("\n");
  return {
    ...A, capId: "cap-1", runId: "run-wake-1", toolCallId: "call-1",
    resultSha256: sha256(resultText), resultBytes: Buffer.byteLength(resultText), sources: items.map((i) => i.source), ...over,
  };
}

function open(root: string, write?: (path: string, value: unknown) => void): ExposureLedger {
  const ledger = new ExposureLedger(root, BINDING, write ? { write } : {});
  ledger.load();
  return ledger;
}

const ledgerFile = (root: string): string => join(root, "exposure-ledger.json");
function assertNoPayload(text: string): void {
  assert.equal(text.includes(SECRET), false, "payload bytes reached the ledger, an error or a result");
}

test("claim resolves only after a durable write: a kill between the write and the resolve leaves the row claimed", () => {
  const root = tempDir();
  try {
    const child = fileURLToPath(new URL("./exposure-ledger-crash-child.ts", import.meta.url));
    const r = spawnSync(process.execPath, [child, root, BINDING, JSON.stringify(request()), String(now)], { encoding: "utf8" });
    assert.equal(r.signal, "SIGKILL", `the child was not killed at the write: status ${r.status} stderr ${r.stderr}`);
    assert.equal(r.stdout, "written\n", "the claim resolved before the process died");
    const rows = open(root).rowsFor(A);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map((x) => x.status), ["claimed", "claimed"]);
    assert.deepEqual(rows.map((x) => x.claimed_at), [now, now]);
    assertNoPayload(readFileSync(ledgerFile(root), "utf8"));
  } finally { removeDir(root); }
});

test("claim resolves only after a durable write: the promise is unsettled while the write runs", async () => {
  const root = tempDir();
  try {
    let settled = false, writes = 0;
    const ledger = open(root, (path, value) => {
      assert.equal(settled, false, "the claim settled before its write");
      writes += 1;
      writeJsonAtomic(path, value);
    });
    const p = ledger.claim(request(), now).then((r) => { settled = true; return r; });
    const { claimId } = await p;
    assert.equal(writes, 1);
    assert.equal(typeof claimId, "string");
    assert.deepEqual(open(root).rowsFor(A).map((x) => x.claim_id), [claimId, claimId]);
  } finally { removeDir(root); }
});

test("rows bind the full generation: each key field is part of the row's identity, and incarnation B never sees A's rows", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    await ledger.claim({ ...request({}, [1]), sources: [source(1, "run-1").source, source(2, "run-2").source] }, now);
    const [one, two] = ledger.rowsFor(A);
    assert.ok(one && two);
    assert.deepEqual(
      [one.session_key, one.session_id, one.lifecycle_revision, one.cap_id, one.run_id, one.tool_call_id, one.receiver_run],
      [A.sessionKey, A.sessionId, A.lifecycleRevision, "cap-1", "run-wake-1", "call-1", "run-1"],
    );
    assert.equal(two.receiver_run, "run-2");
    const full = { ...A, capId: "cap-1", runId: "run-wake-1", toolCallId: "call-1", receiverRun: "run-1" };
    assert.equal(ledger.rowsFor(full).length, 1);
    for (const field of Object.keys(full) as (keyof typeof full)[]) {
      assert.equal(ledger.rowsFor({ ...full, [field]: `${full[field]}-other` }).length, 0, `${field} is not part of the row key`);
    }
    // Incarnation B: the same key after a reset (another session id) or a same-ID rotation (another revision).
    for (const b of [{ ...A, sessionId: "s-b" }, { ...A, lifecycleRevision: "r-2" }]) {
      assert.deepEqual(ledger.rowsFor(b), []);
      assert.deepEqual(ledger.pending(b), []);
      assert.deepEqual(open(root).rowsFor(b), []);
    }
  } finally { removeDir(root); }
});

test("rows bind the full generation: a claim missing any key field is refused and writes nothing", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const missing: Partial<ClaimRequest>[] = [
      { sessionKey: "" }, { sessionId: "" }, { lifecycleRevision: "" }, { capId: "" }, { runId: "" }, { toolCallId: "" },
      { sessionId: undefined as unknown as string }, { lifecycleRevision: 7 as unknown as string },
      { sources: [] },
      { sources: [{ ...source(1).source, receiver: { ...source(1).source.receiver, run: "" } }] },
      { sources: [source(1).source, source(1).source] },
      { resultSha256: "not-a-digest" },
    ];
    for (const over of missing) {
      await assert.rejects(ledger.claim(request(over), now), (e: Error) => { assertNoPayload(e.message); return true; });
    }
    assert.equal(existsSync(ledgerFile(root)), false);
    assert.deepEqual(ledger.rowsFor(A), []);
  } finally { removeDir(root); }
});

const VOCABULARY = [
  "claimed_at",
  "offered_at", "offer_boundary", "offer_boundary_known",
  "seen_at", "seen_known", "model_input_sha256",
  "echoed_at", "echo_kind", "echo_boundary", "echo_boundary_known",
  "layer",
];

test("vocabulary: a row carries frond-ear's claimed/offered/echoed fields, the model-seen fields and its layer", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const one = source(1); // render once: each render carries its own wrapper id
    await ledger.claim(request({ sources: [one.source] }), now);
    const [row] = ledger.rowsFor(A);
    assert.ok(row);
    for (const field of VOCABULARY) assert.ok(Object.hasOwn(row, field), `row lacks ${field}`);
    assert.deepEqual(Object.keys(row).sort(), [
      ...VOCABULARY,
      "claim_id", "session_key", "session_id", "lifecycle_revision", "cap_id", "run_id", "tool_call_id", "receiver_run",
      "idem", "source", "result_sha256", "result_bytes", "status", "orphaned_at", "abandoned_at",
    ].sort());
    assert.equal(row.idem, one.source.idem);
    assert.deepEqual(row.source, one.source);
    assert.equal(row.source.renderedSha256, sha256(one.rendered));
    assert.equal(row.source.sourceBody?.textSha256, sha256(one.text));
    assertNoPayload(readFileSync(ledgerFile(root), "utf8"));
  } finally { removeDir(root); }
});

function assertOnlyClaimed(row: ExposureRow): void {
  assert.equal(row.status, "claimed");
  assert.equal(row.layer, "durable_queued");
  assert.equal(row.claimed_at, now);
  assert.deepEqual(
    [row.offered_at, row.offer_boundary, row.offer_boundary_known, row.seen_at, row.seen_known, row.model_input_sha256,
      row.echoed_at, row.echo_kind, row.echo_boundary, row.echo_boundary_known, row.orphaned_at, row.abandoned_at],
    [null, null, 0, null, 0, null, null, null, null, 0, null, null],
  );
}

test("claim synthesizes nothing: no offered, seen or echoed; restart keeps the row claimed with no replay to a successor", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    await ledger.claim(request(), now);
    for (const row of ledger.rowsFor(A)) assertOnlyClaimed(row);
    const restarted = open(root);
    const rows = restarted.rowsFor(A);
    assert.equal(rows.length, 2);
    for (const row of rows) assertOnlyClaimed(row);
    assert.deepEqual(rows, ledger.rowsFor(A));
    assert.deepEqual(restarted.pending({ ...A, sessionId: "s-successor" }), []);
    assert.deepEqual(restarted.rowsFor({ ...A, lifecycleRevision: "r-successor" }), []);
  } finally { removeDir(root); }
});

test("reset keeps pending: the incarnation's rows are marked orphaned_incarnation, not deleted; other incarnations are untouched", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const C = { ...A, lifecycleRevision: "r-0" };
    await ledger.claim(request(), now);
    await ledger.claim(request({ ...C, toolCallId: "call-c" }, [3]), now);
    ledger.reset(A, now + 10);
    const rows = open(root).rowsFor(A);
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.equal(row.status, "orphaned_incarnation");
      assert.equal(row.orphaned_at, now + 10);
      assert.deepEqual([row.offered_at, row.seen_known, row.echoed_at, row.layer], [null, 0, null, "durable_queued"]);
    }
    assert.equal(open(root).pending(A).length, 2, "an orphaned row is still pending: its exposure is unknown, not closed");
    const [c] = open(root).rowsFor(C);
    assert.ok(c);
    assertOnlyClaimed(c);
  } finally { removeDir(root); }
});

test("capability death closes unoffered claims as terminal abandoned_unoffered", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    await ledger.claim(request(), now);
    await ledger.claim(request({ capId: "cap-2", toolCallId: "call-2" }, [3]), now);
    ledger.endCapability("cap-1", now + 20);
    const after = open(root);
    for (const row of after.rowsFor({ ...A, capId: "cap-1" })) {
      assert.equal(row.status, "abandoned_unoffered");
      assert.equal(row.abandoned_at, now + 20);
      assert.deepEqual([row.offered_at, row.seen_at, row.echoed_at], [null, null, null]);
    }
    assert.deepEqual(after.pending(A).map((x) => x.cap_id), ["cap-2"], "an abandoned row is not pending");
    // Terminal: a later reset or a second death does not reopen or move it.
    after.reset(A, now + 30);
    after.endCapability("cap-1", now + 40);
    for (const row of open(root).rowsFor({ ...A, capId: "cap-1" })) {
      assert.deepEqual([row.status, row.abandoned_at, row.orphaned_at], ["abandoned_unoffered", now + 20, null]);
    }
    const [other] = open(root).rowsFor({ ...A, capId: "cap-2" });
    assert.deepEqual([other?.status, other?.orphaned_at], ["orphaned_incarnation", now + 30]);
  } finally { removeDir(root); }
});

test("capability death after a reset closes the orphaned unoffered rows too, so pending rows cannot pile up", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    await ledger.claim(request(), now);
    ledger.reset(A, now + 10);
    ledger.endCapability("cap-1", now + 20);
    const rows = open(root).rowsFor(A);
    assert.deepEqual(rows.map((x) => [x.status, x.orphaned_at, x.abandoned_at]),
      [["abandoned_unoffered", now + 10, now + 20], ["abandoned_unoffered", now + 10, now + 20]]);
    assert.deepEqual(open(root).pending(A), []);
  } finally { removeDir(root); }
});

test("control: capability death leaves an offered row alone (only a claim never offered is abandoned)", async () => {
  const root = tempDir();
  try {
    await open(root).claim(request({}, [1]), now);
    // A later slice's host settlement records the offer; stand it in by editing the durable file.
    const file = JSON.parse(readFileSync(ledgerFile(root), "utf8")) as { rows: ExposureRow[] };
    file.rows[0]!.offered_at = now + 5;
    file.rows[0]!.layer = "host_returned";
    writeFileSync(ledgerFile(root), JSON.stringify(file));
    const ledger = open(root);
    ledger.endCapability("cap-1", now + 20);
    const [row] = open(root).rowsFor(A);
    assert.deepEqual([row?.status, row?.abandoned_at, row?.offered_at], ["claimed", null, now + 5]);
  } finally { removeDir(root); }
});

test("negative control: a failed write rejects the claim and leaves nothing behind", async () => {
  const root = tempDir();
  try {
    let fail = true;
    const ledger = open(root, (path, value) => {
      if (fail) throw new Error(`disk full writing ${path}`);
      writeJsonAtomic(path, value);
    });
    await assert.rejects(ledger.claim(request(), now), (e: Error) => { assertNoPayload(`${e.message} ${String(e.cause)}`); return true; });
    assert.deepEqual(ledger.rowsFor(A), [], "a rejected claim kept rows in memory");
    assert.equal(existsSync(ledgerFile(root)), false);
    fail = false;
    await ledger.claim(request({ toolCallId: "call-2" }, [3]), now);
    assert.deepEqual(open(root).rowsFor(A).map((x) => x.tool_call_id), ["call-2"], "the failed claim's rows were written later");
    // The same holds for the closing transitions: a failed write leaves memory as the disk has it.
    fail = true;
    assert.throws(() => ledger.reset(A, now + 10));
    assert.throws(() => ledger.endCapability("cap-1", now + 10));
    assert.deepEqual(ledger.rowsFor(A).map((x) => x.status), ["claimed"]);
    assert.deepEqual(open(root).rowsFor(A).map((x) => x.status), ["claimed"]);
  } finally { removeDir(root); }
});

test("load refuses another binding's or a malformed ledger", async () => {
  const root = tempDir();
  try {
    await open(root).claim(request({}, [1]), now);
    assert.throws(() => new ExposureLedger(root, "other").load(), /exposure ledger/);
    const file = JSON.parse(readFileSync(ledgerFile(root), "utf8")) as { rows: Record<string, unknown>[] };
    file.rows[0]!.status = "heard";
    writeFileSync(ledgerFile(root), JSON.stringify(file));
    assert.throws(() => new ExposureLedger(root, BINDING).load(), /exposure ledger/);
  } finally { removeDir(root); }
});

// 🪨's review of bc#212 at e46a9ca4: a source that passes the field checks but carries extra fields must never put those
// bytes on disk. The strict check refuses it by name; the projection is the guarantee if a check were ever missed.
const MARKER = "forged-marker-5f3a9c0e-not-a-hash";
const HEX = "ab".repeat(32);
function forgeries(s: PayloadSource): [string, PayloadSource][] {
  const withExtra = (o: object, key: string): never => ({ ...o, [key]: MARKER }) as never;
  return [
    ["text", withExtra(s, "text")],
    ["body", withExtra(s, "body")],
    ["payload", withExtra(s, "payload")],
    ["sourceBody.text", { ...s, sourceBody: withExtra(s.sourceBody!, "text") }],
    ["receiver.payload", { ...s, receiver: withExtra(s.receiver, "payload") }],
    ["times.body", { ...s, times: withExtra(s.times, "body") }],
    ["flags.text", { ...s, flags: withExtra(s.flags, "text") }],
    ["item.payload", { ...s, item: withExtra(s.item, "payload") }],
    ["root.text", { ...s, root: withExtra({ key_id: KEY_CAEL, epoch: 1, stream_id: 1, seq: 1 }, "text") }],
    ["bodyRef.payload", { ...s, bodyRef: withExtra({ url: "https://example.invalid/b", sha256: HEX, size: 1 }, "payload") }],
  ];
}

function occurrences(haystack: Buffer, needle: string): number {
  let n = 0;
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + 1)) n += 1;
  return n;
}

test("forged source: an added text/body/payload field, top-level or nested, is refused by name and nothing reaches disk", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const good = source(1);
    await ledger.claim(request({ sources: [good.source] }), now);
    const before = readFileSync(ledgerFile(root));
    const outcomes: [string, string][] = [];
    for (const [path, forged] of forgeries(good.source)) {
      try {
        await ledger.claim(request({ toolCallId: `forged-${path}`, sources: [forged] }), now);
        outcomes.push([path, "accepted"]);
      } catch (e) {
        outcomes.push([path, (e as Error).message]);
      }
    }
    // The disk first, so a build that stores forged fields fails here on the bytes themselves.
    const bytes = readFileSync(ledgerFile(root));
    assert.equal(occurrences(bytes, MARKER), 0, "forged payload bytes reached the ledger file");
    assert.equal(occurrences(bytes, good.source.renderedSha256), 1, "positive control: the scan finds the real row's hash");
    assert.deepEqual(bytes, before, "a refused claim rewrote the ledger");
    for (const [path, message] of outcomes) {
      assert.equal(message.includes(MARKER), false);
      assert.match(message, new RegExp(`unknown field ${path.replace(".", "\\.")}$`), `refusal does not name ${path}`);
    }
    assert.deepEqual(open(root).rowsFor(A).map((x) => x.tool_call_id), ["call-1"]);
  } finally { removeDir(root); }
});

test("forged source: claim persists a field-by-field projection, never the caller's object", async () => {
  const good = source(1).source;
  const allowed = Object.keys(good).sort();
  for (const [path, forged] of forgeries(good)) {
    const projected = ledgerModule.projectSource(forged);
    assert.equal(JSON.stringify(projected).includes(MARKER), false, `projection kept ${path}`);
    assert.deepEqual(Object.keys(projected).sort(), allowed);
    for (const k of ["item", "flags", "times", "sourceBody", "receiver"] as const) assert.notEqual(projected[k], forged[k]);
  }
  assert.deepEqual(ledgerModule.projectSource(good), good, "projection drops a known field");
  // Through claim: editing the caller's object afterwards cannot reach the stored row.
  const root = tempDir();
  try {
    const ledger = open(root);
    const mine = structuredClone(good);
    await ledger.claim(request({ sources: [mine] }), now);
    (mine.receiver as Record<string, unknown>).payload = MARKER;
    assert.equal(JSON.stringify(ledger.rowsFor(A)).includes(MARKER), false);
  } finally { removeDir(root); }
});

test("forged source: load refuses a ledger whose stored source carries an extra field", async () => {
  const root = tempDir();
  try {
    await open(root).claim(request({}, [1]), now);
    const file = JSON.parse(readFileSync(ledgerFile(root), "utf8")) as { rows: { source: { sourceBody: Record<string, unknown> } }[] };
    file.rows[0]!.source.sourceBody.text = MARKER;
    writeFileSync(ledgerFile(root), JSON.stringify(file));
    assert.throws(() => new ExposureLedger(root, BINDING).load(), (e: Error) => /exposure ledger/.test(e.message) && !e.message.includes(MARKER));
  } finally { removeDir(root); }
});
