// The node:dgram negative-answer reader (src/dns-negative.ts), against a fake DNS server on 127.0.0.1 that serves
// crafted replies, and through discover.ts's system reader with a real node:dns Resolver pointed at the same fake.
// No real network: every server here is loopback, on an ephemeral port.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dgram from "node:dgram";
import { Resolver } from "node:dns/promises";
import net from "node:net";
import { test } from "node:test";
import { parseConfig } from "../src/config.ts";
import { buildQuery, parseServer, readNegativeSoa, readResponse } from "../src/dns-negative.ts";
import type { NegativeRead } from "../src/dns-negative.ts";
import { createSystemDns, Discoverer } from "../src/discover.ts";

const domain = "example.org";
const service = `_canticle._udp.${domain}.`;
const instance = `cael.${service}`;
const TIMEOUT = 250;

const nameBytes = (name: string) => Buffer.concat([...name.replace(/\.$/, "").split(".").filter(Boolean)
  .map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0])]);
const u16 = (...v: number[]) => { const b = Buffer.alloc(2 * v.length); v.forEach((x, i) => b.writeUInt16BE(x, 2 * i)); return b; };
const u32 = (...v: number[]) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32BE(x, 4 * i)); return b; };
/** The query's question section, and where it ends. */
function questionOf(q: Buffer) {
  let i = 12;
  const labels: string[] = [];
  while (q[i]) { labels.push(q.subarray(i + 1, i + 1 + q[i]!).toString().toLowerCase()); i += q[i]! + 1; }
  return { name: `${labels.join(".")}.`, qtype: q.readUInt16BE(i + 1), section: q.subarray(12, i + 5) };
}
/** One RR: owner (wire bytes), type, class IN, TTL, rdata. */
const rr = (owner: Buffer, type: number, ttl: number, rdata: Buffer) => Buffer.concat([owner, u16(type, 1), u32(ttl), u16(rdata.length), rdata]);
const soaRdata = (minimum: number) => Buffer.concat([nameBytes("ns1.example.org"), nameBytes("hostmaster.example.org"), u32(2026120401, 3600, 600, 86400, minimum)]);
const soaRR = (owner: Buffer, ttl: number, minimum: number) => rr(owner, 6, ttl, soaRdata(minimum));
/** A reply to `q`: flags (QR|RD|RA by default, plus rcode), the question echoed, then answer and authority RRs. */
function reply(q: Buffer, o: { rcode?: number; flags?: number; id?: number; question?: Buffer; answers?: Buffer[]; authority?: Buffer[]; nscount?: number;
  additional?: Buffer[]; arcount?: number; trailing?: Buffer } = {}) {
  const answers = o.answers ?? [], authority = o.authority ?? [], additional = o.additional ?? [];
  const head = Buffer.concat([u16(o.id ?? q.readUInt16BE(0), (o.flags ?? 0x8180) | (o.rcode ?? 0), 1, answers.length, o.nscount ?? authority.length, o.arcount ?? additional.length)]);
  return Buffer.concat([head, o.question ?? questionOf(q).section, ...answers, ...authority, ...additional, o.trailing ?? Buffer.alloc(0)]);
}
/** An OPT (EDNS) pseudo-RR: type 41, class = UDP payload size, TTL = extended RCODE (top byte), version and flags. */
const optRR = (ttl = 0, owner: Buffer = Buffer.from([0])) => Buffer.concat([owner, u16(41, 1232), u32(ttl), u16(0)]);
/** A pointer to the "example.org" suffix of the question at offset 12, for a name under it. */
const pointerToZone = (q: Buffer) => { const at = q.indexOf(Buffer.from("\x07example\x03org\x00", "latin1"), 12); return u16(0xc000 | at); };

