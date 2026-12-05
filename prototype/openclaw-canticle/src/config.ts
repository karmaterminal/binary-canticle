// The plugin's configuration (`plugins.entries.canticle.config`). The manifest's JSON Schema checks shape and bounds
// only, so a bad value can never refuse Gateway boot (RFC-0001 §14.18.7). Everything else is checked here, when the
// service starts; a failure fails the canticle service with a reason, never the Gateway.

import { isAbsolute, join } from "node:path";
import { type Obj, STATION_NAME, isObj } from "./records.ts";

export type Tune = { station: string; stream: string };
export type Subscription = {
  id: string; stations: string[]; streams: string[]; classes: string[]; scopes: string[]; lenses: string[];
  targets: { sessionKey: string }[]; delivery: "ringbuffer_only" | "ambient"; perHour: number;
};
export const TARGET_SESSION_KEY = /^agent:[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*(?::[a-z0-9_-]+){0,5}$/;

/** Exact, canonical session identity, excluding every agent's shared main session. */
export function isNonSharedSessionKey(key: string, mainKey = "main"): boolean {
  if (key !== key.toLowerCase() || !TARGET_SESSION_KEY.test(key)) return false;
  const parts = key.split(":");
  const canonicalMain = mainKey.trim().toLowerCase() || "main";
  const rest = parts.slice(2).join(":");
  return rest !== "main" && rest !== canonicalMain;
}

export type BindingConfig = {
  /** Host session.mainKey, used only to reject shared main sessions from exact grants/targets. */
  mainKey: string;
  /** This binding's name: unique among the bindings on one host, and part of every id it issues. */
  binding: string;
  daemon: { socket: string; uid: number | null };
  stateDir: string | null;
  /** This binding's own station, when it has one: its frames are `self` and confirm outbox rows. */
  station: { name: string; keyId: string } | null;
  /** payloadSessions: canonical exact, non-shared session keys that may read heard text. Every other session
   * reads digests only; wildcards, prefixes and shared/main keys are not payload grants. */
  listen: {
    tune: Tune[];
    includeSelf: boolean;
    payloadSessions: string[];
    subscriptions: { sessionKey: string; tune: Tune[] }[];
    /** The one session that may read payload in continuing-reader mode (bc#161), and only with a host-minted
     * canticle.continuing-reader/1 capability. Null: the mode is off, and every caller reads as before. */
    continuingReader: { sessionKey: string } | null;
  };
  journal: { maxEntries: number; maxBytes: number; maxAgeMs: number };
  publish: {
    enabled: boolean;
    socket: string | null;
    uid: number | null;
    classes: string[];
    perMinute: number;
    perHour: number;
    maxLive: number;
  };
  delivery: { mode: "explicit"; subscriptions: Subscription[] };
  discovery: { domains: string[]; catalog: { name: string; publicKey: string; publicStreams: string[] }[] };
};

export class ConfigError extends Error {}

/** Classes a session may ask for. alarm, regulatory and control are never offered to sessions (§15.1, §10.4). */
export const SESSION_CLASSES = ["chatter", "ambient", "live-state", "advisory", "finding-ref", "root"] as const;

const KEY_ID = /^[0-9a-f]{16}$/;
const STREAM_PATTERN = /^(\*|[a-z][a-z0-9-]{0,30}(\.[a-z][a-z0-9-]{0,30}){0,3}(\.\*)?)$/;
const DOMAIN = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function parseConfig(raw: unknown, mainKey = "main"): BindingConfig {
  const canonicalMainKey = mainKey.trim().toLowerCase() || "main";
  const c = obj(raw ?? {}, "config");
  const binding = str(c.binding, "binding");
  if (!STATION_NAME.test(binding)) {
    throw new ConfigError("binding: lowercase letters, digits and -, starting with a letter, at most 31 characters");
  }
  const d = obj(c.daemon, "daemon");
  const socket = absPath(d.socket, "daemon.socket");
  const stationRaw = c.station === undefined ? null : obj(c.station, "station");
  let station: BindingConfig["station"] = null;
  if (stationRaw !== null) {
    const name = str(stationRaw.name, "station.name");
    const keyId = str(stationRaw.keyId, "station.keyId");
    if (!STATION_NAME.test(name)) {
      throw new ConfigError("station.name: not a station name");
    }
    if (!KEY_ID.test(keyId)) {
      throw new ConfigError("station.keyId: 16 lowercase hex digits (the key id `canticle keygen` prints)");
    }
    station = { name, keyId };
  }
  const l = c.listen === undefined ? {} : obj(c.listen, "listen");
  onlyKeys(l, ["tune", "includeSelf", "payloadSessions", "subscriptions", "continuingReader"], "listen");
  const tune = (l.tune === undefined ? ["*:*"] : strList(l.tune, "listen.tune")).map(parseTune);
  const j = c.journal === undefined ? {} : obj(c.journal, "journal");
  const p = c.publish === undefined ? {} : obj(c.publish, "publish");
  const enabled = p.enabled === undefined ? false : bool(p.enabled, "publish.enabled");
  if (enabled && station === null) {
    throw new ConfigError("publish.enabled needs station.name and station.keyId: a binding sings only as its own pinned key");
  }
  const classes = p.classes === undefined ? ["chatter"] : strList(p.classes, "publish.classes");
  for (const k of classes) {
    if (!(SESSION_CLASSES as readonly string[]).includes(k)) {
      throw new ConfigError(`publish.classes: ${k} is not offered to sessions (${SESSION_CLASSES.join(", ")})`);
    }
  }
  const delivery = c.delivery === undefined ? {} : obj(c.delivery, "delivery");
  onlyKeys(delivery, ["mode", "subscriptions"], "delivery");
  if (delivery.mode !== undefined && delivery.mode !== "explicit") {
    throw new ConfigError("delivery.mode: only \"explicit\" exists in this version; push and wake delivery are a separate opt-in");
  }
  if (c.subscriptions !== undefined) {
    throw new ConfigError("subscriptions: top-level subscriptions are not accepted; move ambient consent subscriptions to delivery.subscriptions");
  }
  const subscriptionsRaw = delivery.subscriptions === undefined ? [] : delivery.subscriptions;
  if (!Array.isArray(subscriptionsRaw) || subscriptionsRaw.length > 64) throw new ConfigError("delivery.subscriptions: at most 64 entries");
  const ambientSubscriptions: Subscription[] = subscriptionsRaw.map((value, i) => {
    const at = `delivery.subscriptions[${i}]`;
    const s = obj(value, at);
    onlyKeys(s, ["id", "targets", "delivery", "stations", "streams", "classes", "scopes", "lenses", "perHour"], at);
    const id = str(s.id, `${at}.id`);
    if (!STATION_NAME.test(id)) throw new ConfigError(`${at}.id: invalid id`);
    if (!Array.isArray(s.targets) || s.targets.length < 1 || s.targets.length > 32) throw new ConfigError(`${at}.targets: 1 to 32 exact targets`);
    const targets = s.targets.map((value: unknown, j: number) => {
      const targetAt = `${at}.targets[${j}]`;
      const t = obj(value, targetAt);
      onlyKeys(t, ["sessionKey"], targetAt);
      const sessionKey = str(t.sessionKey, `${targetAt}.sessionKey`);
      if (!isNonSharedSessionKey(sessionKey, canonicalMainKey)) {
        throw new ConfigError(`${targetAt}: canonical, exact, non-shared session key required`);
      }
      return { sessionKey };
    });
    if (new Set(targets.map((t: {sessionKey: string}) => t.sessionKey)).size !== targets.length) throw new ConfigError(`${at}: duplicate targets`);
    const names = (field: string, pattern: RegExp) => {
      const list = s[field] === undefined ? [] : strList(s[field], `${at}.${field}`);
      if (list.length > 64 || list.some((v) => !pattern.test(v)) || new Set(list).size !== list.length) throw new ConfigError(`${at}.${field}: invalid filter`);
      return list;
    };
    const posture = s.delivery === undefined ? "ringbuffer_only" : s.delivery;
    if (posture !== "ringbuffer_only" && posture !== "ambient") throw new ConfigError(`${at}.delivery: P1 allows ringbuffer_only or ambient, never wake`);
    return { id, targets, delivery: posture, stations: names("stations", STATION_NAME), streams: names("streams", STREAM_PATTERN), classes: names("classes", STATION_NAME), scopes: names("scopes", STATION_NAME), lenses: names("lenses", /^(?:0|[1-9]\d{0,4})$/), perHour: s.perHour === undefined ? 60 : int(s.perHour, `${at}.perHour`, 1, 600) };
  });
  if (new Set(ambientSubscriptions.map((s) => s.id)).size !== ambientSubscriptions.length) throw new ConfigError("delivery.subscriptions: duplicate id");
  const discover = c.discovery === undefined ? {} : obj(c.discovery, "discovery");
  const domains = discover.domains === undefined ? [] : strList(discover.domains, "discovery.domains");
  if (domains.length > 8 || domains.some((x) => !DOMAIN.test(x) || x.endsWith(".local"))) {
    throw new ConfigError("discovery.domains: at most 8 explicit lowercase unicast DNS domains (no .local)");
  }
  const rawCatalog = discover.catalog === undefined ? [] : discover.catalog;
  if (!Array.isArray(rawCatalog) || rawCatalog.length > 128) throw new ConfigError("discovery.catalog: at most 128 stations");
  const catalog = rawCatalog.map((v, i) => {
    const entry = obj(v, `discovery.catalog[${i}]`);
    const name = str(entry.name, "discovery.catalog.name");
    const publicKey = str(entry.publicKey, "discovery.catalog.publicKey");
    const publicStreams = strList(entry.publicStreams, "discovery.catalog.publicStreams");
    if (!STATION_NAME.test(name) || !/^[A-Za-z0-9+/]{43}=$/.test(publicKey) || Buffer.from(publicKey, "base64").length !== 32 ||
        publicStreams.length > 32 || publicStreams.some((s) => !STREAM_PATTERN.test(s) || s === "*" || s.endsWith(".*")) ||
        new Set(publicStreams).size !== publicStreams.length) {
      throw new ConfigError("discovery.catalog: invalid station, Ed25519 public key, or public stream list");
    }
    return { name, publicKey, publicStreams };
  });
  if (new Set(catalog.map((x) => x.name)).size !== catalog.length || new Set(domains).size !== domains.length) {
    throw new ConfigError("discovery: duplicate station or domain");
  }
  const payloadSessions = l.payloadSessions === undefined ? [] : payloadSessionsOf(l.payloadSessions, canonicalMainKey);
  const subscriptions = subscriptionsOf(l.subscriptions, canonicalMainKey);
  const continuingReader = l.continuingReader === undefined ? null
    : continuingReaderOf(l.continuingReader, canonicalMainKey, { payloadSessions, subscriptions, publish: enabled, ambient: ambientSubscriptions.length });
  return {
    mainKey: canonicalMainKey,
    binding,
    daemon: { socket, uid: d.uid === undefined ? null : int(d.uid, "daemon.uid", 0, 2 ** 31) },
    stateDir: c.stateDir === undefined ? null : absPath(c.stateDir, "stateDir"),
    station,
    listen: {
      tune,
      includeSelf: l.includeSelf === undefined ? false : bool(l.includeSelf, "listen.includeSelf"),
      payloadSessions,
      subscriptions,
      continuingReader,
    },
    journal: {
      maxEntries: j.maxEntries === undefined ? 5_000 : int(j.maxEntries, "journal.maxEntries", 100, 100_000),
      maxBytes: j.maxBytes === undefined ? 8 * 1024 * 1024 : int(j.maxBytes, "journal.maxBytes", 65_536, 256 * 1024 * 1024),
      maxAgeMs: (j.maxAgeHours === undefined ? 24 : int(j.maxAgeHours, "journal.maxAgeHours", 1, 24 * 30)) * 3_600_000,
    },
    publish: {
      enabled,
      socket: enabled ? absPath(p.socket, "publish.socket") : null,
      uid: p.uid === undefined ? null : int(p.uid, "publish.uid", 0, 2 ** 31),
      classes,
      perMinute: p.perMinute === undefined ? 5 : int(p.perMinute, "publish.perMinute", 1, 5),
      perHour: p.perHour === undefined ? 60 : int(p.perHour, "publish.perHour", 1, 60),
      maxLive: p.maxLive === undefined ? 16 : int(p.maxLive, "publish.maxLive", 1, 64),
    },
    delivery: { mode: "explicit", subscriptions: ambientSubscriptions },
    discovery: { domains, catalog },
  };
}

/** Where this binding keeps its files: the configured directory, or `<OpenClaw state dir>/canticle/<binding>`. */
export function stateRootOf(cfg: BindingConfig, hostStateDir: string): string {
  return cfg.stateDir ?? join(hostStateDir, "canticle", cfg.binding);
}

export function parseTune(text: string): Tune {
  const i = text.indexOf(":");
  const station = i === -1 ? "" : text.slice(0, i);
  const stream = i === -1 ? "" : text.slice(i + 1);
  if ((station !== "*" && !STATION_NAME.test(station)) || !STREAM_PATTERN.test(stream)) {
    throw new ConfigError(`listen.tune: ${JSON.stringify(text)} is not station:stream (either side may be *, a stream may end in .*)`);
  }
  return { station, stream };
}

/** Whether a session key has an exact payload-text grant. Wildcards and prefixes are never payload grants. */
export function sessionMatches(exactKeys: string[], sessionKey: string): boolean {
  const k = sessionKey;
  return exactKeys.some((p) => p === k);
}

function subscriptionsOf(v: unknown, mainKey: string): BindingConfig["listen"]["subscriptions"] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 64) throw new ConfigError("listen.subscriptions: expected at most 64 entries");
  const seen = new Set<string>();
  return v.map((raw, i) => {
    const at = `listen.subscriptions[${i}]`;
    const sub = obj(raw, at);
    onlyKeys(sub, ["sessionKey", "tune"], at);
    const sessionKey = str(sub.sessionKey, `${at}.sessionKey`);
    if (!isNonSharedSessionKey(sessionKey, mainKey) || seen.has(sessionKey)) {
      throw new ConfigError(`${at}.sessionKey: expected a unique canonical, exact, non-shared session key (no wildcard)`);
    }
    seen.add(sessionKey);
    const names = strList(sub.tune, `${at}.tune`);
    if (names.length < 1 || names.length > 16) throw new ConfigError(`${at}.tune: expected 1 to 16 station:stream patterns`);
    return { sessionKey, tune: names.map(parseTune) };
  });
}

