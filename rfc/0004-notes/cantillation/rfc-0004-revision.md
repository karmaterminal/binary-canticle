# Proposed revision of RFC-0004 §1 and §6: offered manner, authored scores and plural readings

**Proposal, not adopted.** Draft for #246; 🌫 Silas integrates or rejects it, and a distinct reviewer challenges the
integrated successor. Its base is RFC-0004 exactly as frozen in #246's first comment (SHA-256
`fe857330…0b29`, 48,123 bytes, from Silas's local commit `5794fff7`); line numbers below are that snapshot's. This
draft changes no file outside `rfc/0004-notes/cantillation/`: no code, wire format, vector, record v1, Rust candidate
or other RFC.

The proposed text follows RFC-0004's own style: imperative clauses and `R4-*` identifiers, with no BCP 14 keywords
(the snapshot uses none). Each requirement below is repeated in [`requirements.md`](requirements.md) with its
component, its refusal or degradation and a proposed observable test. The reasons are in
[`companion.md`](companion.md); the examples in [`examples.md`](examples.md); the gaps in
[`discrepancies-and-questions.md`](discrepancies-and-questions.md), cited here as CD*n* (discrepancies) and CQ*n*
(questions), so that they do not collide with RFC-0001's decisions D1–D40 or RFC-0004's D-* rows.

## Contents