type Handler = (q: Buffer, n: number) => Buffer | Buffer[] | null;
/** A fake DNS server on 127.0.0.1: `handler` gets each query and its 1-based count for that name and type. */
async function fakeDns(handler: Handler) {
  const sock = dgram.createSocket("udp4");
  const asked: Buffer[] = [];
  const counts = new Map<string, number>();
  sock.on("message", (q, from) => {
    asked.push(q);
    const { name, qtype } = questionOf(q);
    const n = (counts.get(`${qtype} ${name}`) ?? 0) + 1;
    counts.set(`${qtype} ${name}`, n);
    const out = handler(q, n);
    for (const b of out === null ? [] : Array.isArray(out) ? out : [out]) sock.send(b, from.port, from.address);
  });
  await new Promise<void>((resolve) => sock.bind(0, "127.0.0.1", resolve));
  const port = sock.address().port;
  return { server: `127.0.0.1:${port}`, port, asked, counts, close: () => sock.close() };
}
async function readVia(handler: Handler, name = instance, kind: "PTR" | "SRV" | "TXT" = "SRV") {
  const fake = await fakeDns(handler);
  const started = Date.now();
  try {
    return { read: await readNegativeSoa(name, kind, [fake.server], TIMEOUT), ms: Date.now() - started, asked: fake.asked, port: fake.port };
  } finally {
    fake.close();
  }
}
const failed = (why: string): NegativeRead => ({ negative: null, soa: null, why } as NegativeRead);

// ---- The reader, alone ----

test("NXDOMAIN with the zone's SOA, its owner compressed into the question: the SOA is read", async () => {
  const { read, asked } = await readVia((q) => reply(q, { rcode: 3, authority: [soaRR(pointerToZone(q), 300, 17)] }));
  assert.deepEqual(read, { negative: "NXDOMAIN", soa: { owner: "example.org.", ttl: 300, minimum: 17 } });
  // The query: RD, one question for the name and type asked, IN, no EDNS (ARCOUNT 0).
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0]!.readUInt16BE(2), asked[0]!.readUInt16BE(4), asked[0]!.readUInt16BE(10)], [0x0100, 1, 0]);
  assert.deepEqual(questionOf(asked[0]!).name, instance);
  assert.equal(questionOf(asked[0]!).qtype, 33);
});

test("NODATA with the zone's SOA, uncompressed: the SOA is read", async () => {
  const { read } = await readVia((q) => reply(q, { authority: [soaRR(nameBytes(domain), 3600, 30)] }), instance, "TXT");
  assert.deepEqual(read, { negative: "NODATA", soa: { owner: "example.org.", ttl: 3600, minimum: 30 } });
});

test("a negative under the root's SOA is read with owner '.', for discover to refuse as foreign", async () => {
  const { read } = await readVia((q) => reply(q, { rcode: 3, authority: [soaRR(Buffer.from([0]), 86400, 86400)] }));
  assert.deepEqual(read, { negative: "NXDOMAIN", soa: { owner: ".", ttl: 86400, minimum: 86400 } });
});

test("a negative with no SOA (authority holds only NS) is read as no SOA", async () => {
  const { read } = await readVia((q) => reply(q, { rcode: 3, authority: [rr(nameBytes(domain), 2, 300, nameBytes("ns1.example.org"))] }));
  assert.deepEqual(read, { negative: "NXDOMAIN", soa: null });
});

test("SOA TTL 0 is reported as 0 (discover then caches nothing)", async () => {
  const { read } = await readVia((q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 0, 30)] }));
  assert.deepEqual(read, { negative: "NXDOMAIN", soa: { owner: "example.org.", ttl: 0, minimum: 30 } });
});

// RFC 2181 §8: a TTL with the most significant bit set is treated as 0. That holds for the SOA record's own TTL
// and for its MINIMUM field, the two halves of the negative TTL (RFC 2308 §5). 0x7FFFFFFF is the largest kept.
for (const [ttl, minimum, want] of [
  [0x80000000, 30, { ttl: 0, minimum: 30 }],
  [0xffffffff, 30, { ttl: 0, minimum: 30 }],
  [300, 0x80000000, { ttl: 300, minimum: 0 }],
  [300, 0xffffffff, { ttl: 300, minimum: 0 }],
  [0x7fffffff, 0x7fffffff, { ttl: 0x7fffffff, minimum: 0x7fffffff }],
] as const) {
  test(`RFC 2181 §8: SOA TTL 0x${ttl.toString(16)}, MINIMUM 0x${minimum.toString(16)} is read as ${want.ttl}, ${want.minimum}`, async () => {
    const { read } = await readVia((q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), ttl, minimum)] }));
    assert.deepEqual(read, { negative: "NXDOMAIN", soa: { owner: "example.org.", ...want } });
  });
}

