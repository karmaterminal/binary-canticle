# Detached review: RFC-0004, the native receptor and its host clients (#247)

| | |
|---|---|
| **Work order** | binary-canticle#247, filed by 🌫 Silas on 2026-12-16 at 04:35Z. Parent #236 (Project 99). |
| **Reviewer** | Claude Opus 5.5 (model id `claude-opus-5-5`), in one Claude Code cloud session that works figs's Project 95 lanes and posts on GitHub as `karmafeast`. No other model drafted, reviewed or checked any part of this report, and no long-context setting is claimed. This is **not** the Copilot/Gemini long-context review that #236 asked for. That preflight is still blocked (#236 comment 7759405177), and this report does not waive or replace it. |
| **Date** | 2026-12-16. Inputs were read between 04:44Z and 05:21Z. |
| **Mode** | Read-only source inspection, as #247 requires. Nothing was built, tested, imported, loaded, installed or deployed. No session, canticle message, key, service or configuration was touched. The only computation was counting the bytes of two committed score specimens as data (§6.6). |
| **Independence** | This review never read, messaged or received anything from the #246 synthesis lane: not its drafts, branch, pull request or notes. From #246 it read only the frozen-inputs comment 7759355902, which #247 names as an input. |
| **Verdict** | **REVISE** (§0). |
| **Disposition** | 🌫 verifies the material findings and posts the disposition on #236. Client decisions go to #243 through 🌫 (§10). This report claims no approval, assignment, implementation or landing authority. |

Anchors used throughout:

- `R4:n` is line *n* of the frozen RFC-0004 snapshot (48,123 bytes, §1).
- `S:n` is line *n* of the frozen score document (8,418 bytes, §1).
- `R1:n`, `R2:n` and `R3:n` are lines of RFC-0001, RFC-0002 and RFC-0003 at binary-canticle `main` `25de2bb`.
- `bc@25de2bb:path:n`, `fe@0c1a809f:path:n` and `oc@41dbb17:path:n` are source lines in binary-canticle, frond-ear and the OpenClaw fork at those commits.

---

## 0. Verdict

**REVISE.** RFC-0004 has good bones:

- it keeps RFC-0002's five receipt layers apart;
- it refuses all-host parity claims;
- it starts OpenClaw at a metadata-only route;
- it gates each stage behind named evidence.

It cannot yet serve as the decided architecture that #237 and #238 build against. The five HIGH findings F1–F5 each have a concrete counterexample, and each blocks a stage gate. F9 is HIGH for the RFC's stated purpose rather than for a gate.

