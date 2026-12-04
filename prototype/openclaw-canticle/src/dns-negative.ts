// A minimal node:dgram DNS reader for the one thing node:dns cannot show: the SOA in the authority section of a
// negative answer (NXDOMAIN or NODATA). RFC 2308 §3: a negative answer carries the SOA of the zone it came from,
// and its negative TTL is min(SOA TTL, SOA MINIMUM) (§5; discover.ts applies that). discover.ts asks this reader
// after node:dns reports ENOTFOUND or ENODATA, so that a negative under the browsed zone's own SOA can be read as
// an absence, as dns_browse.py reads it through dnspython (#217, #218).
//
// It fails closed. Anything it cannot read exactly is "no SOA" (`soa: null` and a `why`), never a throw: one UDP
// question to one server, no retry, no EDNS. A reply must come from that server (a connected socket), carry the
// query's id and echo its question; anything else is ignored until the deadline. Every record the header
// declares, in the answer, authority and additional sections, must be present and whole, and nothing may follow
// the last one; otherwise the reply is malformed. An OPT record must be the only one, in the additional section,
// owned by the root, and its extended RCODE must be 0 (RFC 6891). A truncated (TC) reply is
// reported as `truncated` and never followed over TCP. A compression pointer must point strictly back, before
// the run of labels that holds it, so a pointer loop ends at once.
import { randomInt } from "node:crypto";
import dgram from "node:dgram";
import { isIP } from "node:net";
import type { RecordKind, SoaSeen } from "./discover.ts";

export type ReadFailure = "no-server" | "bad-name" | "unreachable" | "timeout" | "truncated" | "malformed" | "rcode" |
  "not-negative" | "soa-ambiguous";
/** A negative answer, with its authority SOA if it had one; or why there is no negative answer to show. */
export type NegativeRead =
  | { negative: "NXDOMAIN" | "NODATA"; soa: SoaSeen | null }
  | { negative: null; soa: null; why: ReadFailure };

export const READ_TIMEOUT_MS = 1000;
const QTYPE: Record<RecordKind, number> = { PTR: 12, SRV: 33, TXT: 16 };
const SOA = 6;
const OPT = 41;
const IN = 1;
/** RFC 2181 §8: a TTL with the most significant bit set is treated as 0. Used for the SOA's TTL and its MINIMUM. */
const ttl32 = (v: number) => (v > 0x7fffffff ? 0 : v);
const fail = (why: ReadFailure): NegativeRead => ({ negative: null, soa: null, why });

/** One `getServers()` entry ("192.0.2.1", "192.0.2.1:5300", "2001:db8::1", "[2001:db8::1]:5300"), or null. */
export function parseServer(entry: string): { host: string; port: number } | null {
  const m = /^\[([^\]]+)\]:(\d{1,5})$/.exec(entry) ?? /^([0-9.]+):(\d{1,5})$/.exec(entry);
  const host = m ? m[1]! : entry;
  const port = m ? Number(m[2]) : 53;
  return isIP(host) && port >= 1 && port <= 65535 ? { host, port } : null;
}

/** The query: id, RD, one question (IN). Null for a name this reader will not ask (not plain LDH/underscore labels). */
export function buildQuery(id: number, name: string, kind: RecordKind): Buffer | null {
  const labels = name.toLowerCase().replace(/\.$/, "").split(".");
  if (!labels.every((l) => /^[a-z0-9_-]{1,63}$/.test(l))) return null;
  const qname = Buffer.concat([...labels.flatMap((l) => [Buffer.from([l.length]), Buffer.from(l, "ascii")]), Buffer.from([0])]);
  if (qname.length > 255) return null;
  const head = Buffer.alloc(12);
  head.writeUInt16BE(id, 0);
  head.writeUInt16BE(0x0100, 2); // RD: the system resolver recurses for us
  head.writeUInt16BE(1, 4);
  const tail = Buffer.alloc(4);
  tail.writeUInt16BE(QTYPE[kind], 0);
  tail.writeUInt16BE(IN, 2);
  return Buffer.concat([head, qname, tail]);
}

/** The name at `at`: its labels, lower-cased, and the offset after it; null if malformed. */
function readName(buf: Buffer, at: number): { labels: string[]; end: number } | null {
  const labels: string[] = [];
  let pos = at, floor = at, end = -1, length = 1;
  for (;;) {
    if (pos >= buf.length) return null;
    const b = buf[pos]!;
    if (b === 0) return { labels, end: end < 0 ? pos + 1 : end };
    if ((b & 0xc0) === 0xc0) {
      if (pos + 1 >= buf.length) return null;
      const target = ((b & 0x3f) << 8) | buf[pos + 1]!;
      // Strictly back from where this run of labels began: each hop lowers `floor`, so the walk always ends.
      if (target < 12 || target >= floor) return null;
      if (end < 0) end = pos + 2;
      pos = floor = target;
      continue;
    }
    if (b & 0xc0) return null; // 0x40 and 0x80: label types this reader does not know
    length += b + 1;
    if (length > 255 || pos + 1 + b > buf.length) return null;
    labels.push(buf.toString("latin1", pos + 1, pos + 1 + b).toLowerCase());
    pos += 1 + b;
  }
}

const sameLabels = (a: string[], b: string[]) => a.length === b.length && a.every((l, i) => l === b[i]);

