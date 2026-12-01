// The continuing reader's own pending/ack exposure ledger (bc#161 Option A, slice S1), under the binding's state root
// beside the OC-0 slot ledger. A claim is RFC-0002 §0.5's durable-queued layer for one exact reader generation: its
// rows are on disk before the claim resolves, so before any payload byte can be returned. It never synthesizes a later
// layer. Offered and seen are host settlement (S5), and nothing here writes them. A later model action's ack (S3,
// canticle_ack) is never written on an item row: echo() writes one separate token-scoped encounter receipt per result
// (frond-ear#172's canticle_encounters shape), and only once S5 has the named item model-seen. An item row's layer is
// its own item-level evidence (durable_queued, host_returned, model_seen), never prince_encountered (🌿, 12-01). Field names follow frond-ear's custody columns (claimed/offered/echoed, boundaries with `*_known`
// flags) so the two seats' receipts compare row for row; frond-ear has no model-seen column, so `seen_*` is new.
// Rows keep hashes and provenance only, never payload bytes: a source is checked strictly, then stored as a projection.
// A write whose outcome is unknown stops the instance (ledger_not_durable) until reload(). A reset() or endCapability()
// that threw ledger_not_durable may not be on disk: reload() does not replay it, so re-issue it after reload(). Until
// then its rows read back as claimed (nothing from before the stop is releasable), and a new claim under that
// capability is accepted here: refusing it is the host capability's revalidation (S4).
// S2 wires it to canticle_listen's continuing-reader mode (binding.ts listenContinuing); S3 to canticle_ack (binding.ts
// ackContinuing). A claim keeps its result's nonce only as sha256: the nonce itself is in the result text alone.
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { type PayloadSource, sha256 } from "./exposure.ts";
import { RUN, STATION_NAME, type Tuple, idemOf, isStationName, isStreamName } from "./records.ts";
import { WriteOutcomeUnknown, readJson, writeJsonAtomic } from "./store.ts";

/** The RFC-0002 §0.5 layer an item row has a receipt for. A claim is durable_queued; S1 writes no other. An item row is
 * never prince_encountered: that is only a token receipt's layer (EncounterRow), never an item's. */
export type Layer = "durable_queued" | "host_returned" | "model_seen";
const LAYERS: readonly string[] = ["durable_queued", "host_returned", "model_seen"];

/** `claimed`: fenced durably, nothing later known yet. `orphaned_incarnation`: the reader generation was reset while
 * the row was open; what reached it stays unknown, so the row stays pending and is kept, but no successor ever sees
 * it. `abandoned_unoffered`: the capability died with no offer recorded; terminal, so it is never offered, replayed
 * or counted toward heard, and unoffered claims cannot pile up. `superseded`: the consumer replaced the claim
 * before releasing anything (an item stopped being releasable between selection and release, S2); terminal and never
 * offered, like abandoned_unoffered. Both terminal unoffered states keep their closing time in `abandoned_at`. */
export type RowStatus = "claimed" | "orphaned_incarnation" | "abandoned_unoffered" | "superseded";
const STATUSES: readonly string[] = ["claimed", "orphaned_incarnation", "abandoned_unoffered", "superseded"];
const closedUnoffered = (status: unknown): boolean => status === "abandoned_unoffered" || status === "superseded";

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
  /** sha256 of the per-result nonce the result text carries (S3). The nonce itself never reaches the ledger. */
  nonceSha256: string;
  resultSha256: string;
  resultBytes: number;
  sources: readonly PayloadSource[];
};

/** What a row keeps of a PayloadSource. render.ts shows two station-chosen strings inside the payload fence: a body
 * reference's URL and a binary body's string ctype. Both are kept only as sha256, so no fenced text reaches the
 * ledger. A ctype the daemon gives as its registry number is a number, so it stays. */
export type StoredSource = Omit<PayloadSource, "sourceBody" | "bodyRef"> & {
  sourceBody: { ctype: number | null; ctypeSha256: string | null; size: number; sha256: string; textSha256: string | null } | null;
  bodyRef: { urlSha256: string; sha256: string; size: number } | null;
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
  source: StoredSource;
  result_sha256: string;
  result_bytes: number;
  /** sha256 of the result's nonce; canticle_ack names the nonce, and only its hash is kept. */
  nonce_sha256: string;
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
  "idem", "source", "result_sha256", "result_bytes", "nonce_sha256", "status", "orphaned_at", "abandoned_at", "claimed_at",
  "offered_at", "offer_boundary", "offer_boundary_known", "seen_at", "seen_known", "model_input_sha256",
  "echoed_at", "echo_kind", "echo_boundary", "echo_boundary_known", "layer",
].sort();

/** `ended`: the capabilities whose death this ledger recorded, as [capId, endedAt]. Only a capability with rows here
 * is recorded, so there are never more than rows. */
