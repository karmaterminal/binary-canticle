// One binding: a prince's reading of the host daemon, its heard journal, its mutes and its outbox, under one state
// root that no other binding shares. Every id it issues (journal cursors, mute ids, outbox rows) names the binding,
// and it refuses ids that name another one, changing nothing.
//
// Heard content is data (RFC-0001 I-6, §14.12). Nothing here reads a payload for meaning: no heard text can mute,
// tune, configure, sing or advance anything. A session that reads heard text is marked tainted, and a tainted
// session cannot sing (stricter than §15.4 item 4; see the README).

import { randomBytes } from "node:crypto";
import { Candidates, type RouteProof } from "./candidates.ts";
import { AmbientSlots, type Oc0Host } from "./ambient-slots.ts";
import { join } from "node:path";
import { type BindingConfig, isNonSharedSessionKey, parseTune, sessionMatches, tuned } from "./config.ts";
import {
  type ContinuingCounts, type ContinuingReaderCapability, authorizesAck, capabilityRefusal, ceilingWithin, emptyCounts, ledgerReason,
} from "./continuing-reader.ts";
import { payloadSource, sha256 } from "./exposure.ts";
import { ExposureLedger, type ExposureLedgerOptions, type ExposureRow } from "./exposure-ledger.ts";
import { DaemonLink } from "./daemon.ts";
import { type Entry, type HeardEntry, Journal } from "./journal.ts";
import { type HushOutcome, Outbox, OutboxClosed, type Row, type SingOutcome, isLive, shownState } from "./outbox.ts";
import { Receiver, type ViewItem } from "./receive.ts";
import { type HeardFrame, type Obj, STATION_NAME, STREAM_NAME, isObj } from "./records.ts";
import { type Air, heardMarks, iso, presenceText, renderEntry, renderViewItem } from "./render.ts";
import { type StationClient, stationClient } from "./station.ts";
import { Lease, LeaseHeld, ensureDir, readJson, writeJsonAtomic } from "./store.ts";

/** Who called a tool. A call without an exact session key is anonymous, even when an agent id is present.
 * It has no checkpoint, taint mark or rate limit of its own and receives only operational status. */
export type Caller = { sessionKey: string; sessionId: string | null; subagent: boolean; anonymous: boolean };
export type Result = { text: string; details: Obj };

export type Mute = {
  id: string;
  station: string | null;
  stream: string | null;
  until: number | null;
  set_at: number;
  by: string;
};

type StateFile = {
  v: typeof STATE_V;
  binding: string;
  journal_id: string;
  created_at: number;
  last_run: string | null;
  mute_seq: number;
  mutes: Mute[];
  checkpoints: Record<string, { seq: number; at: number }>;
  taint: Record<string, { at: number }>;
  /** When the taint table first overflowed. From then on every session that may read heard text counts as tainted. */
  taint_overflow: number | null;
  /** Explicit resets after overflow remain untainted; bounded, with overflow failing closed. */
  taint_cleared?: Record<string, number>;
  carried_keys: Record<string, number>;
  /** The journal's durable head when this file was saved. A journal found shorter lost entries a cursor may name. */
  journal_head: number;
};

export type BindingOptions = {
  config: BindingConfig;
  root: string;
  clock?: () => number;
  log?: (msg: string) => void;
  station?: StationClient;
  link?: { silenceMs?: number; snapshotMs?: number; backoff?: { firstMs: number; maxMs: number; jitter: number } };
  tickMs?: number;
  /** Host-authoritative canonical key and reply-route check. Without one, ambient candidates fail closed. */
  routeProof?: RouteProof;
  oc0Host?: Oc0Host;
  /** The continuing reader's exposure ledger options (tests replace its durable write). */
  exposure?: ExposureLedgerOptions;
  /** A continuing-reader result's nonce (S3): 128 random bits by default; tests replace it. */
  nonce?: () => string;
};

const STATE_V = "openclaw-canticle-state/1";
const READ_LIMIT_MAX = 20;
const READ_BYTES_MAX = 12 * 1024;
const NEW_WINDOW_MS = 3_600_000; // a session's first `new` read starts an hour back
const CHECKPOINTS_MAX = 256;
/** The loop clamp reasons of §7.5 and §15.1 a station's receipt may carry through. */
const CLAMP_REASONS = new Set(["none", "class_min", "fair_share", "budget"]);
const TAINT_MAX = 4_096;
const MUTES_MAX = 64;
const CAP_IDS_MAX = 4_096;
/** Heard entries a continuing pull looks at per call, released or withheld. */
const CONTINUING_SCAN_MAX = 200;
const CONTINUING_WITHHELD_SHOWN = 32;
/** Claims one continuing pull may make: the first, and one re-claim of a reduced result (workorder S2). */
const CONTINUING_CLAIMS_MAX = 2;
/** A continuing-reader result's nonce, as canticle_ack takes it back. */
const NONCE = /^canticle-nonce:[0-9a-f]{32}$/;
const PLUGIN_ID = "canticle";
/** Retract reasons that say the item expired (records.py RETRACT_REASONS). */
const EXPIRY_REASONS = new Set(["expired", "held_expired"]);
const CURSOR = /^j:([a-z][a-z0-9-]{0,30}):([0-9a-f]{16}):(\d{1,15})$/;
const MUTE_ID = /^mute:([a-z][a-z0-9-]{0,30}):(\d{1,9})$/;

export class BindingStartError extends Error {
  readonly reason: string;

  constructor(reason: string, detail: string) {
    super(`${reason}: ${detail}`);
    this.reason = reason;
  }
}

export class Binding {
  readonly cfg: BindingConfig;
  readonly root: string;
  private readonly clock: () => number;
  private readonly nonce: () => string;
  private readonly log: (msg: string) => void;
  private readonly lease: Lease;
  private readonly journal: Journal;
  readonly receiver: Receiver;
  private readonly link: DaemonLink;
  readonly outbox: Outbox | null;
  readonly candidates: Candidates;
  readonly ambient: AmbientSlots | null;
  /** The continuing reader's pending/ack ledger (bc#161 S1), present only when listen.continuingReader is set. */
  readonly exposure: ExposureLedger | null;
  /** capId → the generation it was first presented for, so one id is never accepted for another (rotation). */
  private readonly capIds = new Map<string, string>();
  private continuingFlight: Promise<unknown> = Promise.resolve();
  private readonly routeProof: RouteProof;
  private readonly hasHostRouteProof: boolean;
  private readonly provenPayloadRoutes = new Set<string>();
  private readonly provenLocalRoutes = new Set<string>();
  private ambientFlight: Promise<void> = Promise.resolve();
  private landingRevision = 0;
  private readonly candidateFlights = new Set<Promise<void>>();
  private state: StateFile | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly tickMs: number;
  private running = false;
  private joinedThisStart = false;
  private preserveInitialRejoin = false;
  readonly counts = { repeats: 0, withdrawn_unheard: 0, refused: 0, append_errors: 0 };

  constructor(o: BindingOptions) {
    this.cfg = o.config;
    this.root = o.root;
    this.clock = o.clock ?? Date.now;
    this.nonce = o.nonce ?? (() => `canticle-nonce:${randomBytes(16).toString("hex")}`);
    this.log = o.log ?? (() => undefined);
    this.tickMs = o.tickMs ?? 5_000;
    this.lease = new Lease(o.root);
    this.lease.onError = (e) => this.log(`canticle: state lease error: ${e.message}`);
    this.journal = new Journal(join(o.root, "journal"), o.config.journal);
    this.hasHostRouteProof = o.routeProof !== undefined;
    this.routeProof = o.routeProof ?? (async (sessionKey) => ({ sessionKey, exists: false, onHost: false }));
    this.candidates = new Candidates(o.root, o.config.binding, o.config.delivery.subscriptions, this.routeProof, o.oc0Host !== undefined, o.config.mainKey);
    this.exposure = o.config.listen.continuingReader === null ? null : new ExposureLedger(o.root, o.config.binding, o.exposure ?? {});
    this.ambient = o.routeProof && o.oc0Host ? new AmbientSlots(o.root, o.config.binding, o.oc0Host, this.routeProof, o.config.mainKey) : null;
    const self = o.config.station?.keyId ?? null;
    this.receiver = new Receiver(
      {
        heard: (f, ctx) => this.onHeard(f, ctx.run, ctx.rec_seq, ctx.source),
        withdrawn: (r, ctx, held) => {
          const keys = this.ambient?.keysForIdem(r.idem) ?? [];
          this.candidates.retract(r.idem, this.clock());
          this.queueAmbient(async () => {
            for (const { session, key } of keys) await this.ambient?.retract(session, key, this.clock());
            await this.syncAmbient();
          });
          if (self !== null && r.target.key_id === self) {
            this.outbox?.retracted(r, this.clock());
          }
          const known = this.journal.heard(r.idem, this.clock()) || held !== null;
          const mine = self !== null && r.target.key_id === self;
          if (!known && !mine) {
            this.counts.withdrawn_unheard += 1;
            return;
          }
          this.append({
            kind: "withdrawn",
            run: ctx.run,
            rec_seq: ctx.rec_seq,
            idem: r.idem,
            reason: r.reason,
            by: r.by,
            station: held?.station ?? null,
            stream: held?.stream ?? null,
            self: mine,
          });
        },
        presence: (p, ctx) =>
          this.append({
            kind: "presence",
            run: ctx.run,
            rec_seq: ctx.rec_seq,
            source: ctx.source,
            key_id: p.key_id,
            station: p.station,
            principal: p.principal,
            state: p.state,
            last_beacon_at: p.last_beacon_at,
          }),
        note: (n) => {
          if (n.kind === "landing_changed") {
            this.landingRevision++;
            if (!this.ambientLanding(this.clock(), false).allowed) this.candidates.suppress(this.clock());
          }
          // A restored run is not a live rejoin: retain its candidates across Gateway restart.
          if (n.kind === "joined" && n.join === "rejoin") {
            if (this.joinedThisStart) this.candidates.rejoin(n.run, this.clock());
            else this.preserveInitialRejoin = true;
          }
          if (n.kind === "records_lost" && !(n.why === "rejoin" && this.preserveInitialRejoin) && this.joinedThisStart) this.candidates.rejoin(this.state?.last_run ?? "", this.clock());
          if (n.kind === "records_lost") this.preserveInitialRejoin = false;
          if (n.kind === "disconnected") {
            if (this.joinedThisStart && n.why !== "stopped") this.candidates.rejoin(this.state?.last_run ?? "", this.clock());
            this.preserveInitialRejoin = false;
          }
          if (n.kind === "joined" || n.kind === "landing_changed" || n.kind === "records_lost" || n.kind === "disconnected") this.queueAmbient(() => this.syncAmbient());
          if (n.kind !== "landing_changed") this.append({ kind: "note", note: n });
          if (n.kind === "joined") this.joinedThisStart = true;
          if (n.kind === "joined" && this.state !== null && this.state.last_run !== n.run) {
            this.state.last_run = n.run;
            this.saveState();
          }
        },
      },
      {
        clock: this.clock,
        accepts: (f) => (self !== null && f.key_id === self) || tuned(o.config.listen.tune, f.station, f.stream) || this.candidates.matchesAmbient(f),
        lastRun: null,
      },
    );
    this.link = new DaemonLink({
      socketPath: o.config.daemon.socket,
      receiver: this.receiver,
      uid: o.config.daemon.uid ?? undefined,
      log: this.log,
      ...(o.link?.silenceMs !== undefined ? { silenceMs: o.link.silenceMs } : {}),
      ...(o.link?.snapshotMs !== undefined ? { snapshotMs: o.link.snapshotMs } : {}),
      ...(o.link?.backoff !== undefined ? { backoff: o.link.backoff } : {}),
    });
    const p = o.config.publish;
    const st = o.config.station;
    this.outbox =
      p.enabled && st !== null && p.socket !== null
        ? new Outbox(
            join(o.root, "outbox.json"),
            {
              binding: o.config.binding,
              station: st.name,
              keyId: st.keyId,
              classes: p.classes,
              perMinute: p.perMinute,
              perHour: p.perHour,
              maxLive: p.maxLive,
              maxRows: 512,
              keepMs: 24 * 3_600_000,
              maxTextBytes: 800,
            },
            o.station ?? stationClient(p.socket, { uid: p.uid ?? undefined }),
            this.clock,
          )
        : null;
  }

