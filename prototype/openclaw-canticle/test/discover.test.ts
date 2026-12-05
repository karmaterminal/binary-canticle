import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dgram from "node:dgram";
import { Resolver } from "node:dns/promises";
import { mock, test } from "node:test";
import { parseConfig } from "../src/config.ts";
import { createSystemDns, Discoverer } from "../src/discover.ts";
import { createTool } from "../src/tools.ts";
import type { BrowseResult, DnsAnswer, NegativeAnswer } from "../src/discover.ts";

const key = Buffer.alloc(32, 7).toString("base64");
const otherKey = Buffer.alloc(32, 9).toString("base64");
const keyId = createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 16);
const otherKeyId = createHash("sha256").update(Buffer.from(otherKey, "base64")).digest("hex").slice(0, 16);
const domain = "example.org";
const service = `_canticle._udp.${domain}.`;
const instance = `cael.${service}`;
const config = () => parseConfig({ binding: "rune", daemon: { socket: "/tmp/none" }, discovery: {
  domains: [domain], catalog: [{ name: "cael", publicKey: key, publicStreams: ["hymn"] }],
} }).discovery;

// A negative answer as a resolver that can see the authority section reports it. The zone's own SOA makes
// it a real absence; any other SOA, or none, makes it an error (#218).
const ownSoa = { owner: `${domain}.`, ttl: 30, minimum: 30 };
const absent = (negative: NegativeAnswer["negative"] = "NODATA"): NegativeAnswer => ({ negative, soa: ownSoa });
const SRV = [{ type: "SRV", target: "cael.example.org.", port: 47113, ttl: 120 }];
// A well-formed §13.2 TXT for cael's key; `over` replaces or (undefined) drops a key.
function txtRecord(over: Record<string, string | undefined> = {}) {
  const fields: Record<string, string | undefined> = { txtvers: "1", sid: keyId, k: `ed25519:${key}`, streams: "hymn", ...over };
  return [{ type: "TXT", ttl: 120, entries: Object.entries(fields).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${v}`) }];
}
// One zone: the PTR names cael; SRV and TXT are what the row gives, absent under the zone's own SOA otherwise.
function zone(rows: { srv?: DnsAnswer; txt?: DnsAnswer; ptr?: DnsAnswer } = {}, seen: string[] = []) {
  return async (name: string, kind: string): Promise<DnsAnswer> => {
    seen.push(`${kind}:${name}`);
    if (name === service && kind === "PTR") return rows.ptr ?? [{ type: "PTR", value: instance, ttl: 300 }];
    if (name === instance && kind === "SRV") return rows.srv ?? absent();
    if (name === instance && kind === "TXT") return rows.txt ?? absent();
    return absent("NXDOMAIN");
  };
}
const browse = async (dns: ReturnType<typeof zone>, stream?: string) =>
  await new Discoverer(config(), dns).browse(domain, stream) as BrowseResult;

test("untuned domain and empty catalog never query DNS", async () => {
  let calls = 0;
  const dns = async () => { calls++; return []; };
  const d = new Discoverer({ domains: [domain], catalog: [] }, dns);
  const empty = await d.browse(domain);
  assert.deepEqual(empty.stations, []);
  assert.deepEqual(empty.enrolled, []);
  await assert.rejects(d.browse("other.org"), /explicitly configured/);
  assert.equal(calls, 0);
});

test("only catalog public streams surface; DNS mismatches never confer identity", async () => {
  const seen: string[] = [];
  const dns = async (name: string, kind: string): Promise<DnsAnswer> => {
    seen.push(`${kind}:${name}`);
    if (name === service && kind === "PTR") return [{ type: "PTR", value: instance, ttl: 300 }, { type: "PTR", value: `outsider.${service}` }];
    if (name === instance && kind === "SRV") return [{ type: "SRV", target: "relay.example.org.", port: 47113, ttl: 120 }];
    if (name === instance && kind === "TXT") return [{ type: "TXT", entries: ["txtvers=1", "sid=0000000000000000", "k=ed25519:bogus", "streams=hymn,private"], ttl: 120 }];
    return absent("NXDOMAIN");
  };
  const d = new Discoverer(config(), dns);
  const result = await d.browse(domain);
  // A TXT whose sid and k name another key is not this grant's record: enrolled, never a station.
  assert.deepEqual(result.stations, []);
  assert.equal(result.enrolled.length, 1);
  assert.deepEqual(result.enrolled[0]?.public_streams, ["hymn"]);
  assert.deepEqual(result.enrolled[0]?.mismatches, ["k", "sid", "streams"]);
  assert.deepEqual(result.enrolled[0]?.reasons, ["k", "sid"]);
  assert.equal(JSON.stringify(result).includes("private"), false);
  assert.equal(JSON.stringify(result).includes("relay"), false, "no locator for an enrolled station");
  assert.deepEqual(seen, [`PTR:${service}`, `SRV:${instance}`, `TXT:${instance}`]);
  const filtered = await d.browse(domain, "private");
  assert.deepEqual([filtered.stations, filtered.enrolled], [[], []]);
});

test("a repeated TXT key in one RR invalidates it, including a later repeat that agrees", async () => {
  const result = await browse(zone({ srv: SRV, txt: [
    { type: "TXT", entries: ["txtvers=1", "sid=0000000000000000", `k=ed25519:${key}`, "streams=hymn", `sid=${keyId}`, "sid=0000000000000000"] },
  ] }));
  assert.deepEqual(result.stations, []);
  assert.deepEqual(result.enrolled[0]?.mismatches, ["txt-invalid"]);
  assert.deepEqual(result.enrolled[0]?.reasons, ["txt-invalid"]);
  assert.deepEqual(result.enrolled[0]?.public_streams, ["hymn"]);
});

test("TXT keys differing only by case are duplicate and unusable", async () => {
  const result = await browse(zone({ srv: SRV, txt: [
    { type: "TXT", entries: ["txtvers=1", `sid=${keyId}`, `k=ed25519:${key}`, "StReAmS=private", "streams=hymn"] },
  ] }));
  assert.deepEqual(result.enrolled[0]?.mismatches, ["txt-invalid"]);
  assert.deepEqual(result.enrolled[0]?.reasons, ["txt-invalid"]);
  assert.deepEqual(result.enrolled[0]?.public_streams, ["hymn"]);
});

test("TXT RRs that disagree, each with a repeated key or a wrong key, are ambiguous; mismatches still report", async () => {
  const result = await browse(zone({ srv: SRV, txt: [
    { type: "TXT", entries: ["txtvers=1", `sid=${keyId}`, "k=ed25519:wrong", "streams=private"] },
    { type: "TXT", entries: ["sid=0000000000000000", `k=ed25519:${key}`, "streams=hymn", `sid=${keyId}`] },
  ] }));
  assert.deepEqual(result.stations, []);
  // As dns_browse.py (#223): an invalid RR and several RRs are each a reason.
  assert.deepEqual(result.enrolled[0]?.reasons, ["txt-ambiguous", "txt-invalid"]);
  assert.deepEqual(result.enrolled[0]?.mismatches, ["k", "streams", "txt-invalid"]);
});

test("a lone mixed-case TXT key is checked against the catalog", async () => {
  const result = await browse(zone({ srv: SRV, txt: txtRecord({ streams: undefined, StReAmS: "private" }) }));
  // A streams disagreement alone is a mismatch, not a reason: the catalog, not the TXT, names the streams.
  assert.deepEqual(result.stations[0]?.mismatches, ["streams"]);
  assert.deepEqual(result.stations[0]?.public_streams, ["hymn"]);
  assert.deepEqual(result.enrolled, []);
});

test("TTL refresh, negative cache, out-of-zone target, and instance bound", async () => {
  let now = 0;
  let calls = 0;
  const dns = async (name: string, kind: string): Promise<DnsAnswer> => {
    calls++;
    if (name === service && kind === "PTR") return [{ type: "PTR", value: instance, ttl: 3 }];
    if (name === instance && kind === "SRV") return [{ type: "SRV", target: "evil.other.org.", port: 47113, ttl: 2 }];
    return absent();
  };
  const d = new Discoverer(config(), dns, () => now);
  const r = await d.browse(domain);
  assert.deepEqual(r.stations, []);
  assert.equal("locators" in (r.enrolled[0] ?? {}), false);
  assert.deepEqual(r.enrolled[0]?.reasons, ["no-locator", "txt-absent"]);
  assert.deepEqual(r.enrolled[0]?.mismatches, ["srv-target"]);
  assert.equal(r.enrolled[0]?.ttl, 2);
  await d.browse(domain);
  assert.equal(calls, 3);
  now = 2000;
  await d.browse(domain);
  assert.equal(calls, 4); // SRV expired; PTR and negative TXT still cached.
  const many = async (name: string, kind: string): Promise<DnsAnswer> => name === service && kind === "PTR"
    ? Array.from({ length: 40 }, (_, i) => ({ type: "PTR", value: `cael${i}.${service}`, ttl: 100 })) : absent();
  assert.equal((await new Discoverer(config(), many).browse(domain)).truncated, true);
});

test("catalog validation refuses malformed identity or public stream", () => {
  assert.throws(() => parseConfig({ binding: "rune", daemon: { socket: "/tmp/none" }, discovery: {
    domains: [domain], catalog: [{ name: "cael", publicKey: key, publicStreams: ["*"] }],
  } }), /discovery.catalog/);
});

test("negative PTR cache expires and out-of-zone PTR cannot trigger more queries", async () => {
  let now = 0;
  let calls = 0;
  const dns = async () => { calls++; return [{ type: "PTR", value: "cael._canticle._udp.evil.org.", ttl: 600 }]; };
  const d = new Discoverer(config(), dns, () => now);
  const r = await d.browse(domain);
  assert.deepEqual([r.stations, r.enrolled], [[], []]);
  await d.browse(domain);
  assert.equal(calls, 1);
  now = 300_000;
  await d.browse(domain);
  assert.equal(calls, 2);
});

test("output caps eight rows even when PTR names many cataloged stations", async () => {
  const catalog = Array.from({length: 12}, (_, i) => ({ name: `cael${i}`, publicKey: key, publicStreams: ["hymn"] }));
  const dns = async (name: string, kind: string): Promise<DnsAnswer> => name === service && kind === "PTR"
    ? catalog.map((c) => ({ type: "PTR", value: `${c.name}.${service}`, ttl: 300 }))
    : kind === "SRV" ? [{ type: "SRV", name: "relay.example.org.", port: 47113, ttl: 120 }] : txtRecord();
  const result = await new Discoverer({ domains: [domain], catalog }, dns).browse(domain);
  assert.equal(result.stations.length, 8);
  assert.equal(result.truncated, true);
  // The cap counts both lists: four registered and four enrolled still make eight rows.
  const mixed = async (name: string, kind: string): Promise<DnsAnswer> => name === service && kind === "PTR"
    ? catalog.map((c) => ({ type: "PTR", value: `${c.name}.${service}`, ttl: 300 }))
    : kind === "SRV" && Number(name.slice(4, name.indexOf("."))) % 2 === 0 ? SRV : kind === "TXT" ? txtRecord() : absent();
  const both = await new Discoverer({ domains: [domain], catalog }, mixed).browse(domain);
  assert.deepEqual([both.stations.length, both.enrolled.length, both.truncated], [4, 4, true]);
});

test("system DNS backend makes typed lookups and bounds mapped records", async () => {
  const calls: string[] = [];
  const dns = createSystemDns(() => ({
    resolvePtr: async (name: string) => { calls.push(`PTR:${name}`); return Array.from({ length: 40 }, () => instance); },
    resolveSrv: async (name: string) => { calls.push(`SRV:${name}`); return [{ name: "relay.example.org.", port: 47113, priority: 1, weight: 2 }]; },
    resolveTxt: async (name: string) => { calls.push(`TXT:${name}`); return [["streams=hymn"]]; },
    cancel: () => { throw new Error("unexpected cancel"); },
  }));
  assert.equal((await dns(service, "PTR") as unknown[]).length, 33);
  assert.deepEqual(await dns(instance, "SRV"), [{ type: "SRV", name: "relay.example.org.", port: 47113, priority: 1, weight: 2 }]);
  assert.deepEqual(await dns(instance, "TXT"), [{ type: "TXT", entries: ["streams=hymn"] }]);
  assert.deepEqual(calls, [`PTR:${service}`, `SRV:${instance}`, `TXT:${instance}`]);
});

test("typed DNS responses use bounded fallback cache TTL", async () => {
  let now = 0;
  const calls: string[] = [];
  const dns = createSystemDns(() => ({
    resolvePtr: async (name: string) => { calls.push(`PTR:${name}`); return [instance]; },
    resolveSrv: async (name: string) => { calls.push(`SRV:${name}`); return [{ name: "relay.example.org.", port: 47113, priority: 0, weight: 0 }]; },
    resolveTxt: async (name: string) => { calls.push(`TXT:${name}`); return [(txtRecord()[0]?.entries ?? [])]; },
    cancel: () => { throw new Error("unexpected cancel"); },
  }));
  const discoverer = new Discoverer(config(), dns, () => now);
  await discoverer.browse(domain);
  await discoverer.browse(domain);
  assert.deepEqual(calls, [`PTR:${service}`, `SRV:${instance}`, `TXT:${instance}`]);
  now = 60_000;
  const result = await discoverer.browse(domain);
  assert.equal(result.stations[0]?.ttl, 60);
  assert.equal(result.stations[0]?.locators.length, 1);
  assert.deepEqual(calls, [`PTR:${service}`, `SRV:${instance}`, `TXT:${instance}`, `PTR:${service}`, `SRV:${instance}`, `TXT:${instance}`]);
});

test("an undotted PTR answer, as node:dns returns it, still finds the station", async () => {
  // node:dns resolvePtr returns "cael._canticle._udp.example.org" with no trailing dot; the live
  // dandelion.cult BIND does exactly this (🌿 on bootstrap#1868). A dotted-only suffix match skipped
  // every station, so canticle_discover listed nothing in production while every fixture was dotted.
  const seen: string[] = [];
  const result = await browse(zone({
    ptr: [{ type: "PTR", value: instance.replace(/\.$/, ""), ttl: 300 }],
    srv: [{ type: "SRV", name: "relay.example.org", port: 47113, ttl: 120 }],
    txt: txtRecord(),
  }, seen));
  assert.equal(result.stations.length, 1);
  assert.deepEqual(result.stations[0]?.public_streams, ["hymn"]);
  // The SRV target comes back undotted too ("relay.example.org"); it is a valid locator, not a mismatch.
  assert.deepEqual(result.stations[0]?.locators.map((l) => [l.target, l.port]), [["relay.example.org.", 47113]]);
  assert.equal(result.stations[0]?.mismatches.includes("srv-target"), false);
  assert.deepEqual(seen, [`PTR:${service}`, `SRV:${instance}`, `TXT:${instance}`], "SRV/TXT queried at the absolute name");
});

// #217: registered = PTR + an SRV with an in-zone locator + a valid §13.2 TXT for the catalog key. Everything
// else the PTR names is enrolled, with reasons and no locator, and is never listed as a station.

test("PTR, SRV and a valid TXT: registered, with its locators", async () => {
  const result = await browse(zone({ srv: SRV, txt: txtRecord() }));
  assert.deepEqual(result.enrolled, []);
  assert.deepEqual(result.stations, [{ station: "cael", key_id: keyId, public_streams: ["hymn"],
    locators: [{ target: "cael.example.org.", port: 47113, priority: 0, weight: 0 }], mismatches: [], ttl: 120 }]);
});

test("a PTR alone (a lapsed lease) is enrolled, not a station", async () => {
  const result = await browse(zone());
  assert.deepEqual(result.stations, []);
  assert.deepEqual(result.enrolled, [{ station: "cael", key_id: keyId, public_streams: ["hymn"],
    reasons: ["srv-absent", "txt-absent"], mismatches: [], ttl: 30 }]);
});

for (const [label, rows, reasons, mismatches] of [
  ["SRV only", { srv: SRV }, ["txt-absent"], []],
  ["TXT only", { txt: txtRecord() }, ["srv-absent"], []],
  ["a sid of another key", { srv: SRV, txt: txtRecord({ sid: otherKeyId }) }, ["sid"], ["sid"]],
  ["a sid that is not a key id", { srv: SRV, txt: txtRecord({ sid: "cael" }) }, ["sid"], ["sid"]],
  ["sid absent", { srv: SRV, txt: txtRecord({ sid: undefined }) }, ["sid-absent"], []],
  ["a k of another key", { srv: SRV, txt: txtRecord({ k: `ed25519:${otherKey}` }) }, ["k"], ["k"]],
  ["txtvers absent", { srv: SRV, txt: txtRecord({ txtvers: undefined }) }, ["txtvers"], []],
  ["txtvers=2", { srv: SRV, txt: txtRecord({ txtvers: "2" }) }, ["txtvers"], []],
  ["streams absent", { srv: SRV, txt: txtRecord({ streams: undefined }) }, ["streams-absent"], []],
  ["the pre-§13.2 record", { srv: SRV, txt: [{ type: "TXT", entries: ["station=cael", "proto=udp"] }] },
    ["sid-absent", "streams-absent", "txtvers"], []],
  ["an SRV target out of zone", { srv: [{ type: "SRV", target: "cael.other.org.", port: 47113 }], txt: txtRecord() },
    ["no-locator"], ["srv-target"]],
  ["SRV port 0", { srv: [{ type: "SRV", target: "cael.example.org.", port: 0 }], txt: txtRecord() }, ["no-locator"], ["srv-target"]],
] as [string, Parameters<typeof zone>[0], string[], string[]][]) {
  test(`${label}: enrolled with its reasons and no locator`, async () => {
    const result = await browse(zone(rows));
    assert.deepEqual(result.stations, [], label);
    assert.equal(result.enrolled.length, 1, label);
    assert.deepEqual(result.enrolled[0]?.reasons, reasons, label);
    assert.deepEqual(result.enrolled[0]?.mismatches, mismatches, label);
    assert.equal("locators" in (result.enrolled[0] ?? {}), false, label);
  });
}

test("a sid in upper-case hex is the same key id (control)", async () => {
  const result = await browse(zone({ srv: SRV, txt: txtRecord({ sid: keyId.toUpperCase() }) }));
  assert.equal(result.stations.length, 1);
  assert.deepEqual(result.stations[0]?.mismatches, []);
});

test("registered and enrolled side by side; the stream filter applies to both", async () => {
  const catalog = ["cael", "rune", "elliott"].map((name) => ({ name, publicKey: key, publicStreams: [name === "elliott" ? "sun" : "hymn"] }));
  const at = (name: string) => `${name}.${service}`;
  const dns = async (name: string, kind: string): Promise<DnsAnswer> => {
    if (name === service && kind === "PTR") return catalog.map((c) => ({ type: "PTR", value: at(c.name), ttl: 300 }));
    if (name === at("cael") && kind === "SRV") return SRV;
    if (name === at("cael") && kind === "TXT") return txtRecord();
    if (name === at("elliott") && kind === "SRV") return SRV;
    return absent();
  };
  const d = new Discoverer({ domains: [domain], catalog }, dns);
  const all = await d.browse(domain);
  assert.deepEqual(all.stations.map((s) => s.station), ["cael"]);
  assert.deepEqual(all.enrolled.map((s) => [s.station, s.reasons]), [["rune", ["srv-absent", "txt-absent"]], ["elliott", ["txt-absent"]]]);
  const hymn = await d.browse(domain, "hymn");
  assert.deepEqual([hymn.stations.map((s) => s.station), hymn.enrolled.map((s) => s.station)], [["cael"], ["rune"]]);
});

// #218: a negative answer means "nothing there" only under the zone's own SOA. Under another SOA, or none,
// or on a timeout or SERVFAIL, the browse fails; it never reads as "no stations" or as "enrolled".

test("an own-SOA NXDOMAIN for the service is no stations, and no error", async () => {
  const seen: string[] = [];
  const result = await browse(zone({ ptr: absent("NXDOMAIN") }, seen));
  assert.deepEqual([result.stations, result.enrolled, result.truncated], [[], [], false]);
  assert.deepEqual(seen, [`PTR:${service}`]);
});

test("a negative under a zone cut below the domain that holds the name is still an absence (control)", async () => {
  const cut = { negative: "NODATA" as const, soa: { owner: `_udp.${domain}.`, ttl: 30, minimum: 30 } };
  const result = await browse(zone({ srv: cut, txt: cut }));
  assert.deepEqual(result.enrolled[0]?.reasons, ["srv-absent", "txt-absent"]);
});

const noSoa: [string, DnsAnswer][] = [["no SOA", { negative: "NODATA", soa: null }], ["an empty answer with no SOA", []]];
for (const at of ["PTR", "SRV", "TXT"] as const) {
  for (const [label, answer] of [
    ["a foreign (root) SOA", { negative: "NXDOMAIN", soa: { owner: ".", ttl: 86400, minimum: 86400 } }],
    ["a parent-zone SOA", { negative: "NXDOMAIN", soa: { owner: "org.", ttl: 900, minimum: 900 } }],
    ["a sibling-zone SOA", { negative: "NODATA", soa: { owner: "example.net.", ttl: 30, minimum: 30 } }],
    ...(at === "PTR" ? noSoa : []),
  ] as [string, DnsAnswer][]) {
    test(`a negative ${at} under ${label} is an error, never no stations or enrolled`, async () => {
      const rows = { srv: SRV, txt: txtRecord(), [at.toLowerCase()]: answer };
      await assert.rejects(browse(zone(rows)), (e: Error) => {
        assert.equal(e.name, "ForeignNegativeAnswer");
        assert.match(e.message, new RegExp(`^DNS ${at} .*negative answer .*not of example\\.org\\.`));
        return true;
      });
    });
  }
}

for (const at of ["PTR", "SRV", "TXT"] as const) {
  for (const failure of ["DNS timeout", "querySrv ESERVFAIL"]) {
    test(`a ${failure} on ${at} is an error`, async () => {
      const inner = zone({ srv: SRV, txt: txtRecord() });
      const dns = async (name: string, kind: string) => {
        if (kind === at) throw new Error(failure);
        return inner(name, kind);
      };
      await assert.rejects(new Discoverer(config(), dns).browse(domain), new RegExp(failure));
    });
  }
}

test("an error is not cached: the next browse asks again", async () => {
  let fail = true;
  let calls = 0;
  const inner = zone({ srv: SRV, txt: txtRecord() });
  const d = new Discoverer(config(), async (name, kind) => {
    calls++;
    if (kind === "SRV" && fail) return { negative: "NXDOMAIN", soa: { owner: "." } };
    return inner(name, kind);
  });
  await assert.rejects(d.browse(domain), /negative answer/);
  fail = false;
  assert.equal((await d.browse(domain)).stations.length, 1);
  assert.ok(calls >= 4);
});

test("node:dns cannot show a negative answer's SOA; with no server to re-ask, its NXDOMAIN and NODATA on the service are errors", async () => {
  for (const code of ["ENOTFOUND", "ENODATA"]) {
    const dns = createSystemDns(() => ({
      resolvePtr: async () => { throw Object.assign(new Error(`queryPtr ${code}`), { code }); },
      resolveSrv: async () => [],
      resolveTxt: async () => [],
      cancel: () => {},
    }));
    assert.deepEqual(await dns(service, "PTR"), { negative: code === "ENOTFOUND" ? "NXDOMAIN" : "NODATA", soa: null });
    await assert.rejects(new Discoverer(config(), dns).browse(domain), /PTR .*negative answer with no SOA seen/);
  }
});

test("node:dns SERVFAIL and a timeout are errors", async () => {
  const servfail = createSystemDns(() => ({
    resolvePtr: async () => { throw Object.assign(new Error("queryPtr ESERVFAIL"), { code: "ESERVFAIL" }); },
    resolveSrv: async () => [], resolveTxt: async () => [], cancel: () => {},
  }));
  await assert.rejects(new Discoverer(config(), servfail).browse(domain), /ESERVFAIL/);
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let cancelled = false;
    const hung = createSystemDns(() => ({
      resolvePtr: () => new Promise<string[]>(() => {}),
      resolveSrv: async () => [], resolveTxt: async () => [], cancel: () => { cancelled = true; },
    }));
    const pending = assert.rejects(new Discoverer(config(), hung).browse(domain), /DNS timeout/);
    await Promise.resolve();
    mock.timers.tick(2000);
    await pending;
    assert.equal(cancelled, true);
  } finally {
    mock.timers.reset();
  }
});

test("canticle_discover hands the caller both lists, and a fail-closed error as a failed result", async () => {
  const tool = (dns: ReturnType<typeof zone>) => createTool("canticle_discover", { sessionKey: "agent:main:main" },
    () => ({ binding: null, failure: null, publish: false, discovery: new Discoverer(config(), dns) }))!;
  const lapsed = await tool(zone()).execute("t1", { domain });
  assert.equal(lapsed.details.ok, true);
  const shown = JSON.parse(lapsed.content[0]!.text) as BrowseResult;
  assert.deepEqual([shown.stations, shown.enrolled.map((e) => e.reasons)], [[], [["srv-absent", "txt-absent"]]]);
  const foreign = await tool(zone({ srv: { negative: "NXDOMAIN", soa: { owner: "." } } })).execute("t2", { domain });
  assert.equal(foreign.details.ok, false);
  assert.equal(foreign.details.error, "browse_failed");
  assert.match(foreign.content[0]!.text, /^\[canticle:refused\] canticle_discover: browse_failed: DNS SRV .*negative answer under the SOA of \./);
});

// A lapsed lease is normal (bootstrap#1906: partition lapse is not station down). A station-level negative with no
// SOA visible, as node:dns gives, makes that one station enrolled with `unverified-negative`: neither reachable nor
// shown absent. The service level, a verified foreign SOA, a timeout and a SERVFAIL still fail the call.

for (const at of ["SRV", "TXT"] as const) {
  for (const [label, answer] of noSoa) {
    test(`a station's ${at} under ${label} enrolls that station as unverified-negative`, async () => {
      const rows = { srv: SRV, txt: txtRecord(), [at.toLowerCase()]: answer };
      const result = await browse(zone(rows));
      assert.deepEqual(result.stations, []);
      assert.deepEqual(result.enrolled[0]?.reasons, [at === "SRV" ? "srv-absent" : "txt-absent", "unverified-negative"].sort());
      assert.equal("locators" in (result.enrolled[0] ?? {}), false);
    });
  }
}