/** canticle_ack's token-scoped encounter receipt (S3), one per released result whose nonce a later call named, after
 * S5 had the named item model-seen. Field names follow frond-ear#172's canticle_encounters where they fit (`layer`,
 * `scope`, `ordered_by`, `echoed_at`, `echo_boundary`/`echo_boundary_known`); the bindings are this ledger's own (the
 * reader generation, the capability, its run, the claim and its nonce's sha256). It carries no item, rendered hash or
 * byte: it says a later call named this result's token, never that an item was in model input, read or understood.
 * `ordered_by: "released_seen"`: this instance had returned the claim's result and S5 had the named item seen when the
 * receipt was written. */
export type EncounterRow = {
  id: string;
  layer: "prince_encountered";
  scope: "token";
  session_key: string;
  session_id: string;
  lifecycle_revision: string;
  cap_id: string;
  run_id: string;
  claim_id: string;
  nonce_sha256: string;
  ordered_by: "released_seen";
  echoed_at: number;
  echo_kind: "canticle_ack";
  echo_boundary: string | null;
  echo_boundary_known: 0 | 1;
};
const ENCOUNTER_FIELDS = [
  "id", "layer", "scope", "session_key", "session_id", "lifecycle_revision", "cap_id", "run_id", "claim_id", "nonce_sha256",
  "ordered_by", "echoed_at", "echo_kind", "echo_boundary", "echo_boundary_known",
].sort().join("\0");
const ENCOUNTER_ID = /^canticle-encounter:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type LedgerFile = { v: 1; binding: string; rows: ExposureRow[]; ended: [string, number][]; encounters: EncounterRow[] };

export const ROW_MAX = 8192;
const ID_MAX = 512;
/** Station strings kept by value (principal, state key) are never rendered inside the fence. This bound is above any
 * datagram, so it never refuses a frame the daemon delivered; it only stops a caller passing unbounded text. */
const FIELD_MAX = 65536;
const HEX64 = /^[0-9a-f]{64}$/;
const CLAIM_ID = /^canticle-claim:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type ExposureLedgerOptions = {
  /** Replaces the durable write, for tests: it must throw unless the value is on disk when it returns, and throw
   * WriteOutcomeUnknown when the file may already hold the new value. */
  write?: (path: string, value: unknown) => void;
};

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= ID_MAX;
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const orNull = (v: unknown, ok: (x: unknown) => boolean): boolean => v === null || ok(v);
const isFlag = (v: unknown): boolean => v === 0 || v === 1;
const isText = (v: unknown): boolean => typeof v === "string" && v.length <= ID_MAX;
const isField = (v: unknown): boolean => typeof v === "string" && v.length <= FIELD_MAX;

const isHex64 = (v: unknown): boolean => typeof v === "string" && HEX64.test(v);
const isBool = (v: unknown): boolean => typeof v === "boolean";
const isToken = (v: unknown): boolean => typeof v === "string" && STATION_NAME.test(v);

// A source's exact shape. Every object level names its fields; any other key, at any depth, is refused by its path,
// so a source carrying payload text is loud rather than stored. A refusal names keys, never values.
type Check = (v: unknown, path: string) => string | null;
const at = (path: string, key: string): string => {
  const name = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key) ? key : "<unprintable>";
  return path ? `${path}.${name}` : name;
};
const leaf = (ok: (v: unknown) => boolean): Check => (v, path) => (ok(v) ? null : `bad field ${path}`);
const nullable = (check: Check): Check => (v, path) => (v === null ? null : check(v, path));
function shape(fields: Record<string, Check>): Check {
  return (v, path) => {
    if (!isObj(v)) return `bad field ${path || "source"}`;
    for (const key of Object.keys(v)) if (!Object.hasOwn(fields, key)) return `unknown field ${at(path, key)}`;
    for (const [key, check] of Object.entries(fields)) {
      if (!Object.hasOwn(v, key)) return `missing field ${at(path, key)}`;
      const reason = check(v[key], at(path, key));
      if (reason !== null) return reason;
    }
    return null;
  };
}
const TUPLE = shape({
  key_id: leaf((v) => typeof v === "string" && /^[0-9a-f]{16}$/.test(v)),
  epoch: leaf(isTime),
  stream_id: leaf(isTime),
  seq: leaf((v) => isTime(v) || (typeof v === "string" && /^\d{1,20}$/.test(v))),
});
const COMMON = {
  item: TUPLE,
  idem: leaf(isId),
  root: nullable(TUPLE),
  hop: leaf(isTime),
  class: leaf(isToken),
  scope: nullable(leaf(isToken)),
  lens: nullable(leaf((v) => isTime(v) && v >= 0 && v <= 65535)),
  station: leaf(isStationName),
  principal: nullable(leaf(isField)),
  stream: leaf(isStreamName),
  stateKey: nullable(leaf(isField)),
  flags: shape({ refresh: leaf(isBool), wake_derived: nullable(leaf(isBool)), exercise: leaf(isBool) }),
  times: shape({
    issued_at: leaf(isTime), expires_at: leaf(isTime), received_at: nullable(leaf(isTime)),
    heard_at: leaf(isTime), offset_ms: leaf(isTime), local_expiry_at: leaf(isTime),
  }),
  renderedSha256: leaf(isHex64),
  renderedBytes: leaf(isTime),
  receiver: shape({
    run: leaf((v) => typeof v === "string" && RUN.test(v)),
    source: leaf((v) => v === "live" || v === "snapshot"),
    journalSequence: nullable(leaf(isTime)),
    recordSequence: nullable(leaf(isTime)),
  }),
};
const isRegistryCtype = (v: unknown): boolean => isTime(v) && v >= 0 && v <= 0xffff;
/** A PayloadSource as a caller passes it. */
const SOURCE = shape({
  ...COMMON,
  sourceBody: nullable(shape({
    ctype: leaf((v) => isField(v) || isRegistryCtype(v)),
    size: leaf(isTime), sha256: leaf(isHex64), textSha256: nullable(leaf(isHex64)),
  })),
  bodyRef: nullable(shape({ url: leaf(isField), sha256: leaf(isHex64), size: leaf(isTime) })),
});
/** A StoredSource as a row keeps it: no URL, and a string ctype only as its hash. */
const STORED = shape({
  ...COMMON,
  sourceBody: nullable(shape({
    ctype: nullable(leaf(isRegistryCtype)), ctypeSha256: nullable(leaf(isHex64)),
    size: leaf(isTime), sha256: leaf(isHex64), textSha256: nullable(leaf(isHex64)),
  })),
  bodyRef: nullable(shape({ urlSha256: leaf(isHex64), sha256: leaf(isHex64), size: leaf(isTime) })),
});

