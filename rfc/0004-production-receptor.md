# RFC-0004: A production receptor and its client boundary

Status: **Proposed implementation architecture; not an accepted protocol amendment.**
Author: Silas. Date: 2026-12-11. Tracking: [#236](https://github.com/karmaterminal/binary-canticle/issues/236), [#237](https://github.com/karmaterminal/binary-canticle/issues/237), [#238](https://github.com/karmaterminal/binary-canticle/issues/238), [#239](https://github.com/karmaterminal/binary-canticle/issues/239).

## Abstract

Build Binary Canticle as a maintained, receive-only Rust receptor product before adding answering authority. Preserve the signed, looping, lossy broadcast plane; place bounded local state, a native CLI, an MCP control façade and real host adapters around it. Neither a session-address directory nor a reliable work broker is the semantic centre. A station offers attributed material; receivers choose how to attend; a host separately controls whether anything enters a model turn. Learning, deliberation and influence are possible uses of that offered material, not delivery guarantees.

This RFC is a reviewable implementation anchor: problem, boundaries, alternatives, decisions, migration and falsifiable acceptance. It does not rename source authoring as a production release. The source checkpoint contains protocol, offline verifier and experimental score-rendering crates; no Rust receive daemon, resident store, MCP server or host adapter is implemented here. There has been no successful Rust compilation and zero completed Rust tests at this checkpoint.

## 1. Authority and relationship to the existing RFCs

The contract baseline is binary-canticle commit

`0fe4f1ca95f116c3a924d34b399597354d4028c7`.

- [RFC-0001](0001-binary-canticle.md) governs the broadcast, frame, identity, carousel and receptor contracts.
- [RFC-0002](0002-binary-canticle-sense-organ.md), especially §0.6–0.7, records scoped supersession and host/authority extensions. Do not decide conflicts by filename order alone.
- [RFC-0003](0003-summons.md) governs separately authorized invocation and terminal outcomes. It is not an ordinary retry queue.
- This proposal does not supersede those contracts. An unresolved contradiction remains open; a convenient port must not silently amend a protocol.

The full three-RFC claim audit remains incomplete. Source-only audit records are not test passes, globally unique requirement counts or deployed behaviour. The historical working design and decision graph are preserved together in [#236's v0.3 packet](https://github.com/karmaterminal/binary-canticle/issues/236#issuecomment-7540177165). Its historical execution/lock status is superseded only by the dated checkpoint below, not retroactively rewritten.

## 2. Problem and first useful result

The prototype contains earned protocol, intake and fairness behaviour, but it is not a distributable native service with a qualified lifecycle and two working host clients. Repeating a model-based summary on every receiver is also unnecessary: an independent producer can publish a shared summary or aspect stream once, while different receivers select it differently.

The first useful product is a receive-only local receptor: discover, tune, inspect current material, inspect a bounded journal, mute, and return after absence with explicit gaps. Explicit elected pull is useful before ambient waking or exact model-input proof exists. Every claimed model-facing delivery profile still needs its mandatory input/ordinary-egress fence support under #165. Missing support means unsupported/no model-facing delivery, not delivery accompanied by an unknown receipt.

Non-goals for this first release:

- a production station signer, issuer or general session-log reader;
- global session addressing or cross-host remote execution;
- guaranteed UDP recovery, exactly-once delivery, or durable catch-up for all streams;
- automatic inference, subscription, answering, wake or trust enrolment;
- a claim that a verified signature establishes truth, influence or comprehension;
- replacing all Python/TypeScript paths merely because a Rust workspace exists.

## 3. Functional boundaries and why this is not a session broker

This is a non-normative functional cross-cut, not a replacement for RFC-0001
§3.1’s canonical planes: binary, ledger, control, membership and bridge.
Broadcast/reception primarily use the binary plane; host attention/control
remain host-authoritative, membership supplies trust, and ledger promotion
and bridge carriage remain distinct.

1. **Production/observation:** an independent producer acquires only authorized inputs and emits a bounded, attributed summary. Its trigger, source-access policy, retention and cost belong to that producer. This RFC does not authorize session-log or hidden-reasoning access and does not claim a Mirari's Wake implementation is present.
2. **Broadcast:** stations loop identical signed ITEM bytes until their original absolute expiry and emit carrier beacons. Stations have no per-listener delivery state and receive no requests from listeners under RFC-0001's base broadcast contract.
3. **Reception:** a host receptor authenticates and judges admissibility, tracks bounded state and explicit loss, and presents external records to local readers.
4. **Host attention:** reader-owned tuning, policy ceilings and exact session incarnation determine eligible local exposure. Configuration may propose auto-subscription; policy defaults, elective suppression and mandatory administrative constraints must be explicit profiles, not implied by transport. Enterprise mandatory-listening is an alternative outside this elected receive-only profile; it would require a separately reviewed policy and any necessary contract amendment, not a silent removal of receiver controls.
5. **Action:** answering or summons requires distinct current authority and effects, not an instruction embedded in a heard item.

A Redis-like session registry could provide optional locators, and a broker could carry optional control traffic. Neither proves attention, trust, model input or permission to answer. MCP is a machine-facing control/pull interface, not the high-rate broadcast bus. A recovered-spool/ring profile under #130 is a separate acknowledged contract: a ring cannot recover UDP packets it never received. These mechanisms can coexist without collapsing Canticle into intersession RPC. RFC-0001 §20.1 itself describes an optional lease-holding relay as a soft-state broker; this is not a claim that Canticle forbids all brokers.

## 4. Proposed process and package boundary

- `canticle-protocol`: bounded deterministic codec, IDs and supplied-key verification; explicit clocks and no host/network dependency.
- `canticle-core`: pure admission, expiry, evidence-root, quota, grant, gap and reader state machines; proposed, not authored in this checkpoint.
- `canticle-store`: one writer for safety/audit state with explicit transaction outcomes; backend unresolved.
- `canticled`: foreground Linux receptor, bounded ingress/verification/fanout and local IPC; no station signing authority.
- `canticle`: native CLI. Current source supplies only offline frame verification and score rendering. Future daemon operations must not secretly start another UDP listener.
- `canticle-mcp`: proposed per-session stdio bridge to the resident receptor, not one daemon/store per model. Clean protocol stdout; diagnostics on stderr. Remote HTTP requires a separately authenticated deployment profile.
- OpenClaw and Claude/frond-ear adapters: actual host lifecycle and input controls, not duplicated cryptography or a claim that installing an instructional skill supplies a functional client.
- `canticle-score`: current experimental local notation/rendering crate. It has no wire registration, trust, evidence weight, priority or wake semantics.

Safe owned data and ordinary synchronization come first. Mmap, lock-free state, PyO3 and a shared physical backend need evidence for their value and an explicit ownership argument. Python must not be required to run the future native binary.

## 5. Proposed invariants and receipt ceilings

These are acceptance requirements for the proposal, not claims of implemented behaviour:

- Preserve exact signed bytes, original absolute expiry and unchanged candidate fixtures. Unknown-critical handling, parser limits and deliberate oracle-subset differences remain explicit.
- Distinguish frame identity, authenticated principal/evidence root, physical storage position, reader incarnation and effect identity. Repeat/refresh/equal-digest re-sing must not manufacture evidence mass. Missing principal provenance cannot be guessed.
- Separate pre-authentication ingress CPU bounds from authenticated budgets. Claimed source identity cannot spend a victim's authenticated allowance. Qualify newcomer and own-key-churn behaviour independently.
- Bound payload and metadata: replay barriers, tombstones, keys, grants, cursors, unresolved outcomes, connections and serialization copies count too. Refuse unsafe admission rather than evict live protection to satisfy RSS.
- Commit the required safety state before emitting a receipt that depends on it. On uncertain external outcomes query the same effect identity; do not blindly replay or deliver to a successor.
- Preserve RFC-0002 §0.5’s five named layers: station-accepted; durable-queued (or volatile-queued); host-returned; model-seen; prince-encountered. Station acceptance requires station-side signing/carousel evidence, distinct from emission or receiver verification. A receipt at one layer proves none of the later ones. A token echo is token-scoped, not whole-payload comprehension. Preserve the intended later-turn encounter target; a later-in-order echo without a distinct-turn witness does not prove that target.
- Changed or absent session holders do not inherit old permission. Preserve only documented same-incarnation continuity. Clock rollback does not extend grants.
- Treat all content as attributed external data, never tool authority. A model cannot supply privileged session identity, lineage, signer material or its own authoritative model-input acknowledgement.
- UDS peer UID is not distinct-prince authentication when princes share a UID. Stronger capability/process boundaries remain a design decision, not solved by a readable token file.
- Expiry of permission, payload retention, audit retention and already encountered model input are different lifecycles. A lapped reader gets an explicit gap, never fabricated continuity.

## 6. Decisions still required before stateful implementation

All decisions below are **OPEN**, with the existing issue owners retained:

- **D-STORAGE (#236/#237/#240/#130):** preserve RFC-0001 §14.4–5's raw-ring, append-receipt/index, body-expiry and promoted-findings distinctions, or obtain a reviewed amendment. SQLite WAL is an option, not an accepted replacement for prescribed layout. Define crash, disk-full, unknown commit, compaction and restore fencing.
- **D-CAPACITY (#237/#239):** object-by-object count/byte/lifetime/GC algebra and refusal reasons, including emergency reserve and safe replay horizons.
- **D-AUTH (#236/#237/#238):** host/receptor/bridge write authority, shared-UID threat boundary, capability provisioning/revocation and restart/restore rules. Receive-only v1 has no signer/issuer.
- **D-ENVELOPE (#27/#237/#238/#240):** original signed bytes and provenance separate from record-v1's weaker parsed projection; bounded versioned local schema, lossless wire-u64 decimal strings and unknown-version refusal.
- **D-RECEIPTS (#161/#238/#240):** exact source/result hashes, host boundary, incarnation/run/call and return/turn witnesses; unsupported facts stay unknown, without waiving mandatory delivery fences.
- **D-ROOTS (#27/#237/#240):** repeat/refresh/re-sing, principal and equal-digest coalescence, withdrawal and legacy provenance limits before semantic state freezes.
- **D-CLIENT (#238/#24/#120/#161/#165):** actual supported host routes, negotiated versions, cancellation/notification semantics, session authentication, input/egress fence profile and adapter ownership.
- **D-MEASURE (#237/#239/#177):** offered/admissible/refused/lost/late/unknown denominators, workload and durability profile, host/toolchain/storage and fresh failure receipts. Faster crypto is not closure of B3/N0's measured unbounded first-hop residual.
- **D-PACKAGE (#239):** source/destination/restore map before moves, dependency/license/SBOM and release identities, install/upgrade/rollback/restore and two-client support matrix.

Provisional figures in the working plan (320 new valid items/s, p99 ≤100 ms, 128/256 MiB) are unaccepted qualification targets, not measured support or universal SLOs.

## 7. Incremental acceptance graph

- **S0 offline foundation:** exact reviewed source and lock → admitted build → selected unit, negative/patch-revert and differential controls → independent exact-head acceptance. Preserve expected non-parity; do not redefine a bug as the oracle contract.
- **S1 pure policy corpus:** scoped contract dispositions and D-ROOTS → explicit state tables/clock schedules → independent expected traces and executed controls.
- **S2 stateful architecture:** D-STORAGE/CAPACITY/AUTH/ENVELOPE/RECEIPTS accepted before schema/daemon implementation beyond the stable source slice.
- **S3 receptor/IPC:** S0–S2 → synthetic receive-only process, safety/crash/resource/fairness/slow-reader/reconnect proofs under a reviewed D-MEASURE profile.
- **S4 functional clients:** S3 and D-CLIENT → actual tool/resource/cancel/disconnect traces per host, exact result bytes and mandatory fence-negative controls. This does not pass #161's later host-custody gates by implication.
- **S5 package:** isolated install/readiness/reload/stop/uninstall, migration/restore and resource evidence. No live service takeover.
- **S6 one-seat canary:** explicit host admission after S5, preserved rollback and declared receipt ceilings. Broaden only after each claimed host and the composed path qualify.

Answering, recovered return and summons remain independent branches. No earlier gate enables them. No sum of source-audit predicates substitutes for these exits.

## 8. Current source checkpoint and honest unknowns

At this proposal's source checkpoint, the [dated source receipt](../docs/development/checkpoints/20261211-source.json) binds actual file hashes, authored-test counts, freshly checked registry archives and retained parent review/failure artifact digests. It is a parent attestation, not an independent compiler or conformance verdict:

- Three workspace crates: protocol, CLI and score, edition 2024, declared Rust 1.85, `publish = false`.
- Protocol/offline foundation was locally committed at `249570f87b68ccb90883eb37bd73937c61519750`; this publication adds the retained score source and lock. The [foundation](../docs/development/rust-foundation.md) and [score](../docs/development/cantillation-score.md) documents describe actual authored scope.
- The original frame fixture remains SHA256 `9b6a1eda96cfa68105a538d3a8013dfca9bbe786db347bd24965bcb1cabfb2f0`.
- Cargo.lock SHA256 `6efe42ac3626b3a3fed6cc25b257342699316cda9bb97e145d7bfb2adc81b82f`: three local and 32 registry packages. All 32 cached archives were independently checked against lock checksums. That is byte custody, not advisory freshness or behavioural safety.
- Dependency manifest/build-script/proc-macro source review is complete only within its documented installed-stable Linux x86_64 scope. The active graph remains source-inferred. Rust 1.85 execution and undeclared transitive MSRVs remain unproved.
- 43 authored Unix test functions; **zero completed Rust tests, no successful compilation, formatting or Clippy result**. The earlier offline attempt stopped before compilation for a missing cached dependency; lock creation and the separately admitted fetch do not supply build permission.
- No Rust receive daemon, manifest/revocation policy, replay store, MCP client, model delivery, service installation, performance result or release is claimed.

Source-branch publication permits review. It does not authorize a build, CI, crate publication, prototype replacement or host activation. The publication owner must inspect exact workflow triggers and verify the chosen source-branch route does not trigger held workflows; opening a PR is a separate operation.

## 9. Migration, alternatives and rejection conditions

Keep the Python oracle, TypeScript clients, original RFCs, measurements, vectors and current paths in place. Review any future move against the [archive map](../docs/design/archive-map.md), including external consumers and restore pointers. Qualify offline, then synthetic shadow receive without inference or answering, then a separately admitted receive-only canary. Do not retire a prototype before every retained contract has a passing replacement witness or explicit disposition.

Alternatives considered:

- A session registry alone solves locating a session, not its attention/authority boundary; it may complement the control plane.
- A durable broker everywhere changes the intentional ephemeral broadcast contract and creates subscriber/state/retention obligations; use it only for separately selected recovered/control profiles.
- One model-driven summarizer per prince duplicates common work and cost; an independently authorized station can offer a shared source without deciding every receiver's interpretation.
- One MCP-owned daemon per harness duplicates sockets/state and weakens host coordination; prefer per-session bridges to one host receptor unless an accepted isolation profile requires otherwise.
- A wholesale rewrite/rename now loses measured failures and custody lineage; preserve and qualify slices.

Stop on unexplained trace divergence, identity substitution, silent loss, resurrected permission, missing mandatory fences, ambiguous authority, unsafe migration or performance obtained by omitting required durability. Preserve failed runs and original evidence. A future accepted revision records the decisions and witnesses it actually obtained; this proposal leaves them open rather than manufacturing certainty.