// node:dns over three stations: rune's lease lapsed, so its SRV and TXT are ENOTFOUND (no SOA visible).
function nodeDns(failService?: string) {
  const at = (name: string) => `${name}.${service}`;
  const nx = (q: string) => { throw Object.assign(new Error(`${q} ENOTFOUND`), { code: "ENOTFOUND" }); };
  return createSystemDns(() => ({
    resolvePtr: async (name: string) => failService ? nx("queryPtr") : name === service ? ["cael", "rune", "elliott"].map(at) : nx("queryPtr"),
    resolveSrv: async (name: string) => name === at("rune") ? nx("querySrv") : [{ name: "relay.example.org", port: 47113, priority: 0, weight: 0 }],
    resolveTxt: async (name: string) => name === at("rune") ? nx("queryTxt") : [(txtRecord()[0]?.entries ?? [])],
    cancel: () => {},
  }));
}
const threeCatalog = ["cael", "rune", "elliott"].map((name) => ({ name, publicKey: key, publicStreams: ["hymn"] }));
const discoverTool = (dns: ReturnType<typeof createSystemDns>) => createTool("canticle_discover", { sessionKey: "agent:main:main" },
  () => ({ binding: null, failure: null, publish: false, discovery: new Discoverer({ domains: [domain], catalog: threeCatalog }, dns) }))!;