const idemRefusal = ({ item, idem }: { item: Tuple; idem: string }): string | null =>
  idem === idemOf(item.key_id, item.epoch, item.stream_id, item.seq) ? null : "bad field idem";

/** Why `s` is not exactly a PayloadSource, or null when it is. */
export function sourceRefusal(s: unknown): string | null {
  return SOURCE(s, "") ?? idemRefusal(s as PayloadSource);
}

/** Why `s` is not exactly a StoredSource, or null when it is. */
export function storedRefusal(s: unknown): string | null {
  const reason = STORED(s, "") ?? idemRefusal(s as StoredSource);
  if (reason !== null) return reason;
  const b = (s as StoredSource).sourceBody;
  return b === null || (b.ctype === null) !== (b.ctypeSha256 === null) ? null : "bad field sourceBody.ctype";
}

const tuple = (t: Tuple): Tuple => ({ key_id: t.key_id, epoch: t.epoch, stream_id: t.stream_id, seq: t.seq });

/** A fresh StoredSource built field by field from the allowlist. What a row stores is this, never the caller's
 * object, so no field outside the list can reach the ledger whatever the caller passed, and fenced text (a URL, a
 * string ctype) reaches it only as sha256. */
export function projectSource(s: PayloadSource): StoredSource {
  const b = s.sourceBody, ref = s.bodyRef;
  return {
    item: tuple(s.item),
    idem: s.idem,
    root: s.root === null ? null : tuple(s.root),
    hop: s.hop,
    class: s.class,
    scope: s.scope,
    lens: s.lens,
    station: s.station,
    principal: s.principal,
    stream: s.stream,
    stateKey: s.stateKey,
    flags: { refresh: s.flags.refresh, wake_derived: s.flags.wake_derived, exercise: s.flags.exercise },
    times: {
      issued_at: s.times.issued_at, expires_at: s.times.expires_at, received_at: s.times.received_at,
      heard_at: s.times.heard_at, offset_ms: s.times.offset_ms, local_expiry_at: s.times.local_expiry_at,
    },
    sourceBody: b === null ? null : {
      ctype: typeof b.ctype === "number" ? b.ctype : null,
      ctypeSha256: typeof b.ctype === "string" ? sha256(b.ctype) : null,
      size: b.size, sha256: b.sha256, textSha256: b.textSha256,
    },
    bodyRef: ref === null ? null : { urlSha256: sha256(ref.url), sha256: ref.sha256, size: ref.size },
    renderedSha256: s.renderedSha256,
    renderedBytes: s.renderedBytes,
    receiver: {
      run: s.receiver.run, source: s.receiver.source,
      journalSequence: s.receiver.journalSequence, recordSequence: s.receiver.recordSequence,
    },
  };
}

