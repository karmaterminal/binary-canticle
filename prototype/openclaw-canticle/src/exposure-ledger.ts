// The continuing reader's own pending/ack exposure ledger (bc#161 Option A, slice S1), under the binding's state root
// beside the OC-0 slot ledger. A claim is RFC-0002 §0.5's durable-queued layer for one exact reader generation: its
// rows are on disk before the claim resolves, so before any payload byte can be returned. It never synthesizes a later
// layer. Offered and seen are host settlement (S5), echoed is a later model action's ack (S3, token-only), and nothing
// here writes them. Field names follow frond-ear's custody columns (claimed/offered/echoed, boundaries with `*_known`
// flags) so the two seats' receipts compare row for row; frond-ear has no model-seen column, so `seen_*` is new.
// Rows keep hashes and provenance only, never payload bytes. Nothing calls this yet: S2 wires it to canticle_listen.
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { PayloadSource } from "./exposure.ts";
import { readJson, writeJsonAtomic } from "./store.ts";

/** The RFC-0002 §0.5 layer this row has a receipt for. A claim is durable_queued; S1 writes no other. */
export type Layer = "durable_queued" | "host_returned" | "model_seen" | "prince_encountered";
const LAYERS: readonly string[] = ["durable_queued", "host_returned", "model_seen", "prince_encountered"];

/** `claimed`: fenced durably, nothing later known yet. `orphaned_incarnation`: the reader generation was reset while
 * the row was open; what reached it stays unknown, so the row stays pending and is kept, but no successor ever sees
 * it. `abandoned_unoffered`: the capability died with no offer recorded; terminal, so it is never offered, replayed
 * or counted toward heard, and unoffered claims cannot pile up. */
export type RowStatus = "claimed" | "orphaned_incarnation" | "abandoned_unoffered";
const STATUSES: readonly string[] = ["claimed", "orphaned_incarnation", "abandoned_unoffered"];

/** One exact reader generation: the host session key, session id and lifecycle revision. */
export type Incarnation = { sessionKey: string; sessionId: string; lifecycleRevision: string };

/** A lookup: the exact incarnation, narrowed by any other key fields given. */
export type RowKey = Incarnation & { capId?: string; runId?: string; toolCallId?: string; receiverRun?: string };

/** What a consumer fences before it returns payload: the capability descriptor's ids, the tool call, the exact
 * result text's hash, and each item's provenance (each item's receiver run comes from its source). */
export type ClaimRequest = Incarnation & {
  capId: string;
  runId: string;
  toolCallId: string;
  resultSha256: string;
  resultBytes: number;
  sources: readonly PayloadSource[];
};

/** One item of one claimed result. */
export type ExposureRow = {
  claim_id: string;
  session_key: string;
  session_id: string;
  lifecycle_revision: string;
  cap_id: string;
  run_id: string;
  tool_call_id: string;
  receiver_run: string;
  idem: string;
  source: PayloadSource;
  result_sha256: string;
  result_bytes: number;
  status: RowStatus;
  orphaned_at: number | null;
  abandoned_at: number | null;
  claimed_at: number;
  offered_at: number | null;
  offer_boundary: string | null;
  offer_boundary_known: 0 | 1;
  seen_at: number | null;
  seen_known: 0 | 1;
  model_input_sha256: string | null;
  echoed_at: number | null;
  echo_kind: string | null;
  echo_boundary: string | null;
  echo_boundary_known: 0 | 1;
  layer: Layer;
};

const ROW_FIELDS = [
  "claim_id", "session_key", "session_id", "lifecycle_revision", "cap_id", "run_id", "tool_call_id", "receiver_run",
  "idem", "source", "result_sha256", "result_bytes", "status", "orphaned_at", "abandoned_at", "claimed_at",
  "offered_at", "offer_boundary", "offer_boundary_known", "seen_at", "seen_known", "model_input_sha256",
  "echoed_at", "echo_kind", "echo_boundary", "echo_boundary_known", "layer",
].sort();

type LedgerFile = { v: 1; binding: string; rows: ExposureRow[] };

export const ROW_MAX = 8192;
const ID_MAX = 512;
const HEX64 = /^[0-9a-f]{64}$/;