/** listen.continuingReader (bc#161 S2): one exact, non-shared, non-sub-agent key with exactly one listen.subscriptions
 * entry, which bounds what the capability's ceiling may name. The key holds no payloadSessions grant (that path stays
 * the #145/#154 one), and the binding neither publishes nor delivers ambiently: this mode only pulls. */
function continuingReaderOf(v: unknown, mainKey: string, o: {
  payloadSessions: string[]; subscriptions: { sessionKey: string }[]; publish: boolean; ambient: number;
}): { sessionKey: string } {
  const at = "listen.continuingReader";
  const c = obj(v, at);
  onlyKeys(c, ["sessionKey"], at);
  const sessionKey = str(c.sessionKey, `${at}.sessionKey`);
  if (!isNonSharedSessionKey(sessionKey, mainKey) || /^agent:[^:]+:subagent:/.test(sessionKey)) {
    throw new ConfigError(`${at}.sessionKey: expected a canonical, exact, non-shared, non-sub-agent session key`);
  }
  if (o.subscriptions.filter((s) => s.sessionKey === sessionKey).length !== 1) {
    throw new ConfigError(`${at}: the key needs exactly one listen.subscriptions entry, which bounds what it may read`);
  }
  if (o.payloadSessions.includes(sessionKey)) {
    throw new ConfigError(`${at}: the key must not be in listen.payloadSessions; it reads payload only with the host capability`);
  }
  if (o.publish) throw new ConfigError(`${at}: needs publish.enabled false`);
  if (o.ambient > 0) throw new ConfigError(`${at}: needs delivery.subscriptions empty`);
  return { sessionKey };
}