  get name(): string {
    return this.cfg.binding;
  }

  /** Take the lease, load what is on disk, connect. A failure leaves nothing running and nothing changed. */
  async start(): Promise<void> {
    if (this.running) {
      return;
    }
    try {
      ensureDir(this.root);
      await this.lease.acquire();
    } catch (e) {
      throw new BindingStartError(e instanceof LeaseHeld ? "state_locked" : "state_unusable", (e as Error).message);
    }
    try {
      const now = this.clock();
      this.state = this.loadState(now);
      this.journal.load(this.state.carried_keys, now);
      this.exposure?.load();
      this.candidates.load(now);
      this.candidates.setMutes(this.state.mutes
        .filter((m) => m.until === null || m.until > now)
        .map((m) => ({ station: m.station, stream: m.stream })), now);
      await this.candidates.preflightRoutes();
      this.provenPayloadRoutes.clear();
      this.provenLocalRoutes.clear();
      for (const key of new Set(this.cfg.listen.payloadSessions)) {
        await this.provePayloadRoute({ sessionKey: key, sessionId: null, subagent: false, anonymous: false });
      }
      for (const key of new Set(this.cfg.listen.subscriptions.map((s) => s.sessionKey))) {
        await this.proveLocalRoute({ sessionKey: key, sessionId: null, subagent: false, anonymous: false });
      }
      if (this.ambient) {
        this.ambient.load();
        await this.ambient.expire(now);
        for (const session of this.ambient.sessions()) await this.ambient.reconcile(session, now);
        await this.syncAmbient();
      }
      if (this.journal.head < this.state.journal_head) {
        // Journal files are gone that held seqs a reader may have a cursor for. Rather than hand those seqs out
        // again, every earlier cursor and checkpoint becomes stale: a read with one is refused, never misread.
        this.log(`canticle: the journal ends at ${this.journal.head} but was at ${this.state.journal_head}; earlier cursors are now stale`);
        this.state.journal_id = randomBytes(8).toString("hex");
        this.state.checkpoints = {};
        this.state.journal_head = this.journal.head;
      }
      // A binding that restarts into the run it last held is rejoining it (§14.18.3).
      this.receiver.restoreRun(this.state.last_run);
      this.outbox?.load();
      this.saveState();
    } catch (e) {
      await this.lease.release();
      if (e instanceof BindingStartError) {
        throw e;
      }
      throw new BindingStartError("state_unreadable", (e as Error).message);
    }
    this.running = true;
    this.joinedThisStart = false;
    this.preserveInitialRejoin = false;
    this.link.start();
    this.timer = setInterval(() => {
      this.tick().catch((e: unknown) => this.log(`canticle: tick failed: ${(e as Error).message}`));
    }, this.tickMs);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    if (!this.running) {
      return;
    }
    this.running = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.link.stop();
    // A reconcile or sing in flight finishes while the lease is still held; nothing of this binding writes after.
    await Promise.allSettled(this.candidateFlights);
    await this.ambientFlight;
    await this.outbox?.close();
    this.journal.close();
    this.saveState();
    await this.lease.release();
  }

  /** Expire the view, apply journal retention, lapse mutes, reconcile the outbox. Exposed for tests. */
  async tick(): Promise<void> {
    if (!this.running) {
      return;
    }
    const now = this.clock();
    const st = this.state as StateFile;
    const liveMutes = st.mutes.filter((m) => m.until === null || m.until > now);
    this.candidates.setMutes(liveMutes.map((m) => ({ station: m.station, stream: m.stream })), now);
    await this.ambient?.expire(now);
    this.receiver.tick(now);
    this.candidates.tick(now);
    this.queueAmbient(() => this.syncAmbient());
    let dirty = false;
    if (this.journal.prune(now)) {
      st.carried_keys = this.journal.carried(now);
      dirty = true;
    }
    const live = st.mutes.filter((m) => m.until === null || m.until > now);
    if (live.length !== st.mutes.length) {
      st.mutes = live;
      dirty = true;
    }
    if (dirty) {
      this.saveState();
    }
    try {
      await this.outbox?.reconcile();
    } catch (e) {
      if (!(e instanceof OutboxClosed)) {
        this.log(`canticle: outbox reconcile failed: ${(e as Error).message}`);
      }
    }
  }

  // ------------------------------------------------------------------ state

  private loadState(now: number): StateFile {
    const raw = readJson(join(this.root, "state.json"));
    if (raw === null) {
      return {
        v: STATE_V,
        binding: this.cfg.binding,
        journal_id: randomBytes(8).toString("hex"),
        created_at: now,
        last_run: null,
        mute_seq: 0,
        mutes: [],
        checkpoints: {},
        taint: {},
        taint_overflow: null,
        carried_keys: {},
        journal_head: 0,
      };
    }
    if (!isObj(raw) || raw.v !== STATE_V) {
      throw new BindingStartError("state_unreadable", "state.json is not this plugin's state");
    }
    if (raw.binding !== this.cfg.binding) {
      throw new BindingStartError(
        "foreign_state",
        `${this.root} belongs to binding ${JSON.stringify(raw.binding)}, not ${JSON.stringify(this.cfg.binding)}`,
      );
    }
    const st = raw as unknown as StateFile;
    st.journal_head = typeof st.journal_head === "number" ? st.journal_head : 0;
    st.taint_overflow = typeof st.taint_overflow === "number" ? st.taint_overflow : null;
    if (st.taint_cleared !== undefined && (!isObj(st.taint_cleared) || Object.keys(st.taint_cleared).length > TAINT_MAX ||
      Object.values(st.taint_cleared).some((v) => !Number.isSafeInteger(v))))
      throw new BindingStartError("state_unreadable", "invalid taint reset marks");
    return st;
  }

  private saveState(): void {
    if (this.state !== null) {
      this.state.journal_head = Math.max(this.state.journal_head, this.journal.durable);
      writeJsonAtomic(join(this.root, "state.json"), this.state);
    }
  }

  private append(d: Parameters<Journal["append"]>[0]): Entry | null {
    try {
      return this.journal.append(d, this.clock());
    } catch (e) {
      this.counts.append_errors += 1;
      this.log(`canticle: journal append failed: ${(e as Error).message}`);
      return null;
    }
  }

  private onHeard(f: HeardFrame, run: string, recSeq: number, source: "live" | "snapshot"): void {
    const now = this.clock();
    const self = this.cfg.station !== null && f.key_id === this.cfg.station.keyId;
    if (self && this.outbox?.heard(f, now) === true) {
      this.outbox.reconcile().catch((e: unknown) => this.log(`canticle: outbox reconcile failed: ${(e as Error).message}`));
    }
    if (this.journal.heard(f.idem, now)) {
      this.counts.repeats += 1; // a resurfaced, snapshot or re-sent copy of an item already journaled
      return;
    }
    const mute = self ? null : this.muteFor(f.station, f.stream, now);
    const entry = this.append({
      kind: "heard",
      run,
      rec_seq: recSeq,
      source,
      disposition: self ? "self" : mute !== null ? "muted" : "held",
      mute,
      frame: f,
    });
    if (entry !== null) {
      const flight = this.candidates.accept(f, run, now, self, mute !== null, () => this.ambientLanding(this.clock()).allowed)
        .then(() => { this.queueAmbient(() => this.syncAmbient()); }, (e: unknown) => this.log(`canticle: candidate admission failed: ${(e as Error).message}`));
      this.candidateFlights.add(flight);
      void flight.finally(() => this.candidateFlights.delete(flight));
    }
  }

  /** Serial host operations; the next sync reconciles an ambiguous prior call. */
  private queueAmbient(work: () => Promise<void>): void {
    if (!this.ambient) return;
    this.ambientFlight = this.ambientFlight.then(work, work).catch((e: unknown) => {
      this.log(`canticle: OC-0 ambient sync failed closed: ${(e as Error).message}`);
    });
  }