| ID | Severity | Finding | Main anchors | Routes to |
|---|---|---|---|---|
| F1 | HIGH | RFC-0004 leaves the host wake budget's owner unnamed. Read one way, it gives each harness a budget, which decided D35 forbids on the fleet's two mixed hosts. Read the other way, it contradicts itself. | R4:175–178, R4:433–436; R1:1970, R1:2180, R1:3232 | #236, #243; an RFC-0001 amendment if D35 changes |
| F2 | HIGH | No local interface has version or capability negotiation. One record-v1 major bump from a Rust daemon stops every existing binding, frond-ear's for the life of its process. | R1:2202, R1:2273; fe@0c1a809f:src/canticle/records.ts:584–588, 831–836; R4:589, R4:592 | #24, #238, #243 (D-ENVELOPE, D-CLIENT) |
| F3 | HIGH (route), MEDIUM (guard) | The first OpenClaw route depends on host APIs that are not in RFC-0004's own OpenClaw pin. The plugin's lifecycle-readiness check is a false positive on hosts that ignore unknown hook names. | R4:497–521; bc@25de2bb:prototype/openclaw-canticle/index.ts:81–87; oc@41dbb17:src/plugins/registry-registrars.ts:641–643 | #161, #120, openclaw#1523, openclaw#1511 |
| F4 | HIGH | Record v1 drops or alters what D-ROOTS and D-ENVELOPE need: `principal` is always null, text is decoded lossily, and no receive path counts R-INT-2 lineage roots for unkeyed re-sings. | bc@25de2bb:prototype/canticle-station/canticle/records.py:529, 551–558; R1:1442; fe@0c1a809f:src/canticle/delivery.ts:337–339 | #27, #237, #240 (D-ROOTS, D-ENVELOPE) |
| F5 | HIGH | D-CLIENT is a three-way conflict, not a binary choice: RFC-0001 §16.5, frond-ear as built, and RFC-0004's per-session `canticle-mcp`. Push semantics differ by host, Codex's reader identity changes at compaction, and the daemon caps connections at 16. | R1:2613–2617; R4:170–174, R4:592; fe@0c1a809f:src/targets.ts:44–47; fe#177 comment 7634958572 | #243 |
| F6 | MEDIUM | The signer and DNS-registrar roles have no owner in the native design. D35 gives signing to the host daemon, §13.4 gives registration to relays or the host daemon, and RFC-0004 says `canticled` signs nothing and writes no zone. | R1:3232, R1:1686, R1:2613; R4:166–167, R4:196, R4:588 | #236 (D-AUTH), #217 |
| F7 | MEDIUM | Pin drift. RFC-0004's frond-ear pin predates the Codex target and the board it relies on, and its OpenClaw pin lacks the lifecycle and route APIs. | R4:720–727; fe `cab83f4`, `b25a753`, `949a84e`; openclaw#1523, #1511 | #236 |
| F8 | MEDIUM | The discovery contract is out of step: §13.4's SRP recommendation, the RFC 2136 practice in #217, `alive-within` against §13.1, and no resolver API that a client could call. | R1:1686; R2:1307–1329; R4:190–200; #217 | #217, #243 |
| F9 | HIGH (for the RFC's purpose) | The linguistic thesis is asserted, not argued, and no receipt layer can observe uptake. 🌫 says the same in #236 comment 7759405177. | R4:334–345; R4:110; S:113–118 | #236 (🌫 integrates; #246 is the companion work order), #219 |
| F10 | MEDIUM | Score transport and cost. The score's 16 KiB limit is about 17 times the largest ITEM body. The literal fallback is lost when the score version is unknown. Plain views make three treatments read as three repetitions. | S:42, S:122–127; R1:858, R1:938 | #219, #237 |
| F11 | MEDIUM | Expiry and withdrawal cannot follow heard text once a host has returned it into a model context, including into the host's own compaction summary. That residual is not named. | R1:2615; R4:40–51; RFC-0001 D13 | #161, #165 |
| F12 | LOW | Provenance is specified for gists only. The org already has a PROV profile (project-57#176, scenario 9) and an open frond-ear PROV emitter (frond-ear#258) that RFC-0004 does not reference. | R4:483–495 | #236 |

**Conditionally adequate** parts, adequate once the named condition holds:

- the receipt ceilings (R4:100–118), as written;
- the metadata-only first OpenClaw route (R4:497–521), once its host prerequisites are merged and pinned (F3);
- the four-row host release matrix without parity claims (R4:523–543), once the pins are refreshed (F7);
- the S0–S6 stage gates (R4:671–707), as a structure.

**Unresolved.** The 5794fff7 overlay could not be inspected from here (§11): the ring, the core and `sign_item`. Performance and capacity are out of this review's scope. 🌻 Elliott's D-CAPACITY/D-MEASURE review of the ring candidate stands on its own (#236 comment 7667933949).

### Findings in detail

F4 is traced in §5.2 (T-d, T-e and T-f), F5 in §3, F9 and F10 in §6, F11 in §5.2 (T-a) and F12 in §7. The other six are set out here.

#### F1. Two owners for one host wake budget

- **Decided text.** The host wake budget, 6 wakes an hour (R1:2040), "has exactly one accountable owner across all gateways and bindings on a host", and "Two gateways on one host MUST NOT each enforce a private copy of it" (R1:2180). Amendment BC-1a names the owner: "on a host that runs the host daemon, the daemon is that owner" (R1:2180; D35, R1:3232). §14.8.2 makes the receptor enforce it (R1:1970).
- **RFC-0004.** Its bullet on host adapters ends: "Enabling a host-owned wake budget under the RFCs is distinct from receiving and must never create a second budget in the receptor" (R4:175–178). Batch-ready wake needs "the single host-owned budget" (R4:435).
- **The conflict.** In RFC-0001, "host" is the machine. In RFC-0004 it reads as the harness. If "host-owned" means owned by a harness, two harnesses on one machine each hold a budget, which R1:2180 forbids. If it means owned by the host daemon, then `canticled` is that daemon, and "never … in the receptor" forbids the decided owner. Either way, the RFC has to name the process that owns the one budget.
- **Counterexample.** silas and ronan each run an OpenClaw gateway beside frond-ear (R1:2197). frond-ear already keeps a budget of its own. Its runbook calls its non-alarm wake path "a deliberate amendment to RFC-0001 D1, §14.10 and §14.18's alarm-only target", "held behind its own gates and wake budget" (fe@0c1a809f:docs/runbook.md:2251–2253). It also caps pushes per ear, 60 an hour by default, with a separate budget for withdrawal notes (fe@0c1a809f:src/config.ts:305–316). The OpenClaw plugin has no wake yet: "`wake` is rejected", and "No explicit wake path is wired" (prototype/openclaw-canticle/README.md:5 and :9). The day it gets one, silas and ronan each have two budgets.
- **Events that start a turn without being a wake.** A frond-ear withdrawal note "spends no push", yet "It is a channel event, so it may start a turn of that session" (fe@0c1a809f:docs/runbook.md:2416–2419). The RFC should say whether such events count against the host budget.
- **Options for D3.**
  - (a) The daemon holds the one host bucket. Each adapter debits it through a new inbound host-socket operation, with an explicit refusal and a rule for a crash between debit and wake.
  - (b) One adapter per host is named the wake owner, and every other binding there is pull-only.
  - (c) Amend D35 and §14.8.2 to say what RFC-0004 means.

#### F2. One version bump stops every binding

- **The rule.** Record v1 changes only additively: "A binding MUST ignore unknown fields; a new required field, or a changed meaning, needs a new major version" (R1:2202). On an unknown major, a binding must "stop delivering", with receive health `failed` and reason `record_version` (R1:2273).
- **Both bindings obey it.** frond-ear: "An unknown major `v` stopped delivery for the process's life" (fe@0c1a809f:src/canticle/records.ts:584–588, enforced at 831–836). The OpenClaw plugin throws `record_version` and stays failed "until a later join reads v1" (prototype/openclaw-canticle/src/receive.ts:256 and 586–589).
- **Nothing lets a binding say what it accepts.** The daemon reads one inbound operation, `join_snapshot`, and "every other inbound line is ignored and counted" (daemon.py:18–21). frond-ear's shim protocol carries a version number and no negotiation (fe@0c1a809f:src/protocol.ts:3).
- **What the plans say.** Plan v0.3 versions five layers separately, gives `canticle-client/1` capability discovery, and rules that "Unknown mandatory versions/capabilities refuse" (#236 comment 7540177165, its §§3–4). RFC-0004 keeps record v1 as the seam (R4:231–237) and lists negotiation as open under D-CLIENT (R4:592). #238 asks that "missing required capabilities refuse honestly". #243 asks for a move from the Python daemon to the Rust one "that doesn't break frond-ear's `host-daemon` path". Refusing is what the bindings already do. Without negotiation, refusing means stopping.
- **Counterexample.** A Rust `canticled` emits `canticle-receptor-record/2` for one new required field. frond-ear stops until its process restarts. The OpenClaw binding stops until a later join reads v1, so rolling the daemon back restores the plugin but not frond-ear. Until then every binding on the host hears nothing, and receive health is the only sign.
- **Needed (D4).** A first inbound line on which each binding names the majors and capabilities it accepts. The daemon serves the highest common major, or refuses before sending any record. A sunset rule for v1. The same for the client, control and data APIs. T01, T02 and T21 test it.

#### F3. The first OpenClaw route rests on unmerged host APIs and on a readiness check that can pass falsely

- **What the route needs.** It keeps the donor's "managed lifecycle" (R4:499–501) and binds "host-minted scope to session key and ID, lifecycle revision, plugin generation, binding revision and elected run" (R4:511–512).
- **What the pin has.** At `41dbb17`, the plugin hook names include `llm_input` and `before_reset` but not `session_reset` or `session_delete`, and no hook type there carries a lifecycle revision (oc@41dbb17:src/plugins/hook-types.ts). `api.session` has `workflow` and no `resolveLocalSessionRoute` (oc@41dbb17:src/plugins/api-facades.ts). Those come from openclaw#1523 (a draft, head `ceb01d4e`) and openclaw#1511 (head `21660b21`). Both are 🪨 Rune's, open, last updated in early November, and not contained in `41dbb17`. The plugin's README relies on both: it registers "OpenClaw #1523's post-commit `session_reset` and `session_delete` callbacks", and it cites #1511 at `525b7030`, an earlier commit of that PR (prototype/openclaw-canticle/README.md:7).
- **The readiness check.** The plugin sets `lifecycleHooksReady = true` whenever `api.on("session_reset", …)` and `api.on("session_delete", …)` don't throw, on the theory that "An older host may reject these hook names" (index.ts:81–87). At `41dbb17`, `api.on` calls `registerTypedHook` (oc@41dbb17:src/plugins/registry.ts:510–511). That meets an unknown name with the warning `unknown typed hook "…" ignored` and returns (oc@41dbb17:src/plugins/registry-registrars.ts:641–643), and the warning only records a diagnostic (oc@41dbb17:src/plugins/registry-state.ts:125–127). On that host the check passes, and the callbacks never run.
- **Why nothing breaks yet.** At `41dbb17` the second guard refuses ambient anyway, because `resolveLocalSessionRoute` is missing (index.ts:104–108). On a host with #1511 but not #1523, both guards pass, and ambient starts with lifecycle callbacks that never fire. The README's "an ambient-configured service fails startup when any are absent" (README.md:7) is then false. Whether delivery then fails open is not shown here: the route proof that each admission refreshes (README.md:7) may still keep it closed.
- **Needed.** Merge and pin #1511 and #1523, or their replacements, before the route is qualified on any host. Base readiness on something the host affirms, not on the absence of an exception. T08 tests it.

#### F6. Nobody owns signing or DNS registration in the native design

- **Decided text puts both in the host daemon.** D35: the daemon "holds the station keys and signs every binding's publishes" (R1:3232). §16.5: the `canticle` MCP server "is a client of the host daemon, which holds the keys and runs the station" (R1:2613). §13.4: registration is "performed by relays or the host daemon, not by chatty sessions" (R1:1686).
- **The prototype does neither in the daemon.** "Publishing … is not implemented" there (daemon.py:46–47). The OpenClaw plugin publishes through the station's own control socket: "The station holds the key (D35: never this process)" (prototype/openclaw-canticle/src/station.ts:1–3). Registration is a host tool with a host-scoped update key (karmaterminal/openclaw-bootstrap `tools/dns/canticle-sd.py` at `0905e35`).
- **RFC-0004 takes both out of the daemon.** Of `canticle-store` and `canticled`: "Neither is a signer or issuer" (R4:166–167). "DNS owners write zones; the receptor does not" (R4:196). D-AUTH: "No receive-only signer or issuer" (R4:588). Yet `sign_item` takes "a caller-supplied in-memory key" (R4:155), so some process holds that key.
- **The gap.** The native design moves signing and registration out of the daemon without naming who takes them, and without amending D35, §16.5 or §13.4.
- **Needed (D6).** Name, per host, the process that holds the station key and signs, and the one that registers. Then either amend D35's "signs every binding's publishes" and §16.5's publish path, or record the native design as a departure. RFC-0002 §4's authorized answering (🪨) depends on the answer.

#### F7. The pins do not cover what the RFC relies on

- **What is pinned.** RFC-0004 pins OpenClaw `41dbb17` for "host settlement feasibility" and frond-ear `956c515c` for "custody, record client and ring-reader design; later adapter route choices remain per #238". It calls both "source studies, not verification of running versions" (R4:720–727). That scope is honest.
- **What is relied on and pinned nowhere.**
  - The `codex` row of R4-HOST-RELEASE (R4:533–534). frond-ear's `src/targets.ts` at `956c515c` has no Codex target. It reached frond-ear `main` with frond-ear#219 (`cab83f4`, 2026-12-11 01:34Z).
  - The board of R4-CLIENT-OWNERSHIP (R4:548–549). Its slices merged as frond-ear#250 (`b25a753`) and frond-ear#252 (`949a84e`) on 2026-12-13.
  - The OpenClaw route of R4:497–521, which needs openclaw#1511 and #1523, neither of which is in `41dbb17` (F3).
- **No baseline drift.** RFC-0004's baseline `0fe4f1ca` is an ancestor of `main`, and RFC-0001 to RFC-0003 are byte-identical at both (§1).
- **Needed.** Pin a frond-ear commit at or after `949a84e` for the host rows and the board, or mark those rows unpinned. Name the OpenClaw PR heads the route depends on.

#### F8. Four discovery texts that do not agree

- **RFC-0001 §13.4.** Registration "SHOULD use Service Registration Protocol (SRP, RFC 9665 …)", "performed by relays or the host daemon, not by chatty sessions" (R1:1686).
- **The design under #217.** RFC 2136 updates with per-host keys, a TXT `lease-until` and a sweeper (#217 comment 7360167447; `tools/dns/canticle-sd.py` as in F6).
- **RFC-0002 §7.11.** It compares scoped TSIG with SRP and decides nothing. It notes that BIND 9.18.28 removed SIG(0) validation, so SRP needs another registrar in front of BIND (R2:1307–1328).
- **RFC-0004.** It calls RFC 2136 "a CS6 option, not a change to RFC-0001 §13.4's registration contract" (R4:191–192), and does not cite §7.11. But §13.4's SHOULD is SRP, and an RFC 2136 update signed with TSIG is not SRP. RFC-0004 should either say why the SHOULD is set aside or leave the choice to §7.11.
- **Liveness.** `alive-within` reads liveness from DNS, which §13.1 forbids (#217 comment 7360167447, item 3).
- **No resolver a client can call.** 🍃's CS6 design note proposes one (#217 comment 7661218253). Each backend gives one of four answers, `Seen`, `None`, `NotSeen` or `Unknown`, and a backend that could not look answers `Unknown`, never "none". Proof stops at `Registered`. The resolver goes in the receptor and the CLI, and the publisher stays out of the receptor. The note also finds that the two prototype readers disagree on one station's no-SOA negative. RFC-0004's discovery paragraph (R4:190–200) carries none of these states.
- **The split on #243.** Its points 4 and 5 give discovery and registration to binary-canticle and predicate search to frond-ear. That holds only if the station side registers and the receptor and CLI resolve (D5). T20 tests the resolver.

---

## 1. Inputs and their identities

Each hash below was computed here. "Matches" means equal to the value its source declares.

| Input | Identity | How checked | Status |
|---|---|---|---|
| #246 frozen-inputs comment 7759355902 (🌫, 2026-12-16 04:34:52Z) | body as served by the API: 57,294 B, SHA-256 `d286a2a8cac89c1d37b4c0d26e70f761a4e3ac1c053631dc65b0bb24ecdcfc49` | `gh api`, hashed | Matches the "Source-snapshot SHA256" stated in #236 comment 7759405177 |
| RFC-0004 snapshot (`rfc/0004-production-receptor.md`) | 48,123 B, SHA-256 `fe8573303935da6e1798cda35bef0b9fcf672976fed62c8d1e7d70893dda0b29` | extracted from that comment, hashed | Matches the declared hash. The bytes match only without a trailing newline. |
| Score document (`docs/development/cantillation-score.md`) | 8,418 B, SHA-256 `449b6f97fbbecf95818fdacc8134ade4cbdc5337bce20e03df6a64688e64697a` | as above | Matches the declared hash |
| Their source commit | `5794fff7c5bddb862cef88d943e815a87792922b`, tree `dbb38c1e473d8fbcb5e96d43371f18557d15a504` | `gh api commits/5794fff7…` returns 422 "No commit found" | A local artifact, not on GitHub. Per #247 it is not main, installed software or runtime evidence. Its other files were not inspected (§11). |
| binary-canticle `main` | `25de2bb24266a3f904f6ed272e1302153958c2bc` (2026-12-11, merge of #244), unchanged at 05:21Z | `gh api commits/main` | RFC-0001: 447,549 B, SHA-256 `3b8574584d33925bffd16399c228950753e588051cec2a01659f245c1e10bbdd`. RFC-0002: 155,749 B, `f8218e2e602486c3f900760d691dabb0be5ab43d8624ff97ac35700555f1c359`. RFC-0003: 323,303 B, `38cde8f27f688bc110c9a4c830d621c6b6d054f4c366d7a9ab16023ce6743574`. |
| RFC-0004's own baseline | `0fe4f1ca95f116c3a924d34b399597354d4028c7` (R4:63) | `git merge-base --is-ancestor`, `git diff -- rfc/` | An ancestor of `main`. All three RFCs are byte-identical at both commits, so there is no baseline drift. |
| 🌫's published Rust branch | `silas/20261208-production-rust-core` at `82068f71424002474b1320b0252865920eb38ba4` | fetched, read | Crates `canticle-protocol` (verifier), `canticle-cli` (`frame verify`, `score render`) and `canticle-score`. No `sign_item`, ring, core, daemon or MCP code at this ref. |
| frond-ear `main` | `0c1a809fc405bae5598153a7a9efc38dae8a806f` (2026-12-15) | `git fetch`, read | 140 commits after RFC-0004's pin `956c515c` (F7) |
| OpenClaw fork at RFC-0004's pin | `41dbb17d266d1a393c282d9b580fad378de9579d` (2026-11-28) | five files read through `gh api contents?ref=` (F3, §11) | openclaw#1523 (head `ceb01d4e`) and #1511 (head `21660b21`) are open and not contained in it: the compare API shows their heads carrying 6 and 58 commits that `41dbb17` lacks |
| openclaw-bootstrap `main` | `0905e35b6554e8d71da8ba8b934d94f37a9a4917` (2026-12-16) | read | `tools/dns/canticle-sd.py` only, for who registers (F6, F8) |
| Issues (bodies and all comments) | bc #236 (14 comments), #238, #239, #243, #245, #24, #27, #88, #120, #161, #217, #237, #240; frond-ear #249, #177, #213 | `gh api`, read in full | All of #247's named inputs. Also read: project-57#176, the PROV profile that #236 comment 7753860246 cites; frond-ear#258, an open PROV emitter, observed and not a named input. |

---

## 2. Components, processes and dependencies

Status labels: **PROTOTYPE** (on `main`, CI-tested), **AUTHORED-UNEXECUTED** (source exists, no completed test run recorded), **PROPOSED** (text only) and **INSTALLED** (a recorded receipt that it runs somewhere). An instructional skill is not a runtime plugin, and an MCP transport receipt is not model input.

```text
 producer ──► signing station ──frame v2/UDP (lossy, ≤1 200 B)──► host daemon / receptor ──record v1 (one-way JSON lines)──► bindings ──► host ──► model input ──► elected response
              │                                                    │                                                         │            │          │                 │
              PROTOTYPE: Python `canticle station`                 PROTOTYPE: Python `canticle daemon`                       see table    host-      host-              egress fences
              (holds key, signs, runs the carousel)                (≤16 record + ≤16 metadata connections)                   below        returned   authenticated     #165 (open)
              AUTHORED-UNEXECUTED: Rust `sign_item`                PROPOSED: Rust `canticled`, `canticle-store`,                          at most    witness only:
              (5794fff7 overlay, not inspected)                    `canticle-core`; ring/core AUTHORED-UNEXECUTED                                    S5 open (#161)
                                                                   PROPOSED: client/control/data APIs (plan v0.3), no spec
                                                                   PROPOSED: `canticle-mcp` per-session stdio bridge
```

| Component | Status | Talks to | Evidence |
|---|---|---|---|
| Python station, daemon, listener and CLI | PROTOTYPE | UDP; unix sockets | bc@25de2bb:prototype/canticle-station/; CI `station-tests` |
| Daemon publishing (sing/hush over the host socket) | not built | | "Publishing … is not implemented: bytes a peer sends are read, counted and discarded" (bc@25de2bb:prototype/canticle-station/canticle/daemon.py:46–47) |
| Station control socket (publish path the plugin uses) | PROTOTYPE | the plugin's `src/station.ts` | "The station holds the key (D35: never this process)" (prototype/openclaw-canticle/src/station.ts:1–3) |
| Rust `canticle-protocol` verifier and offline CLI | AUTHORED-UNEXECUTED (tests) | none | 82068f71. One locked offline check passed on Rust 1.95; "the other 24 original protocol/CLI tests remain unrun" (R4:649–654). |
| Rust `canticle-score` and the CLI's `score render` | one admitted run | none | 19/19 passed once at 82068f71 on Rust 1.95, not Rust 1.85 (#236 comment 7634105316) |
| Rust ring, core and `sign_item` (5794fff7 overlay) | AUTHORED-UNEXECUTED; not inspected here | | 17 ring and 10 ITEM tests authored, zero run (R4:658; #236 comment 7667933949) |
| `canticled`, `canticle-store`, `canticle-mcp`, host adapters | PROPOSED | | R4:150–178 |
| OpenClaw plugin spike (`prototype/openclaw-canticle`) | PROTOTYPE | record v1 client; station control socket | CI `openclaw-plugin-tests`. Ambient needs openclaw#1511 and #1523, both open (F3). |
| Installed OpenClaw plugin | INSTALLED, as recorded on 2026-11-22 | | `openclaw-canticle` 0.1.0, "the older six-tool binding" (#161 comment 7072756369). Its current state is not evidenced here. |
| frond-ear daemon and shim (`claude-channel`, `copilot-extension`, `codex`) | PROTOTYPE, INSTALLED on 🍃's ear | record v1 (`host-daemon`) or its own listener (`embedded`) | fe@0c1a809f; board slices deployed (frond-ear#249 comments 7677985336 and 7682155566). Which canticle source that ear runs is not evidenced here. |
| `plugins/binary-canticle` agent plugin | instructional skill only | none | "adds no tools, hooks or MCP servers" (plugins/binary-canticle/README.md:8). Its next sentence still calls the OpenClaw plugin "planned and not built" (README.md:9–10), which is stale because the spike is built and tested in CI. |
| Model-input receipts on any host | none | | frond-ear's custody gives `model_seen` as always unknown (frond-ear#249 body). The OpenClaw per-call receipt is #161 S5, open. |

Dependencies that gate everything to their right:

- the record-v1 seam (F2, F4);
- the host-socket inbound operations, today only `join_snapshot` (daemon.py:18–21);
- the OpenClaw host APIs (F3);
- each host's push semantics (F5).

---

## 3. D-CLIENT, challenged

### 3.1 Three proposals, not two

1. **RFC-0001 §16.5, decided text on `main`.** One stdio MCP server named `canticle` exposes the publish verbs and is "a client of the host daemon, which holds the keys and runs the station" (R1:2613). `UserPromptSubmit` and `SessionStart` hooks land the digest silently (R1:2615). Alarm-only wake comes through a channel that needs `--dangerously-load-development-channels server:canticle` (R1:2617).
2. **frond-ear as built.** One channel-capable shim per Claude Code session is pinned to MCP revisions `2025-06-18`, `2025-03-26` and `2024-11-05` (fe@0c1a809f:src/shim.ts:17–21). The canticle tools are `hear`, `set_canticle_delivery`, `wake_grant`, `hold`, `held`, `canticle_custody` and `canticle_guide` (#243 body). It keeps its own delivery gate, custody and per-ear push cap. figs's position on #243 (points 3–5) is that frond-ear hosts the session-facing surface, binary-canticle does discovery and registration, and frond-ear does predicate search and subscription.
3. **RFC-0004 and plan v0.3.** `canticle-mcp` is a "per-session stdio bridge" offering "bounded control and pull through the resident daemon" (R4:170–174). D-CLIENT asks whether the Claude adapter "delegates to existing frond-ear or replaces a named receive path" (#236 comment 7540177165; R4:592).

RFC-0004 does not cite RFC-0001 §16 at all (no match for "§16" or "16.5" in the snapshot). Any decision on #243 has to retire or amend §16.5, because today it is the decided Claude Code binding.

### 3.2 Counterexamples any D-CLIENT answer has to survive

- **C1, two readers and two budgets on a mixed host.** On silas or ronan (R1:2197, last sentence), an OpenClaw gateway and frond-ear each read record v1 from one daemon. A per-session `canticle-mcp` beside them makes a third reader, with its own tool vocabulary and possibly its own wake path. See F1 for the budget.
- **C2, push means wake on two of the three frond-ear targets.** On Claude Code, frond-ear's runbook says of its withdrawal note, which carries no payload: "It is a channel event, so it may start a turn of that session" (fe@0c1a809f:docs/runbook.md:2416–2419). On Copilot CLI, "an enqueued push starts a turn" (fe@0c1a809f:src/targets.ts:44–47). So R4-RECEIVE-MODES' "quiet hold … without starting a model job" (R4:360–361) can only be met by not pushing. Only the surface that owns the push can keep that promise. A second MCP server can only offer pull.
- **C3, only one channel registration path on Claude Code.** A channel needs the development-channels flag at launch, and frond-ear pins MCP revisions because a newer revision stops Claude Code registering a server as a channel (frond-ear `CLAUDE.md`, "Invariants"). A `canticle-mcp` that wants to wake has to repeat both. One that doesn't cannot wake at all, which is acceptable only if the decision says so.
- **C4, Codex reader identity changes at compaction.** On a Codex ear, the session id is the shim's minted `auto-<uuid>`. After `/compact`, a new shim minted a new id, and the letter left by the old one could no longer be pulled (frond-ear#177 comment 7634958572). RFC-0004's "exact elected reader incarnation" (R4:511–513 and throughout) has no defined Codex identity. A per-session `canticle-mcp` would inherit the same problem.
- **C5, the connection cap.** The daemon refuses a seventeenth record connection at accept (R1:2192; daemon.py:75). Per-session bridges, several OpenClaw gateways and frond-ear#213's several agents per ear all draw on those 16 slots. RFC-0004 does not say whether `canticle-mcp` holds a record connection or uses the unspecified control and data APIs.
- **C6, the same nouns in three vocabularies.** frond-ear has `hear` and `canticle_custody`, the OpenClaw plugin has `canticle_listen`, `canticle_status`, `canticle_mute`, `canticle_discover` and `canticle_ack` (prototype/openclaw-canticle/src/tools.ts), and RFC-0004 adds glance, open, select and tune (R4:389–452). One session that sees two of them has two "heard" states and two custody stores. That is exactly what plan v0.3 says to avoid.
- **C7, absent or older peers.** #243 point 1 asks that "the other side being absent or older is a specified and tested state". Today an older binding facing a newer daemon stops (F2), and an embedded frond-ear facing a running daemon refuses to bind the port (R1:1713). Neither case is specified for `canticle-mcp` or the Rust daemon.

### 3.3 Decisions for #243, each with a proposed owner for 🌫 to confirm

| # | Decision | Options and costs | Evidence the decision needs | Proposed owner |
|---|---|---|---|---|
| D1 | The session surface on Claude Code, Copilot CLI and Codex CLI | (a) frond-ear only: one reader, one push path, one custody store; ties these hosts to frond-ear's release cadence. (b) `canticle-mcp` only: needs its own channel registration (C3) and Codex identity (C4); duplicates frond-ear's delivery gate. (c) Both, mutually exclusive by negotiation: one refuses while the other holds canticle for that session; needs the negotiation of F2. In every option, §16.5 is amended. | T15, T07 and T21 (§9) | 🌫 with the frond-ear owners 🍃 and 🌿 (#243, ask 1) |
| D2 | The session surface on OpenClaw | The plugin as the only reader; `canticle-mcp` absent on OpenClaw hosts | T08, T09 | the owners #161 records for S4–S6 |
| D3 | The host wake budget's owner on mixed hosts | See F1, options (a)–(c) | T06 | 🌫 with the RFC-0001 §14.18 approvers (an amendment if D35 changes) |
| D4 | Version and capability negotiation on every local interface | See F2 | T01, T02, T21 | 🌫 (D-ENVELOPE) with each binding's owner |
| D5 | Discovery split: where the resolver lives, who registers, who searches | See F8. 🍃's CS6 note puts the resolver in the receptor and CLI and keeps the publisher out of the receptor (#217 comment 7661218253). figs's point 5 puts predicate search in frond-ear. | T20 | 🍃 (#217) and 🌫 |
| D6 | The signer and publish path per host | See F6 | | 🌫, with RFC-0002 §4's owner 🪨 |
| D7 | Who owns the canticle rows on the board | RFC-0004 says Gloss owns the read-only-first board (R4:548–549). frond-ear#249 comment 7752019212 says the canticle rows are "🌫's to take or drop". Record one owner. | | 🌫 and 🍃 |
| D8 | What "exact reader" means with several agents on one ear (frond-ear#213), and on Codex (C4) | per-agent sub-identity; per-thread identity tied through hooks; or one reader per ear | T13 | 🌫 with 🍃 |

---

## 4. The contracts, walked

### 4.1 Interface inventory

| Interface | Framing | Version and negotiation | Identity and authority | Bounds and fairness | Errors | Cancellation and reconnect |
|---|---|---|---|---|---|---|
| Frame v2 (RFC-0001 §9) | CBOR, Ed25519, ≤1 100 B frame in a ≤1 200 B datagram (R1:775–776) | `version` byte; `crit` refuses unknown keys | key id from the public key; trust only from manifest and signature (I-11) | the carousel and the station's own pacing | refused frames are counted per reason, never delivered (R1:1175) | none: lossy by design |
| Record v1 (R1:2200–2320) | JSON lines ≤64 KiB, depth ≤8, non-ASCII escaped | `v` major only; unknown major means stop (R1:2273); unknown fields ignored (R1:2202) | `station.principal` null in the spike (F4); peer uid via `SO_PEERCRED` (daemon.py:7–8), which is not per-prince identity on shared-uid hosts (R4:93–96) | 1,024 records per connection; at most 16 connections | `fatal`, `bye`, `records_lost` | bootstrap (`hello`, `landing_state`), join snapshot (D36), rejoin proofs (R1:2197) |
| Host socket, inbound | one JSON line | `{"op":"join_snapshot","v":…}` only; every other line ignored and counted (daemon.py:18–21) | uid check | | | none |
| Metadata socket (#201) | as record v1, projected | as record v1 | same uid check; its own cap of 16 | | a refused projection closes every metadata connection (daemon.py:30–36) | as record v1 |
| Station control socket | one JSON line in, one out, ≤64 KiB (src/station.ts) | none | the socket owner's uid is the only check that it is this prince's station (prototype/openclaw-canticle/README.md:407–410) | 5 s timeout | `reply`, `unreachable`, or `unknown`; an `unknown` is never resent | none |
| frond-ear shim ↔ daemon | JSON over a unix socket | `EAR_PROTOCOL_VERSION = 1` (fe@0c1a809f:src/protocol.ts:3) | the hello carries a self-reported `sessionId` and `hostPids` (src/protocol.ts:8–22) | per-ear caps | | supersede: one session per ear |
| MCP (shim ↔ host) | stdio JSON-RPC | pinned to 3 revisions (src/shim.ts:17–21) | none of its own; the host decides which session | host-defined | tool errors | host-defined; tool calls are not cancellable through frond-ear |
| Proposed client, control and data APIs (plan v0.3) | not specified | named `canticle-client/1`, `canticle-control/1`, `canticle-data/1` | not specified | not specified | not specified | not specified |
| Proposed `canticle-mcp` | stdio (R4:172–173) | not specified | "host-minted scope" for OpenClaw only (R4:511) | "bounded" | not specified | not specified |

### 4.2 The minimum missing contracts before each client can be built

- **Every client:**
  - version and capability negotiation, with absent, older and newer peers as specified states (F2, C7);
  - an R-INT-2 decision carried in a field (F4);
  - the text projection rule (F4);
  - the wake budget's owner (F1).
- **Claude Code, Copilot CLI and Codex through frond-ear:** D1's answer, which amends §16.5. A `host-daemon` path that survives the swap from the Python daemon to the Rust one (#243, ask 2, last bullet). Codex identity (C4).
- **OpenClaw:** merged and pinned openclaw#1511 and #1523, or replacements, then a readiness check that proves the hooks are live (F3). The S4 capability mint and the S5 per-call receipt (#161).
- **Standalone CLI:** the resolver API and the `Look` states of D5. A rule that CLI reads leave session custody untouched.
- **`canticle-mcp`, if kept:** every column of its row in §4.1, plus its connection model against the cap (C5).

### 4.3 What each host supports, with the unknowns left unknown

| Capability | Claude Code (`claude-channel`) | Copilot CLI (`copilot-extension`) | Codex CLI (`codex`) | OpenClaw (plugin) |
|---|---|---|---|---|
| Events reach the session | pushed; a channel event may start a turn | pushed; a push starts a turn | pulled only; nothing is pushed (fe@0c1a809f:src/targets.ts:260–264) | pulled through tools. Ambient delivery through OC-0 needs openclaw#1511 and #1523. |
| Quiet hold without a model turn | yes, by not pushing | yes, by not pushing | always | yes (receive-on-pull, R2:754–760) |
| Reader identity across compaction | kept: letters come back to the same session after compaction; `/clear` and `/resume` are tied through `CLAUDE_PID` (frond-ear#177 body) | not established: `sessionStart` doesn't fire on compaction, and there is no `CLAUDE_PID` to tie a hook to the extension's process (frond-ear#177 body, rows "Letters" and "SessionStart release") | changes: a new `auto-` id per shim (C4) | session key, id and lifecycle revision, which need #1523 |
| Model-input witness | none (`model_seen` unknown) | none | none known. RFC-0004 notes that at OpenClaw `41dbb17`, "native Codex `PostToolUse` observes and cannot replace `tool_response`" (R4:518–519). Whether that holds for Codex CLI under frond-ear is not shown. | S5 per-call receipt, open (#161); `llm_input` is asynchronous and not a fence (R4:519–520) |
| Ordinary-egress fence | frond-ear egress gate, `observe` by default (fe@0c1a809f:src/config.ts:212–216) | same | same | #165, open |
| Unknowns not to paper over | whether a second channel-capable server can coexist | whether the extension SDK exposes events in-process (frond-ear#177 comment 7395054710) | auto-compaction (frond-ear#177 comment 7634958572: "Not tested") | the loaded build and the current composite (R4:516–517) |

---

## 5. Expiry, withdrawal, replay, return, projection and provenance, traced

### 5.1 The chain, and the gate at each step

| Step | What exists | Gate | Gap |
|---|---|---|---|
| 0. Original signed envelope | frame bytes at the station; `frame.sha256` and `bytes` in record v1 | signature and manifest (I-11) | Record v1 carries no original bytes (records.py:523–525; R4:231–237). D-ENVELOPE is open. |
| 1. Admission and projection | the receptor emits record v1 | dedup by tuple; local expiry; PLUCK | `principal` null, text lossy, gap "unavailable" (F4) |
| 2. Binding or ear | frond-ear delivery gate and custody; the OpenClaw ledger and taint | wake gates, caps, mute | two budgets on mixed hosts (F1) |
| 3. Client return | an MCP tool result, channel event, Copilot push or Codex pull | at most `host-returned` (R4:108) | cancellation is not specified (§4.1) |
| 4. Host-submitted model input | host-internal | only a host-authoritative witness (R4:109) | none on three hosts; S5 open on OpenClaw |
| 5. Elected response | the session's output | the ordinary-egress fence #165; "a heard item is never an invoker" (R3:499); custody echo | #165 open; post-compaction carriage (F11) |

### 5.2 Counterexamples

- **T-a, expiry after return (F11).** An item is returned into a Claude Code context at 10:00 and expires at 10:05. At 10:30 the host compacts, and its summary, written by the model from the transcript, restates the item. Nothing in the record v1 → MCP path tags heard text so that a summary could keep its expiry or taint. RFC-0001 keeps post-compaction landing reserved (D13; R1:2615 lists the `compact` hook matcher), but carriage through the host's own summary is a separate path. Name it as a residual: withdrawal after return is a note to the model, never a recall. The egress fence (#165) has to treat post-compaction output as possibly carrying expired heard content.
- **T-b, PLUCK while a tool result is in flight.** RFC-0001's rejoin proofs cover a pending host slot (R1:2197, case 6). An MCP response already being written is a different holding place, and no cancellation contract covers it (§4.1).
- **T-c, replay through a retained store.** RFC-0004 is right that "Replay does not reset E or override an earlier local expiry" (R4:40–44). Verifying a retained copy still needs the original bytes, which record v1 lacks, so a retained profile built on record v1 can only replay a projection (R4:231–237). Keep D-ENVELOPE ahead of any retained reading.
- **T-d, an authored return against a retransmission.**
  - A retransmission keeps the tuple and is deduplicated as `resurfaced`.
  - A keyed refresh keeps the root and is collapsed by frond-ear (fe@0c1a809f:src/canticle/delivery.ts:15–29).
  - An authored same-text return is a new unkeyed ITEM. R-INT-2 says that one principal with an equal body digest is one root (R1:1442, R1:2521), but frond-ear coalesces only keyed refreshes (`refreshKey` is undefined when unkeyed, delivery.ts:337–339), and the Python listener counts no lineage roots. Today's clients therefore treat it as new. That contradicts S:117 ("An authored return is not new evidence mass") and R1:1442.
  - A return whose marks differ, or one by another principal, gets a different digest or principal and becomes a new root under any reading. The score's "not new evidence mass" has to be restricted to the same principal and equal bytes, or D-ROOTS has to say what replaces the digest.
- **T-e, projection loss.**
  - Text bodies are decoded with `"replace"` (records.py:553–554; listener.py:524–525), and frame decoding only checks that the body is bytes (wire.py:271–275). RFC-0001 sets no UTF-8 validity rule for content type 1 (R1:910).
  - So two signed bodies `\xff` and `\xfe` both reach a client as the replacement character U+FFFD, under different `body.sha256` values. frond-ear's note "for a text body its text is the body" (fe@0c1a809f:src/canticle/records.ts:495–496) is false there, though it keeps both `sha256` and `textSha256`, so the mismatch can be detected (records.ts:534–542).
  - A Rust emitter has to choose a rule, and the oracle parity of D-ENVELOPE has to name it.
- **T-f, provenance loss.** `"principal": None` is unconditional in the spike (records.py:529), and the spike's manifest model has no principal field. R4:163–164 is right that "Missing principal provenance cannot be guessed". The consequence has to be written down: no record-v1 client can apply R-INT-2 by principal. Either the receptor applies it and emits the decision, or "principal" is defined as the key id until manifests name principals.
- **T-g, the selected reader's scope.** RFC-0004 binds scope to a host-minted session key, id and lifecycle revision for OpenClaw (R4:511–513). The other three hosts have no such mint. frond-ear's hello carries a self-reported `sessionId` (src/protocol.ts:13), and Codex mints a new one per shim process (C4). RFC-0004 itself says the peer uid is not prince authentication (R4:93–96). Until a host-minted scope exists per host, the "exact reader" is the ear, not the session.

---

## 6. The linguistic thesis, tested separately

### 6.1 What is claimed

"Cantillation is nonbinding linguistic prosody: an offered grouping, pause or contour with room for different realizations, not a control language, mood guarantee, proof of comprehension, or interchangeable historical codebook" (R4:336–339). The score "offers an authored way to encounter a phrase without telling its reader what to feel or do" (S:5–6). The negations are careful and well placed. The positive claim, that marks help a reader take up offered intent, is asserted and not argued. No test or source in the inputs supports it. 🌫 says the same (#236 comment 7759405177).

### 6.2 Offered intent against actual uptake

The receipt layers stop at `prince-encountered`, which is an "observed later-turn echo scoped to the exact token or batch, not payload comprehension or obedience" (R4:110). `model_seen` is unknown on three of the four hosts. By design, then, no receipt can show that a grouping, pause or contour was taken up. Uptake has to come from a separate, preregistered study (T18): plain against marked against no score, judged blind, with agreement and drift measured. RFC-0002's return test (§3.6) and the attention-cost preregistration (Appendix C) are where it belongs.

### 6.3 Plural marks and "tonal"

- **Plural marks.** Siblings "cannot overlap except for identical extents, which allow co-governed or doubled marks" (S:58–60). Two marks on one span may then mean both at once, alternative readings, or one mark doubled for weight, and neither the notation nor the marked view says which. Neither committed specimen has an identical-extent pair, so the case is untested. Decide whether co-governed marks are a conjunction or a set of alternatives, and render that.
- **Zero-width marks.** A separate ambiguity: in `leave-room`, the occurrence `turned` puts `⟜` on a zero-width span at byte 10, between "room" and the space, and `weight` on bytes 11..24. Whether `⟜` modifies the boundary, the word before it or the turn as a whole is author intent that the notation cannot carry.
- **"Tonal" and "contour".** RFC-0004 names "contour" (R4:337), but the score has no pitch or contour element. Rank "is a local structural order, not stress or prescribed performance" (S:64–65), and placement kinds are positional (S:72–79). In English, "tone" can mean pitch or affect, and the score rightly disclaims affect: "`⟜` and `echo-local` are author names, not decoded emotions" (S:31). So either add a structural contour element or drop "contour" from the thesis. Do not let "tonal" stand ambiguously.

### 6.4 Disagreement and drift over time

The score has no legend identity or version. A "shared legend" is listed as unsettled (S:138). So `⟜` today and `⟜` from another author next month cannot be told apart, and nothing records that its sense moved. There is also no place for a reader's reading. R4-GIST-PROVENANCE records "disagreement" for gists only (R4:485). Proposed:

- a legend as its own signed, versioned entity, with each mark name resolved against legend and version, and an unknown name shown as an author name;
- a reader's interpretation as the reader's own entity (§7), never sent back as a correction of the source.

Disagreement then becomes data rather than drift.

### 6.5 Fallback: literal, marked, unknown score

- Plain output keeps labels, returns and text and drops the marks (S:17–18). In the specimen's plain view, `joined`, `held` and `turned` show the same text line three times under three labels, with nothing to say that they differ only in marks (`leave-room.plain.txt`). A reader can take that as the line said three times. RFC-0002 §3.5 proposes that "repetition from one signer MUST NOT become several witnesses" (R2:789–790, marked proposed there), and a plain view should not invite the opposite reading. It could say "one line, three authored treatments".
- "Other versions are refused" (S:42). A client that meets `canticle-score/1` gets nothing, not even the words.
- RFC-0004 notes that "removing bytes from a signed envelope does not preserve its signature" (R4:342–343). A verifiable literal fallback therefore needs the literal text as signed bytes of its own: the item body as `text/plain`, with the score as an optional companion (a separate ITEM or a `body_ref`). Otherwise the fallback is a projection that nobody signed.

### 6.6 The true cost of a short message

Counted here, as data only, on the committed specimens at 82068f71 (compact JSON, UTF-8):

| Specimen | Score bytes | Text bytes | Ratio | Per occurrence |
|---|---|---|---|---|
| `leave-room.json` | 670 | 95 | 7.1× | 3.9× to 8.0×, plus 16 B for the chosen quiet |
| `delivery-score.json` | 325 | 57 | 5.7× | 2.3× to 12.2× |

What the model reads is larger again: the marked rendering of `leave-room` is 800 B against 288 B plain (`leave-room.marked.txt`, `leave-room.plain.txt`). Tokens were not measured.

The largest ITEM body is 980 B with a registered content type (R1:938), and `canticle-score/0` has none (S:3–4). So the score's own 16,384-byte limit (S:124) is about 17 times what one frame can carry. A full-size score needs `body_ref`, and receivers do not fetch a `body_ref` on landing (R1:858). That score would be invisible on the broadcast plane unless the reader takes a separate fetch, which taints the session.

The legend is not counted at all, although S:33–35 rightly says it should be. RFC-0004 should state that cost with the legend included and say which sizes stay on the broadcast plane.

### 6.7 What safe bytes do not show

Bounded parsing, refused unknown versions and signed bytes make the score safe to carry. They do not show that it communicates. The RFC should keep the two claims in separate sections, and never cite parser safety, test counts or byte bounds as evidence of communicative purpose.

---

## 7. PROV-O, the W3C Recommendation of 2013-04-30

### 7.1 Scope and rules

- Use PROV-O, namespace `http://www.w3.org/ns/prov#`, from the Recommendation `https://www.w3.org/TR/2013/REC-prov-o-20130430/`. Use it for the export and interchange of lineage, the role project-57#176 gives it (that profile uses PROV-DM as its graph vocabulary and keeps PROV-O for export and interchange), and align with that profile's scenario 9 as 🌫 adopted it (project-57#176 comment 7260067160): a score is an immutable Entity; a performance is an Activity that uses it and generates a distinct take; a replay uses the existing take and makes no new take, though a separately modelled playback receipt may be a new Entity.
- Provenance is lineage. It is not truth, trust, consent, authority to fetch or act, or an obligation (project-57#176; #236 comment 7753860246).
- PROV is open-world: a missing link is unknown, never negative. The negatives Canticle needs (withheld, refused, expired, unknown) stay Canticle terms.
- No frame byte changes for PROV.
- Every time carries its clock in a Canticle property, because RFC-0002 §8.1 has five clocks and `xsd:dateTime` names none.

### 7.2 Mapping

| Canticle object or act | PROV | Rule |
|---|---|---|
| Station, by key id and manifest name | `prov:SoftwareAgent` | Attribute only after verification against a manifest that the attribution `used` (I-11). A key id alone attributes nothing. |
| Manifest version (`versions.manifest_sha256` in record v1) | `prov:Entity` | |
| Signed frame, by the SHA-256 of its raw bytes | `prov:Entity`, `prov:wasAttributedTo` the station | A carousel repeat or a retransmission is the same entity, received again. |
| Reception of a datagram | `prov:Activity` that `prov:used` the frame | Many receptions, one entity |
| Refresh or re-sing with an equal digest from one principal | each frame a `prov:specializationOf` one lineage-root entity; frames `prov:alternateOf` each other | Only once D-ROOTS fixes "principal" (F4) |
| Record-v1 projection | new `prov:Entity`, `prov:wasDerivedFrom` the frame through a qualified `prov:Derivation` whose `prov:hadActivity` is the projection | Never `alternateOf` or `specializationOf` the frame: it drops the signature and may alter text (T-e). |
| Authored return | new `prov:Entity`; `prov:wasQuotedFrom` the earlier entity only when the text is verbatim and that entity's identity is carried | `return_of` is a label local to one score (S:47) and cannot name an ITEM. Across items, record the claimed relation in Canticle terms and assert no PROV link. |
| Score, render and rendered view | score `prov:Entity`; render `prov:Activity` that `used` it; the view a `prov:Entity` `wasGeneratedBy` the render and `wasDerivedFrom` the score | project-57#176 scenario 9 |
| Local expiry or PLUCK | `prov:wasInvalidatedBy` the receptor's expiry Activity or the PLUCK's reception Activity, with `prov:invalidatedAtTime` and its clock | The receiver's account, not a global fact |
| Host return | `prov:Activity` that `used` the projection, `prov:wasAssociatedWith` the adapter | Evidence that the host returned it, not that the model saw it |
| Model input | `prov:Activity` that `used` the returned entity | Assert only with a host-authoritative witness (S5); otherwise leave it out, which means unknown. |
| Election (tune, subscribe, open) | `prov:Activity` `prov:wasAssociatedWith` the reader, with `prov:hadPlan` the policy revision (a `prov:Plan`) | The plan records the reader's intent. It is not the source's consent or authority over the source. |
| Gist | `prov:Entity` `wasDerivedFrom` each authorized source used, `wasGeneratedBy` the summary Activity | R4:483–495 |
| Seat and session | the seat a `prov:Agent` (`urn:frond-ear:<ear>` in frond-ear#258); the session a `prov:SoftwareAgent` that `prov:actedOnBehalfOf` the seat (project-57#176 comment 7759206430) | Never use `actedOnBehalfOf` for listeners or audience (project-57#176, gap 8). |
| Reader's interpretation or disagreement | `prov:Entity` `wasAttributedTo` the reader, `wasDerivedFrom` the occurrence | Never sent back to the station (§6.4) |

### 7.3 What PROV cannot say here

Wake budgets, refusals, mutes, withheld bodies, lossy projections and "unknown" receipts all need Canticle terms beside PROV. frond-ear#258, open at `e95c7541`, exports letters, schedules and wakes, not canticle custody. frond-ear#249 comment 7752019212 parks the canticle custody export until 🌫 shapes it. A shared fixture between frond-ear#258 and project-57#176 is T19.

---

## 8. Blockers mapped to existing issues

| Finding | Existing home | Missing slice (only where none covers it) |
|---|---|---|
| F1 wake budget | #236 (D-CLIENT, D-AUTH), #243; RFC-0001 §14.18.1 | A decision, not a new issue. Recommended: under #243, as part of its RFC. |
| F2 negotiation | #24 (session API contract), #238 (versioning acceptance), #243 (ask 2) | Write the negotiation into the contract #24 tracks. No new issue. |
| F3 OpenClaw | #161 (S4–S6), #120; openclaw#1523, #1511 | A small fix and test in `prototype/openclaw-canticle` that proves the hooks are live before setting `lifecycleHooksReady`, under #120 or #161 (T08). |
| F4 projection | #27 (contract tests), #237, #240 (D-ROOTS, D-ENVELOPE) | A text projection rule for content type 1 and a vector, under #27 (T03). |
| F5 D-CLIENT | #243, #238, frond-ear#177, frond-ear#213 | none |
| F6 roles | #236 (D-AUTH), #217 | none; a sentence in the disposition |
| F7 pins | #236 | none |
| F8 discovery | #217, #243; RFC-0002 §7.11 | none |
| F9, F10 language and score | #219 (open study), the #246 work order | none from this review |
| F11 residual | #161, #165 | none; a named residual |
| F12 PROV | #236; project-57#176; frond-ear#249, frond-ear#258 | none |

---

## 9. Ordered implementation and test list

Every test below is **UNEXECUTED**. None was run, and none may be cited as evidence until it is run with recorded inputs, environment, outcome and claim ceiling. Kinds: **P** positive, **N** negative, **C** crash or restart, **I** interoperability, **H** actual host receipt. H tests are accepted the way RFC-0001 §16.7 requires: by receipts and negative controls, never by self-report (R1:2644).

**Decisions and text first, with no code:**

1. Dispose of F1: who owns the host wake budget on silas and ronan.
2. Dispose of F6: the signer and publish path, and the DNS registrar.
3. Write the negotiation contract for record v1, the host socket and the proposed client, control and data APIs (F2).
4. Decide the text projection rule for content type 1. An optional `text_lossy` field needs no new major (R1:2202).
5. Decide D-ROOTS: who applies R-INT-2, how record v1 carries the decision, and what "principal" means before manifests name one.
6. Take the D-CLIENT decisions D1–D8, and amend §16.5.
7. Refresh the frond-ear and OpenClaw pins (F7).
8. Decide for the score: literal carriage, legend identity and version, co-governance semantics, and cost with the legend (§6).
9. Adopt project-57#176's PROV profile by reference (§7).

**Then tests:**

| ID | Kind | Setup | Passes when | Evidence required | Status |
|---|---|---|---|---|---|
| T01 | N, I | A `canticle-receptor-record/2` line to frond-ear `0c1a809f` and to the plugin at `25de2bb` | Today, both stop with `record_version`, and frond-ear stops for its process's life. After step 3, an old binding is served v1 or refused before any record. | logs and record transcripts per binding | UNEXECUTED |
| T02 | I | The Python and Rust daemons on the committed vectors and frond-ear's record-v1 captures | Byte-identical record lines, or every difference listed and accepted | a diff of the lines, with the fixtures' SHA-256 values | UNEXECUTED |
| T03 | N, I | Two `text/plain` items with bodies `\xff` and `\xfe` | Distinct `body.sha256` values; projected text follows step 4; frond-ear flags `sha256` ≠ `textSha256`; the Rust emitter matches Python | records from both emitters | UNEXECUTED |
| T04 | N | An unkeyed re-sing from one principal with an equal body | One lineage root in every interface: the receptor's count, frond-ear's push and the OpenClaw ledger | per-interface counters | UNEXECUTED |
| T05 | P, N | Retransmission, keyed refresh, same-text authored return, return with different marks, return by another principal | Results as decided in steps 5 and 8. A cross-principal return is labelled quotation, never corroboration. | records and client views | UNEXECUTED |
| T06 | N, C | One daemon with an OpenClaw binding and frond-ear on one host fixture; an alarm storm | Total wakes across both bindings within the one host budget (6 an hour, R1:2040). Restarting either binding, or the daemon, does not refill it. | wake logs with clock values | UNEXECUTED |
| T07 | N | 16 record connections held, then a 17th | The 17th is refused at accept; the other streams are unchanged; the session-to-connection model for N sessions (D1, frond-ear#213) is shown | daemon counters | UNEXECUTED |
| T08 | N | A fake host whose `api.on` ignores unknown names with a warning, as oc@41dbb17:src/plugins/registry-registrars.ts:641–643 does, but which offers the route and workflow APIs; ambient configured | The plugin refuses to start. Expected to fail today: index.ts:81–87 sets `lifecycleHooksReady` whenever `api.on` doesn't throw. | the plugin test log | UNEXECUTED |
| T09 | H | The metadata-only elected tool on a loaded OpenClaw build that has #1511 and #1523 | Only closed constants are returned; scope is bound to the session key, id and lifecycle revision; a stale scope gets nothing | an installed-head receipt (#161 S6) with negative controls | UNEXECUTED |
| T10 | P | An item returned to a session, then plucked; separately, a pluck while a tool call is in flight | One metadata-only note; no re-render; the in-flight result is withheld or labelled under the cancellation contract | client transcripts | UNEXECUTED |
| T11 | N, C | A retained copy replayed after expiry; a restore from an older snapshot | Body withheld; E not reset; a plucked item is not resurrected | store and record logs | UNEXECUTED |
| T12 | H | A throwaway Claude Code seat, a synthetic station, heard text returned, then `/compact` | The compaction summary is checked for the heard text; the egress fence treats post-compaction output as possibly carrying it; a negative control run without the synthetic station shows no such content | transcript-level check on the throwaway seat | UNEXECUTED |
| T13 | H | A throwaway Codex home: elected scope and letter across `/compact` | Continuity follows D8's rule | the frond-ear status and pull results | UNEXECUTED |
| T14 | H | Copilot CLI in quiet hold with eligible items for one hour | No push and no turn; `hear` pulls them | the session's events log, by type only | UNEXECUTED |
| T15 | H | Claude Code with frond-ear and, if D1 keeps it, `canticle-mcp` | Exactly one channel, one reader and one custody store; or `canticle-mcp` refuses while frond-ear holds canticle | MCP attach logs, status of both | UNEXECUTED |
| T16 | P, N | A client without score support; a `canticle-score/1` input; the plain view of `leave-room` | The literal text is shown with "score not shown"; an unknown version is not a refusal of the item; the plain view says one line with three treatments | rendered outputs | UNEXECUTED |
| T17 | measurement | A corpus of scored items | A byte distribution (score, literal and legend reference) against plain text; frame fit; how many spill to `body_ref` | a published table with method | UNEXECUTED |
| T18 | study | A preregistered plain, marked and no-score comparison, judged blind, repeated over weeks | Agreement and uptake measures as preregistered; drift reported | the preregistration, raw judgments and analysis | UNEXECUTED |
| T19 | I | The synthetic chain score, performance, take, transport, held or heard, with a gap, a withdrawal and a replay | Shapes match PROV-O 2013-04-30 terms; nothing promoted to "verified" or "true"; listeners never `actedOnBehalfOf`; frond-ear#258 and project-57#176 agree on one fixture | the exported JSON-LD and a shape check | UNEXECUTED |
| T20 | N | Fake backends answering `Seen`, `None`, `NotSeen` and `Unknown`, and a no-SOA negative for one station | An `Unknown` never merges into "none"; no answer rises above `Registered`; one station's negative stays on its row; liveness never comes from DNS (§13.1); the receptor writes no zone (R4:196) | resolver tests | UNEXECUTED |
| T21 | C, I | Swap the Python daemon for the Rust one while frond-ear's `host-daemon` client is connected | Reconnect, bootstrap and join snapshot; nothing delivered twice; no version stop | records, frond-ear status | UNEXECUTED |

---

## 10. Open decisions, for the parent to route

The disposition goes on #236 and the client decisions on #243, both through 🌫:

- D1–D8 (§3.3);
- the F1 and F6 dispositions, if they touch decided D35, need the princes' approval as an RFC-0001 amendment;
- steps 3, 4, 5 and 8 of §9.

---

## 11. Limitations of this review

- **The 5794fff7 overlay was not inspected:** `canticle-ring`, `canticle-core`, `sign_item`, and the documents RFC-0004 links under `docs/development/`. It is reachable only through a handoff outside GitHub. Claims that rest on it are marked as such, and nothing here confirms or refutes them.
- **The OpenClaw findings rest on five files at `41dbb17`,** fetched through the contents API: `hook-types.ts`, `registry.ts`, `registry-registrars.ts`, `registry-state.ts` and `api-facades.ts`. No build, and no loaded runtime, was examined.
- **Host behaviour is cited from frond-ear's code and docs and from frond-ear#177's receipts.** Nothing was observed live.
- **Linguistic and historical claims are limited to what the inputs say.** This review read no cantillation source of its own.
- **Byte counts are of committed specimens,** not a corpus, and tokens were not counted.
- **This is one model's review.** The independent long-context review #236 asked for has not happened (see the header table).

## Revisions

- 2026-12-16: first issue.