test("one station lapsed via node:dns ENOTFOUND: the call succeeds, it is enrolled, the others are stations", async () => {
  const r = await discoverTool(nodeDns()).execute("t1", { domain });
  assert.equal(r.details.ok, true, r.content[0]?.text);
  const shown = JSON.parse(r.content[0]!.text) as BrowseResult;
  assert.deepEqual(shown.stations.map((s) => s.station), ["cael", "elliott"]);
  assert.deepEqual(shown.enrolled.map((s) => [s.station, s.reasons]), [["rune", ["srv-absent", "txt-absent", "unverified-negative"]]]);
  assert.equal(JSON.stringify(shown.enrolled).includes("relay"), false, "no locator for the lapsed station");
});

test("the service PTR negative via node:dns is still browse_failed", async () => {
  const r = await discoverTool(nodeDns("all")).execute("t2", { domain });
  assert.equal(r.details.ok, false);
  assert.equal(r.details.error, "browse_failed");
  assert.match(r.content[0]!.text, /browse_failed: DNS PTR _canticle\._udp\.example\.org\.: negative answer with no SOA seen/);
});

test("a station-level negative under a verified foreign SOA still fails the call", async () => {
  const dns = zone({ srv: SRV, txt: { negative: "NXDOMAIN", soa: { owner: ".", ttl: 86400, minimum: 86400 } } });
  const r = await createTool("canticle_discover", { sessionKey: "agent:main:main" },
    () => ({ binding: null, failure: null, publish: false, discovery: new Discoverer(config(), dns) }))!.execute("t3", { domain });
  assert.equal(r.details.ok, false);
  assert.match(r.content[0]!.text, /browse_failed: DNS TXT cael\._canticle\._udp\.example\.org\.: negative answer under the SOA of \./);
});