  private async syncAmbient(): Promise<void> {
    if (!this.ambient) return;
    const now = this.clock();
    await this.ambient.expire(now);
    for (const session of new Set([...this.candidates.targetSessions(), ...this.ambient.sessions()])) {
      const slots = await this.candidates.slots(session, now, (key) => this.ambient!.outcome(key));
      for (const slot of ["canticle:digest", "canticle:alarm"] as const) {
        const revision = this.landingRevision;
        const landing = this.ambientLanding(this.clock());
        const items = slots.find((s) => s.key === slot)?.items ?? [];
        // The host record is authoritative at the moment of each host operation. An absent or
        // unimplemented regulatory state closes admission, including during startup/rejoin.
        const admitted = !landing.allowed ? [] : landing.breaker === "open"
          ? slot === "canticle:digest" ? [...new Map(items.map((c) => [c.stream, c] as const)).values()] : []
          : landing.breaker === "half_open" ? items.slice(0, Math.floor(items.length / 4)) : items;
        await this.ambient.sync({ sessionKey: session, slot,
          frames: [
            ...(landing.allowed && slot === "canticle:digest" ? this.ambient.notes(session, now) : []),
            ...admitted.map((c) => ({ key: c.key, expiresAt: c.expiresAt, line: c.line, station: c.station, stream: c.stream })),
          ].slice(0, 5) }, now);
        // A landing update may arrive while OC-0 is awaiting an enqueue response. Withdraw
        // before this flight completes; the queued update will then rebuild from current state.
        if (revision !== this.landingRevision || !this.ambientLanding(this.clock()).allowed)
          await this.ambient.sync({ sessionKey: session, slot, frames: [] }, this.clock());
      }
    }
  }

  private ambientLanding(now: number, requireCurrent = true): { allowed: boolean; breaker: "closed" | "open" | "half_open" } {
    const landing = this.receiver.status().landing;
    if ((requireCurrent && !this.receiver.current()) || landing === null ||
      (isObj(landing.mute) && (typeof landing.mute.until !== "number" || landing.mute.until > now)) ||
      !Array.isArray(landing.modulation) || landing.modulation.length !== 0 ||
      !["closed", "open", "half_open"].includes(landing.breaker ?? "")) return { allowed: false, breaker: "closed" };
    return { allowed: true, breaker: landing.breaker as "closed" | "open" | "half_open" };
  }

  /** The mute that covers a station:stream now: the daemon's MUTE first, then this binding's most specific. */
  private muteFor(station: string, stream: string, now: number): string | null {
    const landing = this.receiver.status().landing;
    if (landing !== null && isObj(landing.mute)) {
      const until = landing.mute.until;
      if (typeof until !== "number" || until > now) {
        return "daemon";
      }
    }
    const st = this.state;
    if (st === null) {
      return null;
    }
    const live = st.mutes.filter(
      (m) =>
        (m.until === null || m.until > now) && (m.station === null || m.station === station) && (m.stream === null || m.stream === stream),
    );
    live.sort((a, b) => Number(b.station !== null) + Number(b.stream !== null) - Number(a.station !== null) - Number(a.stream !== null));
    return live[0]?.id ?? null;
  }

  // ------------------------------------------------------------------ ids

  private cursor(seq: number): string {
    return `j:${this.cfg.binding}:${(this.state as StateFile).journal_id}:${seq}`;
  }

  /** A cursor's seq, or a refusal that names why it is not this binding's. */
  private parseCursor(text: string): number | { refused: string; detail: string } {
    const m = CURSOR.exec(text);
    if (m === null) {
      return { refused: "bad_cursor", detail: "not a cursor this plugin issues (j:BINDING:JOURNAL:SEQ)" };
    }
    if (m[1] !== this.cfg.binding) {
      return { refused: "not_this_binding", detail: `the cursor belongs to binding ${m[1]}; each binding reads only its own journal` };
    }
    if (m[2] !== (this.state as StateFile).journal_id) {
      return { refused: "stale_cursor", detail: "the cursor is from an earlier journal of this binding" };
    }
    const seq = Number(m[3]);
    if (seq > this.journal.head) {
      return { refused: "cursor_ahead", detail: `the journal's head is ${this.journal.head}` };
    }
    return seq;
  }

  private refuse(tool: string, reason: string, detail: string): Result {
    this.counts.refused += 1;
    return { text: `[canticle:refused] ${tool}: ${reason}: ${detail}. Nothing changed.`, details: { ok: false, refused: reason, detail } };
  }

  private sessionKeyOf(c: Caller): string {
    return c.sessionKey;
  }

  private taintKeyOf(c: Caller): string {
    return c.sessionId ?? `key:${c.sessionKey}`;
  }

  private exactLocalCaller(c: Caller): boolean {
    return !c.anonymous && !c.subagent && isNonSharedSessionKey(c.sessionKey, this.cfg.mainKey);
  }

  /** Whether this exact session has both an exact payload grant and a current host-local-route proof. */
  mayReadText(c: Caller): boolean {
    return this.exactLocalCaller(c) && sessionMatches(this.cfg.listen.payloadSessions, c.sessionKey) && this.provenPayloadRoutes.has(c.sessionKey) && this.provenLocalRoutes.has(c.sessionKey);
  }

  /** Refresh the host-authoritative local route for an exact caller. */
  async proveLocalRoute(c: Caller): Promise<boolean> {
    if (!this.exactLocalCaller(c)) {
      this.provenLocalRoutes.delete(c.sessionKey);
      return false;
    }
    try {
      const proof = await this.routeProof(c.sessionKey);
      const valid = proof.sessionKey === c.sessionKey && proof.exists === true && proof.onHost === true;
      if (valid) this.provenLocalRoutes.add(c.sessionKey); else this.provenLocalRoutes.delete(c.sessionKey);
      return valid;
    } catch {
      this.provenLocalRoutes.delete(c.sessionKey);
      return false;
    }
  }

  /** Refresh the host-authoritative route at a payload-read side-effect boundary. */
  async provePayloadRoute(c: Caller): Promise<boolean> {
    if (!this.exactLocalCaller(c) || !sessionMatches(this.cfg.listen.payloadSessions, c.sessionKey)) {
      this.provenPayloadRoutes.delete(c.sessionKey);
      return false;
    }
    try {
      const proof = await this.routeProof(c.sessionKey);
      const valid = proof.sessionKey === c.sessionKey && proof.exists === true && proof.onHost === true;
      if (valid) {
        this.provenPayloadRoutes.add(c.sessionKey);
        this.provenLocalRoutes.add(c.sessionKey);
      } else {
        this.provenPayloadRoutes.delete(c.sessionKey);
        this.provenLocalRoutes.delete(c.sessionKey);
      }
      return valid;
    } catch {
      this.provenPayloadRoutes.delete(c.sessionKey);
      this.provenLocalRoutes.delete(c.sessionKey);
      return false;
    }
  }

  private muteAuthorized(c: Caller): boolean {
    return this.exactLocalCaller(c);
  }

  private subscribed(c: Caller, station: string, stream: string): boolean {
    if (c.anonymous) return false;
    const sub = this.cfg.listen.subscriptions.find((x) => x.sessionKey === c.sessionKey.toLowerCase());
    return sub !== undefined && tuned(sub.tune, station, stream);
  }

  /** Whether this session has read heard text. Once the taint table has overflowed, a forgotten mark cannot be told
   * from no mark, so every session that may read heard text counts as tainted (§14.12: taint lasts until reset). */
  isTainted(c: Caller): boolean {
    const st = this.state;
    const key = this.taintKeyOf(c);
    return st !== null && (this.ambient?.isTainted(c.sessionKey, c.sessionId) === true || key in st.taint ||
      (st.taint_overflow !== null && this.mayReadText(c) && (st.taint_cleared?.[key] ?? -1) < st.taint_overflow));
  }
  /** Called only after the host has cleared this session's pending injections on /new. */
  async resetSession(sessionKey: string, sessionId: string | null, lifecycleRevision?: string): Promise<void> {
    await this.ambientFlight;
    const st = this.state;
    if (!st) throw new Error("canticle binding is not running");
    const now = this.clock();
    if (lifecycleRevision) {
      this.ambient?.reset(sessionKey, now, sessionId !== null, sessionId ?? undefined, lifecycleRevision);
      this.candidates.resetSession(sessionKey, now, sessionId ?? undefined, lifecycleRevision);
    } // An ID-only callback cannot distinguish a same-ID reset; leave ambient blocked.
    // Shared explicit taint and checkpoint keys have no revision. Only the current
    // exact generation can safely clear them; ID-only callbacks fail closed.
    let currentIsEnded = false;
    try {
      const proof = await this.routeProof(sessionKey);
      currentIsEnded = !!lifecycleRevision && proof.sessionKey === sessionKey && proof.sessionId === sessionId &&
        proof.lifecycleRevision === lifecycleRevision && proof.exists === true && proof.onHost === true;
    } catch { /* Unknown generation: preserve shared state. */ }
    if (currentIsEnded) {
      for (const key of [sessionId, `key:${sessionKey}`]) {
        if (key === null) continue;
        delete st.taint[key];
        if (st.taint_overflow !== null && Object.keys(st.taint_cleared ?? {}).length < TAINT_MAX)
          (st.taint_cleared ??= {})[key] = now;
      }
      delete st.checkpoints[sessionKey];
    }
    this.saveState();
  }
  /** Called after host session deletion; no slot outcome or taint history survives. */
  async deleteSession(sessionKey: string, sessionId: string | null, lifecycleRevision?: string): Promise<void> {
    await this.resetSession(sessionKey, sessionId, lifecycleRevision);
    if (lifecycleRevision) {
      this.ambient?.deleteSession(sessionKey, sessionId !== null, sessionId ?? undefined, lifecycleRevision);
      this.candidates.deleteSession(sessionKey, sessionId ?? undefined, lifecycleRevision);
    }
    const st = this.state!;
    // An old or ID-only delete cannot revoke a successor's overflow clearance.
    let currentIsEnded = false;
    try {
      const proof = await this.routeProof(sessionKey);
      currentIsEnded = !!lifecycleRevision && proof.sessionKey === sessionKey && proof.sessionId === sessionId &&
        proof.lifecycleRevision === lifecycleRevision && proof.exists === true && proof.onHost === true;
    } catch { /* Preserve shared state when route proof is unavailable. */ }
    if (currentIsEnded) for (const key of [sessionId, `key:${sessionKey}`]) if (key !== null) delete st.taint_cleared?.[key];
    this.saveState();
  }

  // ------------------------------------------------------------------ tools