export type ExposureLedgerOptions = {
  /** Replaces the durable write, for tests: it must throw unless the value is on disk when it returns. */
  write?: (path: string, value: unknown) => void;
};

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= ID_MAX;
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const orNull = (v: unknown, ok: (x: unknown) => boolean): boolean => v === null || ok(v);
const isFlag = (v: unknown): boolean => v === 0 || v === 1;
const isText = (v: unknown): boolean => typeof v === "string" && v.length <= ID_MAX;

function validSource(s: unknown): s is PayloadSource {
  return isObj(s) && isId(s.idem) && typeof s.renderedSha256 === "string" && HEX64.test(s.renderedSha256) &&
    isObj(s.receiver) && isId(s.receiver.run);
}

function validClaim(r: ClaimRequest): boolean {
  if (!isObj(r) || ![r.sessionKey, r.sessionId, r.lifecycleRevision, r.capId, r.runId, r.toolCallId].every(isId) ||
    typeof r.resultSha256 !== "string" || !HEX64.test(r.resultSha256) || !isTime(r.resultBytes) || r.resultBytes < 0 ||
    !Array.isArray(r.sources) || r.sources.length === 0 || r.sources.length > ROW_MAX || !r.sources.every(validSource)) {
    return false;
  }
  return new Set(r.sources.map((s) => s.idem)).size === r.sources.length;
}

function validRow(r: unknown): r is ExposureRow {
  if (!isObj(r) || Object.keys(r).sort().join("\0") !== ROW_FIELDS.join("\0")) return false;
  return [r.claim_id, r.session_key, r.session_id, r.lifecycle_revision, r.cap_id, r.run_id, r.tool_call_id, r.receiver_run, r.idem].every(isId) &&
    validSource(r.source) && r.source.idem === r.idem && r.source.receiver.run === r.receiver_run &&
    typeof r.result_sha256 === "string" && HEX64.test(r.result_sha256) && isTime(r.result_bytes) &&
    typeof r.status === "string" && STATUSES.includes(r.status) &&
    orNull(r.orphaned_at, isTime) && orNull(r.abandoned_at, isTime) &&
    (r.status === "abandoned_unoffered") === (r.abandoned_at !== null) &&
    (r.status !== "orphaned_incarnation" || r.orphaned_at !== null) &&
    isTime(r.claimed_at) &&
    orNull(r.offered_at, isTime) && orNull(r.offer_boundary, isText) && isFlag(r.offer_boundary_known) &&
    orNull(r.seen_at, isTime) && isFlag(r.seen_known) &&
    orNull(r.model_input_sha256, (v) => typeof v === "string" && HEX64.test(v)) &&
    orNull(r.echoed_at, isTime) && orNull(r.echo_kind, isText) && orNull(r.echo_boundary, isText) && isFlag(r.echo_boundary_known) &&
    typeof r.layer === "string" && LAYERS.includes(r.layer);
}

function sameIncarnation(row: ExposureRow, k: Incarnation): boolean {
  return row.session_key === k.sessionKey && row.session_id === k.sessionId && row.lifecycle_revision === k.lifecycleRevision;
}

function matches(row: ExposureRow, k: RowKey): boolean {
  return sameIncarnation(row, k) && (k.capId === undefined || row.cap_id === k.capId) &&
    (k.runId === undefined || row.run_id === k.runId) && (k.toolCallId === undefined || row.tool_call_id === k.toolCallId) &&
    (k.receiverRun === undefined || row.receiver_run === k.receiverRun);
}

export class ExposureLedger {
  private readonly path: string;
  private readonly binding: string;
  private readonly write: (path: string, value: unknown) => void;
  private data: LedgerFile;

  constructor(root: string, binding: string, options: ExposureLedgerOptions = {}) {
    this.path = join(root, "exposure-ledger.json");
    this.binding = binding;
    this.write = options.write ?? writeJsonAtomic;
    this.data = { v: 1, binding, rows: [] };
  }

