// bc#161 Option A, slice S1: the plugin's own pending/ack exposure ledger. A claim is the durable-queued layer of
// RFC-0002 §0.5 and nothing past it: it never synthesizes an offer, a model-input receipt or an echo, and a row
// belongs to one exact reader generation, never replayed to a successor.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { type ClaimRequest, type ExposureRow, ExposureLedger, type Incarnation, ROW_MAX } from "../src/exposure-ledger.ts";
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
    ...A, capId: "cap-1", runId: "run-wake-1", toolCallId: "call-1", nonceSha256: sha256(`canticle-nonce:${randomUUID()}`),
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
      "idem", "source", "result_sha256", "result_bytes", "nonce_sha256", "status", "orphaned_at", "abandoned_at",
    ].sort());
    assert.equal(row.idem, one.source.idem);
    assert.deepEqual(row.source, ledgerModule.projectSource(one.source)); // a string ctype is kept as its sha256 (B2)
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
  assert.deepEqual(ledgerModule.projectSource(good), {
    ...good,
    sourceBody: { ctype: null, ctypeSha256: sha256(String(good.sourceBody!.ctype)), size: good.sourceBody!.size, sha256: good.sourceBody!.sha256, textSha256: good.sourceBody!.textSha256 },
    bodyRef: null,
  }, "projection drops or alters a known field");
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

// 🌿's review of bc#212 at ec847846: B1 a short write, B2 text shown inside the payload fence, B3 rows whose layer
// and receipt flags their evidence does not back; N1-N6.

// The fs module object that node:fs's named exports mirror. Patching it and syncing the builtin exports reaches the
// store's own `writeSync`/`fsyncSync` with no seam in the code. A claim writes synchronously, so the patch is held
// only while claim() runs up to its returned promise.
const fsCjs = createRequire(import.meta.url)("node:fs") as typeof import("node:fs");
const realWrite = fsCjs.writeSync, realFsync = fsCjs.fsyncSync, realRename = fsCjs.renameSync;
function patchFs<T>(patch: { writeSync?: unknown; fsyncSync?: unknown; renameSync?: unknown }, run: () => T): T {
  Object.assign(fsCjs, patch); syncBuiltinESMExports();
  try { return run(); } finally { Object.assign(fsCjs, { writeSync: realWrite, fsyncSync: realFsync, renameSync: realRename }); syncBuiltinESMExports(); }
}
const errno = (code: string): Error => Object.assign(new Error(`${code}: simulated`), { code });

/** writeSync that writes at most `limit` bytes per call; after `calls` calls it fails as a full disk does
 * (libuv returns the partial count, then ENOSPC), or makes no progress. */
function limitedWriter(limit: number, calls: number, then: "enospc" | "zero" | "none"): unknown {
  let n = 0;
  return (fd: number, data: string | Uint8Array, offset?: number | null, length?: number | null): number => {
    n += 1;
    if (n > calls && then === "enospc") throw errno("ENOSPC");
    if (n > calls && then === "zero") return 0;
    const buf = typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const off = typeof data === "string" ? 0 : offset ?? 0;
    const len = typeof data === "string" ? buf.length : length ?? buf.length - off;
    return realWrite(fd, buf, off, Math.min(len, limit));
  };
}

async function outcome(p: Promise<unknown>): Promise<string> {
  try { await p; return "resolved"; } catch (e) { return (e as Error).message; }
}

for (const then of ["enospc", "zero"] as const) {
  test(`B1 short write (${then}): the claim rejects and the previous ledger still loads`, async () => {
    const root = tempDir();
    try {
      const ledger = open(root);
      await ledger.claim(request({}, [1]), now);
      const before = readFileSync(ledgerFile(root));
      const result = await outcome(patchFs({ writeSync: limitedWriter(100, 1, then) }, () => ledger.claim(request({ toolCallId: "call-2" }, [2, 3, 4]), now)));
      // The disk first: the earlier durable row must survive whatever the claim reported.
      assert.deepEqual(open(root).rowsFor(A).map((x) => x.tool_call_id), ["call-1"], "the previous ledger no longer loads");
      assert.deepEqual(readFileSync(ledgerFile(root)), before);
      assert.notEqual(result, "resolved", "a short write resolved the claim");
      assertNoPayload(result);
      assert.deepEqual(ledger.rowsFor(A).map((x) => x.tool_call_id), ["call-1"]);
    } finally { removeDir(root); }
  });
}