  listen(c: Caller, p: Obj): Result {
    const st = this.state;
    if (st === null) {
      return this.refuse("canticle_listen", "not_running", "the canticle service is not running");
    }
    const now = this.clock();
    const what = p.what ?? "new";
    const view = p.view ?? "digest";
    if (what !== "new" && what !== "journal" && what !== "on_air") {
      return this.refuse("canticle_listen", "bad_param", "what is new, journal or on_air");
    }
    if (view !== "items" && view !== "digest") {
      return this.refuse("canticle_listen", "bad_param", "view is items or digest");
    }
    if (c.anonymous && (what === "new" || view === "items")) {
      return this.refuse(
        "canticle_listen",
        "no_session",
        "this call names no exact session, and a new read's checkpoint and heard text's taint (§14.12) belong to one; journal and on_air digests are empty without a subscription",
      );
    }
    if (view === "items" && !this.mayReadText(c)) {
      return this.refuse(
        "canticle_listen",
        "payload_not_allowed",
        "heard text taints a session (§14.12), so it is shown only to sessions listed in listen.payloadSessions; view digest needs no listing",
      );
    }
    const station = p.station ?? null;
    const stream = p.stream ?? null;
    if ((station !== null && (typeof station !== "string" || !STATION_NAME.test(station))) || (stream !== null && (typeof stream !== "string" || !STREAM_NAME.test(stream)))) {
      return this.refuse("canticle_listen", "bad_param", "station and stream are exact names");
    }
    const limitRaw = p.limit ?? 10;
    if (typeof limitRaw !== "number" || !Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > READ_LIMIT_MAX) {
      return this.refuse("canticle_listen", "bad_param", `limit is 1 to ${READ_LIMIT_MAX}`);
    }
    const includeSelf = p.includeSelf === true || this.cfg.listen.includeSelf;
    const rx = this.receiver.status();
    if (what === "on_air") {
      if (p.since !== undefined) {
        return this.refuse("canticle_listen", "bad_param", "since applies to new and journal");
      }
      return this.onAirResult(c, now, view, station, stream, limitRaw, includeSelf);
    }
    let after: number;
    if (p.since !== undefined) {
      if (typeof p.since !== "string") {
        return this.refuse("canticle_listen", "bad_cursor", "since is a cursor from an earlier result");
      }
      const parsed = this.parseCursor(p.since);
      if (typeof parsed !== "number") {
        return this.refuse("canticle_listen", parsed.refused, parsed.detail);
      }
      after = parsed;
    } else if (what === "new") {
      after = st.checkpoints[this.sessionKeyOf(c)]?.seq ?? this.firstNewAfter(now);
    } else {
      after = this.journal.oldest - 1;
    }
    const prunedBefore = Math.max(0, this.journal.oldest - 1 - after);
    const out: string[] = [];
    const ids: Obj[] = [];
    let last = after;
    let bytes = 0;
    let more = false;
    let filtered = 0;
    let heardShown = 0;
    let payloadShown = 0;
    for (const e of this.journal.scan(after)) {
      if (!this.visible(c, e)) {
        last = e.seq;
        continue;
      }
      if (!this.matches(e, station, stream, includeSelf)) {
        filtered += 1;
        last = e.seq;
        continue;
      }
      if (ids.length >= limitRaw) {
        more = true;
        break;
      }
      const air = e.kind === "heard" ? this.airOf(e, now) : null;
      const text = renderEntry(e, now, view, air);
      const size = Buffer.byteLength(text);
      if (ids.length > 0 && bytes + size > READ_BYTES_MAX) {
        more = true;
        break;
      }
      out.push(text);
      ids.push(entrySummary(e, air));
      bytes += size;
      last = e.seq;
      if (e.kind === "heard") {
        heardShown += 1;
        if (view === "items") {
          payloadShown += 1;
        }
      }
    }
    if (what === "new") {
      // A new read from an older cursor reads that span again; the checkpoint itself never moves back.
      const key = this.sessionKeyOf(c);
      st.checkpoints[key] = { seq: Math.max(st.checkpoints[key]?.seq ?? 0, last), at: now };
      trimOldest(st.checkpoints, CHECKPOINTS_MAX);
    }
    if (payloadShown > 0) {
      this.markTainted(c, now);
    }
    if (what === "new" || payloadShown > 0 || this.journal.durable > st.journal_head) {
      this.saveState();
    }
    const head = [
      `[canticle:listen] ${what === "new" ? "new for this session" : "journal"} after ${this.cursor(after)}: ${ids.length} entr${ids.length === 1 ? "y" : "ies"}${more ? ", more after these" : ""}; next=${this.cursor(last)}`,
      `receive: ${rx.health}${rx.reasons.length > 0 ? ` (${rx.reasons.join(", ")})` : ""}; delivery: explicit read only`,
    ];
    if (prunedBefore > 0) {
      head.push(`[canticle:gap] ${prunedBefore} older entr${prunedBefore === 1 ? "y was" : "ies were"} pruned before this point (journal retention)`);
    }
    if (filtered > 0) {
      head.push(`${filtered} entr${filtered === 1 ? "y" : "ies"} outside the filters ${what === "new" ? "passed over" : "skipped"}`);
    }
    if (view === "digest" && heardShown > 0) {
      head.push(
        this.mayReadText(c)
          ? `to read these items' text: canticle_listen {"what":"journal","since":"${this.cursor(after)}","view":"items"} (reading heard text taints this session)`
          : "heard text is not shown to this session (it is not listed in listen.payloadSessions)",
      );
    }
    return {
      text: [...head, "", ...out].join("\n\n").replace(/\n{3,}/g, "\n\n"),
      details: {
        ok: true,
        what,
        view,
        untrusted: payloadShown > 0,
        from: this.cursor(after),
        next: this.cursor(last),
        truncated: more,
        pruned_before: prunedBefore,
        filtered,
        entries: ids,
        receive: { health: rx.health, reasons: rx.reasons },
      },
    };
  }

  /** canticle_listen in continuing-reader mode (bc#161 Option A, S2): only for the configured reader, only with a
   * host-minted canticle.continuing-reader/1 capability (src/continuing-reader.ts). Payload is released only for
   * items confirmed on air at selection and again at release; every released item is claimed in the exposure ledger
   * before any byte returns, and the claim is asserted releasable, then the capability current, synchronously
   * immediately before the return. Every other item is metadata with counts. A caller without the capability never
   * reaches this: tools.ts keeps today's listen for it, unchanged. A refusal releases nothing and moves no checkpoint;
   * a claim it leaves stays unoffered until the capability's death closes it (S4 signals that). */
  listenContinuing(
    c: Caller,
    p: Obj,
    o: { capability: unknown; lifecycleRevision: string | null; agentId: string | null; toolCallId: string },
  ): Promise<Result> {
    // One continuing pull at a time per binding: a parallel call waits, then reads from the checkpoint the first one
    // left, so two calls never claim and release one item twice (🌿's N4 on #214).
    const run = this.continuingFlight.then(() => this.pullContinuing(c, p, o));
    this.continuingFlight = run.catch(() => undefined);
    return run;
  }