/** Why a claim is refused, or null. Each source is checked strictly as passed, then again as projected. */
function claimRefusal(r: ClaimRequest): string | null {
  if (!isObj(r) || ![r.sessionKey, r.sessionId, r.lifecycleRevision, r.capId, r.runId, r.toolCallId].every(isId)) {
    return "not bound to a full reader generation";
  }
  if (!isHex64(r.resultSha256) || !isTime(r.resultBytes) || r.resultBytes < 0) return "bad result hash";
  if (!isHex64(r.nonceSha256)) return "bad nonce hash";
  if (!Array.isArray(r.sources) || r.sources.length === 0) return "no sources";
  if (r.sources.length > ROW_MAX) return "too many sources";
  for (const s of r.sources) {
    const reason = sourceRefusal(s);
    if (reason !== null) return reason;
  }
  return new Set(r.sources.map((s) => s.idem)).size === r.sources.length ? null : "duplicate item";
}

/** The highest RFC-0002 §0.5 item-level layer a row's evidence backs. An ack never counts here: its echo is a separate
 * token receipt (EncounterRow), never an item's encounter (🌿's ruling, 12-01; frond-ear#172). */
export function layerOf(r: Pick<ExposureRow, "offered_at" | "seen_known">): Layer {
  if (r.seen_known === 1) return "model_seen";
  return r.offered_at !== null ? "host_returned" : "durable_queued";
}

/** A row's fields agree with each other: its layer is what its evidence backs, each `*_known` flag and kind has the
 * receipt it names, and its status times fit its status. Types are checked first by validRow. */
function consistent(r: ExposureRow): boolean {
  // Seen only after an offer (S5 settles host_returned before model_seen), so a seen row is never closed unoffered.
  const seen = r.seen_known === 1
    ? r.seen_at !== null && r.model_input_sha256 !== null && r.offered_at !== null
    : r.seen_at === null && r.model_input_sha256 === null;
  // A known boundary may be null (frond-ear's "known: none read yet"); an unknown one carries no value.
  const offer = r.offer_boundary_known === 1 ? r.offered_at !== null : r.offer_boundary === null;
  // An item row carries no echo: the echo_* columns are kept for frond-ear's vocabulary and stay empty, as frond-ear's
  // push rows do since #170. canticle_ack's echo is a token receipt (EncounterRow).
  const echo = r.echoed_at === null && r.echo_kind === null && r.echo_boundary === null && r.echo_boundary_known === 0;
  const status = r.status === "claimed" ? r.orphaned_at === null && r.abandoned_at === null
    : r.status === "orphaned_incarnation" ? r.orphaned_at !== null && r.abandoned_at === null
    : r.status === "superseded" ? r.orphaned_at === null && r.abandoned_at !== null && r.offered_at === null
    : r.abandoned_at !== null && r.offered_at === null;
  return CLAIM_ID.test(r.claim_id) && r.result_bytes >= 0 && seen && offer && echo && status && r.layer === layerOf(r);
}

function validRow(r: unknown): r is ExposureRow {
  if (!isObj(r) || Object.keys(r).sort().join("\0") !== ROW_FIELDS.join("\0")) return false;
  const typed = [r.claim_id, r.session_key, r.session_id, r.lifecycle_revision, r.cap_id, r.run_id, r.tool_call_id, r.receiver_run, r.idem].every(isId) &&
    storedRefusal(r.source) === null && (r.source as StoredSource).idem === r.idem && (r.source as StoredSource).receiver.run === r.receiver_run &&
    typeof r.result_sha256 === "string" && HEX64.test(r.result_sha256) && isTime(r.result_bytes) && isHex64(r.nonce_sha256) &&
    typeof r.status === "string" && STATUSES.includes(r.status) &&
    orNull(r.orphaned_at, isTime) && orNull(r.abandoned_at, isTime) &&
    closedUnoffered(r.status) === (r.abandoned_at !== null) &&
    (r.status !== "orphaned_incarnation" || r.orphaned_at !== null) &&
    isTime(r.claimed_at) &&
    orNull(r.offered_at, isTime) && orNull(r.offer_boundary, isText) && isFlag(r.offer_boundary_known) &&
    orNull(r.seen_at, isTime) && isFlag(r.seen_known) &&
    orNull(r.model_input_sha256, (v) => typeof v === "string" && HEX64.test(v)) &&
    orNull(r.echoed_at, isTime) && orNull(r.echo_kind, isText) && orNull(r.echo_boundary, isText) && isFlag(r.echo_boundary_known) &&
    typeof r.layer === "string" && LAYERS.includes(r.layer);
  return typed && consistent(r as ExposureRow);
}

/** Whether S5 settled at least one row of `claimId` model-seen no later than `at`: the one predicate a token receipt
 * stands on, checked by canticle_ack before it writes one (not_seen, `at` its own time) and by load() for every receipt
 * read back (`at` its echoed_at). The receipt names no item, so it stands on its result having reached model input,
 * not on any one item; heard() still needs each item's own seen, no later than the receipt (🌿's N1). `seen_at` is the
 * host settlement's wall clock and `at` this plugin's; a clock step backwards refuses rather than passes. */