// 🪨 on #227: RFC 6891 §6.1.3. With an OPT record the RCODE is 12 bits, its top 8 in the OPT TTL's top byte. Any
// nonzero extended part means the header's 4 bits are not the whole RCODE, so it is not a usable negative.
test("OPT extended RCODE 1 under a header NXDOMAIN (full RCODE 0x13): not a usable negative, no SOA", async () => {
  const { read } = await readVia((q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], additional: [optRR(0x01000000)] }));
  assert.deepEqual(read, failed("rcode"));
  const nodata = await readVia((q) => reply(q, { rcode: 0, authority: [soaRR(nameBytes(domain), 300, 17)], additional: [optRR(0xff000000)] }));
  assert.deepEqual(nodata.read, failed("rcode"));
});

test("control: OPT extended RCODE 0, with the DO flag set, still reads the SOA", async () => {
  const { read } = await readVia((q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], additional: [optRR(0x00008000)] }));
  assert.deepEqual(read, { negative: "NXDOMAIN", soa: { owner: "example.org.", ttl: 300, minimum: 17 } });
});

test("a complete OPT (EDNS) record in the additional section is walked, and the SOA is still read", async () => {
  const { read } = await readVia((q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], additional: [optRR()] }));
  assert.deepEqual(read, { negative: "NXDOMAIN", soa: { owner: "example.org.", ttl: 300, minimum: 17 } });
});

test("two SOAs of one owner give the smaller TTL and minimum; of two owners, no SOA", async () => {
  const same = await readVia((q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 40), soaRR(nameBytes(domain), 100, 90)] }));
  assert.deepEqual(same.read, { negative: "NXDOMAIN", soa: { owner: "example.org.", ttl: 100, minimum: 40 } });
  const two = await readVia((q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 40), soaRR(nameBytes("org"), 300, 40)] }));
  assert.deepEqual(two.read, failed("soa-ambiguous"));
});

test("TC is reported as truncated and never followed over TCP", async () => {
  const fake = await fakeDns((q) => reply(q, { flags: 0x8380, rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)] }));
  let tcp = 0;
  const listener = net.createServer((c) => { tcp++; c.destroy(); });
  await new Promise<void>((resolve, reject) => { listener.once("error", reject); listener.listen(fake.port, "127.0.0.1", resolve); });
  try {
    assert.deepEqual(await readNegativeSoa(instance, "SRV", [fake.server], TIMEOUT), failed("truncated"));
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(tcp, 0, "no TCP connection");
    assert.equal(fake.asked.length, 1, "no retry");
  } finally {
    fake.close();
    listener.close();
  }
});

test("a positive answer, SERVFAIL and a non-QUERY opcode are not a negative to read", async () => {
  const srv = rr(u16(0xc00c), 33, 120, Buffer.concat([u16(0, 0, 47113), nameBytes("cael.example.org")]));
  assert.deepEqual((await readVia((q) => reply(q, { answers: [srv] }))).read, failed("not-negative"));
  assert.deepEqual((await readVia((q) => reply(q, { rcode: 2 }))).read, failed("rcode"));
  assert.deepEqual((await readVia((q) => reply(q, { flags: 0x9180, rcode: 3 }))).read, failed("malformed"));
});

test("a reply with another query id is ignored: no SOA, after the bounded timeout", async () => {
  const { read, ms } = await readVia((q) => reply(q, { id: q.readUInt16BE(0) ^ 1, rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)] }));
  assert.deepEqual(read, failed("timeout"));
  assert.ok(ms >= TIMEOUT - 20 && ms < TIMEOUT + 1000, `${ms} ms`);
});

test("another question (name or type) with the right id is ignored too", async () => {
  const other = (q: Buffer) => Buffer.concat([nameBytes(`rune.${service}`), u16(33, 1)]);
  assert.deepEqual((await readVia((q) => reply(q, { rcode: 3, question: other(q), authority: [soaRR(nameBytes(domain), 300, 17)] }))).read, failed("timeout"));
  const txt = (q: Buffer) => Buffer.concat([nameBytes(instance), u16(16, 1)]);
  assert.deepEqual((await readVia((q) => reply(q, { rcode: 3, question: txt(q), authority: [soaRR(nameBytes(domain), 300, 17)] }))).read, failed("timeout"));
});