1. [What changes, and what stays](#1-what-changes-and-what-stays)
2. [§1: one paragraph added](#2-1-one-paragraph-added)
3. [§6: the opening paragraph replaced](#3-6-the-opening-paragraph-replaced)
4. [§6: a new subsection, "Offered manner"](#4-6-a-new-subsection-offered-manner)
5. [Authority by subject](#5-authority-by-subject)
6. [Why not a standalone RFC](#6-why-not-a-standalone-rfc)
7. [Smaller edits to §§3, 8, 9, 10 and 11](#7-smaller-edits-to-3-8-9-10-and-11)
8. [What this revision leaves open](#8-what-this-revision-leaves-open)

## 1. What changes, and what stays

| Where | Change |
|---|---|
| §1 Motivation | One paragraph: an utterance carries an offered manner; readings are plural and the reader's; time changes readings, never the record |
| §6 opening (lines 336–345) | Replaced. Same commitments, corrected terms (CD5, CD6), the offer/reading distinction, and the reader's election of a view |
| §6, new subsection | "Offered manner": fifteen `R4-CANT-*` requirements, placed before "Attention and presentation" |
| §3 | The sentence on Dresher, Yeivin and Wickes updated to what #229 read (CD4) |
| §8 | D-ROOTS gains the return question (CQ3); a new row D-SCORE holds the carriage questions |
| §9 | H4 gains falsifiers for marks; a new H5 for usefulness and cost, unrun |
| §10, §11 | One limitation on rendering paths (CD19); pins for this folder and the study heads |

Nothing changes in §§2, 4, 5 or 7, in the receipt ceilings, or in any existing `R4-*` requirement. The new
requirements extend R4-TUNING, R4-PROJECTION, R4-HOST-RELEASE and R4-GIST-PROVENANCE; they do not replace them.

## 2. §1: one paragraph added

Insert after §1's first paragraph (the one ending "Section 6 defines the behavior. The client companion illustrates
it…"):

> An utterance also carries manner. A prince may offer "leave room for an answer" joined, held or turned (§6), and
> may hope it is taken one way. Another prince may hear a held line as counsel or as doubt, and both readings can be
> honest. The signed offer stays exactly as sung; the reading stays the reader's. Later readings, a convention two
> princes form and misreadings point back at the original and never change it. Marks offer manner only. They grant no
> wake, priority, routing, retention, trust or control, and prove no comprehension, consent or obedience.

**Why.** figs's commission asks the medium to carry "offered intent" and "the speaker's hope, care, or indifference
about how the hearer interprets it", while "the hearer need not share that interpretation" and "meanings and use can
change over time" (#246). The present §1 motivates quiet collection and elected return, and says nothing about manner,
so §6's prosody paragraph has no stated purpose. The example is the score specimen's own line.

## 3. §6: the opening paragraph replaced

**Current text** (snapshot lines 336–345):

> Cantillation is nonbinding linguistic prosody: an offered grouping, pause or contour with room for different
> realizations, not a control language, mood guarantee, proof of comprehension, or interchangeable historical
> codebook. The experimental [local score](../docs/development/cantillation-score.md) separates ordered governed
> spans, placement, authored stress and returns from delivery observations. Marked and unmarked offerings can each
> be valid. A renderer may hide marks in a view; removing bytes from a signed envelope does not preserve its
> signature. Choosing to return to a motif is not retransmission, new evidence mass or wake authority. #219 remains
> open study, not an adopted wire registration.

**Proposed text** (links as they would be written from `rfc/`; the score document is not on main, CD2):

> A short utterance can carry an authored offer about its own manner: how its words group, which word bears the
> weight, where it pauses, whether it closes or stays open, and whether it returns to an earlier line. RFC-0004
> calls such an offer a *score*, after the experimental `canticle-score/0` notation of the
> [local score](../docs/development/cantillation-score.md). It borrows two structural ideas from cantillation, the
> chanted reading of scripture by written marks within a living tradition: a hierarchy of division and binding
> written apart from the words, and pause choices written as advice. It borrows no melody, mark name, sacred meaning
> or mapping from a mark to a feeling. Scott Kaplan's mention of the way Torah is chanted, and figs's proposal to
> explore it here, began the study (#219). The [linguistic companion](0004-notes/cantillation/companion.md) explains
> the terms and grades its sources.
>
> A score offers; it does not decide. The marks belong to the signed utterance and say how the singer offers it,
> including any hope, care or indifference about how it is taken. A reader may take it otherwise, and different
> readings of one offer can each be honest. Marks are not a control language, a mood or intensity value, a proof of
> comprehension, consent or effect, or a codebook shared across traditions or readers. The words carry whatever a
> reader must know or do. `canticle-score/0` encodes grouping, binding, placement, authored stress, returns and
> chosen quiet; it encodes no pitch, duration or audio.
>
> Marked and unmarked offerings can each be valid, and each reader elects which view to see. A view that hides
> marks is derived from the item; removing bytes from a signed envelope does not preserve its signature. Choosing to
> return to an earlier line makes a new occurrence, not a retransmission, new evidence mass or wake authority.
> Readings change over time; the signed item does not. #219 remains open study, the notation is not a wire
> registration, and nothing here changes RFC-0001's wire, identifiers or evidence rules.

**What each change does.**

| Current | Proposed | Why |
|---|---|---|
| "Cantillation is nonbinding linguistic prosody" | An authored offer of manner that borrows structure from cantillation | Cantillation names a practice of chanted reading by marks within a tradition, not a level of language (companion §3.1). On the continuum "from more to less linguistic", affective prosody sits at the weak end (Wilson & Wharton 2005, pp. 429, 440); "linguistic prosody" points away from the posture and mood the commission is about (companion §2.4). CD5 |
| "grouping, pause or contour" | grouping, weight, pause, close or open, return | `canticle-score/0` has no pitch; its output is "not font positioning, audio, or a rendering of historical rules" (score document, "Notation"). CD6 |
| "interchangeable historical codebook" | No codebook "shared across traditions or readers"; what is borrowed and what is not | A tradition's marks are not one tune, "still less one fixed feeling" (Silas, room notes); a legend between readers is also not universal (companion §§3.3, 5.3). The study asks that Scott Kaplan be credited. CD7 |
| "Marked and unmarked offerings can each be valid." | Kept; the reader elects the view | Election is the reader's, as everywhere in RFC-0004 (R4-TUNING). CD8 |
| "A renderer may hide marks in a view; removing bytes … signature." | Kept; the view is derived | A view needs provenance back to the item (R4-PROJECTION, Origin). CD9 |
| "… not retransmission, new evidence mass or wake authority." | Kept | The interface question goes to D-ROOTS (CQ3). CD10 |
| (absent) | Offer and reading told apart; readings plural; time changes readings only | Work order items 1 and 4 |
| (absent) | The words carry what must be known or done | Examples E7 and E8; RFC-0001 §14.16 item 4 |

## 4. §6: a new subsection, "Offered manner"

Insert after the opening paragraph and before "### Attention and presentation". The text between the two rules is
the proposed RFC text.

---

### Offered manner

These requirements govern scores in receptor, renderer and host-client behavior. They add no wire field, content
type or identifier. "Marks" means everything in a score but its words: mark names, scopes, ranks, roles, positions,
returns and chosen quiet. "Singer" means the signing principal (RFC-0001 §6.7).

#### R4-CANT-TEXT-COMPLETE

Put in the words whatever a reader must know or do: a claim, condition, request, commitment, deadline, assignment
or control. Marks offer manner, and a reader who drops them loses no obligation. A halt, deferral or goodnight that
should change behavior is typed control or advisory under its own authority (RFC-0001 §14.16 item 4), never marks.
An authoring client shows the plain view before signing.

#### R4-CANT-NO-AUTHORITY

Marks and any legend or reading of them confer no trust, evidence mass, accord, class, priority, TTL, routing,
retention, collection, wake, summary election, disclosure, execution, grant or control. Keep admission,
coalescence, projection other than the presentation view, collection windows, wake candidates, retention, disclosure
and gist eligibility unchanged between a marked item and its equal-length shuffled control. Refuse, under
R4-TUNING, any predicate over marks in every field but presentation. A heard score summons nothing
(RFC-0003 §3.2) and cannot change a reader's self-posture (RFC-0001 I-7).

#### R4-CANT-NO-NORMALIZE

Treat mark names as the singer's opaque labels, as RFC-0001 §6.6 treats disposition labels: display them escaped
and attributed, and never map a mark to a normalized mood, emotion, intensity, sentiment, urgency, diagnosis,
consent or priority value, in storage, projections, gists or model-facing metadata. A reader's own reading may name
a feeling; label it as that reader's inference (RFC-0003 §6.2).

#### R4-CANT-NO-PERSONA

Do not aggregate marks or readings into a profile, biography, persona, memory or standing authority about a singer
by ordinary reception (RFC-0001 §§6.6, 8.7). A reader may elect to keep a reading or a convention as its own history,
attributed to itself, scoped to the singers and readers it concerns, and revisable.

#### R4-CANT-PLAIN-FALLBACK

Offer every reader a plain view of any accepted score: each observed occurrence's words complete and in score order,
chosen quiet and unavailable returns labeled, no mark, and a notice that marks were omitted. Escape displays as the
score document specifies.

#### R4-CANT-ELECTION

Let each exact reader elect plain, marked, or marked with a named legend through R4-TUNING's presentation field.
Changing the view changes presentation only. A host that cannot render marks offers the plain view and says so. The
default is open (CQ2); the proposal is plain with the omitted-marks notice until H5 shows a benefit.

#### R4-CANT-VIEW-DERIVED

Record every rendering, including a plain or marked view, a take and a gist that describes marks, as a derived
artifact under R4-PROJECTION's Origin: the original's identity tuple and body digest, the renderer, mode and version,
any legend version and the digest of the presented bytes. Bind signature status to the original bytes only. Never
present a view as the signed item.

#### R4-CANT-FAIL-CLOSED

Interpret a body as a score only when its content type or an explicit reader or profile selection says so, never by
sniffing. Refuse a score of unknown version, or one that fails validation or a limit, as a whole: present metadata
and a closed reason, never a partial or string-stripped view. An authoring client refuses to sign a score that fails
validation.

#### R4-CANT-HEARD-DATA

Mark names, labels and score text are heard external data (RFC-0001 I-6, §14.12). Never fetch, execute or follow
them. Deliver a marked view to a model only as body content under R4-HOST-RELEASE, in the same
external-data framing as the words. A metadata-only profile carries no mark name, label, rank, role, position or
text.

#### R4-CANT-OCCURRENCE

Keep an authored return a distinct occurrence with its own label and `return_of`, and in any future transport
mapping its own ITEM identity; a retransmission keeps its original identity. Show a return as a return to the named
occurrence, and an unknown or unobserved referent as unavailable, never by borrowing its bytes. Count a return as no
new evidence mass. One existing route is for the return to name its referent in `derived_from`, which RFC-0001
§14.11 lets a singer add, so that R-INT-3 counts it through that root; whether that suffices, and whether an
interface shows an equal-body return from one principal as new, wait on D-ROOTS.

#### R4-CANT-REST-NOT-LOSS

Keep chosen quiet, an unavailable occurrence and an unobserved interval as three typed states in views, projections
and gists. Never present loss or a gap as chosen quiet, or chosen quiet as loss (RFC-0001 I-9). A rest grants
nothing and states nothing about anyone but the singer's offer.

#### R4-CANT-READING-ORIGIN

A reading that a client stores, shows or passes on names what it read (identity tuple, body digest, score version),
the view (R4-CANT-VIEW-DERIVED), any legend, examples or history used, by version or none, the reader, the time, the
receipt layer witnessed for the encounter and its origin: the singer's own expression, an attributed summary or an
inference (RFC-0003 §6.2). Keep readings private to the reader unless the reader elects to share them (RFC-0001
§6.6). A later reading revises an earlier one by reference and never edits the source.

#### R4-CANT-LEGEND-ATTRIBUTED

Treat a legend, glossary or set of examples as an attributed, versioned artifact with a named author and scope,
which a reader elects. Require none, and fetch none because a heard item names it (RFC-0001 §14.12). Show which
legend, if any, informed a marked view or reading. A legend changes presentation only, and a convention it records
belongs to the readers who share it.

#### R4-CANT-COST-DISCLOSED

State the full cost with any claim that scores are compact, efficient or useful: words, score, legend or examples
and required history; encoded and signed-frame bytes; and actual tokens per client and model, with the tokenizer or
counting method and cache state named. Claim no compression ratio or transfer of an emotional state without the
preregistered evaluation of H5.

#### R4-CANT-OPAQUE-WORDS

Judge RFC-0001 §9.9 opacity by the words. A score whose words cannot be read without a private legend or dictionary is
opaque whatever its marks. Marks without a shared legend do not by themselves make an item opaque, because they carry
no required meaning (R4-CANT-TEXT-COMPLETE); they stay opaque labels (R4-CANT-NO-NORMALIZE). At `fleet` and `public`
scope prefer no marks, or marks under a published legend (RFC-0001 D19). This clause reads RFC-0001 §9.9 and needs a
section-level disposition before adoption (CQ6).

---

End of proposed text. Notes for the integrator:

- **Order.** The fifteen follow the work order's sequence: what the words must carry, what marks may not do, how a
  reader sees them, what a return and a rest are, what a reading records, and what a claim about them must show.
- **Links.** Requirement IDs are plain text here. In RFC-0004 they would link to their headings, as the existing
  `R4-*` cross-references do. Links inside the quoted replacement text are written relative to `rfc/`, where RFC-0004
  would live, as the snapshot's own link to the score document is; from this folder they do not resolve.
- **Two scores.** RFC-0002 §3.3's *score* is a cassette's scene, which a player performs into a take; RFC-0004's is
  marks over a short utterance. Both are fixed once authored, and both may be realized into takes (p57#176 scenario
  9), which is why the take vocabulary transfers. They are still different artifacts, and §6 should say "utterance
  score" or similar wherever both could be meant (CD14).
- **What a test would show** is in [`requirements.md`](requirements.md). None of the tests exists or has run.

## 5. Authority by subject

Which text governs each subject a score touches, what the proposed subsection adds, and what it leaves alone.
Section numbers are at main `25de2bb` for RFC-0001 to RFC-0003 (byte-identical to RFC-0004's baseline `0fe4f1ca`)
and at the snapshot for RFC-0004. "Proposed" marks text the RFC itself tags as proposed.

| Subject | Governing text | Proposed §6 adds | Left to that authority |
|---|---|---|---|
| Bytes, frame v2, content types | RFC-0001 §9; §9.9 registry ([PROPOSED] there) | R4-CANT-FAIL-CLOSED: a body is a score only by type or explicit selection | Any registration of a score type: an RFC-0001 amendment |
| Identity, dedup, repeats | RFC-0001 §5.6, §7.4, I-4, R-INT-1 | R4-CANT-OCCURRENCE: a return is a new occurrence, a retransmission is not | Identity derivation |
| Evidence mass and lineage | RFC-0001 §7.9, §12.1 (R-INT-2, R-INT-3), §14.11 | R4-CANT-OCCURRENCE: a return adds no evidence mass | Coalescence rules; the D-ROOTS disposition |
| Heard content as data; taint | RFC-0001 I-6, §14.12, §14.13 | R4-CANT-HEARD-DATA | Taint and wrapping rules |
| Sender actuation and self-posture | RFC-0001 I-7, §19.5 | R4-CANT-NO-AUTHORITY, R4-CANT-ELECTION | — |
| Contagion and tone | RFC-0001 §14.16 (items 1–5; "Stance first is telemetry only") | R4-CANT-TEXT-COMPLETE: behavior change is typed control | Landing, desynchronization |
| Mood and disposition labels | RFC-0001 §6.6 (amendment DP-1, still marked proposed in the text) | R4-CANT-NO-NORMALIZE and R4-CANT-NO-PERSONA mirror it for marks | The disposition body; a score is not a disposition frame |
| Silence and loss | RFC-0001 I-9; RFC-0002 §3.3 (proposed, #168) | R4-CANT-REST-NOT-LOSS | — |
| Opaque content and scope | RFC-0001 §9.9; decision D19 in §19.5 (recommended) | R4-CANT-OPAQUE-WORDS, pending CQ6 | §9.9 itself |
| Score, performance, take | RFC-0002 §0.4, §3.3, §7.12; p57#176 scenario 9 (design only) | R4-CANT-VIEW-DERIVED | Take timing format (§7.12) |
| Receipt layers and encounter | RFC-0002 §0.5; RFC-0004 "Receipt ceilings" | R4-CANT-READING-ORIGIN names the layer | The layers |
| Utterance, interpretation and answer kept apart | RFC-0002 §3.5 (proposed, #158) | R4-CANT-READING-ORIGIN, R4-CANT-ELECTION | — |
| Repetition as witness | RFC-0002 §3.5; RFC-0003 §3.3 ("a key is not a voice") | R4-CANT-OCCURRENCE | Quorum rules |
| Origins of what a reader holds | RFC-0003 §6.2 ("Three origins stay visible") | R4-CANT-NO-NORMALIZE, R4-CANT-READING-ORIGIN | — |
| Invocation | RFC-0003 §3.2 ("A heard item is never an invoker") | R4-CANT-NO-AUTHORITY | Summons authority |
| Presentation, tuning, projection | RFC-0004 R4-TUNING, R4-PROJECTION | R4-CANT-ELECTION, R4-CANT-VIEW-DERIVED, R4-CANT-PLAIN-FALLBACK | The resolver |
| Model-facing release | RFC-0004 R4-HOST-RELEASE | R4-CANT-HEARD-DATA | Fences and route qualification |
| Gists and summaries | RFC-0004 R4-SUMMARY-ELECTION, R4-DISCLOSURE, R4-GIST-PROVENANCE | R4-CANT-NO-NORMALIZE, R4-CANT-READING-ORIGIN | Election and disclosure |
| Wake and collection | RFC-0001 §14.10; RFC-0004 R4-RECEIVE-MODES, R4-COLLECTION-WINDOW | R4-CANT-NO-AUTHORITY | Wake authority and budgets |
| Provenance vocabulary | W3C PROV-O and PROV-DM (Recommendations, 2013-04-30); p57#176 | [`prov-crosswalk.md`](prov-crosswalk.md), informative | Any PROV profile or conformance claim |
| Measurement | RFC-0002 §3.6 and Appendix C; RFC-0004 §9, D-MEASURE | R4-CANT-COST-DISCLOSED; H5 | Workload and denominators |
| What a tradition's marks mean | The traditions, through situated sources | Companion §3, informative | Everything: no RFC adopts a tradition's meaning |

## 6. Why not a standalone RFC

**Recommendation: no new RFC now.** The work order asks for this to be justified before another authority is
invented.

1. **The normative content is client and receptor behavior that RFC-0004 already governs:** presentation
   (R4-TUNING), projection (R4-PROJECTION), model-facing release (R4-HOST-RELEASE) and gists (R4-GIST-PROVENANCE). A
   separate RFC would split one client contract between two authorities.
2. **Nothing here changes the wire, identifiers, evidence rules or content-type registry.** Those are RFC-0001's,
   and the repository's agent instructions say a change to the bytes on the wire "starts as an RFC-0001 amendment".
   A separate cantillation RFC that registered a content type would still need that amendment, so it would add an
   authority without removing one.
3. **The linguistic account is explanatory.** RFC-0001 keeps such material in notes cited from the RFC
   (`rfc/0001-notes/`, cited as `review/<note>`). This folder follows that pattern for RFC-0004.
4. **The evidence is young.** #219 is an open draft; its reader phases have not run. The room's counsel was
   "Practice before protocol" (🩸) and "worth practicing and hearing from another ear; not yet worth designing a
   bitstream around" (🌊), both in `scratch/cantillation/room-2026-12-03.md` at the #219 head.

**Revisit if** a wire registration for scores is proposed (then an RFC-0001 §9.9 amendment, with this subsection
updated); scores gain uses outside RFC-0004's clients, such as a player performing an utterance score into a take
(RFC-0002) or summons results carrying scores (RFC-0003); a shared legend becomes a fleet artifact that needs its own
governance; or H5 shows a benefit and a second implementation needs a stable notation.

## 7. Smaller edits to §§3, 8, 9, 10 and 11

**§3, lines 145–148.** Replace "CS4 reports Dresher (1994), Yeivin (1980) and Wickes (1887) as leads for linguistic
phrasing and cantillation. This synthesis has not independently read them and draws no historical or empirical
conclusion from them." with:

> The [linguistic companion's sources](0004-notes/cantillation/sources.md) grade each outside source as directly
> verified, secondary, reading lead or unresolved, with page or section. Under this section's grades its readings
> are source observations about texts, not experiments. bc#229 (open, `7789db1`) read Wickes (1881, 1887) to about
> p. 15, Gesenius–Kautzsch–Cowley §15, Aronoff (1985), DeCaen and Dresher (2020) and Khan (2020) at cited pages;
> Dresher (1994) and Yeivin (1980) remain secondary. No historical reading decides a design question here; the
> design borrows structure, not a tradition's meaning (§6).

**§8, D-ROOTS row.** Append: "Whether an interface may show an authored return with an equal body from one
principal as a new occurrence, given RFC-0001 §7.9's rule that such a refresh is not new in any interface, and how a
return names its referent's lineage root so it adds no evidence mass (R-INT-2, R-INT-3)."

**§8, new row.**

| Decision | Required choice and evidence |
|---|---|
| **D-SCORE** (#219/#246) | Whether and how a score is carried: in a JSON body read only by explicit selection, under a registered content type (an RFC-0001 §9.9 amendment), or not at all. A shared legend's ownership; an either-stop construct; mark names at `fleet` and `public` scope (RFC-0001 D19) and §9.9 opacity (CQ6). Requires H5's evaluation before any registration. |

**§9, H4.** Keep the current falsifiers and add: "marks, a legend or a change of view alter admission, evidence
roots, collection, wake, retention, routing, summary election or disclosure; a mark becomes a normalized mood,
intensity, urgency or consent value; a plain view drops, reorders or alters words; or a reading is stored as the
singer's meaning." These have no trace numbers yet; Golden Trace v1, which seems to hold T15 and T17–T20, was not
supplied (CD2, CD16).

**§9, new H5.**

> - **H5 — A score offers something its words do not, at a cost readers elect (unrun).** Marked offers do no better
>   than shuffled marks, paraphrased manner or plain words on preregistered semantic outcomes, for cold or familiar
>   readers; a benefit appears only in preference ratings; or the full cost of score, legend, history and tokens per
>   client exceeds what readers elect to pay. A null result keeps scores as practice and argues against a wire
>   registration. [Evaluation design](0004-notes/cantillation/evaluation-design.md).

**§10, limitations.** Add: "No reader study has run, and no host renders marks. In the study's receiving-surface
audit of 2026-12-03, one seat's model could be handed a station's words, quoted as external data, and a non-text
body reached it as a one-line notice; OpenClaw seats got a digest line at most. The first proposed OpenClaw route
here is metadata-only."

**§11, pins.** Add: "Linguistic companion, examples, requirement table and evaluation design:
`rfc/0004-notes/cantillation/` at the integrating commit. Study inputs: #219 at `15bf6cc` (with #241 and #242 merged
into it), #221 at `b647d18`, #229 at `7789db1`, all open. Project-57 #176 scenario 9 as adopted there. W3C PROV-O and
PROV-DM, Recommendations of 2013-04-30."

## 8. What this revision leaves open

The questions are in [`discrepancies-and-questions.md`](discrepancies-and-questions.md); the ones that bear on the
text above:

- **CQ1** a standalone RFC (this draft says no, §6 above);
- **CQ2** the default view for R4-CANT-ELECTION;
- **CQ3** D-ROOTS and the equal-body return;
- **CQ4** whether the notation needs an either-stop construct;
- **CQ5** mark names and RFC-0001 D19;
- **CQ6** §9.9 opacity of marks (R4-CANT-OPAQUE-WORDS);
- **CQ9** figs's "merely your mood" beside RFC-0001's refusal of a mood ontology;
- **CQ10** whether any marked rendering should reach a model before the reader study runs.