export function claimSeen(rows: readonly Pick<ExposureRow, "claim_id" | "seen_known" | "seen_at">[], claimId: string, at: number): boolean {
  return rows.some((row) => row.claim_id === claimId && row.seen_known === 1 && row.seen_at !== null && row.seen_at <= at);
}

/** Each nonce hash belongs to one claim (claim() refuses a duplicate), so a receipt's token names one result. */
function oneClaimPerNonce(rows: readonly ExposureRow[]): boolean {
  const claimOf = new Map<string, string>();
  for (const row of rows) {
    const prior = claimOf.get(row.nonce_sha256);
    if (prior !== undefined && prior !== row.claim_id) return false;
    claimOf.set(row.nonce_sha256, row.claim_id);
  }
  return true;
}

/** A receipt list whose every entry is exactly an EncounterRow, one per claim, bound to a claim this ledger holds with the
 * same generation, capability, run and nonce hash, with at least one row of that claim seen (claimSeen), and with the
 * boundary unknown, as canticle_ack writes it. What the ack path checked in memory (the claim acknowledged and released
 * by that instance, its capability current and naming the ack, the named item on air, the claim open at that moment)
 * leaves no trace to check here. */
function validEncounters(v: unknown, rows: readonly ExposureRow[]): v is EncounterRow[] {
  if (!Array.isArray(v) || v.length > ROW_MAX) return false;
  const claims = new Set<string>();
  const ids = new Set<string>();
  for (const e of v) {
    if (!isObj(e) || Object.keys(e).sort().join("\0") !== ENCOUNTER_FIELDS) return false;
    if (typeof e.id !== "string" || !ENCOUNTER_ID.test(e.id) || e.layer !== "prince_encountered" || e.scope !== "token" ||
      ![e.session_key, e.session_id, e.lifecycle_revision, e.cap_id, e.run_id].every(isId) ||
      typeof e.claim_id !== "string" || !CLAIM_ID.test(e.claim_id) || !isHex64(e.nonce_sha256) || e.ordered_by !== "released_seen" ||
      !isTime(e.echoed_at) || e.echo_kind !== "canticle_ack" || e.echo_boundary !== null || e.echo_boundary_known !== 0) return false;
    const claim = rows.filter((row) => row.claim_id === e.claim_id);
    if (claim.length === 0 || !claim.every((row) => row.session_key === e.session_key && row.session_id === e.session_id &&
      row.lifecycle_revision === e.lifecycle_revision && row.cap_id === e.cap_id && row.run_id === e.run_id &&
      row.nonce_sha256 === e.nonce_sha256)) return false;
    if (!claimSeen(claim, e.claim_id, e.echoed_at)) return false;
    if (claims.has(e.claim_id) || ids.has(e.id)) return false;
    claims.add(e.claim_id);
    ids.add(e.id);
  }
  return true;
}

function validEnded(v: unknown): v is [string, number][] {
  return Array.isArray(v) && v.length <= ROW_MAX &&
    v.every((e) => Array.isArray(e) && e.length === 2 && isId(e[0]) && isTime(e[1])) && new Set(v.map((e) => e[0])).size === v.length;
}

function sameIncarnation(row: ExposureRow, k: Incarnation): boolean {
  return row.session_key === k.sessionKey && row.session_id === k.sessionId && row.lifecycle_revision === k.lifecycleRevision;
}

function matches(row: ExposureRow, k: RowKey): boolean {
  return sameIncarnation(row, k) && (k.capId === undefined || row.cap_id === k.capId) &&
    (k.runId === undefined || row.run_id === k.runId) && (k.toolCallId === undefined || row.tool_call_id === k.toolCallId) &&
    (k.receiverRun === undefined || row.receiver_run === k.receiverRun);
}

/** heard() for one row (workorder §5): claimed (every row is a claim), seen with this item included (S5's settlement
 * on this item's row), and echoed: a token receipt for this row's claim, in the same incarnation, written no earlier
 * than this item's own seen (🌿's N1: a receipt before a sibling was seen never makes it heard). A row closed unoffered
 * is never heard. The receipt says only that a later call named the result's token; the item's encounter stays unknown. */
export function heardOf(r: ExposureRow, encounters: readonly EncounterRow[]): boolean {
  const seenAt = r.seen_at;
  return !closedUnoffered(r.status) && r.seen_known === 1 && seenAt !== null && encounters.some((e) => e.claim_id === r.claim_id &&
    e.session_key === r.session_key && e.session_id === r.session_id && e.lifecycle_revision === r.lifecycle_revision &&
    e.echoed_at >= seenAt);
}

/** What canticle_ack presents: the exact reader generation and capability run (from the host's capability, never from
 * the call), and the result's nonce with one item's idem and rendered sha256 (from the call). Nothing else: a request
 * naming any other field (a layer, a seen flag) is refused. */