// The rule of dns_browse.py at #223's f41b8673: registered needs exactly one TXT RR, valid by itself. Keys are
// never merged across RRs, and more than one TXT RR is never registered, whatever each holds: `txt-ambiguous`.

test("two partial TXT RRs that would be valid merged are not a registration", async () => {
  const result = await browse(zone({ srv: SRV, txt: [
    { type: "TXT", ttl: 120, entries: ["txtvers=1", `sid=${keyId}`] },
    { type: "TXT", ttl: 120, entries: [`k=ed25519:${key}`, "streams=hymn"] },
  ] }));
  assert.deepEqual(result.stations, []);
  assert.deepEqual(result.enrolled[0]?.reasons, ["txt-ambiguous"]);
  assert.equal("locators" in (result.enrolled[0] ?? {}), false);
});

test("a valid TXT RR beside another that disagrees is ambiguous, not registered", async () => {
  const result = await browse(zone({ srv: SRV, txt: [...txtRecord(), ...txtRecord({ streams: "hymn,other" })] }));
  assert.deepEqual(result.stations, []);
  assert.deepEqual(result.enrolled[0]?.reasons, ["txt-ambiguous"]);
  assert.deepEqual(result.enrolled[0]?.mismatches, ["streams"]);
});

test("a valid TXT RR beside a junk RR is ambiguous, not registered", async () => {
  const result = await browse(zone({ srv: SRV, txt: [...txtRecord(), { type: "TXT", ttl: 120, entries: ["v=spf1 -all"] }] }));
  assert.deepEqual(result.stations, []);
  assert.deepEqual(result.enrolled[0]?.reasons, ["txt-ambiguous"]);
  assert.deepEqual(result.enrolled[0]?.mismatches, []);
});