/**
 * One reply to `query`: null when it is not a reply to it (another id or question: keep waiting), else what it
 * shows. Pure, bounded by the packet's length, and it never throws on any bytes.
 */
export function readResponse(buf: Buffer, query: Buffer): NegativeRead | null {
  try {
    if (buf.length < 12) return fail("malformed");
    const flags = buf.readUInt16BE(2);
    if (buf.readUInt16BE(0) !== query.readUInt16BE(0) || !(flags & 0x8000) || buf.readUInt16BE(4) !== 1) return null;
    const asked = readName(query, 12)!;
    const question = readName(buf, 12);
    if (!question || question.end + 4 > buf.length || !sameLabels(question.labels, asked.labels) ||
        !buf.subarray(question.end, question.end + 4).equals(query.subarray(asked.end, asked.end + 4))) return null;
    if ((flags >> 11) & 0xf) return fail("malformed"); // not a QUERY
    if (flags & 0x0200) return fail("truncated"); // TC: reported, not followed over TCP
    const rcode = flags & 0xf;
    if (rcode !== 0 && rcode !== 3) return fail("rcode");
    const ancount = buf.readUInt16BE(6), nscount = buf.readUInt16BE(8), arcount = buf.readUInt16BE(10);
    const soas: SoaSeen[] = [];
    let pos = question.end + 4;
    let opts = 0, extendedRcode = 0;
    // Every record the header declares, in all three sections, must be present and whole (🩸 on #227): a packet
    // that ends early is malformed even without TC. Only the authority section's SOAs are read.
    for (let i = 0; i < ancount + nscount + arcount; i++) {
      const owner = readName(buf, pos);
      if (!owner || owner.end + 10 > buf.length) return fail("malformed");
      const type = buf.readUInt16BE(owner.end);
      const rdata = owner.end + 10;
      pos = rdata + buf.readUInt16BE(owner.end + 8);
      if (pos > buf.length) return fail("malformed");
      if (type === OPT) {
        // RFC 6891 §6.1.1: at most one OPT, in the additional section, owned by the root. §6.1.3: its TTL's top
        // byte is the upper 8 bits of a 12-bit RCODE (🪨 on #227).
        if (++opts > 1 || i < ancount + nscount || owner.labels.length) return fail("malformed");
        extendedRcode = buf.readUInt32BE(owner.end + 4) >>> 24;
        continue;
      }
      if (type !== SOA || i < ancount || i >= ancount + nscount) continue; // NS, RRSIG, NSEC: walked, not read
      const mname = readName(buf, rdata);
      const rname = mname && readName(buf, mname.end);
      // The owner is compared as text by discover.ts, so its labels must not hold a dot or anything else odd.
      if (buf.readUInt16BE(owner.end + 2) !== IN || !rname || rname.end + 20 !== pos ||
          !owner.labels.every((l) => /^[a-z0-9_-]+$/.test(l))) return fail("malformed");
      soas.push({ owner: `${owner.labels.join(".")}.`, ttl: ttl32(buf.readUInt32BE(owner.end + 4)), minimum: ttl32(buf.readUInt32BE(rname.end + 16)) });
    }
    if (pos !== buf.length) return fail("malformed"); // bytes after the last declared record
    if (extendedRcode) return fail("rcode"); // the full RCODE is not NOERROR or NXDOMAIN
    if (ancount) return fail("not-negative"); // an answer (a record, or a CNAME chain): no plain negative
    const negative = rcode === 3 ? "NXDOMAIN" : "NODATA";
    if (!soas.length) return { negative, soa: null };
    if (soas.some((s) => s.owner !== soas[0]!.owner)) return fail("soa-ambiguous");
    return { negative, soa: { owner: soas[0]!.owner, ttl: Math.min(...soas.map((s) => s.ttl!)), minimum: Math.min(...soas.map((s) => s.minimum!)) } };
  } catch {
    return fail("malformed");
  }
}

/** Ask `servers[0]` the question once, over UDP, and read the reply's negative answer and SOA. Never rejects. */
export function readNegativeSoa(name: string, kind: RecordKind, servers: readonly string[], timeoutMs = READ_TIMEOUT_MS): Promise<NegativeRead> {
  const server = servers.length ? parseServer(servers[0]!) : null;
  if (!server) return Promise.resolve(fail("no-server"));
  const query = buildQuery(randomInt(0x10000), name, kind);
  if (!query) return Promise.resolve(fail("bad-name"));
  return new Promise((resolve) => {
    const sock = dgram.createSocket(isIP(server.host) === 6 ? "udp6" : "udp4");
    let done = false;
    let timer: NodeJS.Timeout | undefined;
    const finish = (read: NegativeRead) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { sock.close(); } catch { /* already closed */ }
      resolve(read);
    };
    timer = setTimeout(() => finish(fail("timeout")), timeoutMs);
    sock.on("error", () => finish(fail("unreachable")));
    sock.on("message", (msg) => { const read = readResponse(msg, query); if (read) finish(read); });
    try {
      // Connected: the kernel drops datagrams from any other address or port.
      sock.connect(server.port, server.host, () => {
        if (done) return;
        try { sock.send(query, (e) => { if (e) finish(fail("unreachable")); }); } catch { finish(fail("unreachable")); }
      });
    } catch {
      finish(fail("unreachable"));
    }
  });
}