test("B1 control: a writer that takes 7 bytes per call is looped to the end and the claim is durable", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    await ledger.claim(request({}, [1]), now);
    assert.equal(await outcome(patchFs({ writeSync: limitedWriter(7, Infinity, "none") }, () => ledger.claim(request({ toolCallId: "call-2" }, [2, 3]), now))), "resolved");
    assert.deepEqual(open(root).rowsFor(A).map((x) => x.tool_call_id), ["call-1", "call-2", "call-2"]);
  } finally { removeDir(root); }
});

test("N6 directory fsync: EIO rejects the claim; a filesystem that cannot fsync a directory (EINVAL) does not", async () => {
  for (const [code, expect] of [["EIO", "rejected"], ["EINVAL", "resolved"]] as const) {
    const root = tempDir();
    try {
      const ledger = open(root);
      let calls = 0;
      const fsync = (fd: number): void => { calls += 1; if (calls === 2) throw errno(code); realFsync(fd); };
      const result = await outcome(patchFs({ fsyncSync: fsync }, () => ledger.claim(request({}, [1]), now)));
      assert.equal(calls, 2, "the file and its directory are each fsynced once");
      assert.equal(result === "resolved" ? "resolved" : "rejected", expect, `${code}: ${result}`);
    } finally { removeDir(root); }
  }
});

test("B2 fence text: a body_ref URL and a binary body's ctype, rendered inside the fence, reach the ledger only as sha256", async () => {
  const root = tempDir();
  try {
    const mark = "fence-marker-0d6b2e";
    const url = `https://example.invalid/${mark}`, ctype = `application/x-${mark}`; // a valid media type: a grammar would keep it
    const fields = (seq: number, c: string | number): Record<string, unknown> => ({
      ...frameFields({ station: "cael", key_id: KEY_CAEL, stream: "chatter", seq, issued_at: now - 1_000 }),
      body: { ctype: c, size: 3, sha256: HEX, base64: "AAAA" }, body_ref: { url, sha256: HEX, size: 9 },
    });
    const sources = [fields(7, ctype), fields(8, 42)].map((rec, i) => {
      const frame = heardFrameOf(rec) as HeardFrame;
      const rendered = renderFrame(frame, now);
      const fence = rendered.slice(rendered.indexOf("<<<EXTERNAL_UNTRUSTED_CONTENT"));
      assert.ok(fence.includes(url) && (i > 0 || fence.includes(ctype)), "precondition: both render inside the fence");
      return payloadSource(frame, rendered, { run: "run-1", source: "live", journalSequence: 7 + i, recordSequence: 7 + i });
    });
    const ledger = open(root);
    await ledger.claim(request({ sources }), now);
    const bytes = readFileSync(ledgerFile(root));
    assert.equal(occurrences(bytes, mark), 0, "fence text reached the ledger file");
    assert.equal(occurrences(bytes, sha256(url)), 2, "positive control: the URL is kept as its sha256");
    assert.equal(occurrences(bytes, sha256(ctype)), 1, "positive control: the string ctype is kept as its sha256");
    assert.equal(occurrences(bytes, sources[0]!.renderedSha256), 1);
    const rows = ledger.rowsFor(A);
    assert.deepEqual(rows.map((x) => x.source.bodyRef), [{ urlSha256: sha256(url), sha256: HEX, size: 9 }, { urlSha256: sha256(url), sha256: HEX, size: 9 }]);
    assert.deepEqual(rows.map((x) => x.source.sourceBody), [
      { ctype: null, ctypeSha256: sha256(ctype), size: 3, sha256: HEX, textSha256: null },
      { ctype: 42, ctypeSha256: null, size: 3, sha256: HEX, textSha256: null },
    ]);
  } finally { removeDir(root); }
});