test("control: a forged id first, then the real reply: the real one is read", async () => {
  const { read } = await readVia((q) => [
    reply(q, { id: q.readUInt16BE(0) ^ 0x8000, rcode: 3, authority: [soaRR(Buffer.from([0]), 86400, 86400)] }),
    reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)] }),
  ]);
  assert.deepEqual(read, { negative: "NXDOMAIN", soa: { owner: "example.org.", ttl: 300, minimum: 17 } });
});

test("a silent server is a timeout, bounded", async () => {
  const { read, ms } = await readVia(() => null);
  assert.deepEqual(read, failed("timeout"));
  assert.ok(ms < TIMEOUT + 1000, `${ms} ms`);
});

test("no server, an unparseable server, or a name it will not ask: no packet, no SOA", async () => {
  assert.deepEqual(await readNegativeSoa(instance, "SRV", [], TIMEOUT), failed("no-server"));
  assert.deepEqual(await readNegativeSoa(instance, "SRV", ["resolver.example"], TIMEOUT), failed("no-server"));
  const fake = await fakeDns(() => null);
  try {
    assert.deepEqual(await readNegativeSoa("a b.example.org.", "SRV", [fake.server], TIMEOUT), failed("bad-name"));
    assert.deepEqual(await readNegativeSoa(`${"x".repeat(64)}.example.org.`, "SRV", [fake.server], TIMEOUT), failed("bad-name"));
    assert.equal(fake.asked.length, 0);
  } finally {
    fake.close();
  }
});

test("parseServer reads every getServers() shape and nothing else", () => {
  assert.deepEqual(parseServer("192.0.2.1"), { host: "192.0.2.1", port: 53 });
  assert.deepEqual(parseServer("192.0.2.1:5300"), { host: "192.0.2.1", port: 5300 });
  assert.deepEqual(parseServer("2001:db8::1"), { host: "2001:db8::1", port: 53 });
  assert.deepEqual(parseServer("[2001:db8::1]:5300"), { host: "2001:db8::1", port: 5300 });
  for (const bad of ["", "resolver.example", "192.0.2.1:0", "192.0.2.1:70000", "[2001:db8::1]", "192.0.2.300"]) assert.equal(parseServer(bad), null, bad);
});