test("several TXT RRs are never registered, even when they agree key for key", async () => {
  const [one] = txtRecord();
  const result = await browse(zone({ srv: SRV, txt: [one!, { ...one!, entries: [...one!.entries].reverse() }] }));
  assert.deepEqual(result.stations, []);
  assert.deepEqual(result.enrolled[0]?.reasons, ["txt-ambiguous"]);
});

test("exactly one valid TXT RR is registered (control)", async () => {
  const result = await browse(zone({ srv: SRV, txt: txtRecord() }));
  assert.deepEqual([result.stations.map((s) => s.station), result.enrolled], [["cael"], []]);
});

// 🪨 on #224: a TTL of 0 is valid DNS and means "don't cache". A clamp may only lower a TTL, never raise it.

function changing() {
  const state: { srv: DnsAnswer; txt: DnsAnswer } = { srv: SRV, txt: txtRecord() };
  let now = 0;
  const seen: string[] = [];
  const d = new Discoverer(config(), async (name, kind) => {
    seen.push(`${kind}:${name}`);
    if (name === service && kind === "PTR") return [{ type: "PTR", value: instance, ttl: 300 }];
    if (kind === "SRV") return state.srv;
    if (kind === "TXT") return state.txt;
    return absent("NXDOMAIN");
  }, () => now);
  return { state, d, seen, at: (ms: number) => { now = ms; } };
}