export type EchoRequest = Incarnation & { capId: string; runId: string; nonce: string; idem: string; renderedSha256: string };
const ECHO_KEYS = ["sessionKey", "sessionId", "lifecycleRevision", "capId", "runId", "nonce", "idem", "renderedSha256"].sort().join("\0");

export class ExposureLedger {
  private readonly path: string;
  private readonly binding: string;
  private readonly write: (path: string, value: unknown) => void;
  private data: LedgerFile;
  /** Set when a write's outcome is unknown: memory may disagree with the disk. Only reload() clears it. */
  private stopped = false;
  /** Claims this instance committed and resolved to their caller since it was loaded. In memory only, never
   * persisted, and emptied by reload(): a row read back from disk (after reload() or a restart) is never releasable.
   * That covers a claim whose write landed although it was rejected as of unknown outcome, and a claim acknowledged
   * before the stop whose death or reset may not have reached the disk. Such a row closes abandoned_unoffered when its
   * capability's death is (re-)issued. */
  private readonly acknowledged = new Set<string>();
  /** Acknowledged claims whose result the consumer returned (markReleased, S3). In memory only and emptied by reload():
   * an ack is taken only for a claim this instance released. */
  private readonly released = new Set<string>();

  constructor(root: string, binding: string, options: ExposureLedgerOptions = {}) {
    this.path = join(root, "exposure-ledger.json");
    this.binding = binding;
    this.write = options.write ?? writeJsonAtomic;
    this.data = { v: 1, binding, rows: [], ended: [], encounters: [] };
  }

  /** False after a write whose outcome is unknown. Every mutation and read then refuses (ledger_not_durable) until
   * reload() has re-read the file, so nothing is written over, or offered from, a state the disk may not hold. */
  get durable(): boolean {
    return !this.stopped;
  }

  private live(): void {
    if (this.stopped) throw new Error("canticle exposure ledger_not_durable: a write's outcome is unknown; reload it from disk");
  }

  /** Reconcile with the disk after an unknown write: forget every acknowledgement, re-read the file, and only then take
   * mutations again. If the file cannot be read, the instance stays stopped. The write that stopped it is not replayed:
   * a reset() or endCapability() that threw ledger_not_durable must be re-issued by its caller after this returns. */
  reload(): void {
    this.acknowledged.clear();
    this.released.clear();
    this.load();
    this.stopped = false;
  }

  load(): void {
    let raw: unknown;
    try {
      raw = readJson(this.path);
    } catch (e) {
      // V8's JSON.parse messages quote the file's bytes; never pass them on.
      if (e instanceof SyntaxError) throw new Error("invalid canticle exposure ledger");
      throw e;
    }
    if (raw === null) {
      this.data = { v: 1, binding: this.binding, rows: [], ended: [], encounters: [] };
      return;
    }
    if (!isObj(raw) || raw.v !== 1 || raw.binding !== this.binding || !Array.isArray(raw.rows) || raw.rows.length > ROW_MAX ||
      !raw.rows.every(validRow) || !oneClaimPerNonce(raw.rows as ExposureRow[]) || !validEnded(raw.ended) ||
      !validEncounters(raw.encounters, raw.rows as ExposureRow[]) ||
      Object.keys(raw).length !== 5) {
      throw new Error("invalid canticle exposure ledger");
    }
    this.data = { v: 1, binding: this.binding, rows: raw.rows, ended: raw.ended, encounters: raw.encounters };
  }

  /** Replace the rows durably; on a failed write memory keeps what the disk has. */
  private commit(rows: ExposureRow[], ended = this.data.ended, encounters = this.data.encounters): void {
    this.live();
    const next: LedgerFile = { v: 1, binding: this.binding, rows, ended, encounters };
    try {
      this.write(this.path, next);
    } catch (e) {
      if (e instanceof WriteOutcomeUnknown) {
        this.stopped = true;
        throw new Error("canticle exposure ledger_not_durable: the write's outcome is unknown; reload it from disk", { cause: e });
      }
      throw new Error("canticle exposure ledger write failed", { cause: e });
    }
    this.data = next;
  }

