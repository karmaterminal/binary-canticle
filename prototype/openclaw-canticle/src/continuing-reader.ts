// The continuing reader's capability port (bc#161 Option A, slice S2). The host mints a canticle.continuing-reader/1
// capability for one elected work-wake run of one exact session (S4, src/plugins/reader-exposure-authority.ts on the
// OpenClaw side) and hands it to this plugin's tool factory context. Here it is only consumed: its shape is checked,
// its descriptor is matched against the caller and the configured reader, its ceiling must sit inside that reader's
// subscription tune, and its revalidate()/assertCurrent() guards are called around the claim. Nothing here mints,
// extends or persists one, and nothing a tool argument, a station or the config says can stand in for it.
import { sha256 } from "./exposure.ts";
import { type Tune, parseTune } from "./config.ts";

export const CONTINUING_READER_V = "canticle.continuing-reader/1";

/** The continuation election the capability was minted for (O work-flow-state.ts). */
export type ContinuingReaderElection = Readonly<{ chainId: string; hop: number; electedAt: number; originRunId: string }>;

/** The frozen, serializable facts the host bound the capability to (workorder §3, "What binds it"). */
export type ContinuingReaderDescriptor = Readonly<{
  version: typeof CONTINUING_READER_V;
  /** 128-bit random, unique per mint. */
  capId: string;
  pluginId: string;
  /** The plugin's lifecycle generation at mint; a reload ends the capability (host-checked in revalidate). */
  pluginGeneration: string;
  agentId: string;
  sessionKey: string;
  sessionId: string;
  lifecycleRevision: string;
  /** The work-wake run. */
  runId: string;
  election: ContinuingReaderElection;
  /** The conversation binding (account/channel/peer/thread) at mint, as the host expresses it. */
  bindingRevision: string;
  /** What the capability authorizes. `tool`/`view`: the continuing pull. `ack`, present only as `"canticle_ack"`: the
   * same run may also acknowledge what that pull released (S3). Absent, the capability is listen-only and canticle_ack
   * refuses it: listen alone never authorizes an ack (🪨's ruling, 12-01). This is the S4 contract; a capability for
   * both is `{ tool: "canticle_listen", view: "items", ack: "canticle_ack" }`. */
  scope: Readonly<{ tool: "canticle_listen"; view: "items"; ack?: "canticle_ack" }>;
  /** The granted station:stream list and ceilingSha256 of it. */
  ceiling: Readonly<{ tune: readonly string[]; sha256: string }>;
  /** Epoch ms; the plugin also refuses at or after it, at consume and at release. */
  expiresAt: number;
}>;

/** What the host hands the tool factory as `continuingReader`. The plugin calls revalidate() at consume and again at
 * release, then assertCurrent() synchronously immediately before it returns payload. settlement() is S5's. */
export interface ContinuingReaderCapability {
  readonly descriptor: ContinuingReaderDescriptor;
  revalidate(): Promise<void>;
  assertCurrent(): void;
  settlement?(toolCallId: string): unknown;
}

/** The ceiling's hash, as this contract defines it for S4: sha256 over the UTF-8 bytes of `JSON.stringify(tune)`,
 * where `tune` is exactly the string array the descriptor carries as `ceiling.tune`, in its given order, with no
 * sorting or deduplication. The list holds strings only, so no object-key order can differ between the minter and this
 * consumer; order and duplicates do change the hash. Shared vector (test "ceiling hash"):
 * `["cael:chatter","*:alerts.*"]` → `45001f72670b960dadc5e8439c73ba92afad573b1b70aa124436a02b5dac3c43`. */
export function ceilingSha256(tune: readonly string[]): string {
  return sha256(JSON.stringify(tune));
}

const DESCRIPTOR_KEYS = [
  "version", "capId", "pluginId", "pluginGeneration", "agentId", "sessionKey", "sessionId", "lifecycleRevision", "runId",
  "election", "bindingRevision", "scope", "ceiling", "expiresAt",
].sort().join("\0");
const ELECTION_KEYS = ["chainId", "hop", "electedAt", "originRunId"].sort().join("\0");
const ID_MAX = 512;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= ID_MAX;
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const keysAre = (v: Record<string, unknown>, keys: string): boolean => Object.keys(v).sort().join("\0") === keys;
/** Every own property is a data property, so no getter can answer differently at check and at use (🌿's N3, #214). */
const plain = (v: object): boolean => Object.values(Object.getOwnPropertyDescriptors(v)).every((p) => !("get" in p) && !("set" in p));
/** Frozen and plain: §3's "serializable grant facts", enforced here rather than assumed. */
const fixed = (v: unknown): v is Record<string, unknown> => isObj(v) && Object.isFrozen(v) && plain(v);

/** Why `v` is not a well-formed canticle.continuing-reader/1 capability for plugin `pluginId`, or null. A refusal
 * names fields, never values. A malformed capability is refused outright: there is no fallback to another path. */