function payloadSessionsOf(v: unknown, mainKey: string): string[] {
  const list = strList(v, "listen.payloadSessions");
  if (list.length > 64) throw new ConfigError("listen.payloadSessions: at most 64 exact session keys");
  const exact = list;
  for (const p of exact) {
    if (!isNonSharedSessionKey(p, mainKey)) {
      throw new ConfigError(`listen.payloadSessions: ${JSON.stringify(p)} is not a canonical, exact, non-shared session key`);
    }
  }
  if (new Set(exact).size !== exact.length) throw new ConfigError("listen.payloadSessions: duplicate session key");
  return exact;
}

export function tuned(tune: Tune[], station: string, stream: string): boolean {
  return tune.some(
    (t) =>
      (t.station === "*" || t.station === station) &&
      (t.stream === "*" || t.stream === stream || (t.stream.endsWith(".*") && stream.startsWith(t.stream.slice(0, -1)))),
  );
}

function obj(v: unknown, at: string): Obj {
  if (!isObj(v)) {
    throw new ConfigError(`${at}: expected an object`);
  }
  return v;
}

function onlyKeys(v: Obj, allowed: string[], at: string): void {
  for (const key of Object.keys(v)) {
    if (!allowed.includes(key)) throw new ConfigError(`${at}: unknown key ${key}`);
  }
}

function str(v: unknown, at: string): string {
  if (typeof v !== "string" || v === "") {
    throw new ConfigError(`${at}: expected a string`);
  }
  return v;
}

function strList(v: unknown, at: string): string[] {
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) {
    throw new ConfigError(`${at}: expected a list of strings`);
  }
  return v as string[];
}

function bool(v: unknown, at: string): boolean {
  if (typeof v !== "boolean") {
    throw new ConfigError(`${at}: expected true or false`);
  }
  return v;
}

function int(v: unknown, at: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) {
    throw new ConfigError(`${at}: expected an integer from ${min} to ${max}`);
  }
  return v;
}

function absPath(v: unknown, at: string): string {
  const s = str(v, at);
  if (!isAbsolute(s)) {
    throw new ConfigError(`${at}: expected an absolute path (no ~ expansion)`);
  }
  return s;
}