// Malformed replies: each carries the right id and question, so the reader must judge it, fail closed and return
// at once (well before the timeout), never throw and never loop.
const malformed: [string, (q: Buffer) => Buffer][] = [
  ["a 5-byte packet", () => Buffer.from([0, 1, 0x81, 0x83, 0])],
  ["an authority count larger than the RRs present", (q) => reply(q, { rcode: 3, nscount: 2, authority: [soaRR(nameBytes(domain), 300, 17)] })],
  ["an RR cut off in its fixed fields", (q) => reply(q, { rcode: 3, nscount: 1, authority: [Buffer.concat([nameBytes(domain), u16(6, 1)])] })],
  ["an rdlength past the end", (q) => { const b = reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)] }); return b.subarray(0, b.length - 3); }],
  ["SOA rdata longer than its names and counters", (q) => reply(q, { rcode: 3, authority: [rr(nameBytes(domain), 6, 300, Buffer.concat([soaRdata(17), Buffer.from([0])]))] })],
  ["SOA rdata shorter than its counters", (q) => reply(q, { rcode: 3, authority: [rr(nameBytes(domain), 6, 300, soaRdata(17).subarray(0, -4))] })],
  ["an SOA of class CH", (q) => reply(q, { rcode: 3, authority: [Buffer.concat([nameBytes(domain), u16(6, 3), u32(300), u16(soaRdata(17).length), soaRdata(17)])] })],
  ["an extended label type (0x40)", (q) => reply(q, { rcode: 3, authority: [soaRR(Buffer.from([0x41, 0x00]), 300, 17)] })],
  ["an owner label holding a dot", (q) => reply(q, { rcode: 3, authority: [soaRR(Buffer.from("\x0bexample.org\x00", "latin1"), 300, 17)] })],
  ["an owner name over 255 bytes", (q) => reply(q, { rcode: 3, authority: [soaRR(Buffer.concat([...Array.from({ length: 5 }, () => Buffer.concat([Buffer.from([60]), Buffer.alloc(60, 0x61)])), Buffer.from([0])]), 300, 17)] })],
  ["a pointer to itself (a loop)", (q) => { const at = reply(q, { rcode: 3 }).length; return reply(q, { rcode: 3, authority: [soaRR(u16(0xc000 | at), 300, 17)] }); }],
  ["a pointer forward", (q) => { const at = reply(q, { rcode: 3 }).length; return reply(q, { rcode: 3, authority: [soaRR(u16(0xc000 | (at + 2)), 300, 17)] }); }],
  ["two pointers to each other (a loop)", (q) => {
    const at = reply(q, { rcode: 3 }).length;
    // The owner points at the SOA rdata's mname, which points back at the owner.
    const rdata = Buffer.concat([u16(0xc000 | at), nameBytes("hostmaster.example.org"), u32(1, 2, 3, 4, 17)]);
    return reply(q, { rcode: 3, authority: [rr(u16(0xc000 | (at + 12)), 6, 300, rdata)] });
  }],
  ["a pointer into the header", (q) => reply(q, { rcode: 3, authority: [soaRR(u16(0xc000 | 4), 300, 17)] })],
  // 🩸 on #227: every record the header declares must be present, in every section, and nothing after them.
  ["ARCOUNT 1 with nothing after the SOA", (q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], arcount: 1 })],
  ["ARCOUNT 1 whose OPT record is cut off after its type", (q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], additional: [optRR().subarray(0, 3)] })],
  ["ARCOUNT 1 whose OPT record's rdlength runs past the end", (q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], additional: [Buffer.concat([Buffer.from([0]), u16(41, 1232), u32(0), u16(4)])] })],
  ["trailing bytes after every declared record", (q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], trailing: Buffer.from([0, 0, 0]) })],
  ["trailing bytes after a complete OPT record", (q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], additional: [optRR()], trailing: Buffer.from([0]) })],
  // RFC 6891 §6.1.1: at most one OPT, only in the additional section, and its owner is the root.
  ["two OPT records", (q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], additional: [optRR(), optRR()] })],
  ["an OPT record in the authority section", (q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17), optRR()] })],
  ["an OPT record with a non-root owner", (q) => reply(q, { rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], additional: [optRR(0, nameBytes(domain))] })],
];
for (const [label, make] of malformed) {
  test(`malformed: ${label} is no SOA, at once`, async () => {
    const { read, ms } = await readVia(make);
    assert.deepEqual(read, failed("malformed"), label);
    assert.ok(ms < TIMEOUT, `${label}: ${ms} ms, not the timeout`);
  });
}

// mulberry32: a fixed seed, so a failure reproduces.
function prng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}

test("every prefix and 5000 seeded mutations of a valid reply: never a throw, and a prefix never shows an SOA", () => {
  const query = buildQuery(0x1234, instance, "SRV")!;
  const good = reply(query, { rcode: 3, authority: [soaRR(pointerToZone(query), 300, 17)] });
  assert.deepEqual(readResponse(good, query), { negative: "NXDOMAIN", soa: { owner: "example.org.", ttl: 300, minimum: 17 } });
  for (let n = 0; n < good.length; n++) {
    const read = readResponse(good.subarray(0, n), query);
    assert.equal(read?.soa ?? null, null, `prefix ${n}`);
  }
  const rand = prng(217);
  const started = Date.now();
  for (let i = 0; i < 5000; i++) {
    const b = Buffer.from(good);
    for (let k = 1 + Math.floor(rand() * 4); k > 0; k--) b[Math.floor(rand() * b.length)] = Math.floor(rand() * 256);
    const read = readResponse(b, query);
    assert.ok(read === null || typeof read === "object");
    if (read?.soa) assert.match(read.soa.owner, /^([a-z0-9_-]+\.)+$|^\.$/);
  }
  assert.ok(Date.now() - started < 5000);
});