export function capabilityRefusal(v: unknown, pluginId: string): string | null {
  try {
    if (!fixed(v)) return "not a frozen capability of data properties";
    if (typeof v.revalidate !== "function" || typeof v.assertCurrent !== "function") return "missing revalidate or assertCurrent";
    if (v.settlement !== undefined && typeof v.settlement !== "function") return "bad settlement";
    const d = v.descriptor;
    if (!fixed(d) || !keysAre(d, DESCRIPTOR_KEYS)) return "bad descriptor";
    if (d.version !== CONTINUING_READER_V) return "bad descriptor.version";
    if (d.pluginId !== pluginId) return "bad descriptor.pluginId";
    for (const k of ["capId", "pluginGeneration", "agentId", "sessionKey", "sessionId", "lifecycleRevision", "runId", "bindingRevision"]) {
      if (!isId(d[k])) return `bad descriptor.${k}`;
    }
    if (!isTime(d.expiresAt)) return "bad descriptor.expiresAt";
    const e = d.election;
    if (!fixed(e) || !keysAre(e, ELECTION_KEYS) || !isId(e.chainId) || !isId(e.originRunId) ||
      !isTime(e.hop) || e.hop < 0 || !isTime(e.electedAt)) return "bad descriptor.election";
    const s = d.scope;
    if (!fixed(s) || !(keysAre(s, "tool\0view") || (keysAre(s, "ack\0tool\0view") && s.ack === "canticle_ack")) ||
      s.tool !== "canticle_listen" || s.view !== "items") {
      return "bad descriptor.scope";
    }
    const c = d.ceiling;
    if (!fixed(c) || !keysAre(c, "sha256\0tune") || !Array.isArray(c.tune) || !Object.isFrozen(c.tune) || !plain(c.tune) ||
      c.tune.length < 1 || c.tune.length > 16 || !c.tune.every((t) => typeof t === "string" && t.length <= 100)) {
      return "bad descriptor.ceiling";
    }
    for (const t of c.tune as string[]) parseTune(t);
    if (c.sha256 !== ceilingSha256(c.tune as string[])) return "bad descriptor.ceiling.sha256";
    return null;
  } catch {
    // A getter that throws, or a ceiling entry that is not station:stream.
    return "unreadable capability";
  }
}

/** Whether a well-formed capability (capabilityRefusal null) authorizes canticle_ack: its scope names it explicitly. */
export function authorizesAck(cap: ContinuingReaderCapability): boolean {
  return cap.descriptor.scope.ack === "canticle_ack";
}

/** Whether every station:stream that `inner` names is also named by `outer`. */
export function tuneCovers(outer: Tune, inner: Tune): boolean {
  const station = outer.station === "*" || outer.station === inner.station;
  if (!station) return false;
  if (outer.stream === "*") return true;
  if (inner.stream === "*") return false;
  if (outer.stream.endsWith(".*")) {
    const prefix = outer.stream.slice(0, -1);
    return (inner.stream.endsWith(".*") ? inner.stream.slice(0, -1) : inner.stream).startsWith(prefix);
  }
  return outer.stream === inner.stream;
}

/** Whether the ceiling sits inside the configured tune: each ceiling pattern is covered by one configured pattern. */
export function ceilingWithin(ceiling: readonly Tune[], tune: readonly Tune[]): boolean {
  return ceiling.every((c) => tune.some((t) => tuneCovers(t, c)));
}

/** The honest counts of one continuing pull. Items withheld at selection, then at release after the claim. */
export type ContinuingCounts = {
  released: number;
  expired_before_pull: number;
  withdrawn: number;
  carried: number;
  /** Items not known on air because of a gap: pruned from the journal before the cursor, or no longer in the view. */
  gap: number;
  expired_at_release: number;
  withdrawn_at_release: number;
  carried_at_release: number;
  /** Items that left the view between selection and release. */
  gap_at_release: number;
};

export function emptyCounts(): ContinuingCounts {
  return {
    released: 0, expired_before_pull: 0, withdrawn: 0, carried: 0, gap: 0,
    expired_at_release: 0, withdrawn_at_release: 0, carried_at_release: 0, gap_at_release: 0,
  };
}

export type LedgerReason =
  "ledger_not_durable" | "claim_not_acknowledged" | "claim_closed" | "claim_not_released" | "ack_unmatched" | "not_seen";

/** The ledger's refusal token in an error from it, if any. The last three come only from echoTarget()/echo() (S3). */
export function ledgerReason(e: unknown): LedgerReason | null {
  const m = /\b(ledger_not_durable|claim_not_acknowledged|claim_closed|claim_not_released|ack_unmatched|not_seen)\b/.exec(e instanceof Error ? e.message : "");
  return m === null ? null : (m[1] as LedgerReason);
}