  private async pullContinuing(
    c: Caller,
    p: Obj,
    o: { capability: unknown; lifecycleRevision: string | null; agentId: string | null; toolCallId: string },
  ): Promise<Result> {
    const tool = "canticle_listen";
    const ledger = this.exposure;
    const reader = this.cfg.listen.continuingReader;
    if (this.state === null || !this.running) return this.refuse(tool, "not_running", "the canticle service is not running");
    if (reader === null || ledger === null) {
      return this.refuse(tool, "continuing_reader_not_configured", "this binding has no listen.continuingReader, so it takes no continuing-reader capability");
    }
    const invalid = capabilityRefusal(o.capability, PLUGIN_ID);
    if (invalid !== null) return this.refuse(tool, "capability_invalid", `the continuing-reader capability is malformed (${invalid}); there is no fallback`);
    const cap = o.capability as ContinuingReaderCapability;
    const d = cap.descriptor;
    if (c.anonymous || c.subagent || c.sessionId === null || o.lifecycleRevision === null ||
      d.sessionKey !== c.sessionKey || d.sessionId !== c.sessionId || d.lifecycleRevision !== o.lifecycleRevision ||
      (o.agentId !== null && d.agentId !== o.agentId) || !c.sessionKey.startsWith(`agent:${d.agentId}:`)) {
      return this.refuse(tool, "capability_mismatch", "the capability was minted for another session, generation or agent");
    }
    if (c.sessionKey !== reader.sessionKey) {
      return this.refuse(tool, "continuing_reader_not_configured", "this session is not this binding's listen.continuingReader");
    }
    if ((p.what ?? "new") !== "new" || (p.view ?? "items") !== "items" || p.since !== undefined) {
      return this.refuse(tool, "bad_param", "the continuing reader pulls new items only: what new, view items, no since");
    }
    const station = p.station ?? null;
    const stream = p.stream ?? null;
    if ((station !== null && (typeof station !== "string" || !STATION_NAME.test(station))) || (stream !== null && (typeof stream !== "string" || !STREAM_NAME.test(stream)))) {
      return this.refuse(tool, "bad_param", "station and stream are exact names");
    }
    const limit = p.limit ?? 10;
    if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > READ_LIMIT_MAX) {
      return this.refuse(tool, "bad_param", `limit is 1 to ${READ_LIMIT_MAX}`);
    }
    if (typeof o.toolCallId !== "string" || o.toolCallId.length === 0 || o.toolCallId.length > 512) {
      return this.refuse(tool, "bad_param", "the tool call has no id to claim under");
    }
    const generation = [d.sessionKey, d.sessionId, d.lifecycleRevision, d.runId].join("\0");
    const prior = this.capIds.get(d.capId);
    if (prior !== undefined && prior !== generation) {
      return this.refuse(tool, "capability_reused", "this capability id was presented for another generation or run");
    }
    // 1. Consume: the host's own check first, then ours.
    try {
      await cap.revalidate();
    } catch {
      return this.refuse(tool, "capability_not_current", "the host no longer holds this capability current");
    }
    if (this.state === null || !this.running) return this.refuse(tool, "not_running", "the canticle service stopped");
    const st = this.state;
    const now = this.clock();
    if (d.expiresAt <= now) return this.refuse(tool, "capability_not_current", "the capability has expired");
    if (prior === undefined) {
      this.capIds.set(d.capId, generation);
      if (this.capIds.size > CAP_IDS_MAX) this.capIds.delete(this.capIds.keys().next().value as string);
    }
    const ceiling = d.ceiling.tune.map(parseTune);
    const sub = this.cfg.listen.subscriptions.find((x) => x.sessionKey === c.sessionKey);
    if (sub === undefined || !ceilingWithin(ceiling, sub.tune)) {
      return this.refuse(tool, "ceiling_too_wide", "the capability's ceiling names streams this reader's subscription does not tune");
    }
    // 2. Select: only items on air now; everything else is counted, never shown.
    const includeSelf = p.includeSelf === true || this.cfg.listen.includeSelf;
    const ckey = `continuing:${c.sessionKey}:${c.sessionId}:${o.lifecycleRevision}`;
    const after = st.checkpoints[ckey]?.seq ?? this.firstNewAfter(now);
    const counts = emptyCounts();
    counts.gap = Math.max(0, this.journal.oldest - 1 - after);
    const withheld: Obj[] = [];
    let picked: { e: HeardEntry; text: string }[] = [];
    let last = after;
    let bytes = 0;
    let scanned = 0;
    let filtered = 0;
    let more = false;
    const withhold = (e: HeardEntry, air: Air, atRelease: boolean): void => {
      const key: keyof ContinuingCounts = air.state === "expired" ? (atRelease ? "expired_at_release" : "expired_before_pull")
        : air.state === "withdrawn" ? (atRelease ? "withdrawn_at_release" : "withdrawn")
        : air.state === "carried" ? (atRelease ? "carried_at_release" : "carried")
        : atRelease ? "gap_at_release" : "gap";
      counts[key] += 1;
      if (withheld.length < CONTINUING_WITHHELD_SHOWN) withheld.push({ ...entrySummary(e, air), at_release: atRelease });
    };
    for (const e of this.journal.scan(after)) {
      if (e.kind !== "heard" || !this.visible(c, e)) {
        last = e.seq;
        continue;
      }
      if (!tuned(ceiling, e.frame.station, e.frame.stream) || !this.matches(e, station, stream, includeSelf)) {
        filtered += 1;
        last = e.seq;
        continue;
      }
      if (picked.length >= limit || scanned >= CONTINUING_SCAN_MAX) {
        more = true;
        break;
      }
      scanned += 1;
      const air = this.airOf(e, now);
      if (air.state !== "on_air") {
        withhold(e, air, false);
        last = e.seq;
        continue;
      }
      const text = renderEntry(e, now, "items", air);
      const size = Buffer.byteLength(text);
      if (picked.length > 0 && bytes + size > READ_BYTES_MAX) {
        more = true;
        break;
      }
      picked.push({ e, text });
      bytes += size;
      last = e.seq;
    }
    const rx = this.receiver.status();
    let unstable = 0;
    // Each rendered result has its own nonce (S3); its claim keeps only the nonce's sha256. A result that releases
    // nothing has none.
    let nonce: string | null = null;
    const render = (): string => {
      counts.released = picked.length;
      nonce = picked.length > 0 ? this.nonce() : null;
      const head = [
        `[canticle:listen] continuing reader, new for this session after ${this.cursor(after)}: ${picked.length} item(s) released${more ? ", more after these" : ""}; next=${this.cursor(unstable > 0 ? after : last)}`,
        `receive: ${rx.health}${rx.reasons.length > 0 ? ` (${rx.reasons.join(", ")})` : ""}; delivery: explicit read only`,
        `withheld, metadata only: expired_before_pull=${counts.expired_before_pull} withdrawn=${counts.withdrawn} carried=${counts.carried} gap=${counts.gap}; ` +
          `at release: expired=${counts.expired_at_release} withdrawn=${counts.withdrawn_at_release} carried=${counts.carried_at_release} gap=${counts.gap_at_release}${unstable > 0 ? ` unstable=${unstable}` : ""}`,
      ];
      if (nonce !== null) {
        head.push([
          `[canticle:ack] nonce=${nonce}. After reading this result you may acknowledge it with canticle_ack, giving this nonce and one item's idem and renderedSha256 below. The ack records that you encountered this result's token, not that any item or byte reached your model input; it is refused (not_seen) until the host has recorded that this result reached your model input.`,
          ...picked.map(({ e, text }) => `ack idem=${e.frame.idem} renderedSha256=${sha256(text)}`),
        ].join("\n"));
      }
      return [...head, "", ...picked.map((x) => x.text)].join("\n\n").replace(/\n{3,}/g, "\n\n");
    };
    const incarnation = { sessionKey: c.sessionKey, sessionId: c.sessionId, lifecycleRevision: o.lifecycleRevision };
    let claimId: string | null = null;
    let claims = 0;
    let supersededAny = false;
    const claimOf = async (text: string): Promise<string | Result> => {
      try {
        if (nonce === null) throw new Error("canticle exposure claim refused: the result has no nonce");
        const { claimId } = await ledger.claim({
          ...incarnation, capId: d.capId, runId: d.runId, toolCallId: o.toolCallId, nonceSha256: sha256(nonce),
          resultSha256: sha256(text), resultBytes: Buffer.byteLength(text),
          sources: picked.map(({ e, text: rendered }) => payloadSource(e.frame, rendered, {
            run: e.run, source: e.source, journalSequence: e.seq, recordSequence: e.rec_seq,
          })),
        }, this.clock());
        return claimId;
      } catch (err) {
        return afterClaim("exposure_unavailable", `the exposure ledger did not take the claim (${ledgerReason(err) ?? "claim refused"})`);
      }
    };
    /** A refusal from the fence on. It says what the ledger holds, since "nothing changed" may not be true there. */
    const afterClaim = (reason: string, detail: string): Result => {
      if (claimId === null && !supersededAny) return this.refuse(tool, reason, `${detail}; no payload was released`);
      this.counts.refused += 1;
      const held = claimId !== null ? "the claim stays unoffered" : "the earlier claim was superseded, never offered";
      return { text: `[canticle:refused] ${tool}: ${reason}: ${detail}. No payload was released; ${held}.`, details: { ok: false, refused: reason, detail } };
    };
    /** Drop every picked item that is no longer on air; true when any was dropped. */
    const recheck = (): boolean => {
      const t = this.clock();
      const kept = picked.filter(({ e }) => {
        const air = this.airOf(e, t);
        if (air.state === "on_air") return true;
        withhold(e, air, true);
        return false;
      });
      const changed = kept.length !== picked.length;
      picked = kept;
      return changed;
    };
    const supersede = (claimId: string): Result | null => {
      try {
        ledger.supersede(claimId, this.clock());
        supersededAny = true;
        return null;
      } catch (err) {
        return afterClaim(ledgerReason(err) ?? "exposure_unavailable", "the claim could not be superseded");
      }
    };
    // 3-4. Fence, then release. After every claim (the first, or a re-claim when an item changed while a claim was
    // awaited) the release checks run again in full: the host's revalidate(), the binding still running, the
    // capability unexpired, every item still on air. Only a pass that finds no change reaches the synchronous guards.
    // A change after the last allowed claim withholds everything (bc#214 B1).
    let text = render();
    for (;;) {
      if (picked.length > 0) {
        const claimed = await claimOf(text);
        if (typeof claimed !== "string") return claimed;
        claimId = claimed;
        claims += 1;
      }
      try {
        await cap.revalidate();
      } catch {
        return afterClaim("capability_not_current", "the host no longer holds this capability current");
      }
      if (this.state === null || !this.running) return afterClaim("not_running", "the canticle service stopped before release");
      if (d.expiresAt <= this.clock()) return afterClaim("capability_not_current", "the capability expired before release");
      if (claimId === null || !recheck()) break;
      // An item stopped being releasable while the claim was awaited: that claim is never offered.
      const closed = supersede(claimId);
      if (closed !== null) return closed;
      claimId = null;
      if (claims >= CONTINUING_CLAIMS_MAX) {
        unstable = picked.length;
        picked = [];
      }
      text = render();
      if (picked.length === 0) break;
    }
    if (claimId !== null) {
      try {
        ledger.assertReleasable(claimId);
      } catch (err) {
        return afterClaim(ledgerReason(err) ?? "exposure_unavailable", "the exposure ledger does not hold this claim releasable");
      }
    }
    try {
      cap.assertCurrent();
    } catch {
      return afterClaim("capability_not_current", "the capability is no longer current");
    }
    if (picked.length > 0) this.markTainted(c, now);
    // Items withheld only because they kept changing (unstable) may still be on air: the next pull reads them again.
    const through = unstable > 0 ? after : last;
    st.checkpoints[ckey] = { seq: Math.max(st.checkpoints[ckey]?.seq ?? 0, through), at: now };
    trimOldest(st.checkpoints, CHECKPOINTS_MAX);
    this.saveState();
    // The last step before the return: only a claim whose result is returned can take an ack (S3).
    if (claimId !== null) ledger.markReleased(claimId);
    return {
      text,
      details: {
        ok: true,
        mode: "continuing_reader",
        what: "new",
        view: "items",
        untrusted: picked.length > 0,
        from: this.cursor(after),
        next: this.cursor(unstable > 0 ? after : last),
        truncated: more,
        filtered,
        counts: { ...counts },
        withheld_unstable: unstable,
        entries: picked.map(({ e }) => entrySummary(e, { state: "on_air" })),
        withheld,
        claim: claimId === null ? null : { claim_id: claimId, cap_id: d.capId, run_id: d.runId, tool_call_id: o.toolCallId, result_sha256: sha256(text) },
        receive: { health: rx.health, reasons: rx.reasons },
      },
    };
  }

  /** canticle_ack (bc#161 Option A, S3): record a later model action's echo of one released item, by the result's nonce
   * and the item's idem and rendered sha256, against the claim the ledger holds for exactly this reader generation,
   * capability and run. It takes the same host capability as the pull: shape, descriptor against caller and configured
   * reader, then revalidate() awaited, the binding running, expiresAt, the item still on air, assertCurrent()
   * synchronously, and the ledger's durable write, with no await after revalidate(). The echo is token-only: it says a
   * later call named this token, never that the item was in model input. It writes no offered_* or seen_*, and it is
   * refused (not_seen) until host settlement (S5) has some row of the result model-seen (claimSeen), whichever item the
   * ack names. Every refusal writes nothing, except a write
   * of unknown outcome, which says so. Runs in turn with the continuing pulls, never between a pull's claim and release. */
  ackContinuing(
    c: Caller,
    p: Obj,
    o: { capability: unknown; lifecycleRevision: string | null; agentId: string | null },
  ): Promise<Result> {
    const run = this.continuingFlight.then(() => this.ackOnce(c, p, o));
    this.continuingFlight = run.catch(() => undefined);
    return run;
  }

  private async ackOnce(
    c: Caller,
    p: Obj,
    o: { capability: unknown; lifecycleRevision: string | null; agentId: string | null },
  ): Promise<Result> {
    const tool = "canticle_ack";
    const ledger = this.exposure;
    const reader = this.cfg.listen.continuingReader;
    if (this.state === null || !this.running) return this.refuse(tool, "not_running", "the canticle service is not running");
    if (reader === null || ledger === null) {
      return this.refuse(tool, "continuing_reader_not_configured", "this binding has no listen.continuingReader, so it takes no ack");
    }
    const invalid = capabilityRefusal(o.capability, PLUGIN_ID);
    if (invalid !== null) return this.refuse(tool, "capability_invalid", `the continuing-reader capability is malformed (${invalid}); there is no fallback`);
    const cap = o.capability as ContinuingReaderCapability;
    // The ack's own authority, checked here rather than assumed from how S4 mints: listen alone never authorizes it.
    if (!authorizesAck(cap)) {
      return this.refuse(tool, "capability_scope", "the capability authorizes canticle_listen only; its scope does not name canticle_ack");
    }
    const d = cap.descriptor;
    if (c.anonymous || c.subagent || c.sessionId === null || o.lifecycleRevision === null ||
      d.sessionKey !== c.sessionKey || d.sessionId !== c.sessionId || d.lifecycleRevision !== o.lifecycleRevision ||
      (o.agentId !== null && d.agentId !== o.agentId) || !c.sessionKey.startsWith(`agent:${d.agentId}:`)) {
      return this.refuse(tool, "capability_mismatch", "the capability was minted for another session, generation or agent");
    }
    if (c.sessionKey !== reader.sessionKey) {
      return this.refuse(tool, "continuing_reader_not_configured", "this session is not this binding's listen.continuingReader");
    }
    const keys = Object.keys(p).sort().join(",");
    if (keys !== "idem,nonce,renderedSha256" || typeof p.nonce !== "string" || !NONCE.test(p.nonce) ||
      typeof p.idem !== "string" || p.idem.length === 0 || p.idem.length > 512 ||
      typeof p.renderedSha256 !== "string" || !/^[0-9a-f]{64}$/.test(p.renderedSha256)) {
      return this.refuse(tool, "bad_param", "canticle_ack takes exactly nonce, idem and renderedSha256 from a continuing-reader result");
    }
    const generation = [d.sessionKey, d.sessionId, d.lifecycleRevision, d.runId].join("\0");
    const prior = this.capIds.get(d.capId);
    if (prior !== undefined && prior !== generation) {
      return this.refuse(tool, "capability_reused", "this capability id was presented for another generation or run");
    }
    try {
      await cap.revalidate();
    } catch {
      return this.refuse(tool, "capability_not_current", "the host no longer holds this capability current");
    }
    // From here to the write, nothing awaits.
    if (this.state === null || !this.running) return this.refuse(tool, "not_running", "the canticle service stopped");
    const now = this.clock();
    if (d.expiresAt <= now) return this.refuse(tool, "capability_not_current", "the capability has expired");
    const req = {
      sessionKey: c.sessionKey, sessionId: c.sessionId, lifecycleRevision: o.lifecycleRevision, capId: d.capId, runId: d.runId,
      nonce: p.nonce, idem: p.idem, renderedSha256: p.renderedSha256,
    };
    let row: ExposureRow;
    try {
      row = ledger.echoTarget(req, now);
    } catch (err) {
      return this.refuse(tool, ledgerReason(err) ?? "exposure_unavailable", ackRefusal(ledgerReason(err)));
    }
    const air = this.airOfItem(row.idem, row.source.times.local_expiry_at, now);
    if (air.state !== "on_air") {
      return this.refuse(tool, "item_not_on_air", `the item is ${air.state} now; an ack is taken only while the item is on air`);
    }
    try {
      cap.assertCurrent();
    } catch {
      return this.refuse(tool, "capability_not_current", "the capability is no longer current");
    }
    let out: { claimId: string; encounterId: string; already: boolean };
    try {
      out = ledger.echo(req, now);
    } catch (err) {
      const reason = ledgerReason(err);
      if (reason === "ledger_not_durable" && !ledger.durable) {
        // This ack's own write stopped the ledger: it may be on disk. Say so rather than "nothing changed".
        this.counts.refused += 1;
        const detail = "the ledger's write outcome is unknown, so this ack may or may not be recorded; the ledger takes nothing more until it is reloaded";
        return { text: `[canticle:refused] ${tool}: ${reason}: ${detail}.`, details: { ok: false, refused: reason, detail } };
      }
      return this.refuse(tool, reason ?? "exposure_unavailable", ackRefusal(reason));
    }
    return {
      text: `[canticle:ack] ${out.already ? "already recorded" : "recorded"}: one token receipt for this result, echo_kind ` +
        "canticle_ack. It says only that a later call named this result's nonce with an item's id and hash: the prince " +
        "encountered that token, not that the item was in model input, read or understood. No item's own receipt changed.",
      details: { ok: true, claim_id: out.claimId, encounter_id: out.encounterId, already: out.already, echo_kind: "canticle_ack", scope: "token" },
    };
  }

  /** Where a journaled item stands now: withdrawn or expired by what the journal holds, whichever page holds it;
   * otherwise on air, carried or absent by the current view. Never on air without a current view that holds it.
   * A retract for expiry is the daemon's word that the item expired, even when it comes before the item's local
   * expiry, as the receiver already takes it: the item expired at whichever came first (#108). */
  private airOf(e: HeardEntry, now: number): Air {
    return this.airOfItem(e.frame.idem, e.frame.times.local_expiry_at, now);
  }

  /** airOf() by an item's idem and local expiry, as a ledger row keeps them (canticle_ack, S3). */
  private airOfItem(idem: string, expiry: number, now: number): Air {
    const w = this.journal.withdrawal(idem);
    if (w !== null) {
      return EXPIRY_REASONS.has(w.reason) ? { state: "expired", at: Math.min(w.at, expiry) } : { state: "withdrawn", reason: w.reason, at: w.at };
    }
    if (expiry <= now) {
      return { state: "expired", at: expiry };
    }
    const item = this.receiver.items.get(idem);
    if (item === undefined) {
      return { state: "not_in_view" };
    }
    return item.confirmed && this.receiver.current() ? { state: "on_air" } : { state: "carried" };
  }

  private firstNewAfter(now: number): number {
    for (const e of this.journal.scan(this.journal.oldest - 1)) {
      if (e.at >= now - NEW_WINDOW_MS) {
        return e.seq - 1;
      }
    }
    return this.journal.head;
  }

  private matches(e: Entry, station: string | null, stream: string | null, includeSelf: boolean): boolean {
    switch (e.kind) {
      case "heard":
        return (includeSelf || e.disposition !== "self") && (station === null || e.frame.station === station) && (stream === null || e.frame.stream === stream);
      case "withdrawn":
        return (includeSelf || !e.self) && (station === null || e.station === station) && (stream === null || e.stream === stream);
      case "presence":
        return stream === null && (station === null || e.station === station);
      case "note":
        return true;
    }
  }

  private visible(c: Caller, e: Entry): boolean {
    switch (e.kind) {
      case "heard": return this.subscribed(c, e.frame.station, e.frame.stream);
      case "withdrawn": return e.station !== null && e.stream !== null && this.subscribed(c, e.station, e.stream);
      case "presence": return this.cfg.listen.subscriptions.some((x) => x.sessionKey === c.sessionKey.toLowerCase() && x.tune.some((t) => t.station === "*" || t.station === e.station));
      case "note": return true;
    }
  }

  private onAirResult(c: Caller, now: number, view: "items" | "digest", station: string | null, stream: string | null, limit: number, includeSelf: boolean): Result {
    const rx = this.receiver.status();
    const keep = (i: ViewItem): boolean =>
      this.subscribed(c, i.frame.station, i.frame.stream) &&
      (includeSelf || this.cfg.station === null || i.frame.key_id !== this.cfg.station.keyId) &&
      (station === null || i.frame.station === station) &&
      (stream === null || i.frame.stream === stream);
    const current = this.receiver.onAir(now).filter(keep);
    const carried = this.receiver.carried(now).filter(keep);
    const out: string[] = [];
    const ids: Obj[] = [];
    let bytes = 0;
    let payloadShown = 0;
    let more = false;
    for (const [i, isCurrent] of [...current.map((x) => [x, true] as const), ...carried.map((x) => [x, false] as const)]) {
      if (ids.length >= limit) {
        more = true;
        break;
      }
      const marks: string[] = [];
      if (!isCurrent) {
        marks.push("carried: heard before a gap, not known to be on air now");
      }
      const m = this.cfg.station !== null && i.frame.key_id === this.cfg.station.keyId ? null : this.muteFor(i.frame.station, i.frame.stream, now);
      if (m !== null) {
        marks.push(`muted (${m}): readable here, never pushed`);
      }
      if (i.source === "snapshot") {
        marks.push("from a join snapshot");
      }
      const text = renderViewItem(i, now, view, marks);
      const size = Buffer.byteLength(text);
      if (ids.length > 0 && bytes + size > READ_BYTES_MAX) {
        more = true;
        break;
      }
      out.push(text);
      bytes += size;
      ids.push({ idem: i.frame.idem, station: i.frame.station, stream: i.frame.stream, current: isCurrent, expires_at: i.frame.times.local_expiry_at });
      if (view === "items") {
        payloadShown += 1;
      }
    }
    if (payloadShown > 0) {
      this.markTainted(c, now);
      this.saveState();
    }
    const known = this.receiver.current();
    const head = known
      ? `[canticle:on-air] ${current.length} item(s) on air now (receive ${rx.health}${rx.reasons.length > 0 ? `: ${rx.reasons.join(", ")}` : ""})`
      : `[canticle:on-air] unknown: no current view (${rx.reasons.join(", ") || "not connected"}); nothing below is known to be on air`;
    const lines = [head];
    if (carried.length > 0) {
      lines.push(`${carried.length} carried item(s): heard before a gap, shown as carried until a complete join snapshot or a live record confirms them`);
    }
    if (view === "digest" && ids.length > 0) {
      lines.push(
        this.mayReadText(c)
          ? 'to read their text: canticle_listen {"what":"on_air","view":"items"} (reading heard text taints this session)'
          : "heard text is not shown to this session (it is not listed in listen.payloadSessions)",
      );
    }
    return {
      text: [...lines, ...out].join("\n\n"),
      details: {
        ok: true,
        what: "on_air",
        view,
        known,
        untrusted: payloadShown > 0,
        current: current.length,
        carried: carried.length,
        truncated: more,
        entries: ids,
        receive: { health: rx.health, reasons: rx.reasons },
      },
    };
  }

  private markTainted(c: Caller, now: number): void {
    const st = this.state as StateFile;
    st.taint[this.taintKeyOf(c)] = { at: now };
    if (trimOldest(st.taint, TAINT_MAX)) {
      st.taint_overflow ??= now;
    }
  }

  status(c: Caller): Result {
    const st = this.state;
    if (st === null) {
      return this.refuse("canticle_status", "not_running", "the canticle service is not running");
    }
    const now = this.clock();
    const rx = this.receiver.status();
    const muteMetadataVisible = this.exactLocalCaller(c) && (!this.hasHostRouteProof || this.provenLocalRoutes.has(c.sessionKey));
    const current = this.receiver.onAir(now).filter((i) => this.subscribed(c, i.frame.station, i.frame.stream)).length;
    const carried = this.receiver.carried(now).filter((i) => this.subscribed(c, i.frame.station, i.frame.stream)).length;
    const presence = this.receiver
      .presence()
      .filter(({ p }) => this.cfg.listen.subscriptions.some((x) => x.sessionKey === c.sessionKey.toLowerCase() && x.tune.some((t) => t.station === "*" || t.station === p.station)))
      .map(({ p, state, current: cur }) => ({ station: p.station, key_id: p.key_id, state, last_beacon_at: p.last_beacon_at, current: cur }));
    const checkpoint = st.checkpoints[this.sessionKeyOf(c)]?.seq ?? null;
    let waiting = 0;
    for (const e of this.journal.scan(checkpoint ?? this.firstNewAfter(now))) {
      if (e.kind === "heard" && e.disposition !== "self" && this.visible(c, e)) {
        waiting += 1;
      }
    }
    const allLiveMutes = st.mutes.filter((m) => m.until === null || m.until > now);
    const mutes = muteMetadataVisible ? allLiveMutes : [];
    const visibleEntries = [...this.journal.scan(this.journal.oldest - 1)].filter((e) => this.visible(c, e)).length;
    const landing = rx.landing;
    const daemonMute = landing !== null && isObj(landing.mute);
    const out = this.outbox;
    const details: Obj = {
      ok: true,
      binding: this.cfg.binding,
      delivery: { mode: "explicit", pushes: 0 },
      receive: {
        connection: rx.connection,
        since: rx.since,
        health: rx.health,
        reasons: rx.reasons,
        run: rx.run,
        snapshot: rx.snapshot,
        omitted: rx.omitted,
        records_lost: rx.records_lost,
        last_record_at: rx.last_record_at,
        last_failure: rx.last_failure,
        daemon: rx.daemon === null ? null : { state: rx.daemon.state, reasons: rx.daemon.reasons },
        landing: landing === null ? null : { muted: muteMetadataVisible ? daemonMute : null, breaker: landing.breaker },
        counts: { ...this.receiver.counts, ...this.link.framing, ...this.counts },
      },
      on_air: { known: this.receiver.current(), current, carried },
      presence,
      journal: {
        entries: visibleEntries,
        retention: this.cfg.journal,
        new_for_this_session: waiting,
        checkpoint: checkpoint === null ? null : this.cursor(checkpoint),
      },
      mutes,
      session: { anonymous: c.anonymous, tainted: this.isTainted(c), may_read_text: this.mayReadText(c) },
      publish:
        out === null
          ? { enabled: false }
          : {
              enabled: !c.subagent && !c.anonymous,
              station: this.cfg.station?.name,
              key_id: this.cfg.station?.keyId,
              rows: out.summary(now),
              last_station_check: out.lastStation,
              counts: out.counts,
            },
    };
    const lines = [
      `[canticle:status] binding ${this.cfg.binding}; delivery: explicit read only (nothing is pushed to sessions)`,
      `receive: ${rx.health}${rx.reasons.length > 0 ? ` (${rx.reasons.join(", ")})` : ""}; connection ${rx.connection}${rx.since !== null ? ` since ${iso(rx.since)}` : ""}; run ${rx.run ?? "none"}; join snapshot ${rx.snapshot}; records_lost counter (this connection): ${rx.records_lost} (gap missing-record count + 1 per rejoin; rejoin size unknown)`,
      this.receiver.current()
        ? `on air: ${current} item(s)${carried > 0 ? `, ${carried} carried from before a gap` : ""}`
        : `on air: unknown (no current view)${carried > 0 ? `; ${carried} carried item(s) from before the gap` : ""}`,
      `presence: ${presence.length === 0 ? "none known" : presence.map((x) => `${x.station ?? x.key_id}: ${presenceText(x.state, x.last_beacon_at)}`).join("; ")}`,
      `journal: ${visibleEntries} visible entries; ${waiting} heard entr${waiting === 1 ? "y" : "ies"} new for this session`,
      muteMetadataVisible
        ? `mutes: ${daemonMute ? "daemon MUTE active; " : ""}${mutes.length === 0 ? "none" : mutes.map((m) => `${m.id} ${m.station ?? "*"}:${m.stream ?? "*"}${m.until !== null ? ` until ${iso(m.until)}` : ""}`).join(", ")}`
        : "mutes: hidden",
      c.anonymous
        ? "this call names no exact session: operational status and mutes only; journal and on-air digests are empty"
        : `this session: ${this.isTainted(c) ? "tainted (has read heard text; cannot sing until reset)" : "not tainted"}; ${this.mayReadText(c) ? "may read heard text (view items)" : "reads digests only (not in listen.payloadSessions)"}`,
      out === null
        ? "publish: disabled"
        : `publish: ${Object.entries(out.summary(now)).map(([k, v]) => `${k}=${v}`).join(", ") || "no rows"}`,
    ];
    return { text: lines.join("\n"), details };
  }

  async mute(c: Caller, p: Obj): Promise<Result> {
    const st = this.state;
    if (st === null) {
      return this.refuse("canticle_mute", "not_running", "the canticle service is not running");
    }
    if (!this.muteAuthorized(c)) {
      return this.refuse("canticle_mute", "not_authorized", "binding-wide muting requires an exact, non-anonymous, non-subagent session");
    }
    if (this.hasHostRouteProof) {
      try {
        const proof = await this.routeProof(c.sessionKey);
        if (proof.sessionKey !== c.sessionKey || proof.exists !== true || proof.onHost !== true) {
          return this.refuse("canticle_mute", "route_not_proven", "the caller's exact local session route is not proven");
        }
      } catch {
        return this.refuse("canticle_mute", "route_not_proven", "the caller's exact local session route is not proven");
      }
    }
    const now = this.clock();
    if (p.clear !== undefined) {
      if (p.clear === "all") {
        const n = st.mutes.length;
        st.mutes = [];
        this.candidates.setMutes([], now);
        this.saveState();
        this.queueAmbient(() => this.syncAmbient());
        return { text: `[canticle:mute] cleared ${n} mute(s)`, details: { ok: true, cleared: n, mutes: [] } };
      }
      const m = typeof p.clear === "string" ? MUTE_ID.exec(p.clear) : null;
      if (m === null) {
        return this.refuse("canticle_mute", "bad_param", "clear is a mute id or \"all\"");
      }
      if (m[1] !== this.cfg.binding) {
        return this.refuse("canticle_mute", "not_this_binding", `the mute belongs to binding ${m[1]}`);
      }
      const before = st.mutes.length;
      st.mutes = st.mutes.filter((x) => x.id !== p.clear);
      if (st.mutes.length === before) {
        return this.refuse("canticle_mute", "not_found", `no active mute ${p.clear}`);
      }
      this.candidates.setMutes(st.mutes
        .filter((m) => m.until === null || m.until > now)
        .map((m) => ({ station: m.station, stream: m.stream })), now);
      this.saveState();
      this.queueAmbient(() => this.syncAmbient());
      return { text: `[canticle:mute] cleared ${p.clear}`, details: { ok: true, cleared: 1, mutes: st.mutes } };
    }
    const station = p.station ?? null;
    const stream = p.stream ?? null;
    if ((station !== null && (typeof station !== "string" || !STATION_NAME.test(station))) || (stream !== null && (typeof stream !== "string" || !STREAM_NAME.test(stream)))) {
      return this.refuse("canticle_mute", "bad_param", "station and stream are exact names");
    }
    const ttl = p.ttlSeconds;
    if (ttl !== undefined && (typeof ttl !== "number" || !Number.isInteger(ttl) || ttl < 1 || ttl > 86_400)) {
      return this.refuse("canticle_mute", "bad_param", "ttlSeconds is 1 to 86400");
    }
    // One choice per scope: a new mute for the same station and stream replaces the old one.
    const kept = st.mutes.filter((x) => !(x.station === station && x.stream === stream) && (x.until === null || x.until > now));
    if (kept.length >= MUTES_MAX) {
      return this.refuse("canticle_mute", "quota", `${MUTES_MAX} mutes are active`);
    }
    st.mute_seq += 1;
    const mute: Mute = {
      id: `mute:${this.cfg.binding}:${st.mute_seq}`,
      station: station as string | null,
      stream: stream as string | null,
      until: typeof ttl === "number" ? now + ttl * 1000 : null,
      set_at: now,
      by: c.sessionKey,
    };
    st.mutes = [...kept, mute];
    this.candidates.setMutes(st.mutes
      .filter((m) => m.until === null || m.until > now)
      .map((m) => ({ station: m.station, stream: m.stream })), now);
    this.saveState();
    this.queueAmbient(() => this.syncAmbient());
    return {
      text: `[canticle:mute] ${mute.id} mutes ${mute.station ?? "*"}:${mute.stream ?? "*"}${mute.until !== null ? ` until ${iso(mute.until)}` : " until cleared"}. Items heard under it are journaled as muted: canticle_listen still reads them, and no later push will carry them.`,
      details: { ok: true, mute, mutes: st.mutes },
    };
  }

  async sing(c: Caller, p: Obj): Promise<Result> {
    const out = this.outbox;
    if (out === null || this.state === null) {
      return this.refuse("canticle_sing", "disabled", "publishing is not enabled for this binding");
    }
    if (c.subagent) {
      return this.refuse("canticle_sing", "subagent", "sub-agents may not publish (§15.5)");
    }
    if (c.anonymous) {
      return this.refuse("canticle_sing", "no_session", "a call that names no session may not publish: taint and rate limits are per session");
    }
    if (this.ambient) {
      try {
        await this.ambientFlight;
        await this.ambient.reconcile(c.sessionKey, this.clock());
      } catch {
        return this.refuse("canticle_sing", "taint_unknown", "OC-0 outcome could not be checked; publishing is denied");
      }
    }
    if (this.isTainted(c)) {
      return this.refuse(
        "canticle_sing",
        "tainted",
        "this session has heard canticle content; a tainted session cannot sing",
      );
    }
    for (const k of ["stream", "payload"] as const) {
      if (typeof p[k] !== "string") {
        return this.refuse(
          "canticle_sing",
          "bad_param",
          k === "payload" && isObj(p[k]) ? "payload is text; a body by reference is not supported here" : `${k} is required text`,
        );
      }
    }
    for (const k of ["class", "stateKey", "purpose", "idempotencyKey"] as const) {
      if (p[k] !== undefined && typeof p[k] !== "string") {
        return this.refuse("canticle_sing", "bad_param", `${k} is a string`);
      }
    }
    if (p.ttlSeconds !== undefined && typeof p.ttlSeconds !== "number") {
      return this.refuse("canticle_sing", "bad_param", "ttlSeconds is a number");
    }
    let o: SingOutcome;
    try {
      o = await out.sing({
        session: c.sessionKey,
        stream: p.stream as string,
        text: p.payload as string,
        class: (p.class as string | undefined) ?? null,
        state_key: (p.stateKey as string | undefined) ?? null,
        purpose: (p.purpose as string | undefined) ?? null,
        ttl_s: (p.ttlSeconds as number | undefined) ?? null,
        key: (p.idempotencyKey as string | undefined) ?? null,
      });
    } catch (e) {
      if (e instanceof OutboxClosed) {
        return this.refuse("canticle_sing", "not_running", "the canticle service stopped before this call reached the station");
      }
      throw e;
    }
    const now = this.clock();
    // The daemon can hear the item before the station's reply arrives (or when the reply is lost): offer what the
    // view already holds from this station, so the row is confirmed or settled by that evidence.
    const self = this.cfg.station?.keyId;
    for (const item of this.receiver.items.values()) {
      if (item.frame.key_id === self) {
        out.heard(item.frame, now);
      }
    }
    if (o.status === "rejected" || o.status === "budget_exhausted") {
      const retry = o.status === "budget_exhausted" ? `; retry after ${Math.ceil(o.retryAfterMs / 1000)} s` : "";
      return {
        text: `[canticle:sing] ${o.status}: ${o.reason}${o.status === "rejected" ? ` (${o.detail})` : ""}${retry}. Nothing was sent.`,
        details: {
          ok: true,
          result: {
            status: o.status,
            reason: o.reason,
            ...(o.status === "budget_exhausted" ? { retryAfterMs: o.retryAfterMs } : {}),
            ...(o.row !== null ? { item: o.row.id } : {}),
          },
        },
      };
    }
    const row = o.row;
    const rc = row.receipt;
    const status = row.state === "on_air" ? "on-air" : o.status;
    const result: Obj = {
      status,
      item: row.id,
      duplicate: o.duplicate,
      state: shownState(row, now),
    };
    if (rc !== null) {
      result.expiresAt = iso(rc.expires_at);
      result.effective = {
        ttlMs: Math.round(rc.ttl_s * 1000),
        loopMs: rc.loop_ms,
        clampReason: row.ttl_s !== null && row.ttl_s > rc.ttl_s ? "stream_max" : CLAMP_REASONS.has(rc.clamp ?? "") ? rc.clamp : "none",
        // The prototype station's own `degraded` clamp: the item cannot get the repeats its life needs, so a
        // sheddable class goes out as a first copy and a burst only. §15.1 has no clamp reason for it.
        ...(rc.clamp === "degraded" ? { degraded: true } : {}),
        scope: "lan",
        class: row.class ?? "stream default",
        hop: 0,
      };
      result.onAir = { epoch: rc.epoch, seq: rc.seq };
    }
    if (row.ended !== null) {
      result.reason = row.ended.reason;
    }
    const said =
      status === "on-air"
        ? `on air as ${row.id} (epoch ${rc?.epoch}, seq ${rc?.seq}) until ${iso(rc?.expires_at)}`
        : status === "unknown"
          ? `${row.id} was sent but the station's reply was lost: it is never re-sent, and shows as on air only if this binding hears it`
          : status === "ended"
            ? `${row.id} was on air and has ended (${row.ended?.reason ?? row.state}); nothing was sung again`
            : `${row.id} did not go on air (${row.ended?.reason ?? "failed"})`;
    return { text: `[canticle:sing] ${o.duplicate ? "duplicate of an earlier call: " : ""}${said}`, details: { ok: true, result } };
  }

  async hush(c: Caller, p: Obj): Promise<Result> {
    const out = this.outbox;
    if (out === null || this.state === null) {
      return this.refuse("canticle_hush", "disabled", "publishing is not enabled for this binding");
    }
    if (c.subagent) {
      return this.refuse("canticle_hush", "subagent", "sub-agents may not publish (§15.5)");
    }
    if (c.anonymous) {
      return this.refuse("canticle_hush", "no_session", "a call that names no session may not publish");
    }
    if (typeof p.item !== "string") {
      return this.refuse("canticle_hush", "bad_param", "item is an outbox row id (out:BINDING:N)");
    }
    let o: HushOutcome;
    try {
      o = await out.hush(p.item, c.sessionKey);
    } catch (e) {
      if (e instanceof OutboxClosed) {
        return this.refuse("canticle_hush", "not_running", "the canticle service stopped before this call reached the station");
      }
      throw e;
    }
    if (o.status === "refused") {
      return this.refuse("canticle_hush", o.reason ?? "refused", o.reason === "not_this_binding" ? "the row belongs to another binding" : "not an outbox row id");
    }
    const row = o.row;
    return {
      text: `[canticle:hush] ${p.item}: ${o.status}${o.reason !== undefined ? ` (${o.reason})` : ""}${row !== null ? `; row is ${shownState(row, this.clock())}` : ""}`,
      details: { ok: true, result: { status: o.status, ...(o.reason !== undefined ? { reason: o.reason } : {}), ...(row !== null ? { row: rowView(row, this.clock()) } : {}) } },
    };
  }

  outboxView(_c: Caller, p: Obj): Result {
    const out = this.outbox;
    if (out === null) {
      return this.refuse("canticle_outbox", "disabled", "publishing is not enabled for this binding");
    }
    const which = p.rows ?? "live";
    if (which !== "live" && which !== "all") {
      return this.refuse("canticle_outbox", "bad_param", "rows is live or all");
    }
    const now = this.clock();
    const rows = out
      .rows()
      .filter((r) => which === "all" || isLive(r, now))
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, 50);
    const lines = rows.map((r) => {
      const v = rowView(r, now);
      const left = v.state === "on_air" || v.state === "expiring" ? ` left ${v.on_air?.remaining_s ?? 0}s` : ""; // only while it can be on air
      return `${r.id} ${v.state} ${r.stream}${r.class !== null ? ` class=${r.class}` : ""}${r.state_key !== null ? ` key=${r.state_key}` : ""} body=${r.body.size}B sha256=${r.body.sha256.slice(0, 12)}…${v.on_air !== null ? ` epoch ${v.on_air.epoch} seq ${v.on_air.seq}${left}` : ""}${r.heard_at !== null ? " heard" : ""}${r.withdraw !== null ? ` withdraw=${r.withdraw.outcome ?? "requested"}` : ""}${r.ended !== null ? ` (${r.ended.reason})` : ""}`;
    });
    return {
      text: [`[canticle:outbox] ${rows.length} ${which} row(s); ${Object.entries(out.summary(now)).map(([k, v]) => `${k}=${v}`).join(", ") || "empty"}`, ...lines].join("\n"),
      details: { ok: true, rows: rows.map((r) => rowView(r, now)), summary: out.summary(now) },
    };
  }
}