// ---- Through discover.ts: node:dns (a real Resolver) and the reader both ask the fake on 127.0.0.1 ----

const key = Buffer.alloc(32, 7).toString("base64");
const keyId = createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 16);
const config = () => parseConfig({ binding: "rune", daemon: { socket: "/tmp/none" }, discovery: {
  domains: [domain], catalog: [{ name: "cael", publicKey: key, publicStreams: ["hymn"] }],
} }).discovery;
const txtRdata = () => Buffer.concat([`txtvers=1`, `sid=${keyId}`, `k=ed25519:${key}`, "streams=hymn"].flatMap((e) => [Buffer.from([e.length]), Buffer.from(e)]));
const srvRdata = () => Buffer.concat([u16(0, 0, 47113), nameBytes("cael.example.org")]);

/**
 * The zone as the fake serves it: the PTR names cael; cael's SRV and TXT are present unless `negative` says how
 * to answer for them. `negative(q, n)` gets the n-th query for that name and type (node:dns asks first, then the
 * reader). The service PTR is NXDOMAIN, the same way, when `emptyService`.
 */
function zoneServer(negative: (q: Buffer, n: number) => Buffer | null, at: ("SRV" | "TXT")[] = ["SRV", "TXT"], emptyService = false) {
  return fakeDns((q, n) => {
    const { name, qtype } = questionOf(q);
    if (name === service && qtype === 12) {
      return emptyService ? negative(q, n) : reply(q, { flags: 0x8580, answers: [rr(u16(0xc00c), 12, 300, nameBytes(instance))] });
    }
    if (name === instance && qtype === 33) return at.includes("SRV") ? negative(q, n) : reply(q, { flags: 0x8580, answers: [rr(u16(0xc00c), 33, 120, srvRdata())] });
    if (name === instance && qtype === 16) return at.includes("TXT") ? negative(q, n) : reply(q, { flags: 0x8580, answers: [rr(u16(0xc00c), 16, 120, txtRdata())] });
    return reply(q, { rcode: 3 });
  });
}
const nxUnder = (owner: Buffer, ttl: number, minimum: number) => (q: Buffer) => reply(q, { flags: 0x8580, rcode: 3, authority: [soaRR(owner, ttl, minimum)] });
async function discoverVia(fake: Awaited<ReturnType<typeof fakeDns>>, now?: () => number) {
  const dns = createSystemDns(() => { const r = new Resolver({ timeout: 1000, tries: 1 }); r.setServers([fake.server]); return r; });
  return new Discoverer(config(), dns, now);
}

test("control: all records present over loopback node:dns: registered, no re-ask", async () => {
  const fake = await zoneServer(() => null, []);
  try {
    const result = await (await discoverVia(fake)).browse(domain);
    assert.deepEqual(result.stations.map((s) => [s.station, s.locators]), [["cael", [{ target: "cael.example.org.", port: 47113, priority: 0, weight: 0 }]]]);
    assert.equal(fake.asked.length, 3);
  } finally {
    fake.close();
  }
});

// RFC 2308 §5 and dns_browse.py's ZeroTtlTests (#225): the negative TTL is min(SOA TTL, SOA minimum), capped at
// 60 s, and 0 is kept. The same (TTL, minimum) pairs as the Python rows.
// RFC 2181 §8 rows: a top-bit TTL or MINIMUM is 0, so 0 (not 60); 0x7FFFFFFF is kept, then capped at 60.
for (const [ttl, minimum, expected] of [[300, 17, 17], [0, 30, 0], [300, 0, 0], [3600, 3600, 60],
  [0x80000000, 30, 0], [0xffffffff, 30, 0], [300, 0x80000000, 0], [0x7fffffff, 0x7fffffff, 60]] as const) {
  test(`a lapsed lease under the zone's own SOA (0x${ttl.toString(16)}, 0x${minimum.toString(16)}): srv-absent, txt-absent, verified, ttl ${expected}`, async () => {
    const fake = await zoneServer(nxUnder(nameBytes(domain), ttl, minimum));
    try {
      const result = await (await discoverVia(fake)).browse(domain);
      assert.deepEqual(result.stations, []);
      assert.deepEqual(result.enrolled.map((e) => [e.station, e.reasons, e.ttl]), [["cael", ["srv-absent", "txt-absent"], expected]]);
      assert.equal("locators" in (result.enrolled[0] ?? {}), false);
      assert.deepEqual([fake.counts.get(`33 ${instance}`), fake.counts.get(`16 ${instance}`)], [2, 2], "node:dns, then the reader");
    } finally {
      fake.close();
    }
  });
}