  /** Fence one result's items as pending. Resolves only once every row is on disk; a failed write rejects and keeps
   * nothing. The rows record the claim alone: no offer, model input or echo is implied. */
  async claim(r: ClaimRequest, now: number): Promise<{ claimId: string }> {
    this.live();
    const refusal = isTime(now) ? claimRefusal(r) : "bad clock";
    if (refusal !== null) throw new Error(`canticle exposure claim refused: ${refusal}`);
    const sources = r.sources.map(projectSource);
    const again = sources.map(storedRefusal).find((x) => x !== null);
    if (again !== undefined) throw new Error(`canticle exposure claim refused: ${again}`);
    if (this.data.ended.some(([capId]) => capId === r.capId)) throw new Error("canticle exposure claim refused: capability ended");
    const open = new Set(this.data.rows.filter((row) => sameIncarnation(row, r) && row.cap_id === r.capId && row.run_id === r.runId &&
      row.tool_call_id === r.toolCallId && (row.status === "claimed" || row.status === "orphaned_incarnation")).map((row) => row.idem));
    if (sources.some((s) => open.has(s.idem))) throw new Error("canticle exposure claim refused: duplicate claim");
    if (this.data.rows.some((row) => row.nonce_sha256 === r.nonceSha256)) throw new Error("canticle exposure claim refused: duplicate nonce");
    if (this.data.rows.length + r.sources.length > ROW_MAX) throw new Error("canticle exposure ledger is full");
    const claimId = `canticle-claim:${randomUUID()}`;
    const rows = sources.map((s): ExposureRow => ({
      claim_id: claimId,
      session_key: r.sessionKey,
      session_id: r.sessionId,
      lifecycle_revision: r.lifecycleRevision,
      cap_id: r.capId,
      run_id: r.runId,
      tool_call_id: r.toolCallId,
      receiver_run: s.receiver.run,
      idem: s.idem,
      source: s,
      result_sha256: r.resultSha256,
      result_bytes: r.resultBytes,
      nonce_sha256: r.nonceSha256,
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
    this.acknowledged.add(claimId);
    return { claimId };
  }

  /** Throws unless `claimId`'s payload may be released now: the ledger is durable, this instance committed the claim
   * and resolved it to its caller, and every row of it is still claimed. A consumer calls this immediately before it
   * returns payload (S2), and before it records an offer for the claim (S5). */
  assertReleasable(claimId: string): void {
    this.live();
    if (!this.acknowledged.has(claimId)) throw new Error("canticle exposure claim_not_acknowledged: this instance holds no result for that claim");
    const rows = this.data.rows.filter((row) => row.claim_id === claimId);
    if (rows.length === 0 || rows.some((row) => row.status !== "claimed")) throw new Error("canticle exposure claim_closed: the claim is no longer open");
  }

  /** The consumer replaces `claimId` before releasing anything: each of its rows still claimed and unoffered closes
   * as superseded, terminally. It never becomes releasable or offered again; a reduced result is a new claim. */
  supersede(claimId: string, now: number): void {
    this.live();
    if (!CLAIM_ID.test(claimId) || !isTime(now)) throw new Error("canticle exposure supersede names no claim");
    let changed = false;
    const rows = this.data.rows.map((row) => {
      if (row.claim_id !== claimId || row.status !== "claimed" || row.offered_at !== null) return row;
      changed = true;
      return { ...row, status: "superseded" as const, abandoned_at: now };
    });
    if (changed) this.commit(rows);
  }

  /** The consumer returned `claimId`'s result (S3). Called synchronously after assertReleasable() and the capability's
   * final guard passed, as the last step before the return; it cannot fail there. Only a released claim takes an ack. */
  markReleased(claimId: string): void {
    if (!this.acknowledged.has(claimId)) throw new Error("canticle exposure claim_not_acknowledged: this instance holds no result for that claim");
    this.released.add(claimId);
  }

  /** The row canticle_ack names, or a refusal naming why, writing nothing. In order: the request is exactly an
   * EchoRequest (`bad ack`); one row of exactly this incarnation, capability and run has this nonce's hash, idem and
   * rendered hash (`ack_unmatched`: a wrong nonce, item or hash, another reader, generation, capability or run, and a
   * guess all read the same); this instance committed the claim (`claim_not_acknowledged`, so not after a reload or a
   * restart) and released it (`claim_not_released`); the row is still claimed and its capability not ended
   * (`claim_closed`); and, unless the claim already has its token receipt, S5 settled at least one row of the claim
   * model-seen no later than `now` (`not_seen`, claimSeen: the same predicate load() checks). A copy. */
  echoTarget(r: EchoRequest, now: number): ExposureRow {
    this.live();
    if (!isTime(now)) throw new Error("canticle exposure ack refused: bad clock");
    if (!isObj(r) || Object.keys(r).sort().join("\0") !== ECHO_KEYS ||
      ![r.sessionKey, r.sessionId, r.lifecycleRevision, r.capId, r.runId, r.nonce, r.idem].every(isId) || !isHex64(r.renderedSha256)) {
      throw new Error("canticle exposure ack refused: bad ack");
    }
    const nonceSha256 = sha256(r.nonce);
    const row = this.data.rows.find((x) => sameIncarnation(x, r) && x.cap_id === r.capId && x.run_id === r.runId &&
      x.nonce_sha256 === nonceSha256 && x.idem === r.idem && x.source.renderedSha256 === r.renderedSha256);
    if (row === undefined) throw new Error("canticle exposure ack_unmatched: no released item of this reader matches that nonce, item and hash");
    if (!this.acknowledged.has(row.claim_id)) throw new Error("canticle exposure claim_not_acknowledged: this instance holds no result for that claim");
    if (!this.released.has(row.claim_id)) throw new Error("canticle exposure claim_not_released: this instance never returned that claim's result");
    if (row.status !== "claimed" || this.data.ended.some(([capId]) => capId === row.cap_id)) {
      throw new Error("canticle exposure claim_closed: the claim is no longer open");
    }
    if (!this.data.encounters.some((e) => e.claim_id === row.claim_id) && !claimSeen(this.data.rows, row.claim_id, now)) {
      throw new Error("canticle exposure not_seen: no model-input receipt holds any item of this result yet (host settlement, S5)");
    }
    return structuredClone(row);
  }

  /** Record canticle_ack as one token receipt (EncounterRow) for the claim echoTarget() names, the boundary unknown (the
   * plugin sees no compaction boundary). No item row changes: not its layer, `offered_*`, `seen_*` or `echo_*`.
   * Idempotent per token: a claim that already has its receipt, whichever of its items the ack names, returns it as
   * `already`, with no write and no second encounter. Durable through commit(): a failed write refuses it, and a write
   * of unknown outcome stops the instance. */
  echo(r: EchoRequest, now: number): { claimId: string; encounterId: string; already: boolean } {
    const target = this.echoTarget(r, now);
    const prior = this.data.encounters.find((e) => e.claim_id === target.claim_id);
    if (prior !== undefined) return { claimId: target.claim_id, encounterId: prior.id, already: true };
    if (this.data.encounters.length >= ROW_MAX) throw new Error("canticle exposure ledger is full");
    const receipt: EncounterRow = {
      id: `canticle-encounter:${randomUUID()}`,
      layer: "prince_encountered",
      scope: "token",
      session_key: target.session_key,
      session_id: target.session_id,
      lifecycle_revision: target.lifecycle_revision,
      cap_id: target.cap_id,
      run_id: target.run_id,
      claim_id: target.claim_id,
      nonce_sha256: target.nonce_sha256,
      ordered_by: "released_seen",
      echoed_at: now,
      echo_kind: "canticle_ack",
      echo_boundary: null,
      echo_boundary_known: 0,
    };
    this.commit(this.data.rows, this.data.ended, [...this.data.encounters, receipt]);
    return { claimId: target.claim_id, encounterId: receipt.id, already: false };
  }

  /** heard() for one item in exactly this incarnation: some row of it is heardOf. Another incarnation's never counts. */
  heard(k: Incarnation & { idem: string }): boolean {
    this.live();
    if (![k.sessionKey, k.sessionId, k.lifecycleRevision, k.idem].every(isId)) return false;
    return this.data.rows.some((row) => sameIncarnation(row, k) && row.idem === k.idem && heardOf(row, this.data.encounters));
  }

  /** The token receipts of exactly this incarnation. Copies. */
  encountersFor(k: Incarnation): EncounterRow[] {
    this.live();
    return this.data.encounters.filter((e) => e.session_key === k.sessionKey && e.session_id === k.sessionId &&
      e.lifecycle_revision === k.lifecycleRevision).map((e) => structuredClone(e));
  }

  /** Rows of exactly this incarnation (narrowed by any other key fields given). Copies: callers cannot edit them. */
  rowsFor(k: RowKey): ExposureRow[] {
    this.live();
    return this.data.rows.filter((row) => matches(row, k)).map((row) => structuredClone(row));
  }

  /** This incarnation's open rows: claimed, or orphaned with exposure unknown. Never another incarnation's. */
  pending(k: Incarnation): ExposureRow[] {
    return this.rowsFor(k).filter((row) => row.status === "claimed" || row.status === "orphaned_incarnation");
  }

  /** The host reset this exact generation. Its claimed rows become orphaned_incarnation: kept, never deleted, never
   * handed to a successor. Terminal rows are left as they are. */
  reset(k: Incarnation, now: number): void {
    this.live();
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
   * no offer recorded closes as abandoned_unoffered, terminally; a row with an offer waits for host settlement. A
   * capability with rows here is recorded as ended, and takes no new claim. One with none is not recorded: refusing
   * its claims is the host capability's own revalidation (S4). */
  endCapability(capId: string, now: number): void {
    this.live();
    if (!isId(capId) || !isTime(now)) throw new Error("canticle exposure capability id is invalid");
    let changed = false;
    const rows = this.data.rows.map((row) => {
      if (row.cap_id !== capId || row.offered_at !== null || (row.status !== "claimed" && row.status !== "orphaned_incarnation")) return row;
      changed = true;
      return { ...row, status: "abandoned_unoffered" as const, abandoned_at: now };
    });
    const record = this.data.rows.some((row) => row.cap_id === capId) && !this.data.ended.some(([id]) => id === capId);
    if (changed || record) this.commit(rows, record ? [...this.data.ended, [capId, now]] : this.data.ended);
  }
}
