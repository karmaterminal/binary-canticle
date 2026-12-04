// RFC-0001 §13: DNS-SD supplies locator hints only. The operator's exact catalog alone names keys and public streams.
//
// A PTR says only that the zone enrolled a station. It is registered, and listed under `stations` with its
// locators, only when its SRV gives an in-zone locator and its TXT is a valid §13.2 record for the catalog key.
// Every other enrolled candidate is listed under `enrolled`, with its reasons and no locator: a lapsed lease
// leaves the PTR in place (#217). The same contract as the station's dns_browse.py (#223).
//
// A negative answer (NXDOMAIN or NODATA) means "nothing there" only when it comes under the browsed zone's own
// SOA. Under any other SOA it is an error (ForeignNegativeAnswer), as a timeout or SERVFAIL is: never "no
// stations" and never "enrolled" (#218). node:dns never shows a negative's SOA, so the system reader asks the
// same question again over node:dgram (dns-negative.ts) and reads it from the authority section. With no SOA
// seen, it is an error for the service, but for one station's SRV or TXT it makes that station enrolled with
// `unverified-negative`: a lapsed lease is normal (bootstrap#1906), and one must not fail the browse for every
// other station.
import { createHash } from "node:crypto";
import { Resolver } from "node:dns/promises";
import type { BindingConfig } from "./config.ts";
import { readNegativeSoa } from "./dns-negative.ts";
import type { NegativeRead } from "./dns-negative.ts";

export type RecordHint = { type: string; ttl?: number; value?: string; target?: string; name?: string; port?: number; priority?: number; weight?: number; entries?: string[] };
export type RecordKind = "PTR" | "SRV" | "TXT";
/** The SOA a negative answer came under (its authority section), as the resolver saw it. */
export type SoaSeen = { owner: string; ttl?: number; minimum?: number };
/** NXDOMAIN or NODATA. `soa` is null when the resolver saw no SOA, or cannot show one (node:dns). */
export type NegativeAnswer = { negative: "NXDOMAIN" | "NODATA"; soa: SoaSeen | null };
/** Records of the queried kind, or a negative answer. An empty list is a negative answer with no SOA. */
export type DnsAnswer = RecordHint[] | NegativeAnswer;
export type DnsReader = (name: string, kind: RecordKind) => Promise<DnsAnswer>;
type TypedResolver = Pick<Resolver, "resolvePtr" | "resolveSrv" | "resolveTxt" | "cancel"> & Partial<Pick<Resolver, "getServers">>;
/** Reads a negative answer's SOA for a name and kind from the first of `servers` (dns-negative.ts); never rejects. */
export type NegativeSoaReader = (name: string, kind: RecordKind, servers: readonly string[]) => Promise<NegativeRead>;

export type Locator = { target: string; port: number; priority: number; weight: number };
export type EnrolledReason = "srv-absent" | "no-locator" | "txt-absent" | "txt-invalid" | "txt-ambiguous" | "txtvers" | "sid-absent" |
  "sid" | "k" | "streams-absent" | "unverified-negative";
type Entry = { station: string; key_id: string; public_streams: string[]; mismatches: string[]; ttl: number };
/** PTR + an in-zone SRV locator + a valid §13.2 TXT for the catalog key: a place to listen. */
export type RegisteredStation = Entry & { locators: Locator[] };
/** Named by the PTR but not registered: never a place to listen, so it carries no locator. */
export type EnrolledStation = Entry & { reasons: EnrolledReason[] };
export type BrowseResult = { domain: string; stations: RegisteredStation[]; enrolled: EnrolledStation[]; truncated: boolean; authority: string };

const MAX_INSTANCES = 32;
const MAX_RESULTS = 8;
const MAX_RECORDS = 8;
const MAX_CACHE = 128;
const MAX_TTL = 300;
const NEGATIVE_TTL = 60;
const TXTVERS = "1";
const AUTHORITY = "operator catalog; DNS locator hints only";

