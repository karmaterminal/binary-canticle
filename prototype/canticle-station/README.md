# canticle-station (spike)

A runnable spike of [RFC-0001](../../rfc/0001-binary-canticle.md) work items
S1 and S2. It implements the frame v2 codec, a looping station and a
listener, which is enough to put TTL items on a `station:stream` and hear
them loop until they expire.

| RFC-0001 | What this spike implements |
|---|---|
| §9 Wire format v2 | `BC` magic, version, kind and key-id header; deterministic CBOR with integer keys; a domain-separated Ed25519 trailer; the ITEM, PLUCK and BEACON key tables; the 1 100 B frame and 1 200 B datagram limits; `crit` and unknown-key handling. |
| §9.4 Strict parsing | A bounded, strict CBOR decoder (definite lengths, shortest form, sorted and unique keys, keys that are integers or text strings only at every depth, depth ≤ 4, ≤ 32 entries, no floats or tags). A bad datagram only ever produces a rejection with a reason. |
| §9.13 Test vectors | Reproduces the RFC's two illustrative vectors byte for byte, using an independent encoder (not `cbor2`). Ships 46 candidate conformance vectors in `vectors/`. |
| §5 Identity | Key-id = SHA-256(pubkey)[0:8]; `stream_id` = SHA-256("canticle-stream/v2" ‖ 0 ‖ name)[0:4]; collisions are refused, never rehashed (#38). |
| §7 Carousel | Signs each item once and resends the same bytes. The expiry is absolute and never reset. A burst goes out at 0, +1, +2 and +4 s, then SAP-style loops with jitter U(2/3, 4/3) and reconsideration. Includes the fair-share regulator with a class floor, the availability ceiling and clamp reasons; supersede-by-key; pluck (a PLUCK loops until the target's expiry); refresh re-issue for keep-on-air; and ring depth. |
| §8 Carrier-beacon | Signed beacons with per-stream `head_seq` and `trail_seq` (the lowest seq still on air, `head_seq + 1` when nothing is; amendment A1), live counts, loop and TTL contracts, `next_beacon_ms` (0 = goodbye) and ±10% jitter. A catalog that does not fit one 1 100-byte beacon at its actual encoded size rotates pages with a catalog digest. Each page is chosen from actual encoded sizes: a cyclic sweep sends the longest run of streams from a cursor that fits the frame, and the cursor moves past them. Any page holds at least as many entries as fit with every field at its CDDL maximum, so `count` is fixed at ceil(streams / that many), and every stream appears at least once in every `count` beacons however entries grow or shrink (#71; the argument is in `Station._beacon`); a station refuses a catalog whose `count` would exceed 8 (§8.4). |
| §7.4-§7.8, §8.6 Listener | Dedup on the identity tuple: a repeat is a no-op, different bytes are an equivocation. Also sticky-pluck, supersession high-water marks, epoch regression, class capability, granted scope, binding scope (a `host` frame heard over UDP is a `scope-violation`) and per-class hop limits from the manifest, all checked before any state changes so a rejected frame is state-neutral; safety state (epochs, each key's beacon mark and δ̂ samples, dedup digests, sticky PLUCKs, high-water marks) persisted atomically and re-loaded at start, by default. A beacon mark that has moved is saved within 10 s plus one tick, or once it is 8 beacons (by `bseq`) past its saved value, whichever is first (inside a receptor batch too), and a changed δ̂ at once, so after a restart a captured beacon at or below the saved mark is a duplicate, and a captured beacon above it can only add a larger δ̂ sample: a bounded crash/replay window, not a guarantee for every mark. A crash loses at most 7 beacons of mark, so it cannot replace all 16 δ̂ samples at any beacon period; 16 beacons the receiver never heard still roll the kept samples out (#175) (the CLI derives a state file and holds a lease on it; `--ephemeral` is an explicit, warned opt-out, and the library requires `state_path` or `ephemeral=True`), and the §7.8 warm-up for live-state keys, per-key dedup quotas that refuse new tuples rather than evict live ones (supersession marks have their own per-key limit, counted apart from dedup entries and scaled by how much longer marks live, a factor capped at the keyed classes' largest, 8, so a key granted finding-ref holds 8 rather than 98 times its dedup share: #67; presence keeps at most one share of streams; the beacon stream maps hold one advertised catalog, newest copy of a stream winning: #60), the §9.7 check that a PLUCK carries its held target's `expires_at` and `scope` (evidence `pluck-mismatch`), one class per `state_key` within an epoch (a change in the mark's epoch is dropped as `class-change`; §23.2 q21), and local expiry per RFC §14.6.3: clamped to the class max TTL, moved onto the receiver clock by δ̂, and never longer than the full TTL from first hearing (a PLUCK clamps to the largest class max TTL, since it does not carry its target's class). An ITEM's dedup entry is kept to that full-TTL cap, not to its local expiry, so a later rise in δ̂ cannot let its loop count as new (#175). `max_skew_ms` (opt-in, off by default so a clock an hour wrong still delivers) refuses a beacon whose clock is further off, as `clock-skew`, before any state moves; it bounds what a first join, or 16 replayed beacons of an epoch never heard, can admit. Presence covers ROOT_UNKNOWN, EQUIPPED_QUIET, EQUIPPED_SPEAKING, UNEQUIPPED_PRESENT and UNOBSERVABLE (with a `signed_off` reason). |
| §10.4 Publisher grants | The station signs only the classes, scopes and streams its manifest entry grants, checked before a `seq` is allocated. The control socket has its own grant, narrower than the key's (`--socket-class`), and never accepts `regulatory`, `alarm` or `control`, because their op-level and typed-body checks (§10.4, §15.4) are not implemented here; `host` scope is refused because this station only speaks UDP. A stream's configured class is its default, not a lock: §7.8 instead keeps one class per effective `(stream_id, state_key)` within the epoch, including keys derived from typed bodies such as a finding's incident. A same-key change is refused as `class-mismatch` before allocating a `seq`. One station per key (an exclusive lease on the key file); epochs from a locked, fsynced counter. |
| §11.1-§11.2 Bindings | Host-local submission over a unix socket (mode 0600, peer uid checked); UDP unicast and LAN multicast (`239.255.13.13:9999`, provisional per D22, IP TTL 1, don't-fragment). |
| §11.2, §13.6, §15.7 Onboarding (#73) | `canticle doctor` checks Python, `cryptography` (with an RFC 8032 known answer), `stations.toml`, the manifest and the listener's UDP address, and only reports multicast. `stations.toml` locates the manifest and the listener's address. `canticle manifest verify` and `show` read the unsigned spike-0 manifest; manifests refuse small-order keys (§9.3) and key-ids that do not match their keys (§10.3). |
| §6.6 Disposition (proposed DP-1, #51) | Not implemented: this spike has no disposition body v1 validator, 60-second sender ceiling, receiver-local interpretation, or DP-1 contract probes. Generic content type 9 handling does not implement the proposal; no station or seat is enabled by PR #231. |
| §6.7 Findings (FP-1, #112) | `canticle/finding.py`: the finding body (content type 11) and its strict reader. `canticle sing --finding` and `--body-ref`, and the control socket's `finding` and `body_ref` fields, put a keyed `advisory` finding and a `finding-ref` doorbell on air. `canticle tap` shows a finding field by field, with a host-authored line that attributes it to its signer. See [Findings](#findings-fp-1-112). |
| §15.8 Background emitter (#58) | `canticle ambient`: paced, short-TTL items from a fixture file through the station's socket, with no model calls, capped cadence and size, and a bounded run. |
| Local cue control extension (#147, parent #120; #152, #155) | Opt-in `station --cue-db` and `cue add/list/show/cancel/capabilities`: a private, bounded SQLite table schedules one original ambient/chatter item per elected window. An optional immutable `not_after` bounds first acceptance by the originator's absolute expiry. An optional `expected_public_key` checks the full elected signing identity before admission. Claims precede signing; uncertain results are never replayed. This local API is a prototype extension beyond the RFC §15.7–15.8 interfaces, with no new wire format. |
| Shape-only live view (#133) | `canticle shape`: per named station, presence and beacon age; per stream, live count and newest age. Never content; no station without its owner's yes. |
| Display grants (#137) | `canticle grant` sings a station's own yes to a display, scoped `presence` → `beacon` → `counts` → `river`; `canticle shape --display` shows only granted stations at their granted scope, and purges on revoke or narrowing. |
| Typed beacons (#142) | `canticle beacon` sings a station's own beacon on its `beacon` stream: a versioned CBOR map of enumerated `state`/`asking`, optional `until` and up to four `refs`, never prose. `canticle.beacon.read` gives the typed shape; a missing, expired or unreadable beacon is unknown, never fine. |
| §18.9 Web tuner (#57) | `canticle tuner`: a loopback-only synthetic-only human dashboard over one listener. Live station identity, streams, activity and payloads are never published to humans. |
| §14.18.3 Record v1 (BC-2, #77) | `canticle/records.py`: the listener's outcomes as receptor record v1 (`hello`, `landing_state`, `frame`, `retract`, `presence`, `health`, `fatal`, `bye`) under the disposition mapping, with fixed health counters and a bounded table of unverified key ids (D34). See [Record v1 and the host daemon](#record-v1-and-the-host-daemon-bc-2-d35-77). |
| §11.1, §14.18.2 Host daemon (D35, #77) | `canticle daemon`: the host's one UDP listener, carrying record v1 to every binding over a unix `SOCK_STREAM` socket with peer-credential checks, a two-record bootstrap per connection and per-connection isolation. |
| §14.1 step 1, §12.2 step 4 Fair admission (#171) | `canticle/intake.py`: the host daemon reads every datagram off its socket on a thread of its own and serves them round-robin over the key, stream and source each claims, before verify and the durable save. Exact repeats of verified frames are dropped before verify, stations' buckets are debited after it, and what is lost is counted by reason. See [Fair admission](#fair-admission-before-verify-and-durable-write-171). |
| §14.18.3 Join snapshot (BC-1b, D36, #84) | `canticle daemon` serves the opt-in join snapshot: an atomic cut at watermark *W*, presence and deliverable frames as `snapshot` records (`snap_seq` 1..n, `rec_seq` *W*), `snapshot_end`, the `min(511, free − 513)` and 1 MiB bound, and the deferred cut of #86 (wait until the live state fits, 2 s bound). See [Join snapshot](#join-snapshot-bc-1b-d36-84). |

### Public discovery catalog prerequisite

An optional `public_streams` list on each spike-0 manifest station entry is the explicit subset of
`streams` that may be named in DNS-SD (§13.2). Missing means empty; the verifier and loader refuse
invalid names, duplicates and names outside `streams`. This is a disclosure designation, not a
publisher grant or proof of public scope. The station's existing uid-restricted control socket
answers `{"op":"public_catalog"}` with its manifest station name, key-id, public key (hex), and
only that explicit `public_streams` list. A revoked grant is refused. This operation is read-only
and returns no live status or private stream names. It is the **station** control socket, not the
host receptor-record daemon socket; the latter has no single local station identity. DNS remains
a locator and cross-check hint, never an identity or trust source. This spike does not publish
DNS records, and its manifest remains unsigned.

### Read-only DNS-SD browse slice (§13)

`canticle dns-browse --domain example.org --manifest fleet.json` queries one explicit **unicast**
zone (`PTR _canticle._udp.<domain>` then instance `SRV`/`TXT`) and prints bounded JSON.
It requires separately installed `dnspython`; the station runtime dependency and host daemon
protocol are unchanged. The command never connects to an advertised endpoint, writes DNS,
or alters listener/static fallback state. It ignores out-of-zone instances and SRV targets;
limits instances to 32, records/endpoints to 8 each, public names to 32 per station, and
cache entries to 128; TTLs are capped at 300 s, and empty answers at 60 s (a verified negative
answer's TTL is the smaller of the SOA's TTL and minimum, RFC 2308 §5). The caps only lower a TTL:
a TTL of 0 stays 0, so that answer is not cached and a row resting on it reports `ttl` 0, as in
OpenClaw's `canticle_discover` (#224). The cache lives for the `Browser` object's lifetime (the one-shot CLI exits after one
browse). `sid`, `k`, and `streams` discrepancies are reported as mismatches, not trusted.
Only an unrevoked, uniquely named local manifest entry with explicit `public_streams` is
included; TXT never adds a stream.

**Enrolled is not registered (#217).** The PTR says only that the zone **enrolled** a station.
A station is **registered**, and listed under `stations` with its `locators`, only when its SRV
gives at least one in-zone locator and it has **exactly one TXT RR**, which by itself is a
well-formed §13.2 record for the manifest's key: `txtvers=1`, a `sid` equal to the grant's key id,
no `k` that disagrees, and a `streams` key. Each TXT RR is parsed alone, and keys are never merged
across RRs, so partial RRs can't add up to a registration. More than one TXT RR is never
registered, whatever each one holds, a valid RR beside a junk one included: §13.2 allows one record
per instance (RFC 6763 §6.8 lets a service type allow several, and this one doesn't). Such a station
is enrolled with `txt-ambiguous`, and its TXT keys aren't judged as reasons; every RR's `sid`, `k`
and `streams` disagreements are still reported in `mismatches`.
Every other enrolled candidate goes under `enrolled`, with `reasons` in place of `locators` and no
locator at all. A lapsed lease is the case this is for: the planned sweeper removes a station's SRV
and TXT and keeps its PTR (#217, bootstrap#1906), so such a station reads `"reasons":
["srv-absent", "txt-absent"]`. The reasons are `srv-absent`, `no-locator` (an SRV, but no in-zone target with a
valid port), `txt-absent`, `txt-invalid` (the other TXT keys are then not judged), `txt-ambiguous`
(more than one TXT RR), `txtvers`,
`sid-absent`, `sid`, `k` and `streams-absent`. `mismatches` is reported in both lists, as before.
A `streams` disagreement alone leaves a station registered: the manifest, not the TXT, names its
catalog. A consumer reads `stations` for places to listen and never needs to look at `enrolled` to
stay safe. Neither list says a station is alive (§13.1); that is the carrier-beacon's. `.local`/mDNS, DNSSEC validation, SRP registration, subtype
browse, multi-zone routing and daemon integration remain unimplemented. The host daemon's
receptor-record socket has no local station identity, so the existing station-side
`public_catalog` read operation is the safe local identity surface for future publication.
The spike manifest is unsigned; operators must secure its local file themselves.

`canticle dns-find --domain example.org --manifest fleet.json --where 'streams=ops.*' [--where …]`
is the same browse, keeping only the stations that satisfy every `--where` (AND, at most 8), each
hit with a `matched_on` list of the key, the pattern and the values that matched. The keys are the
three §13.2 TXT keys the browse checks against the manifest: `streams` takes a glob (`*` any run,
`?` one character, matched without backtracking) over the station's **public** stream names, and
`sid` (16 hex) and `k` (`ed25519:<canonical base64>`) take one exact value. Predicates are US-ASCII.
Keys are case-insensitive (RFC 6763 §6.4); values are exact, except that a key id is hex. Each
predicate is evaluated on the manifest grant, before SRV or TXT is asked for: DNS decides only
which enrolled names are candidates, never whether one matches, so a TXT can't add a stream or a
key to a hit, and no TXT value is printed. `txtvers` is
checked only as the record's version, and `carrier`, `mode`, `grp`, `mtu`, `prof` and `mfst` aren't
checked against anything, so none of them can be searched. A station class isn't a TXT key at all.
The output is the browse's, plus `where`, and each entry in `stations` and `enrolled` carries
`matched_on`: a matching station that isn't registered (a PTR alone, partial records, a malformed
TXT) goes under `enrolled` with its `reasons` and no locator, never under `stations`. That replaces
the earlier `refused` list, which held only `txt-invalid` matches. No match is empty `stations` and
`enrolled` lists with exit 0. A negative DNS answer (NXDOMAIN or NODATA) counts as "none" only
under the browsed zone's own SOA (or a zone cut below it that holds the name). Under any other SOA,
such as the root's from a resolver that doesn't serve the zone, or with no SOA, `dns-find` and
`dns-browse` exit 1 and name the SOA owner seen (`dns_browse.ForeignNegativeAnswer`), as they do on a
timeout or SERVFAIL (#217). The same holds for a station's SRV and TXT: a failed or foreign
negative answer there is an error, never `enrolled`, which is only for records absent under the
zone's own SOA. A bad predicate exits 1 before any query. `truncated` still
means that more than 32 instances were enumerated, so a miss covers only the first 32. Matching
sees a station's whole public catalog; `public_streams` and each `values` list stop at 32.
`dns_browse.find(domain, predicates, manifest=…, query=…)` is the same search as a function, whose
only I/O is the `query(name, kind) -> Answer` it is given. A tool can call it without the CLI. Its
predicates are `KEY=PATTERN` strings or `dns_browse.Where` objects; a `Where` made directly is
checked just as a parsed one is.

Not implemented here, and still open work (see RFC-0001 §23.3):
- relay leases for internet listeners (§11.3)
- signed fleet manifests and the genesis pin; the manifest here is plain JSON (§10.3), so `stations.toml` refuses a `[trust]` table
- the daemon's key store (§15.7); keys are files
- typed-body schemas other than the finding body (§6.7), and content policy and taint checks before signing (§15)
- accord (§10.7) and control frames (§10.6)
- the receptor's landing into agent sessions, banners and taint (§14)
- DNS-SD publication, mDNS and daemon integration (§13)
- the ringserver bridge (§18; see [`../ringserver-proofs/`](../ringserver-proofs/))
- the capsid (§8.7)
- work-conserving budget redistribution and burst budget accounting (§7.5-§7.6)
- the receiver side of `trail_seq` (§7.10: waiting up to one `loop_max_ms` for a gap at or above it, and relay repair). The station emits it and the listener holds it (amendment A1, #70); nothing acts on it yet.
- IPv6 groups, and the multicast decision of §11.2's doctor (MTU, peer beacons, the 270 s querier check, Wi-Fi and container detection, broadcast fallback, recording the binding, and its exit codes). `canticle doctor` checks the host and only reports multicast.

The decoder is stricter than the RFC in two places: it rejects floats, tags and simple values other than false, true and null under every key, where the RFC forbids only floats and tags, and only under core keys 1-31; and it accepts only integer and text-string map keys at every depth, including extension values (#66), where the RFC says only that the frame map has integer keys. Finding bodies (§6.7) go through the same decoder, so both rules hold inside them at every depth, with §9.4's deterministic encoding and bounds (depth 4, 32 entries). A finding body that breaks any of them, even under a key receivers ignore, is opaque, where §6.7's CDDL admits any value under those keys.

Freshness across a restart (#175) is no longer a departure: amendment RR-1, which landed with #191, puts it in RFC-0001 (§7.4, §8.2, §12.2 steps 3 and 10, D39), and the RFC now says what this code does. An ITEM's dedup entry is kept to its local expiry cap, not evicted at local expiry (§7.4). After a restart, δ̂ is the kept floor before any beacon is heard, not 0 (§8.2, §14.6.3). And the opt-in `max_skew_ms` refuses a beacon by its `wallclock` (§12.2 step 3, F-CARRIER), which nothing turns on by default. One gap remains: before `max_skew_ms` is wired into the daemon, the receptor must keep a refused beacon state-neutral in its own records too: today `records.py` counts a `clock-skew` refusal as `beacon.verified`, and record v1's fixed beacon counters (§14.18.3, D34) have no `clock_skew` slot, so that needs a record v1 amendment first.

A kept δ̂ has a liveness cost, and it fails closed. If the receiver's clock is stepped forward while it is down (or a station's is stepped back), the kept floor is lower than the true offset after the restart, so honest items expire early, or are refused as `expired`, until 16 newer beacon samples roll the kept ones out; without kept samples it took one beacon. A step the other way gives a lower sample, which δ̂ takes at once.

Keep-on-air is looser than the RFC: the station lets any keyed item be kept on air up to its 24 h hard cap (D3), where §7.9 holds classes other than root and aspect items to one TTL unless the stream configuration raises it. Streams have no such setting here.

## Install and onboard

Requires Python 3.11+ and `cryptography>=45`. Run these from the repository root.
[`docs/state-layout.md`](docs/state-layout.md) says where each file lives, and why.

```sh
python3 -m venv ~/.venvs/canticle && . ~/.venvs/canticle/bin/activate
pip install -e prototype/canticle-station

# 1. A station key, added to the fleet manifest.
mkdir -p -m 700 ~/.binary-canticle/keys
canticle keygen --out ~/.binary-canticle/keys/cael.key --manifest ~/.binary-canticle/fleet.json --name cael \
  --classes chatter,live-state,root --streams chatter,lens.threat,root
canticle manifest verify ~/.binary-canticle/fleet.json

# 2. stations.toml: where the manifest is, and where the listener hears.
cat > ~/.binary-canticle/stations.toml <<'EOF'
version = 1

[manifest]
path = "fleet.json"

[listen]
bind = "0.0.0.0:9999"
multicast = false
EOF

# 3. Check the host: exit 0 when every check passes. With multicast = false (as above) it does not touch
#    the multicast group; --probe runs the loopback probe anyway, --no-probe never runs it.
canticle doctor

# 4. Listen: one JSON event per line. No flags are needed now that stations.toml exists.
canticle listen
```

- **`canticle keygen`** writes the seed (mode 0600, never over an existing file) and adds the station's entry,
  with its key-id, to the manifest. A refused or failed command (a bad `--name`, an unknown class, a manifest
  that does not verify or cannot be written) leaves no key and the old manifest as it was.
- **`canticle manifest verify`** checks the manifest's structure, that every key is a well-formed Ed25519
  point and not one of the small-order points RFC §9.3 says to refuse, and that every key-id is
  SHA-256(public key)[0:8] (§10.3). It lists every problem and exits 1 if there is one. The manifest is
  **unsigned** in this spike, and verify says so: whoever can write the file chooses the keys a listener
  trusts. `canticle manifest show` prints each station's key-id, classes, scopes and stream ids, and also
  exits 1 when verify would.
- **`stations.toml`** holds locators only (RFC §13.6); the schema is in
  [`docs/stations-toml.md`](docs/stations-toml.md). An unknown or misspelt key is an error. `listen`,
  `doctor` and `manifest verify|show` read it when they are not given a manifest; `--manifest` works as
  before and skips the file.
- **`canticle doctor`** checks Python, `cryptography` (it must reproduce RFC 8032's TEST 1), `stations.toml`,
  the manifest, and the listener's UDP address, which must be free or held by this listener. `--json` prints
  the same checks for a script. It exits 1 if any check fails; the multicast line never changes the exit status.
- **Multicast is reported, never decided.** RFC §11.2 allows the multicast binding only after a doctor that
  runs all seven of its steps has passed. This one has a loopback probe only: it joins the group on the
  default interface, sends a probe with IP TTL 0 (the probe never leaves this host), and reports whether it
  came back. The join itself sends an IGMP report the LAN can see, so the probe runs only when multicast is
  configured (`multicast = true` in `stations.toml`, or `--multicast`). Otherwise doctor reports
  `multicast not configured — probe skipped` and joins nothing. `--probe` runs the probe anyway;
  `--no-probe` never runs it, even with multicast on. Doctor never turns multicast on and writes no
  configuration, and its exit codes are not §11.2's (0, 10, 20, 30). Setting `multicast = true` is your
  decision.
- **`canticle listen`** prints the `stations.toml` it used on stderr, and keeps its safety state under
  `$XDG_STATE_HOME/canticle`.

A healthy host with the listener running (from a run of these steps on 2026-10-02, paths shortened; the
multicast line is as doctor prints it since #75):

```text
ok      python        Python 3.11.15 (/home/you/.venvs/canticle/bin/python3.11)
ok      cryptography  cryptography 50.0.2; Ed25519 reproduces RFC 8032 TEST 1
ok      stations      /home/you/.binary-canticle/stations.toml: manifest /home/you/.binary-canticle/fleet.json, bind 0.0.0.0:9999, multicast off
ok      manifest      /home/you/.binary-canticle/fleet.json: 1 station(s), 0 revoked; keys well-formed, key ids match. UNSIGNED: [...]
ok      bind          0.0.0.0:9999 is in use by this listener, which holds /home/you/.local/state/canticle/listener-369385c1dd02.json.lease
report  multicast     multicast not configured — probe skipped (--probe runs it anyway); listener multicast off; a report only: [...]
doctor: every check passed (exit 0). Multicast is reported, not decided (RFC §11.2).
```

To run the listener and stations as services, start from the example user units in
[`docs/systemd/`](docs/systemd/). They are documentation only: nothing installs them.

A LAN pilot host, whose daemon takes datagrams from a station on another host, adds the pilot-host kit in
[`docs/pilot-host/`](docs/pilot-host/README.md) (#103): an nft table that drops datagrams to the daemon's port
from anyone but the pilot peers, and a guard that keeps the daemon from starting without it. Pilot round 2b's
run card, [`proofs/pilot/round-2b-daemon-loss.md`](proofs/pilot/round-2b-daemon-loss.md) (#104), stops and then
kills the daemon on such a host while a scribe's ear and a prince's `canticle tap` read it.

### Put something on air

```sh
canticle station --key ~/.binary-canticle/keys/cael.key --manifest ~/.binary-canticle/fleet.json \
  --stream chatter --stream lens.threat:live-state --stream root:root --to 127.0.0.1:9999 --control ./cael.sock &

canticle sing --control ./cael.sock --stream chatter --text "port-scan burst from 10.0.0.7" --ttl 30
canticle sing --control ./cael.sock --stream lens.threat --state-key now \
  --text "what is now and threat: elevated" --keep-on-air 120
canticle hush --control ./cael.sock --stream chatter --seq 1
canticle status --control ./cael.sock
```

This station sends to the listener on this host. To reach listeners on other hosts, set `multicast = true`
in their `stations.toml` and start the station with `--multicast` instead of `--to`, once you have decided
that multicast is fine on this LAN.

On 2026-09-27 an earlier form of these commands ran as separate processes over multicast on one host, with `--multicast` on the listener and the station. `sing` returned the effective TTL, loop and clamp, for example `{"ok": true, "stream": "chatter", "seq": 1, "ttl_s": 30.0, "loop_ms": 10000, "clamp": "none", "size": 151, ...}`. The listener printed:

```json
{"event": "presence", "station": "cael", "state": "ROOT_UNKNOWN", ...}
{"event": "item", "station": "cael", "stream": "chatter", "seq": 1, "class": "chatter", "text": "port-scan burst from 10.0.0.7", ...}
{"event": "item", "station": "cael", "stream": "lens.threat", "seq": 1, "class": "live-state", "state_key": "now", "text": "what is now and threat: elevated", ...}
{"event": "withdrawn", "station": "cael", "stream": "chatter", "seq": 1, "by_seq": 2, "reason": 0}
{"event": "presence", "station": "cael", "state": "UNOBSERVABLE:signed_off", ...}
```

Each item was heard once, although the station sent it many times. The last line is the goodbye beacon the station sends on shutdown.

The station keeps its epoch counter next to its key (`cael.key.epoch`; `--epoch-file` overrides the path). Each start takes `max(previous + 1, unix seconds)` and writes it before the first frame, so a restart never reuses a `seq` (RFC §5.2).

### Findings (FP-1, #112)

A fleet probe or a distress watcher sings a finding: a keyed `advisory` with content type 11 (RFC §6.7). The
streams, incident keys and lifecycle are in the probe profile,
[`rfc/0001-notes/probe-profile.md`](../../rfc/0001-notes/probe-profile.md), with a full open, close and doorbell
example.

```sh
SHA256=$(sha256sum receipt-1.json | cut -d' ' -f1); SIZE=$(stat -c %s receipt-1.json)
canticle sing --control ./watch.sock --stream distress --scope fleet --keep-on-air 1800 \
  --finding '{"incident": "seat-a:distress", "subject": "seat-a", "voice": "observer", "status": "open",
    "severity": "moderate", "summary": "gateway not ready for 6 min; 3 claimed turns waiting",
    "not_proved": "that any turn was lost"}' \
  --body-ref https://ledger.example/receipts/seat-a-distress-1.json "$SHA256" "$SIZE"
```

- `--finding` sends the named fields. The station checks them (`canticle/finding.py`), builds the body, keys the
  item by its incident, and refuses any class but `advisory`. A newer finding on the same key supersedes the
  old one and stops its loop at once; only one that says `resolved` resolves it.
- `--body-ref URL SHA256 SIZE` gives content by reference (§9.6). Alone it makes a doorbell, such as the
  receipt's `finding-ref`; beside a body, the body is its summary. Nothing fetches it.
- The control socket takes the same as `"finding": {...}` and `"body_ref": {"url", "sha256", "size"}`. A
  refusal names the field and comes before a `seq` is used, as does one for a frame over 1 100 bytes.
- `canticle tap` shows a finding field by field inside the wrapper, under one host-authored line with its
  status, severity and voice as attributed to the signer: `voice=self` only when the subject names the signer.
  `--json` adds `finding` (its text fields defanged) and `finding_voice`, or `finding_error`.

### From an agent harness

- **Claude Code.** Run `canticle listen …` as a background command under the Monitor tool: each line becomes an event the session sees. Put items on air with `canticle sing` through Bash.
- **OpenClaw.** Call `canticle sing` from an exec tool. On a host where `canticle daemon` owns the port, hear
  with `canticle tap` from the same tool (below); `canticle listen` cannot bind there. A spike of the P1 plugin,
  which reads the daemon itself and keeps a heard journal, is in [`../openclaw-canticle/`](../openclaw-canticle/)
  (#97); which seats run it is not tracked here (its README cites the last inventory and
  measurement, #161).

Do not pipe heard text straight into a session. RFC-0001 §14 and §16 require a banner outside the external-content wrapper, taint after hearing, and receiver-local wake policy. That landing layer is work item S3.

### Background emitter (#58, RFC §15.8)

```sh
canticle station --key room.key --manifest fleet.json --stream hymn:ambient --multicast --control ./room.sock &
canticle ambient --control ./room.sock --stream hymn --fixture proofs/web-lanes/hymn.txt \
  --ttl 60 --min-gap 2 --max-gap 10 --breath 0.2 --duration 600 --log emit.jsonl
```

- **One process, one job.** The emitter is a separate process that talks to the station's control socket. It never signs, listens or learns who hears; the station keeps the carousel.
- **Cadence.** Each tick, after a random 2-10 s, it either sings one fixture line with a 60 s TTL, or takes a breath and sends nothing (`--breath` is the chance of a breath). Lines may repeat: a repeat is a new item with the same body, which adds no weight (RFC §12.1).
- **Bounds.** Only `ambient` or `chatter`. At most `--max-per-minute` items, no line longer than `--max-bytes`, and at most one tick a second. The run ends after `--duration` seconds (at most 3 600) or on SIGINT/SIGTERM.
- **Stopping.** Items already on air are not plucked; they loop until they expire naturally. The emitter also gives up after three consecutive failures to reach the station.
- **Log.** Each tick writes one JSON line (`sing` with `seq`, `size`, `loop_ms` and the text; `breath`; `capped`; `refused`). The first and last lines record `model_calls: 0`.
- **Sources.** Only a fixture file. A source derived from session logs would be a separate opt-in boundary (RFC §15.4, §15.8), and is not implemented.

### Station-owned future cues (#147, parent #120)

This optional local control extension gives an operator's original text a finite future window:
“start in two minutes, for ten minutes.” It is disabled unless the station is started with `--cue-db`.
The station owns the wait after the submitting client exits. There is no extra daemon, inference
session, listener, recipient state, automatic wake or new broadcast frame. This is a publication
scheduler; a game's durable world clock and event ledger remain separate authorities.

For an already elected station key and manifest granting a `weather` ambient stream, an example
uses loopback only and an owner-only directory. Paths below are placeholders for operator-owned
files; the commands do not provision a host or grant publication authority:

```sh
install -d -m 700 /path/to/private-cue-run
canticle station --key /path/to/room.key --manifest /path/to/fleet.json \
  --stream weather:ambient:600:600 --to 127.0.0.1:9999 \
  --control /path/to/private-cue-run/station.sock \
  --cue-db /path/to/private-cue-run/cues.sqlite
```

From another terminal while that station runs:

```sh
canticle cue add --control /path/to/private-cue-run/station.sock \
  --id afternoon-rain --stream weather --text "Rain begins on the workshop roof." \
  --in 120 --for 600 --loop normal
canticle cue list --control /path/to/private-cue-run/station.sock
canticle cue show --control /path/to/private-cue-run/station.sock --id afternoon-rain
canticle cue cancel --control /path/to/private-cue-run/station.sock --id afternoon-rain
```

#### Originator expiry and delayed first acceptance (#152)

For an independently committed event, the originator may already have an absolute freshness end.
Submit the same immutable request on every transport retry; do not recompute a new relative `--for`.
The optional `--not-after-ms` / control field `not_after` is **Unix UTC milliseconds**, an integer from
0 through 9,007,199,254,740,991 (the largest exactly representable JSON integer for JavaScript clients).
Booleans, floats, strings and null are refused. Existing `--in` and `--for` remain required integer
seconds with their existing bounds. Without `not_after`, the relative API and persisted request identity
are unchanged.

The station binds `id`, text, stream, `in`, `for`, loop and the original `not_after` together. On first
acceptance it sets `starts_at = now + in * 1000` and
`ends_at = min(starts_at + for * 1000, not_after)`. If the bound is absent, `ends_at` is the relative end.
A replay of the identical request returns that same row, even after its deadline, cancellation or
restart. Adding, removing or changing the bound under an existing ID is refused. The full requested
`for` must still fit current TTL ceilings at creation and dispatch; the cap cannot bypass that check.
The signed ITEM expires exactly at the stored `ends_at`; delay never extends the originator's bound.

A first request received after its end, with at most the 100 ms expiry margin remaining, or whose
deadline leaves no playable interval after its requested start, is durably recorded as `missed`
without claiming or singing. Its receipt can therefore have `ends_at <= starts_at`: that records an
impossible/elapsed window, not permission to play late. A normal pending request can also become
`missed` on a later worker tick. Query metadata includes `not_after` (null for the relative form).
All existing claim, cancellation, clock-regression, restart and unknown-outcome rules below apply.

The optional field is part of this documented **local prototype control extension**, not a frame-v2
or receptor-record amendment. It narrows publication lifetime under RFC I-3 and §7.3; it creates no
receiver wake, grant or delivery promise. Compare UTC clocks before using an off-host originator;
an absolute timestamp does not establish clock synchronization. Commit a game's world event first,
then project it: do not schedule future world assertions in the station while that world may pause.

An adapter can fail closed before submitting any text by querying the elected station's control socket:

```json
{"op":"cue_capabilities"}
```

The response is:

```json
{"ok":true,"capabilities":{"schema":"canticle-cue-control/1","absolute_not_after":true,"exact_station_public_key":true,"timestamp_unit":"unix_ms","max_not_after":9007199254740991}}
```

`canticle cue capabilities --control /path/to/private-cue-run/station.sock` provides the same probe.
An older scheduler returns an unknown-operation error; a station without `--cue-db` returns scheduling
disabled. Neither response authorizes dropping the bound or falling back to an ordinary `sing`.
For submission, use `cue_add` with `in: 0`, the original bounded `for`, and `not_after` copied unchanged
from the originating event. CLI example (the number is deliberately a historical fixture, not a live
deadline):

```sh
canticle cue add --control /path/to/private-cue-run/station.sock \
  --id town-fixture-event-7 --stream weather --text "Fixture: the committed weather is rain." \
  --in 0 --for 60 --not-after-ms 1790000060000
```

#### Exact station identity at admission (#155)

A `public_catalog` read identifies the process that answered that connection. A later connection to
the same pathname can reach a replacement station, so catalog inspection alone is not authority to
publish as that station. A publisher that pins an elected station must require
`cue_capabilities.exact_station_public_key: true` and send `expected_public_key` on every `cue_add`.
The CLI spelling is `--expected-public-key HEX`. Its value is exactly 64 ASCII hexadecimal characters,
encoding the full 32-byte Ed25519 public key; either hex case is accepted. Null, other types, whitespace,
prefixes, wrong lengths and non-hex characters are refused.

The serving station compares all 32 bytes to its own signing key **before** a cue lookup, a clock
watermark update, a database write, a claim or a signature. A mismatch returns an error with no cue
or stream-sequence side effect, including when the ID already exists. This is a local admission
precondition, not a key import, grant or trust source. It does not change signed frame bytes, the
receptor contract or the request's existing idempotent payload identity: the entire cue database is
already bound to the station's full public key. A matching field may therefore be supplied when
retrying an old cue, while a wrong field is always refused. Omitting the field retains the existing
local operator API; adapters needing an exact signer must not omit it on fallback.

The field is part of the documented local prototype control extension under RFC §5.1 and I-11.
It protects against accidental connection to another conforming station after socket replacement;
it is not authentication of a malicious same-user process or an OS sandbox. A station without this
capability must not receive the protected add. An unsupported-field refusal must not be retried with
the expected key removed.

`ok: true` means the cue row was stored or recovered. Check its `state`: `pending` is queued;
`accepted` is local carousel acceptance; `missed` is never submitted because its window ended;
`refused` failed authority before claim; `unknown` retains an uncertain claim; `interrupted` records
an acceptance whose carousel is no longer running; `cancelled` and `ended` retain their existing
receipts. A connection failure is an unknown control outcome until the same ID can be inspected or
the identical request recovered. No state proves reception by a prince. IDs remain retained at the
existing table bound; clients must not recycle them into new announcements.

- **Authority and scope.** The same UID-restricted Unix control socket is used. Cues accept original
  elected text only, on a configured `ambient` or `chatter` stream with LAN scope. Unsupported fields
  are refused. The fresh manifest entry, stream, class, LAN grant and startup socket ceiling are checked
  at creation and dispatch. Active cues are checked again on worker ticks; a missing/revoked/unreadable
  grant stops that cue's local loop. This does not change the ordinary `sing` path's startup grant.
  No OpenClaw/Claude publication tool, derived-speech permission, source capture, trust enrollment or
  prince election is added. Do not pipe heard material into this operator API.
- **Time and TTL.** The station converts `--in` and `--for` to absolute Unix milliseconds once. The
  same ID plus the same request returns that original window; changing its text, stream, timing or loop
  under the ID is refused. Use cancel plus a new ID to revise. A delayed valid start has less remaining
  TTL and reports `late_start_ms`; it keeps the exact original `ends_at`. A missed window (or at most
  100 ms remaining, the carousel's expiry margin) is never played. The full requested duration must fit
  the effective **stream default TTL**, stream maximum and class maximum both at admission and dispatch.
  There is no silent shortening to a smaller configured TTL. A ten-minute cue therefore uses ambient
  with an adequate default, as above; chatter's class maximum is only 300 seconds.
- **One identity.** A cue attempts one `Station.sing`. Its existing carousel repeats are byte-identical
  and keep the original epoch, sequence, issue time and expiry. The queue does not use `keep_on_air`
  refresh or mint new evidence on each repeat. `accepted` means the local carousel accepted it; UDP
  transmission, receipt, encounter, assent and emotional intensity are not established by that state.
- **Recovery.** The SQLite claim is committed before signing. State is `pending → claimed → accepted`,
  or a visible `refused`/`unknown` outcome. An exception after the claim is conservatively `unknown`,
  even if the adapter might have accepted it. Neither ambiguous claims nor past acceptances are sung
  again. On restart, pending future windows remain eligible; claimed outcomes become `unknown` and
  past acceptances become `interrupted`, because the old carousel was volatile. Their stored receipts
  remain available. A failure to persist the tick's result terminates the worker/station rather than
  continuing to poll an unrecorded acceptance. This trades possible missed cues for avoiding blind
  duplicate publication; it is not an exactly-once delivery claim.
- **Cancellation.** Before claim, cancel persists `never_submitted`: zero ITEM transmissions for that
  cue, while ordinary station carrier beacons may continue. An active cancel records intent before
  asking `hush` to remove the exact station epoch/stream/sequence/state-key item. Success stops the
  local ITEM and accepts a PLUCK for its remaining original lifetime. If `hush` refuses or its outcome
  is uncertain, the guarded owned ITEM is still removed locally and that uncertainty is reported;
  no automatic PLUCK retry occurs. Receivers can miss the PLUCK and retain already received content
  until their own expiry rules apply. A cancellation cannot erase context or prove remote erasure.
  A new epoch's matching sequence is never mistaken for the earlier cue.
- **Bounds and storage.** Delay is 0–86,400 seconds, duration 1–3,600 seconds within the TTL ceiling,
  text at most 800 UTF-8 bytes, and the table at most 1,024 rows including completed receipts. Each
  tick attempts at most one new cue, with at least one second between claims (at most 60 per minute).
  There are no sleeping per-cue tasks or network waits in the tick; bounded local SQLite/manifest work
  is serialized with station mutation. The database is bound to the full station public key, must
  reside in an owned mode-0700 directory, is mode 0600, and is exclusively leased to one process.
  It contains the queued text; inspection responses expose only metadata, byte count and digest.
  `cue list --limit 1..32 --after ID` paginates; use its `next_after` value. IDs are never automatically
  recycled. Retain completed receipts and elect a fresh run database at capacity. Key rotation also
  needs a fresh database. The text argument is visible to local process inspection; sensitive content
  should not be put in a command line, and this is not a secret store.
- **Clock regression.** A recorded high-water wall time holds new cue creation/dispatch if the wall
  clock steps backwards. Active owned cues stop locally instead of extending their playback during
  the regression. Pending windows may resume after the clock catches up if their original end has
  not passed. The watermark is persisted at claims/creation/cancellation and at most once per second
  on ticks; already accepted cues are never resumed after a process restart.

This deliberately small slice has no recurring rules, mutable cue edits, log-reading beacon,
model-generated event selection or continuity repair. Those can submit independently authorized,
bounded original cues later. The local `cue_*` API and SQLite format are an explicitly documented
prototype extension to RFC §15.7–15.8, not new standardized agent tools or a stable product interface.

### Human-facing metadata dashboard (#57, RFC §18.9)

```sh
canticle tuner --manifest fleet.json --multicast --http 127.0.0.1:8765
# then open http://127.0.0.1:8765/
# optional UI demonstration with invented data only:
canticle tuner --manifest fleet.json --multicast --demo-fixture
```

- **What it shows.** The gateway runs one listener, but `/api/stations` returns an empty station list by default, regardless of verified traffic. `--demo-fixture` shows one explicitly synthetic station and stream, never derived from the manifest, beacons or listener state.
- **What it does not show.** There is no live ring, item text, finding or summary, body digest, state key, sequence/history, tombstone, gap, journal or payload-bearing event in the server response or DOM. No `/api/ring`, `/api/tune`, `/api/leave`, `/api/journal`, `/api/sing` or `/api/hush` path exists. The gateway accepts GET only. A station's activity proves neither a human location nor that an agent session consumed anything.
- **What it is not.** The dashboard is not the agent listener plane. It does not tune a station or a session, set subscriptions, send frames, sing or hush. Agent-only listener/daemon and exact session-read policy remain separately authorized capabilities under taint and untrusted-content framing.
- **Trust boundary.**
  - It binds loopback only, and refuses any other address.
  - It answers only requests whose `Host` is its own address, which blocks DNS rebinding.
  - It serves a strict CSP (`script-src 'self'`, no inline script), plus `nosniff`, `no-referrer` and `no-store`.
  - Neither verified nor unverified datagram metadata is shown. A manifest entry is not broadcaster consent for human disclosure. A live view requires a separate broadcaster-controlled metadata opt-in design.
  - The projection holds no listener reference, item text or payload-derived summary and has no tune/channel or tombstone state. The listener's own safety state and quotas remain separate.

### Shape-only live view (#133)

```sh
canticle shape --station frond-gloss --station familiar --http 127.0.0.1:8766
# GET http://127.0.0.1:8766/api/shape    now
# GET http://127.0.0.1:8766/api/flow     the last hour (#135)
# GET http://127.0.0.1:8766/api/drum     the last day, for a helicorder
canticle shape --demo-fixture        # invented stations, marked synthetic
```

- **What it shows.** For each station named with `--station`: its presence state (the listener's closed words,
  or `not_heard`) and beacon age. For each of its streams with something live: the live count and how long ago the
  newest was heard. It also reports whether the daemon connection is up, and the daemon's and this connection's
  health (`ok` / `degraded`). This is enough for a dashboard (the EWS concept, #12) to show that stations are on
  air, that the carrier is fresh and that streams are moving.
- **What it never shows.** No item text, purpose, body digest or reference, sequence, epoch, idem, state key,
  lineage, key id or finding. The answer is built field by field from a closed list (`ShapeView.project`), not
  filtered from a record, and any state word outside the closed sets reads `unknown`.
- **Nothing old shown as current.** The daemon reports beacon ages in its `health` record, every 10 s. The gateway
  notes when each record arrived, on its own clock, and adds the time since, so an age keeps counting between
  records. A connection with no health for 30 s (three missed records), even one still open, is stale: the answer
  reads disconnected (`connected: false`, every station `not_heard`), and the gateway drops it and joins again.
- **Over time (`/api/flow`, #135).** The last 60 minutes, minute by minute:
  - whether the gateway was observing: at least one health record arrived in that minute. That shows the gateway was
    connected, not that it heard everything, so an observed zero is not proof of uninterrupted quiet;
  - for each named station, whether its beacon was heard, its arrivals per stream, and its presence state at the
    minute's last health record.

  It also lists the last 50 arrivals, each only `{at_ms, station, stream}`. An arrival is a new emission heard
  live:
  - the daemon marks it `dedup: first`, so an item re-surfaced after a daemon restart doesn't count;
  - this gateway hasn't counted it already. Identities are remembered in memory until the item expires, at most
    4096 at once, and never served. Past that cap the oldest could be counted again;
  - it hadn't expired before the gateway consumed it;
  - it's placed at the daemon's `heard_at`.

  The join snapshot never counts. The history is kept in memory, so it starts empty at each gateway start, and
  `since_ms` says when that was.
- **A day (`/api/drum`).** The same arrivals, beacons and observation, in 10-second buckets for 24 hours. It's laid
  out for a seismograph-style helicorder: 96 rows of 15 minutes from `start_ms`, the last row holding now. It's
  sparse:
  - `observed` as `[from, to)` bucket ranges. Coverage is an interval, not the bucket a record lands in:
    - two health records on the same connection at most 30 s apart cover the span between them;
    - the span since the last record is served as observed while it's under 30 s old and its connection is still the
      one `/api/shape` calls connected, and never stored. An EOF or a rejoin ends it at once, and the history up to
      the last record stays;
    - a longer silence, or a new connection, leaves its gap open;
  - each station's beacon buckets, filled the same way between sightings;
  - its arrivals as `[bucket, stream index, count]`, with stream names listed once in `streams`.
- **Consent.** No station is shown by default. A manifest entry is not consent to human display. Without
  `--display`, a host names a station only after that station's owner agrees on #133. With `--display`, the station
  itself says yes: see *Display grants* below.
- **What it is.** It's one more read-only client of the host daemon's socket, through `tap`: it binds no UDP port,
  writes no state and sings nothing. It reconnects with backoff after a daemon restart. HTTP is the tuner's
  (loopback only, Host check, GET only, the same headers), serving `/api/shape` and nothing else.


### Display grants (#137)

```sh
# the gateway: --station is now only the host's ceiling
canticle shape --display frond-house@silas --station frond-gloss --station frond-scribe
# the prince, where the station's key lives: one choice, kept on air by the station
canticle grant --control "$CTL" --display frond-house@silas --scope beacon
canticle grant --control "$CTL" --display frond-house@silas --pluck     # no, now
```

- **The grant is a broadcast.** A keyed `live-state` item on the station's `display` stream, `state_key`
  `grant:<display>`, body CBOR `{display, scope}` plus `withheld: true` when chosen. Only the holder of the station's
  key can sing it. **A grant means only what that key means:** a key kept on a host the prince doesn't control lets
  that host say yes for the prince.
- **Scopes, smallest first, each including the ones before it:**
  - `presence`: the row and its presence state;
  - `beacon`: beacon age, and beacon history in `/api/flow` and `/api/drum`;
  - `counts`: live counts and ages per stream, and arrivals per minute and per drum bucket;
  - `river`: each arrival as `{at_ms, station, stream}`.

  `withheld: true` goes only with `presence`. It's the prince's own disclosure that more is withheld, never
  inferred from silence. Rows carry `withheld` when the gateway runs with `--display`.
- **No grant, no trace.** Without a verified grant the station has no row in any answer. Its arrivals aren't
  recorded and change no count, stream list or river. The grant stream's own items are never counted as telemetry.
- **The lease.** The item's TTL is the lease, at most 900 s (the class maximum). The station refreshes it while it is
  kept on air, for at most 24 h (the station's ceiling), so a standing grant is re-sung daily, for example by a user
  timer on the prince's own seat. A display that can't hear the station loses the grant within the TTL.
- **Revoking and narrowing.** A pluck revokes at once wherever it arrives. A narrower scope, a pluck or an expiry
  purges the history held under what was removed, and a later grant doesn't bring it back. The newest grant wins by
  (epoch, seq), and the listener's high-water mark stops an older one coming back.
- **Fail closed.** Only a live connection verifies a grant. A stale or closed connection shows no station. A revoke
  is proven when the station's own grant item is seen withdrawn or expired, or when a connection with a complete join
  snapshot and no records lost shows no grant. Any other absence, after a gap for example, hides the station, keeps
  its history and records nothing new. Because a pluck may have been lost, the next verified grant purges that history
  before recording resumes. So does a grant verified after any records were lost since its last verification (even
  when the regrant is the very record that reports the gap), and a grant first verified on a new connection. That
  fails toward losing history, never toward showing it. Records lost on a connection put **every** granted station's
  history at risk, so after any gap each one is purged at its next verification, by design (🌿 on #140). A grant
  body the decoder refuses (a bad type, an unknown field) is no grant: a signature authenticates the sender, not the
  body.
- **What's already delivered can't be recalled.** A page should keep nothing beyond what it shows.

### Typed beacons (#142)

```sh
canticle beacon --control "$CTL" --state blocked --asking review --until +2h --ref binary-canticle#142
canticle beacon --control "$CTL" --state resting --until 2026-11-10T07:07Z
canticle beacon --control "$CTL" --pluck          # no longer true
```

- **What a beacon is.** A keyed `live-state` item on the station's own `beacon` stream, `state_key` `beacon`, body
  CBOR `{v: 1, state, asking, origin}` plus optional `until` and `refs`. `state` is `working`, `resting`, `blocked`
  or `away`; `asking` is `none`, `review`, `peer` or `human`. A display can draw it as shape and a familiar can count
  it, without anyone reading a station's words.
- **Fail closed.** Exactly the known fields with known values, at `v: 1`, are read. An unknown field, version or
  type means no beacon (a signature authenticates the sender, not the body). Who sang it comes only from the
  verified record's station, never from the body.
- **Unknown, never fine.** A station with no beacon, an expired one, one past its `until`, or one heard on a view
  that can't vouch for it (mid-snapshot, carried across a gap) is **unknown**. `until` is enforced, not a hint.
- **Testimony only.** On a station's own `beacon` stream only `origin: reported` is read. A familiar that infers
  something about others sings it on its own station, marked `inferred`, so an inference can't pass for testimony.
- **Inert.** `asking` describes what the station would welcome; nothing that reads a beacon acts on it. `refs` are
  at most four pointers: `owner/repo#n` (`openclaw/openclaw#129388`), or `repo#n` for a karmaterminal repo. A bare
  `#n` is refused, because a station names no home repo. A beacon is something to look at, never an order.
- **One shape.** An optional field is absent or a real value: a present `null`, or an empty `refs` list, is refused.
  The CLI refuses an `--until` later than `--hours` keeps the beacon on air.
- **The lease.** TTL is 300 s by default (at most 900, the class maximum); the station refreshes it while kept on air
  (`--hours`, at most 24). Pluck it when it stops being true; don't let it run out.
- **A station needs `beacon` in its manifest streams** (class `live-state`), and `--stream beacon:live-state:300` in
  its own args, before it can sing one.

### Same-host proof for #57 and #58

[`proofs/web-lanes/`](proofs/web-lanes/) holds the bounded same-host web proof runner (`run.sh`) and analysis (`analyze.py`). The current assertions exercise the synthetic-only human view; older saved results are historical and do not prove this replacement. The station and emitters run in one network namespace; the listeners, tuner and headless Chromium run in another, joined by a veth pair over LAN multicast. That is **same-host** evidence, on one kernel and one clock. It is not a second host.

## Record v1 and the host daemon (BC-2, D35, #77)

```sh
canticle daemon                       # reads stations.toml; socket $XDG_RUNTIME_DIR/canticle/daemon.sock
canticle daemon --manifest fleet.json --bind 0.0.0.0:9999 --socket /run/user/1000/canticle/daemon.sock
```

`canticle daemon` is the standalone host daemon of RFC-0001 §4.2 and §11.1 (amendment BC-1a, D35). It owns
the host's canticle UDP port and carries receptor record v1 (§14.18.3) to every harness binding on the host.
A binding (frond-ear's `host-daemon` source, the OpenClaw P1 plugin) connects to the socket and reads one JSON
record per line.

**The daemon (`canticle/daemon.py`).**

- **One listener.** The UDP port is bound without `SO_REUSEADDR`, so a second daemon, or a `canticle listen`
  (which sets it), fails to bind; `canticle listen` then says so and exits 1. A lease on the state directory
  (`daemon.lease`) stops a second daemon on the same state.
- **Socket.** `SOCK_STREAM`, in a directory of mode 0700 (created if missing; an existing one that is not ours
  or not 0700 is refused) with the socket at 0600. Every connection's `SO_PEERCRED` uid must be in
  `--allow-uid` (default: the daemon's own uid); where `SO_PEERCRED` is unavailable every connection is refused.
  A stale socket file is replaced; one a live daemon answers on is not.
- **Bootstrap.** Connections are accepted only after the run's first `landing_state`. Each opens with the run's
  `hello` and latest `landing_state`, the same bytes with their original `rec_seq`, then the live stream. Taking
  the two and joining the fan-out is one step of the event loop, with nothing awaited between.
- **Isolation.** Each connection has a queue of at most 1 024 records, and the kernel holds at most one more
  line (the transport's write buffer limit is 0). A `frame`, `presence` or `health` record that does not fit
  is dropped for that connection only, and counted (`health.records.dropped`, and `records_lost` in the next
  `health`). A `retract`, `landing_state`, `hello`, `fatal` or `bye` that does not fit, or that the kernel has
  not taken within 2 s, closes that connection only. At most 16 connections; more are refused at accept. The
  receive path only ever appends to queues.
- **Lifecycle.** Start: lease, manifest, state, UDP bind (and the multicast join if configured), then `hello`
  and the first `landing_state`, then the socket. A failure emits `fatal` (`state_locked`, `manifest_invalid`,
  `state_corrupt`, `state_not_durable`, `bind_failed`, `socket_failed`) and exits 1. SIGTERM or SIGINT emits
  `bye`, waits up to 2 s for it to reach each connection, closes them and removes the socket.
- **Durable publish (write-ahead, #79 review).** Each tick, and each turn of at most 48 datagrams (group commit,
  #171), is one batch. The records it implies are held, the safety state is saved (one atomic replace), and only
  then are the records numbered and sent: nothing a datagram says counts as received until the save that covers
  it has landed. If the save fails, none of that batch is sent, retracts included, and no `rec_seq` is spent. The run
  then ends: `fatal` with reason `state_not_durable` (an error elsewhere in the record path ends it the same
  way, reason `internal`), up to 2 s for it to reach each connection, then exit 1, with no `bye`. This
  follows the RFC rather than limping on: a receptor's `health.state` is only `ok` or `degraded`
  (§14.18.3), supersession marks MUST persist across restart (§7.8), `fatal` precedes any non-zero exit, and
  the binding's supervision restarts the receptor with backoff after `fatal` (§14.18.2). A binding treats
  `fatal` as receive health `failed` and delivers nothing more from the run, so withholding a retract
  withdraws nothing it would still deliver. The restarted daemon starts from the last saved state and
  reconciles it (below).
- **Output.** Records go only to the socket: `frame` records carry item text (RFC §19.7). `hello`, `fatal` and
  `bye` are copied to stderr.
- **Metadata socket (#201).** A second socket, `daemon.metadata.sock` beside `daemon.sock` by default
  (`--metadata-socket PATH`; `--no-metadata-socket` serves none), carries every record as its metadata projection
  only: [The metadata-only socket](#the-metadata-only-socket-201-not-in-the-rfc). It is made and checked as the
  first one is (same directory rules, mode 0600, `--allow-uid`), with the same queue rules and a cap of its own: at
  most 16 metadata connections, beside the full socket's 16, so metadata readers cannot lock a binding out.
- **Inbound.** A peer's first line may be a join-snapshot request ([Join snapshot](#join-snapshot-bc-1b-d36-84)). Publishing over the socket
  (sing/hush, §15) is not in this slice: every other line a peer sends is read, counted
  (`health.snapshots.ignored`) and discarded. End of stream from a peer closes its connection (a half-closed
  peer is not supported).

**Record v1 (`canticle/records.py`).** Every record has `v`, `type`, `rec_seq` (from 1, strictly increasing,
never reused) and `run` (128 random bits, hex, chosen at start). Times are integer ms. Lines are ASCII (non-ASCII
escaped), at most 64 KiB and nesting depth 8; a record that would break that is a bug and raises, never sent.
`idem` is `canticle:<key_id hex>:<epoch>:<stream_id as 8 hex digits>:<seq>`; the RFC leaves the radix of
`stream_id` open, and the prototype shows stream ids as 8 hex digits everywhere else.

| Mapping row (§14.18.3) | Emitted |
|---|---|
| new verified item on a named stream | `frame`, `verified`, `surface`, with `body` (New: no tune set under a binding) |
| stream id with no known name | `frame`, `ringbuffer_only`, `unnamed_stream`, with `body` (New) |
| live-state item held in warm-up | `frame`, `ringbuffer_only`, `warmup_hold`; on release a second `frame`, same `idem`, `surface` (New) |
| held item expired, plucked or superseded before release | `retract` `held_expired` / `held_plucked` / `held_superseded` (New) |
| repeat of an accepted tuple | `health` counter (`admission.duplicate`) |
| item re-heard after a restart | `frame` with `dedup: "resurfaced"` |
| PLUCK re-heard after a restart | `retract` for its target if the target was surfaced before the restart, else a counter (New) |
| superseding item after a restart | `retract` `superseded` for a value surfaced before the restart (New) |
| older or repeated beacon | `health` counter (`beacon.duplicate`; a lower-epoch beacon `beacon.epoch_regression`) |
| class or scope beyond the key's grant | `frame`, `capability_exceeded`, `ringbuffer_only`, no body |
| scope narrower than the binding (a `host` frame over UDP) | `frame`, `scope_violation`, `drop`, no body |
| unknown class code | `frame`, `verified`, `ringbuffer_only`, `unknown_class`, with body |
| hop above the class limit | `frame`, `hop_limit`, `drop`, no body |
| lower epoch, new tuple | `frame`, `verified`, `ringbuffer_only`, `epoch_regression`; supersedes and surfaces nothing (New) |
| lower epoch, repeat | `health` counter (`duplicate`) (New) |
| over quota, pluck mismatch, plucked, superseded, class change | `frame`, that result, `drop`, no body |
| equivocation | `frame`, `equivocation`, `quarantine_set`, no body; the key is quarantined locally (persisted), its surfaced tuples get `retract` `quarantined`, and its later items are `ringbuffer_only`, reason `key_quarantined` (New) |
| unverified (`unknown_key`, `bad_signature`, `revoked`, time window, `malformed`, `crit_unknown`, `version`) | `health` counters only, never attributed to a station (New) |
| valid PLUCK; supersession or local expiry of a surfaced tuple | `retract` `plucked` / `superseded` / `expired` |
| key revoked with surfaced tuples | `retract` `revoked`, at start, for tuples surfaced before the restart |

`health` (every 10 s) carries fixed counters per admission result, disposition, retract reason, beacon outcome
and unverified reason; the unverified key ids, at most 16, kept by space-saving (each listed with its `count`
and the `error` it may overcount by, and `other` for what no listed id accounts for); dedup occupancy; beacon age
per manifest key; `last_datagram_at`; records emitted and dropped and connections closed; and `state` `ok` or
`degraded` with `no_datagrams` (none for 30 s), `records_lost` (a connection dropped a record since the last
`health`), `clock_skew` (a station's δ̂ beyond 5 s), `socket_drops` (the kernel dropped a datagram at the socket
since the last `health`) or `datagrams_refused` (the intake refused one that claimed a listed key). The host
daemon's `health` also carries what was lost before it was heard, in two optional additions (#171):
`records.socket_dropped`, the kernel's drop count for the daemon's socket, exact; and `receive`, the intake's
fixed counters (`read`, `repeats`, `copies`, `verified`, `unverified`, `reserved`, the checks the newcomers' slice
paid for, `queued`, `known`, `displaced` and `lapsed`, the sources that gained a share of their own, those that lost it to a
newer one and those whose lease ended, and `refused` by reason).
`records.dropped` keeps its meaning: records dropped for a connection. The receptor keeps which tuples it surfaced, and which
keys it quarantined, in the listener's state file (`"receptor"`), written with the listener's guards in one
atomic replace per batch. At start, after `hello` and before the first `landing_state` (so before any
connection is served), `Receptor.reconcile` retracts every surfaced tuple the persisted guards say is withdrawn:
key revoked or gone (`revoked`), key quarantined (`quarantined`), a sticky PLUCK on it (`plucked`), a newer
supersession mark (`superseded`) or local expiry passed (`expired`). It is idempotent (#79 review).

The listener change is opt-in: `Listener(receptor_mode=True)` reports the outcomes it was silent on and admits
lower-epoch tuples as above. `canticle listen` behaves as before; `canticle tuner` remains a separate synthetic-only human projection and does not expose live station metadata, listener payload records or agent-session reads.

**Not emitted yet, or emitted differently** (each a known gap, not a silent one):

- `stream_name_ambiguous`: never emitted. The manifest refuses two names for one stream id at load (§5.4).
- Stream grants: the manifest grants no streams yet, so no item is `capability_exceeded` for its stream (as
  the RFC notes for BC-2).
- `landing_state` never changes on its own: there is no MUTE (§10.6), circuit breaker (§14.8.3) or
  modulation (§14.7) here. It is always `mute: null`, `breaker: "closed"`, `modulation: []`;
  `Receptor.set_landing` is the hook, and only tests call it.
- **Fair admission is ahead of the RFC (#171).** §14.1 puts the per-key rate among the cheap checks, before crypto,
  and dedup after it. The daemon debits a key only after its signature verifies, and drops exact copies of verified
  frames before it. §7.4 and §10.9 hold as written (a repeat is still a counted no-op). The per-source and per-key
  queues are step 1's "per-key and per-source rate", with sizes the RFC does not give; so are the newcomers' slice and
  the lease of a known place. `health` has two optional
  additions and two reasons that §14.18.3 does not list. An amendment has to say all of this, or the code goes.
- `quarantine_strengthen` / `quarantine_rescind`: reserved in the RFC, not emitted. A local quarantine has no
  rescind here; it lasts until the daemon's state is removed with the daemon stopped.
- Revocation retracts only at start: the daemon does not reload its manifest while running.
- `gap` is always `"unavailable"` (§7.10's receiver side is not implemented); `station.principal` is always
  null (the spike manifest names none).
- `frame.sha256` and `frame.bytes` point at a hearer-ring copy only for a frame that reaches the ring at §14.1
  step 5, that is, admission `verified` (`surface` or `ringbuffer_only`, including `unnamed_stream`,
  `unknown_class`, `warmup_hold` and `epoch_regression`). A frame refused at steps 3-4 has none, and both
  fields are `null`: `capability_exceeded`, `scope_violation`, `hop_limit`, `over_quota`, `pluck_mismatch`,
  `plucked`, `superseded`, `class_change` and `equivocation` (#79 review). This spike keeps no hearer ring
  (§14.4): for a verified frame the two are the hash and size its ring copy would have.
- Fields a frame does not carry are null: a PLUCK's `class`, `hop`, `state_key`, `purpose`, `intensity` and
  `lens`; the `stream` of an unnamed stream; the `class` of an unknown class code; and `frame.sha256` and
  `frame.bytes` of a refused frame (above). frond-ear#34's consumer requires `stream` and `class` strings, an
  integer `hop`, a string `sha256` and an integer `bytes` on every `frame`, so it counts those records as
  `malformed_record` rather than not deliverable. None of them is deliverable either way.
- The stdout child-process transport of §14.18.2 is not a separate command: only the daemon carries records.
- Mixed-host proof cases (4) and (6) need a harness binding and OC-0, and are not run here. Case (1) is shown
  with sockets in one test host (a second daemon and a `canticle listen` both fail to bind), not with `ss`.

### Fair admission before verify and durable write (#171)

Served in arrival order, with a durable save per new item, a flood of anything starved every quiet station, and
nothing said so (#171, finding 1). `canticle/intake.py` decides which datagram is worth a verify and a save:

- **Read everything, decide in microseconds.** A thread takes datagrams off the socket with `recvmmsg(2)` and only
  places each one: in a bounded queue, among the repeats, or among the refused. It holds no state a sender can
  grow: a queue exists only for a key and a stream the manifest lists. Everything else shares: a listed key's
  other streams one queue, and all datagrams that name no listed key (or are not frames) one queue of 64,
  examined at 500 a second. Its notification is a level trigger: at most one intake turn is posted or running in the
  event loop, whether the reader, the turn before it or the retry timer posted it, and that turn keeps scheduling
  itself, behind the connections' writers, while the ready set is non-empty. Reader batches therefore cannot build a
  second event-loop backlog ahead of client publication, nor put the next turn ahead of the writers of the last (#177).
- **An exact repeat is dropped before verify.** A datagram whose SHA-256 is that of a frame already verified and
  accepted in this run is counted (`receive.repeats`, and `duplicate` as before) and dropped: no verify, no save, no
  debit. It still refreshes its stream's presence and the on-air item's count, as a repeat heard does. The digest is
  recorded only after the signature verified and the save that covers the frame landed, so no claim (a key, a seq)
  reserves anything. A frame refused at steps 3-4 is not recorded, and its next copy is judged again. One digest per
  live dedup entry, until the item's local expiry, so the listener's per-key quotas bound them, plus the latest 64
  beacons of each key. A restart starts with none, so the first copy after it resurfaces.
- **Round-robin at three levels.** Over the claimed keys, over a key's streams, over the sources claiming a stream. A
  source is the IPv4 address *and* UDP port the kernel gives as the datagram's sender (`sockaddr_in`; `_Mmsg` and
  `KeyQueue.source` in `intake.py`), per listed key: two ports of one host are two sources. So a quiet key waits behind one datagram of a flooding key, a quiet stream behind one of its own station's
  flooding stream, and the station itself behind one of a forger. Within a stream, the sources new frames of the
  key last verified from (at most 4, the known sources) get every other turn, however many others claim it. Those others queue apart too,
  16 ports of a host and 64 in all, and the rest share 64 lanes by a salted hash. Their places per stream are a pool of
  256, and when it is full the longest queue gives one up: a flood can fill the pool, but a source that queues apart
  still gets a place and its turn.
- **Who pays.** A frame that verified and was new debits its key's bucket (16 a second, burst 64) and its stream's (12
  and 48, below the key's, so siblings have room); beacons have their own (8 and 16). A check that comes to nothing
  is charged to its source: each of those 4 sources may spend 1 000 of them a second, all other sources claiming
  the key share 1 000, and everything together may spend 2 000, strangers of all keys 1 500 of them, beside the slice's 500 (next). That covers a forgery, and a replay that verifies and
  changes nothing: an old beacon (it has no expiry, so it verifies whenever it is replayed), or a frame refused at steps
  3-4, which costs ten, because it makes a record each time. So neither spends the station's bucket.
- **A slice of the checks is reserved for newcomers, per key** (#173's newcomer recovery; the order is 🍃's and 🌫's). Beside its queues a listed key has
  one slot, where a source that has no known place has a claim on one of its datagrams, when others already wait in the stream that claims. The datagram
  waits in its lane as before, and whichever comes first serves it; what a lane refuses or sheds still waits in the slot. The slots are
  served in turn over the keys, 500 checks a second on a bucket of their own, in 16 places of a turn beside the queues' 32. Strangers pay for it: of the daemon's 2 000
  their queues have 1 500, so what strangers cost is 2 000 as before, and an established station loses no turn to it.
- **In a key's turn there are three tiers.** Sources that were not tried come first, in the order they came. Those that were tried and did not fail come behind them, in
  turn: a replay (an old beacon verifies for ever), a source whose last frame was admitted, one that lost its known place. Those whose frame failed come last. One turn in four is for one that was
  tried, the two kinds in turn, and they have a quarter of the slice's checks, whatever else is idle: the same forgers are not checked over and over. Nothing but a frame admitted as new moves a source up, and then to the second tier; a replay leaves a failure as it is. A key
  remembers the latest 256 sources that were tried, for twice the rounds it takes to try them all; a flood that opens a new port for every datagram
  turns that memory over in 0.2 s (256 at 1 500 checks a second), and a source is then untried again. What a source has waiting in the slot takes the tier its marks
  give whenever the source sends another datagram (a copy of one that waits in its lane is not looked at): its marks may have ended, or been forgotten, while it waited,
  or the tier may have had no room when it was marked (🍃, #178). Being tried is evidence against a frame, and no proof against its source. So a
  newcomer is checked within **(S + 1) rounds of the keys, K/500 s each (a third more where tried ones wait), whatever the flood's rate**, S being the sources of its own
  key that are not tried yet: 0 where its key is not forged, and each costs its turn once. That holds for at most 63 sources that start with it, and for 256 that
  stay. An echo of a frame that waits takes no slot, and a known source's copy stands for a slot's. A verified ITEM or PLUCK out of a slot that
  changes nothing costs its key's tried sources nine turns, and nobody else. A key or a stream that can't be served keeps its turn, so nothing that is served
  meanwhile comes between. `receive.reserved` counts what the slice checked.
- **A known place is a lease.** It ends 60 s after the daemon first verified the newest frame that its source delivered: the clock is the
  daemon's monotonic one, and having nothing waiting means nothing. An exact repeat from a source that has a place renews it up to the
  age of the frame it repeats and no further, so a source that stopped and replays one cached frame keeps its place no longer than if it were silent. A repeat
  never gives a place. A new frame displaces the source whose last new frame is the oldest, as before. The end of a lease is counted
  (`receive.lapsed`). A station that sends nothing new for 60 s (60 of the default beacons) is a stranger again. None of it authenticates a source.
- **Beacons are timed when they arrive**, not when their turn comes, so the clock offset (§8.2) absorbs no queueing.
- **A copy takes no second place.** The same bytes already waiting in the same queue get the same verdict, so a copy is
  counted (`receive.copies`) and not queued. It is neither a repeat (nothing has verified yet) nor refused.
- **What is counted.** `receive.refused`: `unlisted` (the shared queue was full), `unverified` (the source's budget for
  failed checks was spent), `over_rate` (the key or the stream was over its rate), `backlog` (the daemon was behind).
  Socket drops are the kernel's (`SO_RXQ_OVFL` on what is read, `SO_MEMINFO` at each `health`) and are never mixed
  with these. Refusing `unlisted` datagrams does not degrade `health`: no station lost anything by it. `receive.known`
  and `receive.displaced` count the sources that became known and those a newer one displaced: an established station
  that loses its share shows there even when none of its datagrams was refused.
- **What churning sources can do is bounded.** A key has at most 4 known sources and 64 strangers (16 a host), and 64 lanes
  for everything else. A stream's queue holds at most 256 datagrams of strangers and, per known source, 64 (or what it had
  waiting when it became known, at most 256): 1 280, of at most 1 100 B each. A displaced source's datagrams go to the
  strangers' 256, and what does not fit is refused as `backlog`. A pick looks at each lane of a stream once at most. The
  tests are `ChurnTest` (`test_intake.py`) and `SourceChurnTest` (`test_fair_admission.py`); measured in
  [`reports/measurement/2026-11-23-fair-admission-rerun/`](../../reports/measurement/2026-11-23-fair-admission-rerun/README.md).

What it does not do:

- **A source is never trusted.** It admits and refuses nothing (I-11); it only picks a queue. Scheduling by source
  narrows the threat model; it does not give a station R3's guarantee against a forger at its own source. **An exact-source
  spoof is a FAIL, outside the supported guarantee:** a sender that spoofs the station's exact address and port shares the
  station's own queue and budget. Up to 1 000 forgeries a second (or 100 replays of what is refused) cost it nothing, and
  beyond that each of its frames is verified only as often as chance picks it among them. Other keys are unaffected and the refusals are counted, but nothing before the
  signature can tell the two apart. Source binding would help only as far as the switch enforces addresses, and a
  house MAC only against senders without the house key (RFC §10.2). Neither is here, and neither replaces the
  signature.
- **The first to be heard with a new frame has the share.** A relay without a key whose copies of a station's frames are
  heard before the station's own, from a new port each, displaces the station from its key's 4 known sources, and it is
  then a stranger in any flood: **a FAIL, outside the supported guarantee.** `receive.displaced` counts it. A relay that
  is heard after the station displaces nothing.
- **A station that is still a stranger, among many.** Until one of its frames verifies from a new source (a cold
  start, or its restart on a new port) it competes with every other stranger claiming its key. **A flood that forges its own key and
  opens a new port for every datagram is a FAIL, outside the supported guarantee**, and so is one from more sources than the key can hold demoted: each copy of the station's
  is verified with chance (1 000 + 500) / the flood's rate at best, and no deadline follows. Other keys' newcomers are unaffected. What follows was measured on
  #173 before the slice (above); the rows with it are in `reports/measurement/2026-11-24-newcomer-recovery/`. Flooded at 20 000 a second from 12 or 40 ports of its own
  host, its first valid frame was admitted within 0.1 s; from 200 ports its first items came up to 16 s late in one run,
  and in five others its first frame took up to 1,065 ms and its items up to 2,015 ms, a FAIL of the ≤1 s / ≤2 s deadline
  declared for pass 3; from a newly opened socket per datagram its first valid frame took up to 14 s and its
  items up to 25 s: **a FAIL of the rows' 4.5 s bound**, and worse than before #171, when a whole core spent on checking
  admitted the first one within 0.1 s at that rate.
- **The caps are fixed.** They do not follow a station's declared `b_station` or `b_stream` (§7.5), which its own key
  could raise at will, and the spike's manifest has no budget field. A station run well above the 16 kbit/s default
  is held to 16 new frames a second.
- **The reader can be outrun.** Then the kernel drops, whoever sent it, and `socket_drops` says so.
- `canticle listen` and `canticle tuner` still hear in arrival order.

### Join snapshot (BC-1b, D36, #84)

A late join is a state transfer (RFC-0001 §14.18.3, *Join snapshot*). `hello` says `join_snapshot: true`. A
binding that wants the run's current state sends, as its first line on the socket and without waiting for
`hello`:

```json
{"op": "join_snapshot", "v": "canticle-receptor-record/1"}
```

- **One per connection, first line only.** Only the first line is read as a request. Any other line, a second
  request included, and a first line that is not exactly this request (another `op`, another `v`, more than
  64 KiB or nesting depth 8), is ignored and counted. A binding that does not ask receives exactly the stream
  of *Joining a run*, and stays `joined_late`.
- **The cut** is one synchronous step of the event loop, with no receive-path work between: the watermark *W*
  is the run's last `rec_seq` (records dropped for any connection included); the entries are captured; and
  they are queued behind whatever the connection already holds, all of it at or below *W*. The connection
  reads `hello`, `landing_state`, any live records up to *W*, the `snapshot` records, `snapshot_end`, then live
  records from *W* + 1. A `retract`, PLUCK, expiry or presence change after the cut is a live record above *W*.
- **Content.** First one `presence` entry per station with a presence state this run (its latest `presence`
  record's fields, by key id); then one `frame` entry per tuple for which this run emitted a deliverable
  `frame` record (`verified`, `surface`) and no `retract`, whose `local_expiry_at` has not passed: alarm class
  first, then newest `heard_at` first. A frame entry is that record's fields as emitted, without `v`, `type`,
  `rec_seq` and `run`, `dedup` included. Held (`warmup_hold`) and other non-deliverable items are not entries,
  and neither is a tuple surfaced before a restart and not heard since (this run emitted no record for it).
- **Records.** `{"type": "snapshot", "rec_seq": W, "snap_seq": n, "entry": {"presence": {...}}}` or
  `{"entry": {"frame": {...}}}`; then `{"type": "snapshot_end", "rec_seq": W, "watermark": W, "count": n,
  "truncated": bool, "omitted": k}`. `omitted` is always present (0 when the snapshot is complete).
- **Bound.** At most `min(511, free − 513)` entries, `free` being the connection's free queue slots at the cut,
  and 1 MiB of `snapshot` lines; entries beyond either cap, in the order above, are omitted and `snapshot_end`
  says `truncated: true`. So the entries, `snapshot_end` and a 512-slot live-tail reserve always fit the 1 024
  queue: 511 entries on an empty queue, none (only `snapshot_end`) at exactly 513 free.
- **When the cut is taken (#86).** With *N* = `min(511, live entries)`, the cut is taken as soon as
  `free − 513 ≥ N`: at once on an idle connection. Otherwise it is deferred, and live records keep flowing,
  until the connection has drained that far; *W* and the entries are taken then, so a deferred snapshot
  carries all *N* entries. The deferral is bounded at 2 s. At the bound the cut is taken with what fits
  (`truncated` when fewer than *N*, and the binding stays `joined_late`) only if there is room for at least one
  entry beyond `snapshot_end` and the reserve: 514 free slots, or 513 when nothing is live. Otherwise the
  connection is closed as stalled. A snapshot carries no entries only when nothing is live.
- **Never dropped.** `snapshot` and `snapshot_end` count against the queue and are never dropped; one the kernel
  has not taken within 2 s closes the connection, as a `retract` would. No other connection waits on it.
- **Counters.** `health.snapshots`: `requested`, `served`, `truncated`, `deferred`, `closed` (the connection
  ended before its snapshot was written, or its deferral ran out) and `ignored` (inbound lines not served).

### The metadata-only socket (#201, not in the RFC)

For a reader that must learn that something was heard and never what: an absence watcher
(temporal-thornfield-frond#70) reads "canticle metadata, never the text". Filtering in the reader cannot give that,
because the reader would still be sent the record. So the daemon does the projection (`canticle/metadata.py`),
before any byte is queued for a connection on the metadata socket:

- **What a metadata connection is sent.** Every line has `v: "canticle-receptor-metadata/1"` (it is not record v1:
  record v1's required fields are missing), with the full record's own `type`, `rec_seq` and `run`, so the
  bootstrap, the join snapshot and the gap rules work as in [Join snapshot](#join-snapshot-bc-1b-d36-84). Then, by
  type, only these fields:

  | `type` | Fields besides `v`, `type`, `rec_seq`, `run` |
  |---|---|
  | `hello` | `metadata_only: true`, `join_snapshot`, `manifest_sha256` |
  | `landing_state`, `bye` | none |
  | `frame` | `ref`; `station` as `{name}`; `stream`; `class`; `scope`; `frame` as `{epoch, stream_id, seq, kind}`; `times` as `{issued_at, expires_at, heard_at, local_expiry_at, offset_ms}`; `admission`; `disposition`; `dedup` |
  | `retract` | `ref` (the withdrawn item's), `reason` |
  | `presence` | `ref`, `station` as `{name}`, `state` |
  | `health` | `state`, `reasons` (any of `records.HEALTH_REASONS`: `no_datagrams`, `records_lost`, `clock_skew`, `socket_drops`, `datagrams_refused`), `last_datagram_at` |
  | `snapshot` | `snap_seq`, `entry` as `{frame: …}` or `{presence: …}`, projected as the rows above |
  | `snapshot_end` | `watermark`, `count`, `truncated`, `omitted` |
  | `fatal` | `reason` |

  Each kept word is checked against its closed set and is sent as `null` if it fails. The sets are imported from where
  the words are made, never copied: admissions, dispositions, retract and health reasons from `records.py`, presence
  states from `Listener.PRESENCE_STATES`, classes and scopes from `ids.py`; a test checks that every health reason
  `records.py` appends and every presence state the listener returns is in them. A stream name must match the §5.3
  grammar. A station name must be one of the manifest's names and not the record's own key id: the listener names a
  station that has left the manifest by its key id, and that goes out as `null`.
- **What it is never sent.** Body (text or base64), purpose, state key (for a finding, its incident name), lens,
  intensity, flags, hop, lineage, body reference, key ids, idems, the frame's hash and size, `reasons`,
  `versions`, `gap`, `principal`; from `hello`, the pid, bind address and versions; from `landing_state`, its
  fields; from `health`, its counters, the unverified key table, dedup occupancy, beacon ages per key, the
  quarantined keys and the record and snapshot counters; from `fatal`, its detail.
- **`ref`.** An item is named by 16 hex digits of HMAC-SHA-256, under a key the daemon draws at start and never
  sends, over its idem; a presence row likewise over its key id. A `ref` is stable for one daemon run, so a
  `retract` names the item it withdraws, and it is not a key id. A new run has new refs, and a reader rejoins with
  a fresh snapshot anyway.
- **Refused records.** A record type with no projection, or a record the projection cannot read, is written to no
  metadata connection: every metadata connection is closed (`closed_projection_error`) and nothing of the record
  is sent or logged. Full connections are not affected. A failed projection inside a join snapshot closes that
  connection only, as any error at the cut does.
- **The request.** A metadata connection asks for its snapshot with the same line as a binding,
  `{"op":"join_snapshot","v":"canticle-receptor-record/1"}`.

What this does not bound: the daemon itself holds and verifies the whole record; the full socket is unchanged; and
any process with an allowed uid can still connect to the full socket. The metadata socket keeps payload out of a
process that only connects to it, such as `canticle tap --metadata-only`. It does not stop a process of the same
uid that chooses to read the full socket (a reader under its own uid, allowed on the metadata socket only, would
need a socket directory of its own; not built). `canticle shape` still reads the full socket (it uses `tap`'s full
view) and projects afterwards.

This is a departure: RFC-0001 has no metadata socket, and §14.18 (record v1, the binding socket) is unchanged by it.
Making it normative would be an amendment.

### Hearing through the daemon: `canticle tap` (#96)

```sh
canticle tap                                   # what is live now, every station:stream, then exit
canticle tap --tune frond-gloss:chatter --tune '*:ops.fleet'
canticle tap --follow                          # then print each change until interrupted
canticle tap --json                            # the same as JSON: station text defanged, items marked untrusted
```

`canticle tap` is a read-only record v1 client of the host daemon, for a harness that has only an exec tool (an
OpenClaw prince before the P1 plugin, #97). It connects to the daemon's socket (`--socket`, default
`$XDG_RUNTIME_DIR/canticle/daemon.sock`), sends the join-snapshot request and nothing else, validates the
stream as a binding must (*Joining a run*), and prints:

- a header: the run, the manifest hash, this connection's **receive** health (`records_lost` once a live
  `rec_seq` skips after the snapshot's watermark, which means the daemon dropped records for this connection;
  `joined_late` without a complete snapshot), whether the join snapshot was complete, truncated (older live items may
  be missing) or not offered (only items heard after the connection), the presence of the tuned stations, and
  health once the daemon has sent one on this connection (`no_datagrams` is shown as *every station unknown, not
  offline*);
- each live item on the tuned `station:stream` pairs (`*` matches any), newest heard first, under the §14.13
  `[canticle:heard]` banner, with the payload inside an `EXTERNAL_UNTRUSTED_CONTENT` wrapper. The banner is
  host-authored and outside the wrapper; `[canticle:` prefixes and `<<<` / `>>>` in the payload are defanged
  first, so heard text can counterfeit neither. Matching runs on a copy folded as OpenClaw folds marker text
  (look-alike and fullwidth brackets, zero-width characters), and a triple bracket becomes `&lt;&lt;&lt;` /
  `&gt;&gt;&gt;` (#106). The station's declared `purpose` (any text it signed, up to 128 bytes) and the station
  and principal names each print on the banner as one JSON string, defanged first and with every control
  character, line or paragraph separator and bidirectional mark or override escaped, so none can start a banner
  line of its own or end its quotes early; a missing name prints as `"unavailable"` (#102). The withdrawn and
  presence lines quote the station name the same way. The OpenClaw plugin spike quotes alike, and
  `tests/fixtures/quoted.json` holds both to it. A body by reference is named, never fetched. A finding gets one
  more banner line ([Findings](#findings-fp-1-112)).

`--json` applies the same landing rules: `body.text`, `purpose` and `body_ref.url` are defanged, and each item
carries `untrusted: true`, the §14.13 notice and `sig` (from the record's admission). `--unsafe-raw` (with
`--json` only) prints the daemon's records as received, for debugging; never hand that output to a session.

`--metadata-only` (with `--json` only, never with `--unsafe-raw`) connects to the daemon's
[metadata socket](#the-metadata-only-socket-201-not-in-the-rfc) (`--metadata-socket`, default
`daemon.metadata.sock` beside `--socket`) and never to the full one, so the tap process is sent no body, purpose,
state key, lens, lineage, body reference, key id or idem. If there is no metadata socket (a daemon older than #201,
or one started with `--no-metadata-socket`) it exits 1 with `no_metadata_socket` and does not fall back to the full
socket.

It sends nothing until the connection has opened with a metadata hello. It reads that first line one byte at a time,
so nothing after it is read out of the kernel's buffer, and sends the join-snapshot request only if it is a
`canticle-receptor-metadata/1` `hello` with `metadata_only: true`. Anything else (a record v1 hello, a line that is
not JSON, a connection closed first) ends with exit 1 having sent nothing: `not_metadata_socket`, or `refused`. A
`--metadata-socket` that is the full socket (the same path once resolved, or the same device and inode) is refused
before connecting. After the hello, any line that is not a metadata record is a malformed stream (exit 2).

It prints each item as `ref`, station and stream names, `class`, `scope`, `epoch`, `seq`, `stream_id`, `kind`, the
issued, expiry, heard, local-expiry and offset times, `admission`, `disposition`, `dedup`, `sig`, and `eligible` with
`ineligible` (`signature`, `not_surfaced` or `carried`, the first that applies); presence is the station's name and
state. Followed changes are built field by field too: an item, `withdrawn` as `ref`, `reason`, station and stream,
`presence`, `health` as `state` and `reasons`, `records_lost`, and `bye` or `fatal` with its reason. It is for a
watcher that must read that something was heard, never what (an absence watcher, temporal-thornfield-frond#70).
Metadata-only is never unverified: the host daemon verifies the full signed frame before it projects the record
(§14.1), `sig` is `valid` only when the admission is `verified`, and anything else is `eligible: false`,
`ineligible: signature`.

In every mode, an error about a malformed record names what is wrong with its shape (a type outside the closed list
reads *unknown*) and never quotes the record.

With `--follow` it then prints new items, `[canticle:withdrawn]` (pluck, supersession, expiry), presence and
health changes, `[canticle:records-lost]` on a live gap, and `[canticle:ended]` when the daemon says `bye` or `fatal` or the connection closes. A
daemon restart ends the connection (exit 3); run `tap` again to join the new run with a fresh snapshot, so
nothing from the old run is shown as current.

After a live gap, everything the view held before it is *carried* (#107), since the gap can hide a presence
change (presence records are droppable, §14.18.2). The `[canticle:records-lost]` line says so. `TapView.live()`
leaves carried items out and `TapView.carried()` lists them: the summary counts them, `--json` lists them under
`carried`, and their stations' presence reads `unknown`, until a live record about each confirms it again. A
one-shot `tap` prints its summary right after the join snapshot, before any gap can happen.

It binds no port, writes no state, publishes nothing and wakes nothing. Each connection is its own cursor in
the daemon, so a tap cannot advance or disturb another binding's view; the daemon's `SO_PEERCRED` check
decides who may connect. Exit status: 0 ok; 1 no socket (or, with `--metadata-only`, no metadata socket), refused or
timed out; 2 a malformed stream; with
`--follow`, 3 when the connection closed without `bye`, 4 after `fatal`.

## Tests

```sh
python -m unittest discover -s tests      # 327 tests, about 80 s
python -m canticle vectors                # regenerate vectors/frame-v2-candidates.json
```

CI (`.github/workflows/tests.yml`, job `station-tests`) runs the same suite from the repository root with `PYTHONPATH=prototype/canticle-station`, on dependencies locked by hash in `.github/ci/`.

- `test_wire.py` covers:
  - strict CBOR, including RFC 8949 core map-key order checked against bytes from an independent encoder (fxamacker/cbor), and the RFC §9.13 vectors byte for byte;
  - the RFC §9.11 size budget (745 / 720 / 1 100 B);
  - all 46 candidate vectors;
  - a check that the committed vectors file equals the generator's output;
  - a 20 000-case fuzz run (random bytes and mutations of valid frames) in which nothing but a `Reject` ever escapes.
- `test_station.py` drives the carousel on a virtual clock:
  - burst timing, byte-identical repeats, jitter bounds and stopping before expiry;
  - an item too large for a frame refused before a seq is used (#112);
  - the regulator's fair share, class floor and degraded shedding;
  - supersede, pluck (including a late pluck that must never be shed, a PLUCK that depth never evicts, and a refused hush that must change nothing) and refresh re-issue (which keeps provenance flags), and one class per state_key within an epoch (a change is refused before a seq is used, and a key is forgotten once no receiver can hold its mark, so the table stays bounded);
  - depth, stream-id collisions and beacon pages (including the #71 shrink repro, a growth repro, and a property test that every window of `count` beacons carries every stream, under growth and shrinkage, with every paged beacon the actual-size run from the cursor);
  - a late joiner hearing every live item within `loop_ms × 4/3`;
  - the persisted epoch counter: strictly increasing across same-second restarts and a clock that steps back.
- `test_listener.py` covers the presence state machine, local expiry, the §14.6.3 clock rule (including a station clock an hour behind), state-neutral capability rejection, per-key dedup quotas, the #60 per-key bounds (admitted-only stream hearing, one catalog of beacon stream maps with the newest copy winning, a separate mark limit that still fits honest state_key churn at the §7.4 floor, its factor capped at 8 (#67: a key granted finding-ref or ambient stops at quota × 8, alone or beside other saturating keys (at most 8 × the store in sum, and only for equal shares: an explicit per-key quota or more keys than slots goes past it), an advisory-and-finding-ref key whose full limit refuses a new incident's open but never a marked incident's close, and marks round-trip a restart at the cap, while state saved under a larger limit loads whole), mark horizons that never shrink under mixed classes, stay bounded whatever the clock offset, tolerate a later rise in δ̂ and are not held open by refused older items, purges that pop only what expires, the resurface path's mark check, a plucked newer value that still supersedes, a plucked older item reported as plucked, refusals that do not advance the epoch, sticky PLUCKs timed on the current δ̂, a class change in the mark's epoch dropped as `class-change` while a new epoch may change it, marks persisting their class, PLUCK expiry clamp and target match, state v3 (marks carry their class, learned on resurface from older state) with v1 and v2 still loading), garbage input and station restarts (a new epoch's beacons count from 1 again; two starts in one second never reuse an identity tuple).
- `test_listener_replay.py` covers #175: a captured beacon and item after a restart, the kept beacon mark, a missed epoch's beacon, the residual (16 beacons of a missed epoch roll the floor out), the 10 s crash window, v3 state loading, the δ̂ rise, and `max_skew_ms`.
- `test_udp_e2e.py` runs a real station and listener over loopback UDP and the unix control socket: sing, listen, hush, status and goodbye.
- `test_manifest.py` covers the manifest checks and the commands that write or read it:
  - the eight small-order points and malformed encodings refused by the key check, by `Manifest` (what the listener loads) and by `manifest verify`;
  - key-ids: written by `keygen`, optional on read, and refused by verify and by the listener when they do not match the key;
  - every problem `manifest verify` reports, its text and JSON output and exit status, `manifest show`, and the manifest path taken from `stations.toml`;
  - names and stream names with a trailing newline, which `$` used to let through;
  - `keygen` refusals and failed manifest writes that leave no key file behind and the old manifest as it was, a manifest's mode and symlink kept, and a second key under one name (a rotation, §10.3).
- `test_stations.py` covers `stations.toml`: a full file, defaults, paths relative to the file and to `~`, a missing file, malformed TOML, wrong types and values, unknown keys, the refused `[trust]` table, and which locators `listen` uses (the file, flags over the file, `--manifest` skipping it).
- `test_doctor.py` covers each check's pass and fail paths: Python and `cryptography` versions, the RFC 8032 known answer, the manifest, and the address (free, held by another socket, held by this listener or tuner through its lease, or by a listener with its own `--state`). Multicast stays a report whatever the probe finds, the probe datagram has IP TTL 0, the probe joins the group only when multicast is configured or `--probe` is given (`--no-probe` always wins; a socket spy records the join and never makes it), doctor writes nothing, its bind probe never shares a listener's port, and a listener starting during its lease probe waits instead of refusing.
- `test_onboarding.py` runs the onboarding above end to end: `keygen`, `stations.toml`, `doctor`, then `canticle listen` with no flags in a subprocess hearing a station's item over loopback UDP while doctor sees it holding the address.
- `test_ambient.py` runs the emitter on a virtual clock: tick gaps, breaths and repeats, exact requests, the per-minute cap, stop by signal and by duration, refusals, an unreachable station, bounds and fixture loading.
- `test_cues.py` checks durable future windows and claims, real-carousel byte-identical repetition,
  late/missed starts, effective TTL refusal, manifest replacement/revocation, cancellation, uncertain
  acceptance and disk-result failure, restart/epoch safety, clock regression, bounds and private
  storage. A real Unix-control/loopback-UDP test proves the submitting client can exit before the cue
  plays and that pre-start cancellation sends no cue ITEM. That test explicitly skips in workspaces
  denying AF_UNIX outside CI; with `CI` set that condition fails. A skipped run is not a receipt for
  the control-socket boundary.
- `test_records.py` covers record v1 row by row: the envelope (`hello` then `landing_state`, `rec_seq`, `run`,
  framing limits), every mapping row above including the BC-2 "New" rows (surface, `unnamed_stream`,
  `warmup_hold` and its release under the same `idem`, the three `held_*` retractions, lower epochs, local
  quarantine on equivocation), retractions on pluck, supersession and expiry, the restart rows (resurfaced
  items, a re-heard PLUCK, supersession and expiry of tuples surfaced before the restart, revocation at start,
  quarantine kept), the start-time reconcile (the #79 crash window: a PLUCK or a supersession mark persisted
  without its retract, with no replay, is retracted at start before the first `landing_state`; also a
  quarantined key, expiry while down, and one state file written once), write-ahead publishing (a failed save
  sends nothing, spends no `rec_seq` and ends the receptor, at start, on a datagram and on a tick; a restart
  without replay owes nothing), null receipt pointers on every pre-ring refusal, presence and beacon counters, unverified counters that never name a station, a 2 000-datagram
  flood of key ids that keeps the table at 16 and the `health` record the same size, and the `health` states.
- `test_daemon.py` runs the daemon in one event loop over loopback UDP and a unix socket in a temporary
  directory, for the local mixed-host proof cases of §14.18.2:
  - (1) a second daemon on the same state refuses (`state_locked`); a second daemon on the port, the embedded
    listener and a `canticle listen` subprocess all fail to bind it;
  - (2) two bindings receive byte-identical streams for a station's carousel;
  - (3) one binding leaving and rejoining leaves the other's stream equal to everything the daemon emitted, with
    no gap, and the rejoin gets the same bootstrap;
  - (5) a late join: `hello` 1, `landing_state` 50, connect at 99, and the joiner receives 1, 50, 100... byte for
    byte as the first binding did;
  - (7) a peer that never reads, while the healthy one receives `frame`, `retract` and `landing_state` in order,
    within a second and with no gap: closed at once when its full queue cannot take the `retract`, or after the
    2 s bound when the queue has room but the kernel does not; its queue and write buffer stay within bounds and
    the daemon keeps receiving datagrams;
  - a failed save with a connected peer: the peer receives `fatal` (`state_not_durable`) and end of stream,
    never the frame; the daemon exits 1, and the restarted daemon, with no replay, owes nothing, and hears the
    item as new when it comes again;
  - socket and directory modes, a refused peer uid, the peer limit, bytes from a peer ignored, `bye` and end of
    stream on a clean stop, a live socket not taken over and a loose socket directory refused.
- `test_intake.py` holds the intake's invariants (#171): the order of service at each level, the bounds on keys,
  streams, sources and queues, whatever churns the sources, who pays for a new frame, a forgery and a replayed beacon, random traffic after which
  every queue and count must agree, and what may be skipped before verify: only the exact bytes of an accepted frame. An invalid packet with the same key, epoch,
  stream and seq arriving first suppresses nothing. Against the daemon: repeats still count and refresh presence,
  a restart resurfaces, an `over_quota` frame is judged again, one save covers a batch and a failed one sends
  nothing, and `health` tells the kinds of loss apart.
- `test_fair_admission.py` runs #171's rerun rows against a `canticle daemon` process, scaled down: 57 quiet
  items during (R1) a valid flood of another key, (R2) a flood of the quiet station's own other stream, (R3) distinct
  invalid signatures claiming the quiet key and (R4) replays of the quiet key's own frames, also from its very
  socket. Every item is admitted within the station's burst and every row prints its latency and losses. (R5) counts
  the kernel's drops exactly. Then the floods base survived with a core to spend on them: old beacons replayed from
  ten ports, a station that starts inside a forged flood from its own host, a slow forger at the station's own
  source, and a fast one there. Then churned sources: R3 from a newly opened socket per datagram, and a relay that is
  heard before the station. What a fast forger at the station's own source and that relay cost the station itself is
  measured, not asserted: both rows are a FAIL, outside the supported guarantee.
- `test_join_snapshot.py` runs proof case (5) with a join snapshot (BC-1b, D36), daemon side, with a binding's
  validation and view-application model in the test:
  - (a) `hello` 1, `landing_state` 50, I1 at 60, S's presence at 70, a held item, I2 at 80 plucked at 90, B asks
    at 99: B gets 1, 50, S's presence and I1 (byte-equal to the records A saw, minus the envelope), no I2 and no
    held item, `snapshot_end` *W* 99, then the same live records as A from 100;
  - (b) a PLUCK and a new item in the same event-loop step right after the cut each arrive once, after
    `snapshot_end`, from *W* + 1; a PLUCK before the cut, and a local expiry passed at the cut whose tick runs
    after it, leave no plucked or expired item in the snapshot;
  - (c) entries keep `idem` and `dedup` as emitted (`resurfaced` after a restart); a tuple restored from state
    but not heard this run is not an entry;
  - (d) 600 live items and an alarm on an empty queue: 511 entries, presence then the alarm then newest first,
    `truncated`, `omitted` 91; the 1 MiB cap (scaled down) truncates; a truncated snapshot merges;
  - (e) a binding that asks and never reads is closed within the 2 s bound mid-snapshot, A's stream is every
    record the daemon emitted, the queue stays within 1 024, and the daemon keeps receiving;
  - (f) two bindings joining at different points converge on A's surfaced set and presence;
  - (g) a binding that does not ask gets the case (5) stream and sees neither item nor presence;
  - (h) 100 live records queued and 50 live: cut at once, all 50, *W* above the last queued record; 512 queued
    and 40 live: deferred, cut as soon as `free − 513 ≥ 40` (never at 513), all 40 untruncated; at the 2 s bound
    between 513 and 513 + *N* free (stalled there, or drained part way from below 513): cut with `free − 513`
    entries, truncated (514 free: one entry); exactly 513 free at the bound with anything live: closed; below
    513: closed; nothing live and 512 queued: cut once drained to 513 free, `count` 0, not truncated;
  - one request per connection, first line only: a second request, a junk first line, an over-long first line
    and a wrong `v` are ignored and counted; an error at the cut closes that connection only.
- `test_tap.py` covers `canticle tap`:
  - the view: bootstrap, snapshot and live changes, tuning, local expiry, a live `rec_seq` gap after the
    watermark as `records_lost`, a truncated snapshot, malformed streams refused;
  - the landing: the banner outside the wrapper, the payload defanged, `sig` from the admission, `--json`
    defanged and marked untrusted unless `--unsafe-raw`; a purpose that tries to add banner lines staying on its
    own line, station and principal names quoted the same way, and `quoted.json`'s cases, shared with the
    OpenClaw plugin spike (#102);
  - `--metadata-only`: identity, timing, admission and the verdict only, a verified item eligible and any other
    admission `ineligible: signature`, one-shot and followed (withdrawn and health built field by field), through
    the daemon too; a metadata view refuses record v1 and a hello without `metadata_only`; refused without
    `--json` or with `--unsafe-raw`; with `canticle daemon` and `canticle tap` processes, the default metadata
    socket read with no payload in the output, removed on a clean stop, and a daemon started with
    `--no-metadata-socket` refused (`no_metadata_socket`) while a full tap still reads it;
  - against the daemon in-process: live items, a plucked item not shown, two taps beside another binding
    without disturbing it, a refused uid, no daemon, and `--follow` ending on `bye` with 0 and on `fatal` with 4;
  - pilot round 2b's two losses, with a `canticle daemon` process and a `canticle tap --follow` process: TERM
    sends `bye`, removes the socket, and the tap prints its bye line and exits 0; KILL leaves the socket, which
    refuses a connection, and the tap prints its without-bye line and exits 3. The next daemon takes the socket
    back with a new `run` and surfaces a still-live item once, as `resurfaced`, with its signed expiry.
- `test_metadata_boundary.py` covers the [metadata-only socket](#the-metadata-only-socket-201-not-in-the-rfc)
  (#201) by what crosses it, with a payload marker in the body, purpose, state key and body reference of surfaced,
  keyed and `ringbuffer_only` items:
  - the raw bytes on a plain socket, bootstrap, snapshot and live (frame, retract, presence, health): every line
    exactly the whitelist's fields (written out in the test, not imported), and no marker, key id, idem or health
    detail;
  - every byte the process reads (stream readers and `socket.recv`) while `tap --json --metadata-only` runs,
    one-shot and followed through an item, a pluck, a presence change and health: none of them either;
  - a `--metadata-socket` aimed at `daemon.sock`, directly or through a symlink: no connection, no request, no
    payload byte; an endpoint whose hello is record v1 (pushing a payload frame right behind it): nothing read past
    the hello line, nothing sent, exit 1;
  - every health reason main can emit (`socket_drops` and `datagrams_refused` included) reaching a metadata client,
    and every reason `records.py` appends being in the allowlist, which is `records.HEALTH_REASONS` itself;
  - 16 metadata connections, then a full binding still connecting, and a 17th metadata connection refused;
  - a station that has left the manifest (its key id starting with a letter, so it passes the name grammar): its
    presence row goes out with `station.name` null, and its key id nowhere;
  - `fatal` as its reason only, through a real failed save; the `ref` keyed per run; every per-field value check;
  - a record the projection refuses: the metadata connection is closed with nothing of it written or logged, and
    a full binding still gets it;
  - a daemon with no metadata socket: the tap is refused (`no_metadata_socket`) and opens no connection to the
    full socket;
  - malformed-record errors, in both views: no text from the record.
- `test_finding.py` covers findings sung live (§6.7, #112):
  - the finding body: the probe profile's worked examples byte for byte, severity words given only while
    open, bounded one-line text, strict decoding that ignores only unknown integer keys, and a finding
    carried only by a keyed `advisory`;
  - `sing`: a finding keyed by its incident, a `body_ref` beside it, the receipt's doorbell (an unkeyed
    `finding-ref` with only a `body_ref`), refusals before a `seq` is used, the largest finding fitting a frame,
    and the requests the CLI builds;
  - resolution: a `resolved` finding stops the open one's loop at once, after keep-on-air has refreshed it, and
    no refresh brings it back; another station's resolution resolves nothing of this one's;
  - late joiners: one that joins after the resolution hears it once within about one loop and never the open
    finding, and one that joined while open hears the open finding superseded;
  - voice, through the receptor and `canticle tap`: a watcher's finding lands as the watcher's, never in the
    subject's voice; `self` only when the subject names the signer; a body that is not a finding stays opaque;
    station text inside a finding is defanged;
  - the background emitter still refusing `advisory` and `finding-ref` (§15.8).
- `test_pilot_host.py` covers the pilot-host kit (#103):
  - the daemon's start guard under every POSIX shell found, with stub `id`, `sudo` and `nft`: a wildcard or
    malformed bind and a missing or unreadable table are refused, and so is a table that scopes another address,
    port or interface, hooks output, accepts where it should drop, or has its drops where nothing reaches them
    (in a chain without the hook, or after an accept, return or jump);
  - the shipped table, checked and loaded twice with the real nft in a throwaway network namespace, and the guard
    reading it back, and refusing two such tables as nft lists them (`NftTest`: it needs nft and root or
    unprivileged user namespaces, and skips without them);
  - the units, and the README's worked examples against the tested values.
- `test_tuner.py` covers the human synthetic dashboard and privacy boundary:
  - verified live traffic cannot enumerate a station, key, stream or activity through the view or HTTP;
  - the optional fixture is explicitly synthetic and independent of listener state;
  - distinctive item text absent from the view, JSON response, and static page;
  - no `/api/ring`, `/api/tune`, `/api/leave`, journal or item path; mutations return 405;
  - security headers/CSP, DNS rebinding, method and loopback-only boundaries.
- `test_dns_browse.py` covers the DNS-SD browse and `dns-find` through an injected resolver:
  - browse: the public catalog only, `sid`, `k` and `streams` mismatches, repeated, oversized and mixed-case
    TXT keys, TTLs and the negative cache, the instance cap, and out-of-zone instances and SRV targets;
  - TTL 0 (#217): a positive PTR, SRV or TXT answer with TTL 0, and a verified negative whose SOA TTL or
    minimum is 0 (through the real `DnsPythonResolver`), is asked again on the next browse and reports `ttl`
    0; nonzero TTLs are still cached until they expire, and the caps only lower a TTL;
  - enrolled is not registered (#217), for browse and find alike: PTR, SRV and a valid TXT is registered; a
    PTR alone, an SRV or a TXT alone, a `sid` or `k` of another key, a missing `sid`, `txtvers` or `streams`,
    a malformed TXT, the pre-§13.2 record shape and an SRV with no in-zone locator are each enrolled with
    their reasons and no locator; keys are never merged across TXT RRs, so two partial RRs that only together
    look valid, a valid RR beside a junk, a differing or a malformed one, and a valid RR beside one of
    another `sid` are each enrolled with `txt-ambiguous` (through the real `DnsPythonResolver` too); one
    valid TXT RR beside two SRV records is registered; a `streams` disagreement alone stays registered;
    registered and enrolled stations side by side; a find entry is the browse entry plus `matched_on` in
    both lists;
  - find: a stream glob over public names only, exact `sid` and `k`, AND, no match as an empty list, a TXT
    that cannot add a stream or a key, a malformed TXT enrolled without its locators, SRV and TXT asked only
    for matching stations, an out-of-zone instance ignored though it would match, the instance and value
    caps, invalid predicates refused before any query (a `Where` made directly too), globs where `*` matches
    nothing and `?` exactly one, globs that cannot match returning at once, and the `dns-find` command's output
    and exit codes.
  - negative answers, through the real `DnsPythonResolver` with stand-in dnspython modules: NXDOMAIN or NODATA
    under a foreign SOA (the root, a parent, a sibling) or none is an error naming the owner, for `dns-find` and
    `dns-browse`; under the zone's own SOA it is still no stations, with the SOA's negative TTL; positive
    answers, timeouts and SERVFAIL are unchanged; a station whose SRV and TXT are absent under the zone's own
    SOA is enrolled, not a station, in both commands; a foreign or missing SOA, a timeout or SERVFAIL on a
    station's SRV or TXT exits 1 in both commands. Where dnspython is installed, the same rule runs against its
    real exceptions and messages.

## Vectors

[`vectors/frame-v2-candidates.json`](vectors/frame-v2-candidates.json) contains:
- 34 parse-level cases (datagram → `accept` or a rejection reason);
- 15 listener-level sequences (datagrams → events). Two are timed: with optional `at_ms`, time advances to `at_ms[i]` (local expiry applied, its events not listed) before datagram `i` is heard; `per_key_quota` and `per_key_mark_quota` fix the listener's per-key limits for dedup entries and for supersession marks, counted separately (§7.4).

It covers the #48 acceptance set (valid, wrong key, tampered, unknown key, revoked, expired, replayed) and every case RFC-0001 §9.13 lists: repeat-as-no-op, equivocation, non-deterministic CBOR, `crit`-unknown, a 1 101-byte frame, a depth bomb, a float in a core key, a future `issued_at` and pluck-before-original. The #60 sequences pin a PLUCK whose `expires_at` differs from its held target's, a far-future PLUCK that holds its dedup slot for one day at most, and supersession marks held to their own per-key limit. The #67 sequence pins the derived mark limit's cap: with no fixed mark limit, a key granted finding-ref at a dedup quota of 1 holds 8 marks, not 98. The §23.2 q21 sequences pin a class change in one epoch, newer or older (dropped as `class-change`, which outranks `superseded`), and one across epochs (allowed). It also includes a regression for the prototype's bug B1 (the 11-byte `{"a":1e400}`). The #66 cases pin the map-key rule (a `false`, `null` or byte-string key inside an extension value, and `true` where key 1 belongs, all `bad-cbor`) and the null rule (an ITEM with `8: null` and no `9`, and a BEACON with `9: null`, both `bad-field`: an optional key that is present must be well-typed, so absence and null are not two encodings of one frame). The A1 cases (#70) pin the post-A1 `stream-entry` of §9.8: `valid-beacon` and `beacon-null-catalog-digest` carry the 9-element entry with `trail_seq`, `beacon-entry-with-lens` the 10-element one, a pre-A1 8-element entry is `bad-field` (it would otherwise be read with every field after `head_seq` shifted), and `b_stream = 2^60` is `bad-field` (`uint .size 4` in the CDDL, #66 case 4). The #72 cases pin the receiver rule of §9.8: `beacon-trail-seq-empty-window` (`trail_seq = head_seq + 1`, nothing on air) is accepted, and `beacon-trail-seq-over-head-plus-one` (`head_seq + 2`) is `bad-field`.

Keys are the RFC 8032 §7.1 test keys. The vectors are **candidates**: they become normative when a second, independent implementation (for example the TypeScript codec planned in S1) reproduces them.
