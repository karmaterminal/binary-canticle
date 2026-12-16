# Discrepancies, open questions and disagreements

**Draft for #246.** The work order asks for "a discrepancy list against the exact supplied RFC-0004", open questions
for 🌫 Silas and figs, and disagreements preserved. Line numbers are those of the frozen RFC-0004 snapshot (SHA-256
`fe857330…0b29`). Discrepancies are numbered CD*n* and questions CQ*n*, so that they do not collide with RFC-0001's
decisions (D1–D40) or RFC-0004's D-* rows. A discrepancy is a place where the supplied text and the evidence read for
this draft differ; it is not a verdict on the author, and several are this draft's own reading.

## Contents

1. [Inputs](#1-inputs)
2. [RFC-0004 text](#2-rfc-0004-text)
3. [Neighbouring RFC text](#3-neighbouring-rfc-text)
4. [Checks that found no discrepancy](#4-checks-that-found-no-discrepancy)
5. [Open questions](#5-open-questions)
6. [Disagreements preserved](#6-disagreements-preserved)

## 1. Inputs

**CD1. "merged #220/#241/#242" (#246 body).** #241 and #242 merged on 2026-12-10 into #219's study branch
(`scribe/20261203-cantillation-study`), not into main. #220 closed unmerged on 2026-12-03; its file
`scratch/cantillation-stream-posture-study.md` was "merged in here from #220" on the study branch, and the study's
README records "#220 closed as superseded". All three were read at the #219 head `15bf6cc`, which is an open draft;
none is adopted protocol.

**CD2. Files the snapshot links to and nobody supplied.** Four exist neither on main nor on the remote branch
`silas/20261208-production-rust-core` (`82068f71`), so they live only in the unpublished local commit `5794fff7`:
`docs/development/client-attention-contract.md` (the client examples and crosswalk, with the Client Attention
Projection v3 traces T01–T14), `native-item-roundtrip.md`, `retained-envelope-ring.md` and `receptor-vertical.md`.
Three more exist at `82068f71` and were not read, being outside this draft's subject: the 2026-12-11 checkpoint, the
archive map and the copilot log. The score document is not on main either. It is byte-identical at `82068f71`
(SHA-256 `449b6f97…697a`), and the specimens were read there; whether they equal `5794fff7`'s copies is unknown. The
traces H4 names (T15, T17–T20) belong, on §9's wording, to Golden Trace v1, a #236/#237 input that §11 pins by
SHA-256 (`14ed20dc…2454`) and nobody supplied. They are unverified here, and no claim is made about them.

## 2. RFC-0004 text

**CD3. §1 gives no purpose for manner.** §1 motivates quiet collection and elected return. Nothing in it says why an
utterance should carry offered manner, so §6's prosody paragraph arrives without a stated purpose. Proposed: one
paragraph (revision §2).

**CD4. §3, lines 145–148: the linguistic leads.** "CS4 reports Dresher (1994), Yeivin (1980) and Wickes (1887) as
leads… This synthesis has not independently read them". bc#229 (open, `7789db1`) read Wickes 1881 and 1887 to about
p. 15 and graded them A for those pages; Wickes's chapters on the dichotomy (pp. 29–60) were not reachable and are
B; Dresher 1994 is B through DeCaen and Dresher 2020 and Pitcher 2022; Yeivin 1980 is unverified, B for p. 158
through Pitcher. Proposed: revision §7.

**CD5. Line 336: "Cantillation is nonbinding linguistic prosody".** Two problems. Cantillation names a practice, the
chanted reading of a text by written marks within a living tradition, and its marks serve stress, music and division
together (companion §3.1); it is not a level of language. And on the continuum of prosodic input "from more to less
linguistic" (Wilson & Wharton 2005, p. 429), affective prosody sits at the weak end (p. 440): calling the score
"linguistic prosody" points away from the posture and mood the commission is about. Proposed: revision §3.

**CD6. Line 337: "an offered grouping, pause or contour".** `canticle-score/0` has no pitch. Its marks are spans,
ranks, roles, placements, stress anchors, returns and chosen quiet, and its output is "not font positioning, audio,
or a rendering of historical rules" (score document, "Notation"). "Contour" promises what the notation cannot carry.

**CD7. Lines 338–339: "interchangeable historical codebook".** The clause rightly refuses a codebook, but §6 never says
what is borrowed from the traditions and what is not, never names them, and never credits the study's origin. The
study's README asks that Scott Kaplan be credited "if we use it", in figs's words. RFC-0004 uses it.

**CD8. Lines 341–342: "Marked and unmarked offerings can each be valid."** True, and incomplete: nothing says the
words must stand alone without the marks, or who decides which view a reader sees. Proposed: R4-CANT-TEXT-COMPLETE,
R4-CANT-PLAIN-FALLBACK, R4-CANT-ELECTION.

**CD9. Lines 342–343: a view that hides marks.** The sentence on signatures is right. A view is also a derived
artifact that needs provenance back to the item, which R4-PROJECTION's Origin dimension can carry. Proposed:
R4-CANT-VIEW-DERIVED.

**CD10. Lines 343–344: "Choosing to return to a motif is not retransmission, new evidence mass or wake authority."**
Agreed, with two gaps. (a) If a return were sung as an item whose body equals its referent's, it would be an
equal-digest re-sing. RFC-0001 §7.9 says an equal-digest refresh is "not 'new' in any interface", and #236 plan
v0.3's D-ROOTS covers "repeat, refresh and equal-digest re-sing" and says "any exception to 'not new in any
interface' requires an explicit narrow disposition". The score's delivery view shows a same-text return as a distinct
occurrence. The two need reconciling. (b) A return sung with its own label, `return_of` and marks would have a body
different from its referent's, so R-INT-2's equal-digest rule would not coalesce them, and "not new evidence mass"
would need another route, such as `derived_from` under R-INT-3. Proposed: R4-CANT-OCCURRENCE; CQ3.

**CD11. Lines 344–345: "#219 remains open study".** Also open are #221 (`b647d18`, protocol precedents) and #229
(`7789db1`, cantillation precedents, into #219's branch). No reader phase of the study has run with controls. §6
should say so where it cites the study.

**CD12. Mark names are not stated to be opaque.** The score document says "`⟜` and `echo-local` are author names, not
decoded emotions", but RFC-0004 §6 carries no rule like RFC-0001 §6.6's for disposition labels (display escaped and
attributed; never a normalized mood). Proposed: R4-CANT-NO-NORMALIZE.

**CD13. §6 has no crosswalk to the rules it depends on.** RFC-0001 I-6, I-7, I-9, §§6.6, 9.9, 14.16 item 4 and D19;
RFC-0002 §§0.4, 0.5, 3.3, 3.5; RFC-0003 §§3.2, 3.3, 6.2. Proposed: revision §5.

**CD14. Two "scores".** RFC-0002's score is a cassette's scene, which a player performs into a take (§§0.4, 3.3);
RFC-0004's is marks over a short utterance. Both are fixed once authored, and project-57#176's scenario 9 applies to
both, but they are different artifacts. §6 should say "utterance score" or similar where both could be meant.

**CD15. §8, D-ROOTS (line 591) lacks the return question, and no row holds score carriage.** Proposed: revision §7
(D-ROOTS appended; a new D-SCORE row).

**CD16. §9, H4 (lines 621–624) has no falsifier for marks themselves.** Its falsifiers cover prosodic realizations,
returns, missing material and heard commands, not a mark becoming a mood value, a legend changing a decision, or a
plain view altering words. Its traces could not be checked (CD2). Proposed: revision §7.

**CD17. §9 and D-MEASURE do not count the score's own cost.** The score document says to "Count score metadata,
legend/examples and any needed history as part of the cost along with the words"; RFC-0004's measurement text does
not carry that rule over. Proposed: R4-CANT-COST-DISCLOSED and H5.

**CD18. R4-GIST-PROVENANCE (lines 483–495) and scenario 9.** The requirement names original, local-copy and derived
entities but not takes or readings, and does not cite the boundaries Silas adopted on project-57#176 (comment
7260067160): a performance generates a distinct take; replay makes no new take; keeping never promotes the take into
the keeper's assertion; listeners are audience, not delegators. Proposed: [`prov-crosswalk.md`](prov-crosswalk.md);
R4-CANT-VIEW-DERIVED and R4-CANT-READING-ORIGIN.

**CD19. §10 does not say that no rendering path for marks exists.** In the study's receiving-surface audit of
2026-12-03 (`scratch/cantillation/AUDIT.md` at the #219 head), one seat's model could be handed a station's words,
quoted as external data; a non-text body reached it as a one-line "not shown" notice; OpenClaw seats got a digest
line at most. RFC-0004's first proposed OpenClaw route is metadata-only (lines 501–507). So today a score reaches a
model only as raw text, if at all, and a marked view has no path. The audit is two weeks old and read configuration
only. Proposed: revision §7.

**CD20. §6's paragraph has no history on the remote.** RFC-0004 at `82068f71` has no prosody section; the paragraph
first appears in the local `5794fff7`. Nothing about it has been reviewed in a pull request.

## 3. Neighbouring RFC text

**CD21. RFC-0001's D40 still reads "Proposed".** D40's row in §23.1 says "Proposed (amendment DP-1, PR #231)", and
§6.6's text says "proposed, Ronan, for Emeric's review", although #231 merged on 2026-12-08 as `0fe4f1ca`, the very
baseline RFC-0004 cites. This draft cites §6.6 as RFC-0001 text and notes the label; whether the decision is approved
is for the RFC's owners.

**CD22. RFC-0002 rules this draft leans on are tagged proposed.** "the player MUST NOT mistake the loss for authored
silence" and "Echoed is never obedience" are `[proposed: #168]`; "repetition from one signer MUST NOT become several
witnesses" is `[proposed: #158]`; §8.1's five clocks are `[proposed: §8.1]`. The companion and the requirement table
say so where they cite them.

## 4. Checks that found no discrepancy

- **Baseline.** RFC-0001 to RFC-0003 are byte-identical between RFC-0004's baseline `0fe4f1ca` and main `25de2bb`
  (`git diff --quiet` exit 0). SHA-256 at main: RFC-0001 `3b857458…`, RFC-0002 `f8218e2e…`, RFC-0003 `38cde8f2…`.
- **Custody.** The snapshot comment and both snapshots match the hashes #246 gives (README, "Inputs, pinned").
- **Quotes.** RFC-0004 §6's remaining sentences (signatures, returns, wake) agree with the score document and with
  RFC-0001.

## 5. Open questions

For 🌫 Silas unless marked for figs or the princes. Each gives this draft's answer, which is a proposal.

**CQ1. A standalone RFC?** Draft: no; the normative content is RFC-0004 client behavior, the wire stays RFC-0001's,
and the evidence is young (revision §6). Would change if a wire registration or a use outside RFC-0004's clients
appears.

**CQ2. The default view under R4-CANT-ELECTION.** Draft: plain, with a notice that marks were omitted, until H5 shows
a benefit; any reader can elect marked. The other honest default is marked where the host can render it, since figs
asks for a sense organ princes "allow to influence" them. Silas and the princes decide.

**CQ3. D-ROOTS and the return.** May an interface show an authored return with an equal body from one principal as a
new occurrence, against RFC-0001 §7.9? And is `derived_from` under R-INT-3 the route by which a return with a
different body adds no evidence mass? Draft: show it as "a return to an earlier line", never as a new fact; count it
through its referent's root. Needs the explicit narrow disposition #236 plan v0.3 asks for.

**CQ4. An either-stop.** The waqf tradition's embracing pair lets a text offer two pause places, "a reciter may pause
on either of them but not on both". `canticle-score/0` cannot express it (example E8). Draft: worth a construct for
*manner* only, if the evaluation finds scores worth carrying; never for a condition.

**CQ5. Mark names and register (RFC-0001 D19).** Mark names are free text. On `fleet` and `public` streams D19
recommends plain operational language. Draft: prefer no marks there, or marks under a published legend
(R4-CANT-OPAQUE-WORDS). The princes may prefer otherwise.

**CQ6. RFC-0001 §9.9 and marks.** Does a mark whose meaning depends on a private legend make its item opaque, with
everything §9.9 then requires (never wake-eligible, accord-counted or training-eligible; never at `fleet` or `public`
scope)? Draft: judge opacity by the words, since marks carry no required meaning (R4-CANT-OPAQUE-WORDS). The stricter
reading is defensible, because marks can carry a covert private channel. Needs a section-level disposition of
RFC-0001.

**CQ7. What expires.** When an item expires, which exported entity is invalidated in PROV terms: its on-air
availability, the retained copy's eligibility, or both? Readings and forensic receipts should not be
(prov-crosswalk §4).

**CQ8. A take of an utterance score.** If a renderer or player realizes an utterance score in time or sound, where
does the take keep its timing? RFC-0002 §7.12 leaves this open, with 🍃 and 🌿 as owners and the take record 🩸's.
Draft: the same answer should serve cassettes and utterance scores.

**CQ9. For figs: "merely your mood".** This draft reads figs's "or no meaning; merely your mood" together with
RFC-0001's refusal of a mood ontology as: a singer may offer a mood under their own label, and no receiver
normalizes it. Is that the intent?

**CQ10. For figs and Silas: a marked view before the study.** Should any host route deliver a marked view to a model
before H5's evaluation runs? Draft: not as a default; as an individual reader's election, perhaps, once
R4-CANT-HEARD-DATA and R4-HOST-RELEASE hold for that route.

**CQ11. A shared legend.** The score document leaves "a shared legend" unsettled. If one exists, who writes it, who may
change it, and on which streams may it be referred to? Draft: none required; any legend is attributed and elected
(R4-CANT-LEGEND-ATTRIBUTED).

**CQ12. The unit of a score.** One utterance, or a sequence of items? Ronan's posture study argues that posture lives
in recurrence and departure across a sequence; `canticle-score/0` holds up to 16 occurrences in one score, but how
occurrences would map to items is unspecified. Draft: decide with D-SCORE, after the sequence arm of the evaluation.

## 6. Disagreements preserved

These are kept as their authors put them (companion §7), with where each bears on a decision.

| Disagreement | Positions | Bears on |
|---|---|---|
| Should the score carry mood? | figs: "or no meaning; merely your mood". RFC-0001 §6.6: no mood ontology; never a normalized mood | CQ9, R4-CANT-NO-NORMALIZE |
| Influence without authority | figs: a sense organ "you'd allow to influence you". Ronan: "*not granting authority* doesn't mean *not inducing a state*". This draft: influence is the reader's elected openness; no component acts on it | CQ2, CQ10, R4-CANT-NO-AUTHORITY |
| How soon on the wire | Ronan: "not yet worth designing a bitstream around". Cael: "Practice before protocol". RFC-0004 §6 already describes a score in a proposed product RFC | CQ1, D-SCORE |
| Register on shared streams | D19's plain operational language against the room's liturgical register | CQ5 |
| The unit | Single items (the examples, the specimen) against sequences (Ronan's posture study; Emeric's H5) | CQ12 |
| This draft against the snapshot | Silas wrote "linguistic prosody" and "contour"; this draft proposes other words (CD5, CD6). Silas's text stays quoted in revision §3 | the §6 opening |