/**
 * A negative answer that does not come from the browsed zone. A resolver that does not serve the zone answers
 * NXDOMAIN under the SOA of whatever zone it does know (the root, for a private one). That says "I can't see
 * this zone", not "it holds no such name". `soaOwner` is the owner seen, or null if no SOA was seen.
 */
export class ForeignNegativeAnswer extends Error {
  override name = "ForeignNegativeAnswer";
  readonly qname: string;
  readonly kind: RecordKind;
  readonly soaOwner: string | null;
  readonly zone: string;
  constructor(qname: string, kind: RecordKind, soaOwner: string | null, zone: string) {
    const seen = soaOwner === null ? "with no SOA seen" : `under the SOA of ${soaOwner}`;
    super(`DNS ${kind} ${qname}: negative answer ${seen}, not of ${zone}; this resolver may not serve ${zone}, ` +
      "so the answer does not show that there is nothing there");
    this.qname = qname; this.kind = kind; this.soaOwner = soaOwner; this.zone = zone;
  }
}

const absolute = (name: string) => `${String(name).toLowerCase().replace(/\.+$/, "")}.`;
/** Both absolute and lower-case. */
const within = (name: string, zone: string) => name === zone || name.endsWith(`.${zone}`);

/**
 * The node:dns backend. node:dns (c-ares) rejects a negative answer with ENOTFOUND or ENODATA and never shows
 * its authority section, so it cannot say which zone's SOA the answer came under. On those two, `readNegative`
 * asks the resolver's first server the same question over UDP (#217). One response decides: absence is
 * verified by one complete response from the first configured server; the earlier node:dns negative is only
 * the trigger, and nothing of it is combined with the re-ask (🪨 on #227). The verdict is that reply's own: a
 * negative of the same kind (NXDOMAIN or NODATA) with its SOA, which Discoverer then judges (own zone, foreign)
 * and takes the TTL from. It is a fresh self-contained verdict, not evidence of what c-ares saw. A re-ask that
 * is positive (the name exists now), of the other kind, or unreadable (no server, a timeout, TC, a malformed
 * reply) gives no verdict: `soa: null`, conservatively, and no re-resolve. An absence it cannot verify
 * is not an absence: on the service it is an error, and on a station's SRV or TXT it is `unverified-negative`,
 * never a locator. A timeout, SERVFAIL or any other failure is thrown as it comes.
 *
 * TXT: node:dns hands back each character-string one char per byte (latin1; checked for all 256 byte values on
 * Node 24.21 and 26.12 against a loopback responder), so the bytes are recovered exactly and decoded as UTF-8,
 * fatally. An RR with any string that is not UTF-8 is returned with no entries, which readTxt counts as malformed
 * (`txt-invalid`), as dns_browse.py's replacement decode and U+FFFD check do. A char above 0xFF would mean the
 * bytes cannot be recovered (never seen); that RR is malformed too. readTxt separately rejects U+FFFD itself.
 */