for (const [ttl, minimum] of [[0, 30], [0x80000000, 30], [0xffffffff, 30], [300, 0x80000000]] as const) {
  test(`a verified negative with SOA (0x${ttl.toString(16)}, 0x${minimum.toString(16)}), negative TTL 0, is not cached: the next browse asks again`, async () => {
  const fake = await zoneServer(nxUnder(nameBytes(domain), ttl, minimum), ["TXT"]);
  try {
    const d = await discoverVia(fake, () => 0);
    await d.browse(domain);
    const second = await d.browse(domain);
    assert.deepEqual(second.enrolled.map((e) => [e.reasons, e.ttl]), [[["txt-absent"], 0]]);
    assert.equal(fake.counts.get(`16 ${instance}`), 4);
    assert.equal(fake.counts.get(`33 ${instance}`), 1, "the SRV (TTL 120) is cached");
  } finally {
    fake.close();
  }
  });
}

test("control: a verified negative with SOA (0x7fffffff, 0x7fffffff) is cached for 60 s: the next browse does not ask", async () => {
  const fake = await zoneServer(nxUnder(nameBytes(domain), 0x7fffffff, 0x7fffffff), ["TXT"]);
  try {
    const d = await discoverVia(fake, () => 0);
    await d.browse(domain);
    const second = await d.browse(domain);
    assert.deepEqual(second.enrolled.map((e) => [e.reasons, e.ttl]), [[["txt-absent"], 60]]);
    assert.equal(fake.counts.get(`16 ${instance}`), 2);
  } finally {
    fake.close();
  }
});

test("an empty fleet zone (service NXDOMAIN under its own SOA) is no stations, not an error", async () => {
  const fake = await zoneServer(nxUnder(nameBytes(domain), 300, 30), [], true);
  try {
    const result = await (await discoverVia(fake)).browse(domain);
    assert.deepEqual([result.stations, result.enrolled], [[], []]);
  } finally {
    fake.close();
  }
});

test("a station negative under a foreign SOA (the root) now fails the browse, as the contract says", async () => {
  const fake = await zoneServer(nxUnder(Buffer.from([0]), 86400, 86400), ["TXT"]);
  try {
    await assert.rejects((await discoverVia(fake)).browse(domain), /DNS TXT cael\._canticle\._udp\.example\.org\.: negative answer under the SOA of \./);
  } finally {
    fake.close();
  }
});

test("a service negative under a sibling zone's SOA fails the browse", async () => {
  const fake = await zoneServer(nxUnder(nameBytes("example.net"), 300, 30), [], true);
  try {
    await assert.rejects((await discoverVia(fake)).browse(domain), /DNS PTR _canticle\._udp\.example\.org\.: negative answer under the SOA of example\.net\./);
  } finally {
    fake.close();
  }
});

// 🪨 on #227: node:dns's negative and the re-ask are two responses, and they can disagree (failover, a cache, a
// zone change). One response decides: absence is verified by one complete response from the first configured
// server; the earlier node:dns negative is only the trigger. Nothing of the first answer is combined with it.
const rootThenOwn = (q: Buffer, n: number) => n === 1 ? nxUnder(Buffer.from([0]), 86400, 86400)(q) : nxUnder(nameBytes(domain), 300, 17)(q);
const ownThenRoot = (q: Buffer, n: number) => n === 1 ? nxUnder(nameBytes(domain), 300, 17)(q) : nxUnder(Buffer.from([0]), 86400, 86400)(q);