test("B3 tampered rows: load refuses a layer or receipt flag its evidence does not back; genuine evidence loads", async () => {
  const root = tempDir();
  try {
    await open(root).claim(request({}, [1]), now);
    const file = JSON.parse(readFileSync(ledgerFile(root), "utf8")) as { rows: Record<string, unknown>[] };
    const genuine = file.rows[0]!;
    const put = (row: Record<string, unknown>): void => writeFileSync(ledgerFile(root), JSON.stringify({ ...file, rows: [row] }));
    const H = "cd".repeat(32);
    const offered = { offered_at: now + 1, layer: "host_returned" };
    const seen = { ...offered, seen_at: now + 2, seen_known: 1, model_input_sha256: H, layer: "model_seen" };
    const tampered: [string, Record<string, unknown>][] = [
      ["prince_encountered and seen_known with no evidence", { layer: "prince_encountered", seen_known: 1 }],
      ["host_returned with no offer", { layer: "host_returned" }],
      ["a layer below its evidence", { ...offered, layer: "durable_queued" }],
      ["seen_known without seen_at", { ...seen, seen_at: null }],
      ["seen_known without the model-input hash", { ...seen, model_input_sha256: null }],
      ["seen_at while seen is unknown", { ...offered, seen_at: now + 2 }],
      ["a model-input hash while seen is unknown", { ...offered, model_input_sha256: H }],
      ["offer boundary known with no offer", { offer_boundary_known: 1 }],
      ["an offer boundary value while unknown", { ...offered, offer_boundary: "b-1" }],
      ["echo boundary known with no echo", { echo_boundary_known: 1 }],
      ["echo_kind free text", { ...seen, echoed_at: now + 3, echo_kind: "anything at all", layer: "prince_encountered" }],
      ["echo_kind with no echo", { echo_kind: "canticle_ack" }],
      ["an echo with no kind", { ...seen, echoed_at: now + 3, layer: "prince_encountered" }],
      ["claimed with orphaned_at", { orphaned_at: now + 1 }],
      ["claimed with abandoned_at", { abandoned_at: now + 1 }],
      ["abandoned_unoffered after an offer", { ...offered, status: "abandoned_unoffered", abandoned_at: now + 5 }],
      ["negative result_bytes", { result_bytes: -1 }],
      ["a claim id this ledger did not mint", { claim_id: "x" }],
    ];
    for (const [name, over] of tampered) {
      put({ ...genuine, ...over });
      assert.throws(() => open(root), /invalid canticle exposure ledger/, name);
    }
    put(genuine);
    assertOnlyClaimed(open(root).rowsFor(A)[0]!);
    // Every receipt with its evidence; a known boundary may be null (frond-ear: known, none read yet).
    put({ ...genuine, ...seen, offer_boundary: "c-7", offer_boundary_known: 1, echoed_at: now + 3, echo_kind: "canticle_ack",
      echo_boundary: null, echo_boundary_known: 1, layer: "prince_encountered" });
    assert.equal(open(root).rowsFor(A)[0]?.layer, "prince_encountered");
  } finally { removeDir(root); }
});

test("N1/N4 the row cap: one claim cannot exceed it, and a full ledger refuses the next claim unchanged", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const many = Array.from({ length: ROW_MAX + 1 }, (_, i) => source(i + 1).source);
    await assert.rejects(ledger.claim(request({ sources: many }), now), /too many sources$/);
    await ledger.claim(request({ sources: many.slice(0, ROW_MAX) }), now);
    const before = readFileSync(ledgerFile(root));
    await assert.rejects(ledger.claim(request({ toolCallId: "call-2", sources: [many[ROW_MAX]!] }), now), /ledger is full/);
    assert.deepEqual(readFileSync(ledgerFile(root)), before);
    assert.equal(open(root).rowsFor(A).length, ROW_MAX);
  } finally { removeDir(root); }
});

test("N2 a capability the ledger saw die takes no new claim, and an open item is not claimed twice", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    await ledger.claim(request(), now);
    await assert.rejects(ledger.claim(request(), now), /duplicate claim$/);
    ledger.endCapability("cap-1", now + 20);
    await assert.rejects(ledger.claim(request({ toolCallId: "call-9" }), now + 21), /capability ended$/);
    await assert.rejects(open(root).claim(request({ toolCallId: "call-9" }), now + 21), /capability ended$/, "the death was not durable");
    await open(root).claim(request({ capId: "cap-2", toolCallId: "call-9" }), now + 21); // control: a live capability claims
    assert.deepEqual(open(root).pending(A).map((x) => x.cap_id), ["cap-2", "cap-2"]);
  } finally { removeDir(root); }
});