for (const [label, soa] of [
  ["SOA TTL 0", { owner: `${domain}.`, ttl: 0, minimum: 30 }],
  ["SOA minimum 0", { owner: `${domain}.`, ttl: 30, minimum: 0 }],
  ["SOA TTL and minimum 0", { owner: `${domain}.`, ttl: 0, minimum: 0 }],
] as const) {
  test(`a verified negative with ${label} is not cached: the record, present next, is read`, async () => {
    const z = changing();
    z.state.txt = { negative: "NODATA", soa };
    const first = await z.d.browse(domain);
    assert.deepEqual(first.enrolled[0]?.reasons, ["txt-absent"]);
    z.state.txt = txtRecord();
    const next = await z.d.browse(domain);
    assert.deepEqual(next.stations.map((s) => s.station), ["cael"], label);
    assert.equal(first.enrolled[0]?.ttl, 0, "the entry says how long it holds: not at all");
  });
}

test("a positive answer with TTL 0 is not cached: a changed SRV is read next", async () => {
  const z = changing();
  z.state.srv = [{ type: "SRV", target: "cael.example.org.", port: 47113, ttl: 0 }];
  const first = await z.d.browse(domain);
  z.state.srv = [{ type: "SRV", target: "cael.example.org.", port: 47114, ttl: 0 }];
  assert.deepEqual((await z.d.browse(domain)).stations[0]?.locators.map((l) => l.port), [47114]);
  assert.equal(first.stations[0]?.ttl, 0);
});