  load(): void {
    const raw = readJson(this.path);
    if (raw === null) return;
    if (!isObj(raw) || raw.v !== 1 || raw.binding !== this.binding || !Array.isArray(raw.rows) || raw.rows.length > ROW_MAX ||
      !raw.rows.every(validRow)) {
      throw new Error("invalid canticle exposure ledger");
    }
    this.data = { v: 1, binding: this.binding, rows: raw.rows };
  }

  /** Replace the rows durably; on a failed write memory keeps what the disk has. */
  private commit(rows: ExposureRow[]): void {
    const next: LedgerFile = { v: 1, binding: this.binding, rows };
    try {
      this.write(this.path, next);
    } catch (e) {
      throw new Error("canticle exposure ledger write failed", { cause: e });
    }
    this.data = next;
  }

  /** Fence one result's items as pending. Resolves only once every row is on disk; a failed write rejects and keeps
   * nothing. The rows record the claim alone: no offer, model input or echo is implied. */
  async claim(r: ClaimRequest, now: number): Promise<{ claimId: string }> {
    if (!validClaim(r) || !isTime(now)) throw new Error("canticle exposure claim is not bound to a full reader generation");
    if (this.data.rows.length + r.sources.length > ROW_MAX) throw new Error("canticle exposure ledger is full");
    const claimId = `canticle-claim:${randomUUID()}`;
    const rows = r.sources.map((s): ExposureRow => ({
      claim_id: claimId,
      session_key: r.sessionKey,
      session_id: r.sessionId,
      lifecycle_revision: r.lifecycleRevision,
      cap_id: r.capId,
      run_id: r.runId,
      tool_call_id: r.toolCallId,
      receiver_run: s.receiver.run,
      idem: s.idem,
      source: structuredClone(s),
      result_sha256: r.resultSha256,
      result_bytes: r.resultBytes,
      status: "claimed",
      orphaned_at: null,
      abandoned_at: null,
      claimed_at: now,
      offered_at: null,
      offer_boundary: null,
      offer_boundary_known: 0,
      seen_at: null,
      seen_known: 0,
      model_input_sha256: null,
      echoed_at: null,
      echo_kind: null,
      echo_boundary: null,
      echo_boundary_known: 0,
      layer: "durable_queued",
    }));
    this.commit([...this.data.rows, ...rows]);
    return { claimId };
  }

  /** Rows of exactly this incarnation (narrowed by any other key fields given). Copies: callers cannot edit them. */
  rowsFor(k: RowKey): ExposureRow[] {
    return this.data.rows.filter((row) => matches(row, k)).map((row) => structuredClone(row));
  }

  /** This incarnation's open rows: claimed, or orphaned with exposure unknown. Never another incarnation's. */
  pending(k: Incarnation): ExposureRow[] {
    return this.rowsFor(k).filter((row) => row.status === "claimed" || row.status === "orphaned_incarnation");
  }

  /** The host reset this exact generation. Its claimed rows become orphaned_incarnation: kept, never deleted, never
   * handed to a successor. Terminal rows are left as they are. */
  reset(k: Incarnation, now: number): void {
    if (![k.sessionKey, k.sessionId, k.lifecycleRevision].every(isId) || !isTime(now)) throw new Error("canticle exposure reset names no exact generation");
    let changed = false;
    const rows = this.data.rows.map((row) => {
      if (!sameIncarnation(row, k) || row.status !== "claimed") return row;
      changed = true;
      return { ...row, status: "orphaned_incarnation" as const, orphaned_at: now };
    });
    if (changed) this.commit(rows);
  }

  /** The capability `capId` died (its run ended, reset, rebind, reload, grant change or expiry). Every open row with
   * no offer recorded closes as abandoned_unoffered, terminally; a row with an offer waits for host settlement. */
  endCapability(capId: string, now: number): void {
    if (!isId(capId) || !isTime(now)) throw new Error("canticle exposure capability id is invalid");
    let changed = false;
    const rows = this.data.rows.map((row) => {
      if (row.cap_id !== capId || row.offered_at !== null || (row.status !== "claimed" && row.status !== "orphaned_incarnation")) return row;
      changed = true;
      return { ...row, status: "abandoned_unoffered" as const, abandoned_at: now };
    });
    if (changed) this.commit(rows);
  }
}