export function createSystemDns(makeResolver: () => TypedResolver = () => new Resolver(),
  readNegative: NegativeSoaReader = readNegativeSoa): DnsReader {
  return async (name, kind) => {
    const resolver = makeResolver();
    let timer: NodeJS.Timeout | undefined;
    try {
      const lookup = kind === "PTR"
        ? resolver.resolvePtr(name).then((rows) => rows.slice(0, MAX_INSTANCES + 1).map((value) => ({ type: kind, value })))
        : kind === "SRV"
          ? resolver.resolveSrv(name).then((rows) => rows.slice(0, MAX_RECORDS).map((row) => ({ type: kind, ...row })))
          : resolver.resolveTxt(name).then((rows) => rows.slice(0, MAX_RECORDS).map((chunks) => {
            const entries = utf8Of(chunks);
            return entries ? { type: kind, entries } : { type: kind }; // no entries: a malformed RR
          }));
      return await Promise.race([
        lookup,
        new Promise<never>((_, reject) => { timer = setTimeout(() => { resolver.cancel(); reject(new Error("DNS timeout")); }, 2000); }),
      ]);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      const negative = code === "ENOTFOUND" ? "NXDOMAIN" : code === "ENODATA" ? "NODATA" : null;
      if (!negative) throw e;
      clearTimeout(timer); // the lookup is over; the reader has its own bound
      let servers: string[] = [];
      try { servers = resolver.getServers?.() ?? []; } catch { /* none to ask */ }
      const read = await readNegative(name, kind, servers).catch(() => null);
      // The verdict, rcode and SOA alike, is the re-ask's alone.
      if (read?.negative === negative) return { negative: read.negative, soa: read.soa };
      return { negative, soa: null }; // no verdict from one response: unverified (a station) or an error (the service)
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}

export const systemDns: DnsReader = createSystemDns();

// fatal: bytes that are not UTF-8 throw. ignoreBOM keeps a leading U+FEFF as a character, as Python's decode does.
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
/** One TXT RR's node:dns chunks (one char per byte) back to bytes, decoded as UTF-8; null if any is not UTF-8. */
function utf8Of(chunks: string[]): string[] | null {
  try {
    return chunks.map((chunk) => {
      if (/[^\x00-\xff]/.test(chunk)) throw new TypeError("not one char per byte");
      return UTF8.decode(Buffer.from(chunk, "latin1"));
    });
  } catch {
    return null;
  }
}

/** `unverified`: a negative answer with no SOA seen, so neither a record nor a shown absence. */
type Answer = { records: RecordHint[]; ttl: number; unverified?: true };
/**
 * A TTL as the answer gives it: whole seconds, 0 included (valid DNS: "don't cache"), or undefined when the
 * answer carries none (node:dns rows never do). One that is present but malformed reads as 0. Every clamp on a
 * TTL below only lowers it; an unknown TTL falls back to NEGATIVE_TTL (60 s).
 */
const ttlOf = (v: unknown): number | undefined =>
  v === undefined || v === null ? undefined : Number.isSafeInteger(v) && (v as number) >= 0 ? v as number : 0;

/** One TXT RR read by itself: its keys (a repeated key has no usable value), and whether it is malformed. */
type TxtRead = { invalid: boolean; hints: Map<string, string> };
function readTxt(r: RecordHint): TxtRead {
  const hints = new Map<string, string>();
  const entries = r.entries;
  // As dns_browse.py: an RR holding U+FFFD, in any key or value, is malformed (EF BF BD is valid UTF-8 for it).
  if (!Array.isArray(entries) || entries.length > 32 || entries.some((x) => typeof x !== "string" || x.includes("\ufffd")) ||
      entries.reduce((n, x) => n + Buffer.byteLength(x), 0) > 4096) return { invalid: true, hints };
  const seenKeys = new Set<string>();
  let invalid = false;
  for (const entry of entries) {
    const i = entry.indexOf("=");
    if (i <= 0 || i > 9) continue;
    const name = entry.slice(0, i).toLowerCase();
    if (seenKeys.has(name)) {
      invalid = true;
      hints.delete(name); // A repeated key is unusable, even if a later value agrees.
    } else {
      seenKeys.add(name);
      hints.set(name, entry.slice(i + 1));
    }
  }
  return { invalid, hints };
}

export class Discoverer {
  private cache = new Map<string, { until: number; answer: Answer }>();
  private cfg: BindingConfig["discovery"];
  private dns: DnsReader;
  private now: () => number;
  constructor(cfg: BindingConfig["discovery"], dns: DnsReader = systemDns, now: () => number = Date.now) {
    this.cfg = cfg; this.dns = dns; this.now = now;
  }

  /**
   * One answer, cached for its TTL, and not at all when that is 0. A negative answer under another zone's SOA
   * throws and is never cached. One with no SOA seen throws for the service. For a station's SRV or TXT
   * (`unverifiedBound` given: the TTL of the PTR that listed it), it is an unverified empty answer, cached for
   * NEGATIVE_TTL or that bound, whichever is shorter: it has no TTL of its own.
   */
  private async query(name: string, kind: RecordKind, zone: string, unverifiedBound?: number): Promise<Answer> {
    const station = unverifiedBound !== undefined;
    const key = `${kind}:${name}`;
    const cached = this.cache.get(key);
    if (cached && cached.until > this.now()) return cached.answer;
    const response = await this.dns(name, kind);
    let answer: Answer;
    if (Array.isArray(response)) {
      const records = response.filter((r) => r?.type === kind).slice(0, kind === "PTR" ? MAX_INSTANCES + 1 : MAX_RECORDS);
      // No record of the kind asked for, and no SOA to say whose absence it is.
      if (!records.length && !station) throw new ForeignNegativeAnswer(name, kind, null, zone);
      answer = records.length
        ? { records, ttl: Math.min(MAX_TTL, ...records.map((r) => ttlOf(r.ttl) ?? NEGATIVE_TTL)) }
        : { records, ttl: Math.min(NEGATIVE_TTL, unverifiedBound!), unverified: true };
    } else {
      const soa = response?.soa;
      const owner = soa && typeof soa.owner === "string" ? absolute(soa.owner) : null;
      if (owner === null) {
        if (!station) throw new ForeignNegativeAnswer(name, kind, null, zone);
        answer = { records: [], ttl: Math.min(NEGATIVE_TTL, unverifiedBound!), unverified: true };
      } else if (within(owner, zone) && within(absolute(name), owner)) {
        // The zone itself, or a zone cut below it that holds the queried name. RFC 2308: the negative TTL is
        // min(SOA TTL, SOA minimum), 0 included.
        answer = { records: [], ttl: Math.min(NEGATIVE_TTL, ttlOf(soa!.ttl) ?? NEGATIVE_TTL, ttlOf(soa!.minimum) ?? NEGATIVE_TTL) };
      } else {
        throw new ForeignNegativeAnswer(name, kind, owner, zone);
      }
    }
    if (answer.ttl > 0) {
      if (this.cache.size >= MAX_CACHE) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, { until: this.now() + answer.ttl * 1000, answer });
    }
    return answer;
  }

  async browse(domain: string, stream?: string): Promise<BrowseResult> {
    if (!this.cfg.domains.includes(domain)) throw new Error("domain is not explicitly configured");
    if (!this.cfg.catalog.length) return { domain, stations: [], enrolled: [], truncated: false, authority: AUTHORITY };
    const zone = absolute(domain);
    const service = `_canticle._udp.${zone}`;
    const ptr = await this.query(service, "PTR", zone);
    const stations: RegisteredStation[] = [];
    const enrolled: EnrolledStation[] = [];
    let outputTruncated = false;
    const seen = new Set<string>();
    for (const row of ptr.records.slice(0, MAX_INSTANCES)) {
      // node:dns returns PTR targets without the trailing dot ("cael._canticle._udp.example.org"); a
      // fixture or another resolver may include it. Compare undotted, then query SRV/TXT at the
      // absolute (dotted) name so cache keys and lookups are one shape either way.
      const instance = absolute(String(row.value ?? row.name ?? ""));
      const suffix = `.${service}`;
      if (!instance.endsWith(suffix) || seen.has(instance)) continue;
      seen.add(instance);
      const label = instance.slice(0, -suffix.length);
      if (!/^[a-z][a-z0-9-]{0,30}$/.test(label)) continue;
      const grant = this.cfg.catalog.find((e) => e.name === label);
      if (!grant || !grant.publicStreams.length || (stream && !grant.publicStreams.includes(stream))) continue;
      // The cap counts both lists, so it still bounds the SRV and TXT queries at 2 × MAX_RESULTS.
      if (stations.length + enrolled.length >= MAX_RESULTS) { outputTruncated = true; break; }
      const [srv, txt] = await Promise.all([this.query(instance, "SRV", zone, ptr.ttl), this.query(instance, "TXT", zone, ptr.ttl)]);
      // Each TXT RR is its own record, read alone: keys are never merged across RRs, so partial RRs cannot add
      // up to a registration. The same rule as dns_browse.py (#223).
      const reads = txt.records.map(readTxt);
      const key = Buffer.from(grant.publicKey, "base64");
      const keyId = createHash("sha256").update(key).digest("hex").slice(0, 16);
      const disagreements = ({ invalid, hints }: TxtRead) => [
        ...(invalid ? ["txt-invalid"] : []),
        ...(hints.has("sid") && hints.get("sid")!.toLowerCase() !== keyId ? ["sid"] : []),
        ...(hints.has("k") && hints.get("k") !== `ed25519:${grant.publicKey}` ? ["k"] : []),
        ...(hints.has("streams") && hints.get("streams") !== grant.publicStreams.join(",") ? ["streams"] : []),
      ];
      // Mismatches are reported for every RR (§13.4); registration is judged on one.
      const mismatches: string[] = reads.flatMap(disagreements);
      const locators: Locator[] = [];
      for (const r of srv.records) {
        // Same as the PTR above: node:dns returns the SRV target undotted ("silas.dandelion.cult").
        const target = absolute(String(r.target ?? r.name ?? ""));
        if (target.length > 254 || !/^[a-z0-9.-]+\.$/.test(target) || !target.endsWith(`.${zone}`) ||
            !Number.isInteger(r.port) || r.port! < 1 || r.port! > 65535) {
          mismatches.push("srv-target"); continue;
        }
        locators.push({ target, port: r.port!, priority: r.priority ?? 0, weight: r.weight ?? 0 });
      }
      // Registered needs all of these; each one missing is a reason, and the station is only enrolled.
      const reasons: EnrolledReason[] = [];
      if (!srv.records.length) reasons.push("srv-absent");
      else if (!locators.length) reasons.push("no-locator");
      // An absence no SOA vouches for: not a locator, and not shown absent either.
      if (srv.unverified || txt.unverified) reasons.push("unverified-negative");
      if (!txt.records.length) reasons.push("txt-absent");
      else if (reads.length > 1 || reads.some((t) => t.invalid)) {
        // More than one TXT RR is never registered, whatever each holds (RFC 6763 §6.8 lets a service type allow
        // several; §13.2 does not). The keys of such a TXT, or of an invalid one, are not judged.
        if (reads.some((t) => t.invalid)) reasons.push("txt-invalid");
        if (reads.length > 1) reasons.push("txt-ambiguous");
      } else {
        const { hints } = reads[0]!;
        const off = disagreements(reads[0]!);
        if (hints.get("txtvers") !== TXTVERS) reasons.push("txtvers");
        if (!hints.has("sid")) reasons.push("sid-absent");
        if (off.includes("sid")) reasons.push("sid");
        if (off.includes("k")) reasons.push("k");
        if (!hints.has("streams")) reasons.push("streams-absent");
      }
      // A streams disagreement alone is a mismatch (§13.4), not a reason: the catalog, not the TXT, names streams.
      const head = { station: grant.name, key_id: keyId, public_streams: stream ? [stream] : grant.publicStreams };
      const tail = { mismatches: [...new Set(mismatches)].sort(), ttl: Math.min(ptr.ttl, srv.ttl, txt.ttl) };
      if (reasons.length) enrolled.push({ ...head, reasons: reasons.sort(), ...tail });
      else stations.push({ ...head, locators, ...tail });
    }
    return { domain, stations, enrolled, truncated: ptr.records.length > MAX_INSTANCES || outputTruncated, authority: AUTHORITY };
  }
}