test("N3 a long state key, which is never rendered, does not refuse the claim", async () => {
  const root = tempDir();
  try {
    const frame = heardFrameOf(frameFields({ station: "cael", key_id: KEY_CAEL, stream: "chatter", seq: 1, issued_at: now - 1_000, state_key: "k".repeat(600) })) as HeardFrame;
    const rendered = renderFrame(frame, now);
    assert.equal(rendered.includes("k".repeat(600)), false, "precondition: the state key is not rendered");
    await open(root).claim(request({ sources: [payloadSource(frame, rendered, { run: "run-1", source: "live", journalSequence: 1, recordSequence: 1 })] }), now);
    assert.equal(open(root).rowsFor(A)[0]?.source.stateKey?.length, 600);
  } finally { removeDir(root); }
});

test("N5 a corrupt ledger file is refused as invalid without quoting its bytes", () => {
  const root = tempDir();
  try {
    writeFileSync(ledgerFile(root), `{"v":1,"binding":"rune","rows":[${MARKER}`);
    assert.throws(() => open(root), (e: Error) => e.message === "invalid canticle exposure ledger" && !String(e.cause ?? "").includes(MARKER) &&
      !String(e.stack).includes(MARKER));
  } finally { removeDir(root); }
});

// 🪨's review of bc#212 at 2c943025: a failure once the rename has started (the rename itself, or the directory fsync
// after it) leaves the outcome unknown: the file may already hold the new rows while memory does not. The instance
// must stop (ledger_not_durable) until it reloads from disk, so a later write cannot replace a row a reader saw.
const afterRename: [string, () => unknown][] = [
  ["directory fsync EIO after the rename", () => {
    let calls = 0;
    return { fsyncSync: (fd: number): void => { calls += 1; if (calls === 2) throw errno("EIO"); realFsync(fd); } };
  }],
  ["the rename itself fails after renaming", () => ({
    renameSync: (from: string, to: string): void => { realRename(from, to); throw errno("EIO"); },
  })],
];
for (const [name, patch] of afterRename) {
  test(`fail-stop (${name}): the instance refuses every mutation and read until it reloads; no row is lost`, async () => {
    const root = tempDir();
    try {
      const ledger = open(root);
      // (a) the claim rejects, but its rows may be on disk.
      const first = await outcome(patchFs(patch() as never, () => ledger.claim(request({}, [1]), now)));
      assert.notEqual(first, "resolved");
      assert.deepEqual(open(root).rowsFor(A).map((x) => x.tool_call_id), ["call-1"], "precondition: the rename landed");
      // (b) the same instance takes no further write, and the file keeps the first claim's row. The disk first.
      const second = await outcome(ledger.claim(request({ toolCallId: "call-2" }, [2]), now));
      assert.deepEqual(open(root).rowsFor(A).map((x) => x.tool_call_id), ["call-1"], "a write after the unknown outcome lost the row");
      assert.match(first, /ledger_not_durable/);
      assert.match(second, /ledger_not_durable/);
      assert.throws(() => ledger.reset(A, now + 1), /ledger_not_durable/);
      assert.throws(() => ledger.endCapability("cap-1", now + 1), /ledger_not_durable/);
      assert.throws(() => ledger.rowsFor(A), /ledger_not_durable/);
      assert.throws(() => ledger.pending(A), /ledger_not_durable/);
      assert.equal(ledger.durable, false);
      assert.throws(() => ledger.assertReleasable(`canticle-claim:${"0".repeat(8)}-0000-0000-0000-${"0".repeat(12)}`), /ledger_not_durable/,
        "payload release must refuse while the ledger is not durable");
      assert.deepEqual(open(root).rowsFor(A).map((x) => x.tool_call_id), ["call-1"]);
      // (c) reload reconciles from disk; then the first row is there and new claims work.
      ledger.reload();
      assert.equal(ledger.durable, true);
      assert.deepEqual(ledger.rowsFor(A).map((x) => x.tool_call_id), ["call-1"]);
      // The rejected claim's row is on disk, but its caller was told it failed and holds no result: never releasable.
      const rejected = ledger.rowsFor(A)[0]!.claim_id;
      assert.throws(() => ledger.assertReleasable(rejected), /claim_not_acknowledged/, "a rejected claim's row became releasable");
      const { claimId } = await ledger.claim(request({ capId: "cap-2", toolCallId: "call-3" }, [3]), now);
      ledger.assertReleasable(claimId); // control: a claim this instance committed and resolved
      assert.throws(() => open(root).assertReleasable(claimId), /claim_not_acknowledged/, "a successor instance released a row it never claimed");
      assert.deepEqual(open(root).rowsFor(A).map((x) => x.tool_call_id), ["call-1", "call-3"]);
      // When its capability dies, the rejected claim's row closes unoffered; the live claim is untouched.
      ledger.endCapability("cap-1", now + 30);
      assert.deepEqual(open(root).rowsFor(A).map((x) => [x.tool_call_id, x.status, x.offered_at]),
        [["call-1", "abandoned_unoffered", null], ["call-3", "claimed", null]]);
      assert.throws(() => ledger.assertReleasable(rejected), /claim_not_acknowledged/);
      ledger.assertReleasable(claimId);
    } finally { removeDir(root); }
  });
}