test("two answers, foreign SOA then own SOA: the re-ask alone decides, a fresh self-contained verdict (verified absence, its TTL), not evidence of what c-ares saw", async () => {
  const station = await zoneServer(rootThenOwn);
  try {
    const result = await (await discoverVia(station)).browse(domain);
    assert.deepEqual(result.enrolled.map((e) => [e.reasons, e.ttl]), [[["srv-absent", "txt-absent"], 17]]);
    assert.deepEqual([station.counts.get(`33 ${instance}`), station.counts.get(`16 ${instance}`)], [2, 2]);
  } finally {
    station.close();
  }
  const svc = await zoneServer(rootThenOwn, [], true);
  try {
    const result = await (await discoverVia(svc)).browse(domain);
    assert.deepEqual([result.stations, result.enrolled], [[], []]);
  } finally {
    svc.close();
  }
});

test("two answers, own SOA then foreign SOA: the re-ask alone decides, and it fails closed (browse_failed, never verified), at the station and the service", async () => {
  for (const at of [["TXT"], []] as ("SRV" | "TXT")[][]) {
    const fake = await zoneServer(ownThenRoot, at, at.length === 0);
    try {
      await assert.rejects((await discoverVia(fake)).browse(domain), /negative answer under the SOA of \./);
    } finally {
      fake.close();
    }
  }
});

/** The record asked for, present: the name exists by the time of the re-ask. An own SOA rides in authority too. */
function positive(q: Buffer) {
  const { qtype } = questionOf(q);
  const rdata = qtype === 12 ? nameBytes(instance) : qtype === 33 ? srvRdata() : txtRdata();
  return reply(q, { flags: 0x8580, answers: [rr(u16(0xc00c), qtype, 120, rdata)], authority: [soaRR(nameBytes(domain), 300, 17)] });
}

// Controls: when the re-ask gives no verdict of its own, discover keeps #224's behaviour.
for (const [label, negative] of [
  ["a re-ask whose OPT carries extended RCODE 1 (full RCODE 0x13, not NXDOMAIN)", (q: Buffer, n: number) => n === 1
    ? reply(q, { flags: 0x8580, rcode: 3 }) : reply(q, { flags: 0x8580, rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], additional: [optRR(0x01000000)] })],
  // node:dns itself refuses this packet (EBADRESP), so only the re-ask carries it.
  ["a re-ask that declares an additional record it does not carry (ARCOUNT 1, ends after the SOA)", (q: Buffer, n: number) => n === 1
    ? reply(q, { flags: 0x8580, rcode: 3 }) : reply(q, { flags: 0x8580, rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)], arcount: 1 })],
  ["a re-ask that is now positive (the name exists): no absence reported, and no locator from it", (q: Buffer, n: number) => n === 1 ? nxUnder(nameBytes(domain), 300, 17)(q) : positive(q)],
  ["no SOA in the reply", (q: Buffer) => reply(q, { flags: 0x8580, rcode: 3 })],
  ["a truncated (TC) re-ask", (q: Buffer, n: number) => reply(q, { flags: n === 1 ? 0x8580 : 0x8780, rcode: 3, authority: [soaRR(nameBytes(domain), 300, 17)] })],
  ["a malformed re-ask (pointer loop)", (q: Buffer, n: number) => n === 1 ? reply(q, { flags: 0x8580, rcode: 3 })
    : reply(q, { flags: 0x8580, rcode: 3, authority: [soaRR(u16(0xc000 | reply(q, { rcode: 3 }).length), 300, 17)] })],
  ["a re-ask that is now NODATA, not NXDOMAIN", (q: Buffer, n: number) => reply(q, { flags: 0x8580, rcode: n === 1 ? 3 : 0, authority: [soaRR(nameBytes(domain), 300, 17)] })],
] as [string, (q: Buffer, n: number) => Buffer][]) {
  test(`control: ${label}: the station stays unverified-negative, the service still fails`, async () => {
    const station = await zoneServer(negative);
    try {
      const result = await (await discoverVia(station)).browse(domain);
      assert.deepEqual(result.enrolled.map((e) => e.reasons), [["srv-absent", "txt-absent", "unverified-negative"]], label);
    } finally {
      station.close();
    }
    const svc = await zoneServer(negative, [], true);
    try {
      await assert.rejects((await discoverVia(svc)).browse(domain), /negative answer with no SOA seen/, label);
    } finally {
      svc.close();
    }
  });
}