test("a nonzero negative TTL still caches, for exactly that long (control)", async () => {
  const z = changing();
  z.state.txt = { negative: "NODATA", soa: { owner: `${domain}.`, ttl: 30, minimum: 30 } };
  assert.equal((await z.d.browse(domain)).enrolled[0]?.ttl, 30);
  z.state.txt = txtRecord();
  z.at(29_999);
  assert.deepEqual((await z.d.browse(domain)).enrolled[0]?.reasons, ["txt-absent"], "still the cached absence");
  z.at(30_000);
  assert.deepEqual((await z.d.browse(domain)).stations.map((s) => s.station), ["cael"]);
});

test("an unverified negative is cached no longer than the PTR's known TTL; 60 s when that is longer", async () => {
  for (const [ptrTtl, held] of [[5, 5], [300, 60]] as const) {
    let now = 0;
    let srvCalls = 0;
    const d = new Discoverer(config(), async (name, kind) => {
      if (name === service && kind === "PTR") return [{ type: "PTR", value: instance, ttl: ptrTtl }];
      if (kind === "SRV") { srvCalls++; return { negative: "NXDOMAIN", soa: null }; }
      return txtRecord();
    }, () => now);
    assert.deepEqual((await d.browse(domain)).enrolled[0]?.reasons, ["srv-absent", "unverified-negative"]);
    now = held * 1000 - 1;
    await d.browse(domain);
    assert.equal(srvCalls, 1, `ptr ttl ${ptrTtl}: still cached`);
    now = held * 1000;
    await d.browse(domain);
    assert.equal(srvCalls, 2, `ptr ttl ${ptrTtl}: expired after ${held} s`);
  }
});

// 🌫 on #224: TXT bytes through the real node:dns path. node:dns hands back each TXT chunk one char per byte
// (latin1: checked for all 256 byte values on Node 24.21 and 26.12 against a loopback responder), so a raw 0xFF
// arrived as "ÿ" and a valid "é" as "Ã©". The reader now recovers the bytes and decodes them as UTF-8, as
// dns_browse.py does ("replace"); an RR holding U+FFFD, decoded or literal, is txt-invalid there and here.