test("fail-stop: a reload that cannot read the file keeps the instance stopped", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    let calls = 0;
    await outcome(patchFs({ fsyncSync: (fd: number): void => { calls += 1; if (calls === 2) throw errno("EIO"); realFsync(fd); } }, () => ledger.claim(request({}, [1]), now)));
    writeFileSync(ledgerFile(root), "{not json");
    assert.throws(() => ledger.reload(), /invalid canticle exposure ledger/);
    assert.equal(ledger.durable, false);
    await assert.rejects(ledger.claim(request({ toolCallId: "call-2" }, [2]), now), /ledger_not_durable/);
  } finally { removeDir(root); }
});

test("release: only a claim this instance committed, while every row of it is still claimed", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    const { claimId } = await ledger.claim(request(), now);
    ledger.assertReleasable(claimId);
    assert.throws(() => ledger.assertReleasable("canticle-claim:not-one-of-ours"), /claim_not_acknowledged/);
    ledger.reset(A, now + 1);
    assert.throws(() => ledger.assertReleasable(claimId), /claim_closed/, "an orphaned claim was released");
  } finally { removeDir(root); }
});

// 🌿's review of bc#212 at c4f07e59 (B4): a claim acknowledged before the stop must not be releasable after reload. If
// the stopping write was a capability death or a reset whose rename never landed, the reloaded file still says
// claimed; the death or reset must be re-issued, and until then nothing of the old acknowledgements may release.
const renameNotLanded = { renameSync: (): void => { throw errno("EIO"); } };
const stoppingWrites: [string, (l: ExposureLedger) => void, string][] = [
  ["a capability death", (l) => l.endCapability("cap-1", now + 10), "abandoned_unoffered"],
  ["a reset", (l) => l.reset(A, now + 10), "orphaned_incarnation"],
];
for (const [name, stop, closed] of stoppingWrites) {
  test(`B4 ${name} that never landed: after reload, a claim acknowledged before the stop is not releasable`, async () => {
    const root = tempDir();
    try {
      const ledger = open(root);
      const { claimId } = await ledger.claim(request(), now);
      ledger.assertReleasable(claimId); // precondition: acknowledged before the stop
      assert.throws(() => patchFs(renameNotLanded, () => stop(ledger)), /ledger_not_durable/);
      ledger.reload();
      assert.deepEqual(ledger.rowsFor(A).map((x) => x.status), ["claimed", "claimed"], "precondition: the stopping write did not land");
      assert.throws(() => ledger.assertReleasable(claimId), /claim_not_acknowledged/, `released after ${name} the disk never got`);
      // The ledger does not replay it: re-issued after reload, it lands, and the rows close.
      stop(ledger);
      assert.deepEqual(open(root).rowsFor(A).map((x) => x.status), [closed, closed]);
    } finally { removeDir(root); }
  });
}

test("fail-stop control: a write that fails before the rename leaves the instance usable", async () => {
  const root = tempDir();
  try {
    const ledger = open(root);
    await ledger.claim(request({}, [1]), now);
    assert.notEqual(await outcome(patchFs({ writeSync: limitedWriter(100, 1, "enospc") }, () => ledger.claim(request({ toolCallId: "call-2" }, [2]), now))), "resolved");
    assert.equal(ledger.durable, true);
    await ledger.claim(request({ toolCallId: "call-3" }, [3]), now);
    assert.deepEqual(open(root).rowsFor(A).map((x) => x.tool_call_id), ["call-1", "call-3"]);
  } finally { removeDir(root); }
});
