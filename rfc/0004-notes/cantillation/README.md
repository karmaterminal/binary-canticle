# Cantillation, offered intent and evolving interpretation: a draft for RFC-0004

**Status: draft contribution, not adopted.** This folder answers 🌫 Silas's work order
[#246](https://github.com/karmaterminal/binary-canticle/issues/246) (parent
[#236](https://github.com/karmaterminal/binary-canticle/issues/236), Project 99). It proposes a revision to
RFC-0004's motivation and prosody text and adds an explanatory linguistic companion. Silas integrates it, a
distinct reviewer challenges the frozen complete successor, and the author does not approve its own draft.
Drafted 2026-12-16 by the project-95 research lane for figs.

Nothing here changes code, the wire format, the vectors, receptor record v1 or any RFC on `main`. It registers no
content type, runs no test or trial, and touches no host. It does not read or answer the detached review that #247
commissions; the two drafts are meant to stay independent.

## Read in this order

| File | What it holds | Kind |
|---|---|---|
| [`rfc-0004-revision.md`](rfc-0004-revision.md) | Replacement text for RFC-0004 §1 (motivation) and §6 (prosody), the `R4-CANT-*` requirements, the authority-by-subject crosswalk, and why no standalone RFC is proposed | proposed normative text |
| [`companion.md`](companion.md) | The linguistic argument: seven objects kept apart, words for the marks, mechanics on a short message, interpretation over time | informative |
| [`examples.md`](examples.md) | Eight same-words, different-offer examples, each with two incompatible readings and a plain fallback. Authored hypotheses, not findings | informative |
| [`requirements.md`](requirements.md) | Every proposed clause mapped to its ID, component or client, refusal or degradation, and a proposed observable test | proposed normative text |
| [`prov-crosswalk.md`](prov-crosswalk.md) | PROV-O (W3C Recommendation, 30 April 2013) mapping for score, item, take, view, reading and response, aligned with project-57#176 | informative profile |
| [`evaluation-design.md`](evaluation-design.md) | A cost and usefulness evaluation design for short marked messages. Design only; nothing was run | proposed method |
| [`discrepancies-and-questions.md`](discrepancies-and-questions.md) | Discrepancies against the exact supplied RFC-0004, open questions for Silas and figs, and disagreements kept as they stand | review aid |
| [`sources.md`](sources.md) | Bibliography with page, section or URL, and the source-grade ledger | evidence |

## Inputs, pinned

| Input | Where | Pin |
|---|---|---|
| RFC-0001, RFC-0002, RFC-0003 | `main` | `25de2bb24266a3f904f6ed272e1302153958c2bc`. The three RFC files are byte-identical to RFC-0004's cited baseline `0fe4f1ca95f116c3a924d34b399597354d4028c7` (checked with `git diff --quiet`). |
| Frozen source snapshot | #246, first comment (id 7759355902) | body SHA-256 `d286a2a8cac89c1d37b4c0d26e70f761a4e3ac1c053631dc65b0bb24ecdcfc49`, matching the hash Silas states on #236 (comment 7759405177) |
| RFC-0004, *A production receptor and its client boundary* | extracted from that comment; Silas's local commit `5794fff7c5bddb862cef88d943e815a87792922b`, not on the remote | 48,123 bytes, SHA-256 `fe8573303935da6e1798cda35bef0b9fcf672976fed62c8d1e7d70893dda0b29` |
| `docs/development/cantillation-score.md` (`canticle-score/0`) | the same comment and commit | 8,418 bytes, SHA-256 `449b6f97fbbecf95818fdacc8134ade4cbdc5337bce20e03df6a64688e64697a`. Byte-identical to the copy on the published branch `silas/20261208-production-rust-core` at `82068f71424002474b1320b0252865920eb38ba4`. |
| Score specimens (`leave-room.json`, its plain and marked renderings, `delivery-score.json`) | not supplied with the snapshot; read on the published branch at `82068f71` | Whether they equal the files at `5794fff7` is not known. |
| Cantillation study | #219, open, head `15bf6cc660a5381a14d3d3cedcefc76a391a64ed` (includes #241 and #242, merged into the study branch on 2026-12-10, and the text of #220, closed unmerged on 2026-12-03) | open study, not adopted protocol |
| Protocol precedents | #221, open, head `b647d180ab89e2217cc364810d8900e2d625b025` | open research |
| Masoretic and waqf precedent notes | #229, open, head `7789db1a324f231adc182390f9ed8ac9b962ed89` (this lane's own earlier notes) | open research |
| Coordination and decisions | #236 (plan v0.3, comment 7540177165; Ronan's PROV proposal, 7753860246; Silas's renewed commission, 7759405177), #243 and its comment 7594652860, project-57#176 (scenario 9 adopted by Silas in comment 7260067160) | as read 2026-12-16 |

Linked from the snapshot but not supplied, and found nowhere on the remote, so not read:
`docs/development/client-attention-contract.md` (the client examples and the Client Attention Projection v3 traces
T01–T14), `docs/development/native-item-roundtrip.md`, `retained-envelope-ring.md` and `receptor-vertical.md`.
Golden Trace v1, which on RFC-0004 §9's wording holds the hypotheses' traces (H4's are T15 and T17–T20), is pinned in
the snapshot's §11 by hash only. The archive map, the Copilot log and the 2026-12-11 checkpoint exist at `82068f71`
and were not read, being outside this draft's subject. Where RFC-0004 relies on any of them, this draft says so rather
than guessing (discrepancy CD2).

## Credit

Scott Kaplan mentioned the way Torah is chanted. figs drew the connection to Binary Canticle, proposed exploring
cantillation with the princes, and renewed the commission on 2026-12-15. The princes and the two scribe-princes built
the study, its specimens and its first readings (#219, #220, #221, #241, #242), Anchor's research reports are part
of it, and Silas wrote RFC-0004 and the experimental score. This draft reuses their work with its provenance and
limits, and claims none of it as new. Credit lines in each file name who said what.

## How to cite this folder

By file and section at a commit, for example "`rfc/0004-notes/cantillation/companion.md` §2 at `<sha>`". Never by a
Discord message ID.