/** A row as tools show it: never the text (RFC-0001 §15.1), only its hash and size. */
export function rowView(r: Row, now: number) {
  return {
    id: r.id,
    state: shownState(r, now),
    station: r.station,
    stream: r.stream,
    class: r.class,
    state_key: r.state_key,
    purpose: r.purpose,
    body: r.body,
    key_source: r.key_source,
    session: r.session,
    created_at: iso(r.created_at),
    on_air:
      r.receipt === null
        ? null
        : {
            epoch: r.receipt.epoch,
            seq: r.receipt.seq,
            issued_at: iso(r.receipt.issued_at),
            expires_at: iso(r.receipt.expires_at),
            remaining_s: Math.max(0, Math.round((r.receipt.expires_at - now) / 1000)),
          },
    heard_at: r.heard_at === null ? null : iso(r.heard_at),
    withdraw: r.withdraw,
    ended: r.ended === null ? null : { at: iso(r.ended.at), reason: r.ended.reason },
    last: { at: iso(r.last.at), event: r.last.event },
  };
}

function entrySummary(e: Entry, air: Air | null): Obj {
  switch (e.kind) {
    case "heard":
      return {
        seq: e.seq,
        kind: e.kind,
        idem: e.frame.idem,
        station: e.frame.station,
        stream: e.frame.stream,
        class: e.frame.class,
        disposition: e.disposition,
        source: e.source,
        heard_at: e.frame.times.heard_at,
        expires_at: e.frame.times.local_expiry_at,
        air: air?.state ?? "not_in_view",
        ...(air?.state === "withdrawn" ? { withdrawn: { reason: air.reason, at: air.at } } : {}),
        ...(air?.state === "expired" ? { expired_at: air.at } : {}),
        marks: heardMarks(e, air),
      };
    case "withdrawn":
      return { seq: e.seq, kind: e.kind, idem: e.idem, reason: e.reason, station: e.station, stream: e.stream };
    case "presence":
      return { seq: e.seq, kind: e.kind, station: e.station, key_id: e.key_id, state: e.state };
    case "note":
      return { seq: e.seq, kind: e.kind, note: e.note.kind };
  }
}

/** Drop the oldest entries past ``max``; true when any was dropped. */
function trimOldest(m: Record<string, { at: number }>, max: number): boolean {
  const keys = Object.keys(m);
  if (keys.length <= max) {
    return false;
  }
  keys.sort((a, b) => (m[a]?.at ?? 0) - (m[b]?.at ?? 0));
  for (const k of keys.slice(0, keys.length - max)) {
    delete m[k];
  }
  return true;
}

/** Why the ledger refused an ack, in words; the token itself is the refusal reason. */
function ackRefusal(reason: string | null): string {
  switch (reason) {
    case "ack_unmatched": return "no released item of this reader, capability and run matches that nonce, item and hash";
    case "claim_not_acknowledged": return "the exposure ledger was reloaded or restarted since that claim, so it takes no ack for it";
    case "claim_not_released": return "that claim's result was never returned";
    case "claim_closed": return "that claim is closed (superseded, reset, or its capability ended)";
    case "not_seen": return "the host has not yet recorded that this result reached your model input; the ack is taken only once it has";
    case "ledger_not_durable": return "the exposure ledger stopped after a write of unknown outcome and takes nothing until it is reloaded";
    default: return "the exposure ledger did not take the ack";
  }
}