const nameBytes = (name: string) => Buffer.concat([...name.replace(/\.$/, "").split(".").map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0])]);
const txtBytes = (chunks: Buffer[]) => Buffer.concat(chunks.flatMap((c) => [Buffer.from([c.length]), c]));
/** A loopback-only DNS responder: `answers` maps "TYPE name." to one RR's rdata; anything else is NXDOMAIN. */
async function loopbackDns(answers: Record<string, Buffer>) {
  const sock = dgram.createSocket("udp4");
  const types: Record<number, string> = { 12: "PTR", 33: "SRV", 16: "TXT" };
  sock.on("message", (q, from) => {
    const labels: string[] = [];
    let i = 12;
    while (q[i]) { labels.push(q.subarray(i + 1, i + 1 + q[i]!).toString().toLowerCase()); i += q[i]! + 1; }
    const qtype = q.readUInt16BE(i + 1);
    const rdata = answers[`${types[qtype]} ${labels.join(".")}.`];
    const head = Buffer.from(q.subarray(0, 12));
    head.writeUInt16BE(rdata ? 0x8580 : 0x8583, 2); // authoritative; NOERROR or NXDOMAIN
    head.writeUInt16BE(1, 4); head.writeUInt16BE(rdata ? 1 : 0, 6); head.writeUInt32BE(0, 8);
    const parts: Buffer[] = [head, q.subarray(12, i + 5)];
    if (rdata) {
      const rr = Buffer.alloc(12);
      rr.writeUInt16BE(0xc00c, 0); rr.writeUInt16BE(qtype, 2); rr.writeUInt16BE(1, 4); rr.writeUInt32BE(120, 6); rr.writeUInt16BE(rdata.length, 10);
      parts.push(rr, rdata);
    }
    sock.send(Buffer.concat(parts), from.port, from.address);
  });
  await new Promise<void>((resolve) => sock.bind(0, "127.0.0.1", resolve));
  const resolver = () => { const r = new Resolver({ timeout: 1000, tries: 1 }); r.setServers([`127.0.0.1:${sock.address().port}`]); return r; };
  return { dns: createSystemDns(resolver), close: () => sock.close() };
}
const srvBytes = () => { const b = Buffer.alloc(6); b.writeUInt16BE(0, 0); b.writeUInt16BE(0, 2); b.writeUInt16BE(47113, 4); return Buffer.concat([b, nameBytes("cael.example.org")]); };
const validTxtChunks = () => (txtRecord()[0]?.entries ?? []).map((e) => Buffer.from(e));
/** The valid record's chunks plus `extra`; `streamsTail` appends raw bytes to the `streams=hymn` chunk itself. */
async function overLoopback(extra: Buffer[], streamsTail?: Buffer) {
  const base = validTxtChunks().map((c) => streamsTail && c.toString() === "streams=hymn" ? Buffer.concat([c, streamsTail]) : c);
  const server = await loopbackDns({
    [`PTR ${service}`]: nameBytes(instance),
    [`SRV ${instance}`]: srvBytes(),
    [`TXT ${instance}`]: txtBytes([...base, ...extra]),
  });
  try {
    return { entries: (await server.dns(instance, "TXT") as { entries: string[] }[])[0]?.entries, result: await new Discoverer(config(), server.dns).browse(domain) };
  } finally {
    server.close();
  }
}

// Two independent checks: bytes that are not UTF-8 (a fatal decode), and U+FFFD in the decoded text (EF BF BD is
// valid UTF-8 for it, and dns_browse.py rejects it anywhere in a TXT string), in a known field or an extension one.
const FF = Buffer.from([0xff]);
const FFFD = Buffer.from([0xef, 0xbf, 0xbd]);
for (const [label, extra, streamsTail] of [
  ["a raw 0xFF byte in an extension field", [Buffer.concat([Buffer.from("note="), FF])], undefined],
  ["a raw 0xFF byte in streams (a known field)", [], FF],
  ["a truncated UTF-8 sequence", [Buffer.from([0x6e, 0x6f, 0x74, 0x65, 0x3d, 0xc3])], undefined],
  ["EF BF BD (U+FFFD) in an extension field", [Buffer.concat([Buffer.from("note="), FFFD])], undefined],
  ["EF BF BD (U+FFFD) in streams (a known field)", [], FFFD],
] as [string, Buffer[], Buffer | undefined][]) {
  test(`node:dns, loopback: a TXT RR with ${label} is txt-invalid, enrolled, no locator`, async () => {
    const { result } = await overLoopback(extra, streamsTail);
    assert.deepEqual(result.stations, [], label);
    assert.deepEqual(result.enrolled[0]?.reasons, ["txt-invalid"], label);
    assert.equal("locators" in (result.enrolled[0] ?? {}), false, label);
  });
}

test("node:dns, loopback: valid multi-byte UTF-8 decodes as UTF-8 and stays registered, as Python accepts it", async () => {
  const { entries, result } = await overLoopback([Buffer.from("note=\u00e9", "utf8")]);
  assert.equal(entries?.at(-1), "note=\u00e9");
  assert.deepEqual(result.stations.map((s) => s.station), ["cael"]);
});

test("node:dns, loopback: a pure-ASCII TXT is registered, with its locator (control)", async () => {
  const { entries, result } = await overLoopback([Buffer.from("note=plain")]);
  assert.equal(entries?.at(-1), "note=plain");
  assert.deepEqual(result.stations[0]?.locators, [{ target: "cael.example.org.", port: 47113, priority: 0, weight: 0 }]);
});

test("node:dns, loopback: a leading BOM is kept as a character, as Python's decode keeps it", async () => {
  const { entries } = await overLoopback([Buffer.from([0xef, 0xbb, 0xbf, 0x6e, 0x3d, 0x31])]);
  assert.equal(entries?.at(-1), "\ufeffn=1");
});

test("a reader's TXT string holding U+FFFD is txt-invalid (the rule is the reader-independent half)", async () => {
  const result = await browse(zone({ srv: SRV, txt: [{ type: "TXT", ttl: 120, entries: [...(txtRecord()[0]?.entries ?? []), "note=\ufffd"] }] }));
  assert.deepEqual(result.enrolled[0]?.reasons, ["txt-invalid"]);
});
