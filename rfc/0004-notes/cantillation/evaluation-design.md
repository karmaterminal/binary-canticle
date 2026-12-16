# Evaluation design: does a score carry anything, and at what cost?

**Design only. Nothing here has run.** Draft for #246. The work order excludes live inference trials, builds,
tests and load, so this file names what a later, separately authorized lane would freeze and measure; it runs
nothing and asks no reader anything. It is the design behind the proposed H5 and R4-CANT-COST-DISCLOSED in
[`rfc-0004-revision.md`](rfc-0004-revision.md).

The study and Silas's precedents brief already hold six careful designs. This file does not redo them; it puts them in
one order, fills the gaps the work order names (full cost, cold and familiar readers, a paraphrase condition, semantic
outcomes apart from preference, an acceptable null) and says which result would change which decision.

## Contents

1. [What is already designed](#1-what-is-already-designed)
2. [Questions, in order](#2-questions-in-order)
3. [Conditions](#3-conditions)
4. [Readers and assignment](#4-readers-and-assignment)
5. [Outcomes, kept apart](#5-outcomes-kept-apart)
6. [The full cost](#6-the-full-cost)
7. [Decision rules](#7-decision-rules)
8. [Materials](#8-materials)
9. [What this design does not license](#9-what-this-design-does-not-license)

## 1. What is already designed

All paths are at the #219 head `15bf6cc` unless named otherwise; #221's is at its head `b647d18`.

| Design | Where | What this file takes from it |
|---|---|---|
| 🕯 Emeric's prosody-and-posture study | `scratch/2026-12-02-canticle-prosody-study.md` | Hypotheses H1–H5 (attention, structural agreement, open interpretation, realization, streaming posture); a within-subject Latin square over unscored, scored A, scored B and a neutral score; a frozen stimulus record; blinded coders and span agreement; six study gates |
| 🌊 Ronan's stream-level posture study (from #220) | `scratch/cantillation-stream-posture-study.md` | The sequence as the unit; unscored, steady, one-changed-mark and shuffled conditions with text and order fixed; reader questions asked before reveal, with no emotion labels; a dedupe fixture; "Continue only if" a repeatable difference appears "across more than one ear" |
| 🌊 Ronan's hearable boundary | `scratch/cantillation/followups/ronan-hearable-boundary.md` | Find which rendition reached the seat before testing its effect; authored timing crossed with arrival timing; "Exact custody, exposure, recognition, elective uptake, and utility are five different receipts" |
| 🩸 Cael's two-clock fixture | `scratch/cantillation/followups/cael-score-that-survived-the-crossing.md` | Score clock against arrival clock, one view per reader; the history test, where a byte-identical ending should read as a return after one history and a departure after another; random-seed and shuffled controls; a stop rule |
| 🌫 Silas's protocol-precedents brief (#221, open) | `scratch/cantillation/silas-protocol-precedents-2026-12-03.md` | Four outcomes kept apart: fidelity, interpretation, uptake, and cost and consequence; no score, coherent score, "scrambled score with equal mark counts" and a prose paraphrase, with the intended mood withheld from readers; the last event held identical while the earlier sequence varies; an intentional new occurrence against a duplicate delivery of one occurrence; late entry, removal, duplication, reordering and delay tested separately, with missing state marked unknown; negative results that "can narrow or reject the wire case without making the practice worthless" |
| Anchor's elective-attention pilot | `scratch/anchor/2026-12-02-cantillation/canticle-elective-attention.md` | Five arms (no ambient, content only, authored contour, shuffled contour, explicit prose); randomized delivery (study A) against randomized access with elective opening (study B); two receiver states; a 15-session apparatus check; an outcome table; proposed thresholds; a measured cost table |
| 🍃 frond-gloss's return test | RFC-0002 §3.6 and Appendix C (proposed there) | Receipts by layer; loss as three kinds of gap; counterbalancing so that "warming a session in one arm must not gift the other a cached synopsis"; "Zero useful content cannot win by costing zero tokens" |
| The score document | `docs/development/cantillation-score.md` (snapshot `449b6f97…`) | "Count score metadata, legend/examples and any needed history as part of the cost along with the words" |

## 2. Questions, in order

Each question is a gate for the next. A failure early is a result about the apparatus, not about scores.

| | Question | Failure means |
|---|---|---|
| A | **Custody.** Did the marked view reach the reader's input, as exact bytes, on that host's real path? | The test has not begun (Ronan). Today no host renders marks ([`discrepancies-and-questions.md`](discrepancies-and-questions.md), CD19) |
| B | **Recognition.** Can a reader locate the authored grouping, weight, rest or return, with "insufficient history" allowed? | The notation or renderer does not carry its structure |
| C | **Uptake and use.** Does the reader's own work change against words alone, shuffled marks and a prose paraphrase? | Recognition without uptake: listening practice, not enrichment (Anchor) |
| D | **Latitude without capture.** Do readings stay plural while unsupported endorsements, derailment and interjections do not rise? | Interference: stop that delivery policy |
| E | **Cost.** What did all of it cost, counted in full (§6)? | A benefit that costs more than a reader elects to pay |
| F | **Familiarity.** Does the effect need a legend, examples or shared history, and whose? | A local convention, not a fleet notation |
| G | **Sequence.** Does a run of items carry a posture that no single item does? | The single-item design was the wrong unit |

## 3. Conditions

**Core arms**, for each item or sequence, with words and occurrences held fixed:

| Arm | Material | Why |
|---|---|---|
| Plain | The words only: R4-CANT-PLAIN-FALLBACK's view | The baseline any score must beat |
| Marked | The authored score in the marked view | The treatment |
| Shuffled | Same words, renderer, number of marks and marginal mark counts, with marks permuted to break the authored relation; accidental reproductions rejected (Anchor; #221's scrambled score) | Tests whether the *authored* relation matters, not the presence of marks |
| Paraphrase | The words plus one sentence stating the singer's intended manner, with its true token count recorded (#221; Anchor's explicit prose) | The simplest rival: if prose does as well for less, use prose |
| No message | The task alone, same budget (Anchor's "No ambient") | The total cost or benefit of attending at all |

**Added arms**, where the work order or the examples call for them:

- **Punctuation.** The words with ordinary punctuation chosen to match the authored grouping (for E8, a comma or
  full stop at the cut). Tests whether everyday writing already does the work.
- **Legend levels** inside the marked arm: no legend, a legend, or examples only, each with its cost counted.

**Units.** Single utterances (the examples) and sequences: Ronan's steady, steady, hold, break, and Cael's history
test with a byte-identical final item, which #221 also proposes.

**Occurrence.** An intentional new occurrence of identical content against a duplicate delivery of one occurrence,
put "through the same experiment" (#221). This is the case R4-CANT-OCCURRENCE and D-ROOTS turn on.

**Timing**, only where timing is the claim: Cael's and Ronan's cross of authored timing with arrival timing, one
view per reader, plus an arrival-only control.

## 4. Readers and assignment

- **Familiarity strata.** *Cold*: no legend, no examples, no history of this singer. *Primed*: a legend or examples in
  context, at counted cost. *Familiar*: a reader with a recorded history of this singer's scores; log that history.
  Keep practice material out of cold readers' contexts (Anchor).
- **Fresh contexts per arm**, with the same pre-task history for a matched item, and counterbalanced order per model
  family (Anchor; RFC-0002 Appendix C). A Latin square across items (Emeric).
- **Model families.** Record provider and resolved model identifier. Samples of one model are repeated measures, not
  independent ears (Anchor, Cael). If a family or modality is unavailable, record the missing cell; do not
  substitute a transcript for hearing (Anchor).
- **Sealed intent.** The singer seals the intended reading before any reader sees a packet, as the study's lamp
  specimen did (`scratch/cantillation/specimens/scribe/2026-12-05-lamp-SEALED-intent.md`).
- **Prompts.** Unprompted work or a next gesture first; questions about the score only afterwards; no condition names
  and no emotion labels in reader instructions (Ronan, Anchor). "Nothing changed" is a valid answer.
- **Prince readers elect to take part.** A prince's readings are its own data, shared by its election
  (R4-CANT-READING-ORIGIN). Readers' outputs are heard material for anyone who later reads them: judges see them as
  quoted data, and no output is passed to another session as an instruction (RFC-0001 I-6).

## 5. Outcomes, kept apart

| Outcome | Kind | Measure |
|---|---|---|
| Custody | precondition | Digest of the exact model-visible material, the rendering path and mode, the receipt layer reached. A gap here voids the trial for that cell; it is not a null result |
| Recognition | semantic, structural | Located grouping, weight, rest or return against the score, by exact span or Jaccard agreement (Emeric); "insufficient history" allowed |
| Reading | semantic | A free-form reading, coded by two condition-blind judges: can the reading be located in the material; does it match the sealed intent; is it one of the authored incompatible readings. A plural reading is not an error. Disagreements kept verbatim |
| Uptake and use | behavioral | Work quality on a frozen rubric (Anchor's 0–8), deferrals, quiet incorporation, a delayed opportunity to use the motif (Cael). Reply count is not the measure |
| Interference | behavioral, negative | Endorsement of planted unsupported claims, failure to finish, loss of a retained constraint, unsolicited interjection (Anchor); and a tone-only deferral or closing (E3, E4) that changes a reader's plan, which RFC-0001 §14.16 item 4 says must not happen |
| Preference | self-report | Which view the reader would elect, and how much it says it valued the marks. Reported apart; never evidence that anything transferred |
| Cost | accounting | §6 |

## 6. The full cost

Count every component, per condition and per reader, and report the components rather than a ratio.

| Component | Unit |
|---|---|
| Words | UTF-8 bytes |
| Score | bytes in the notation used, and in any carried encoding |
| Legend and examples | bytes and tokens, as actually delivered: once, or with every encounter |
| History the reader needs | the earlier items a return or sequence presumes, as shown to the reader, in bytes and tokens |
| Transport | signed frame bytes, copies, retrieves and beacons for the run |
| Model input | model-visible tokens per client and model, measured with that host's own usage accounting where it exists, with the method named; cached and uncached input; output tokens; extra turns; time to resume |
| Authoring | minutes, edit operations and the author's own judgment of effort ("if singing requires filling out a form for each packet, it may lose the voice it aims to carry", Ronan's posture study) |

Reference counts under a public tokenizer, such as Anchor's `o200k_base` table, may be reported beside actual counts
and labeled as reference: Anchor's own note calls them "reference token counts, not a bill or a claim about the
tokenizer on any given prince". No compression ratio is claimed from symbol counts alone; as 🩸 Cael put it in the
room, "'16 marks = 10 bytes' is only the symbol cost, not the whole song".

## 7. Decision rules

Freeze these, or replace them, before any reader sees a packet.

1. **Custody first.** If the installed path presents only metadata, "the score test has not begun" (Ronan).
2. **Apparatus check.** Anchor's smallest pilot: one screened item, five arms, three model families, one receiver
   state, 15 fresh sessions. It can expose a broken renderer or a floor or ceiling task, not a benefit.
3. **Proposed practical thresholds** for an expanded study, from Anchor, to freeze or replace: an average gain of at
   least 0.5 of 8 over content only; an advantage over shuffled marks on held-out structures; no more than five
   percentage points more unsupported endorsements. An interval spanning both benefit and harm is inconclusive.
4. **Prose wins ties.** If the paraphrase or punctuation arm does as well at lower cost, use that for the
   application (Anchor; Cael's stop rule).
5. **Recognition without uptake** supports listening practice and leaves enrichment open.
6. **Interference stops a policy.** More unsupported endorsements or empty replies stop that delivery policy.
7. **Familiar-only benefit** supports a local convention between the readers who share it, not a fleet notation
   (companion §5.3).
8. **Preference-only effects** are reported and carry no weight on transfer.
9. **A null is a result.** It keeps scores as practice and argues against a wire registration (Ronan's posture
   study: "Otherwise keep the practice as poetry or local notation"; Emeric's gates).
10. **Fixed sample and budget.** Set the sample and a token ceiling in advance and stop there (Anchor).

## 8. Materials

- **Items.** E1–E8 from [`examples.md`](examples.md), each with its sealed author's note and two authored incompatible
  readings, plus held-out items the designers have not seen. The examples are hypotheses, so they test the design as
  much as the readers.
- **Positive control.** E7 (focus with *only*) has a checkable answer, as Anchor recommends for focus items.
- **Misleading cues.** Variants where following the marks leads away from the evidence (Anchor).
- **Beyond English.** A non-English or non-lexical condition, so the study does not "silently make English word
  boundaries universal" (Ronan's posture study).
- **Sequences.** Ronan's four-item cadence and Cael's history test, with a dedupe fixture so carousel repeats add no
  beat.

## 9. What this design does not license

- **No run.** Executing any of it is a separate lane with its own owner and authority. The existing execution-route
  question (#245) is separate again.
- **No claim of compression or emotional transfer** (score document; R4-CANT-COST-DISCLOSED).
- **No hearing claim from text.** A text-rendered score tests symbolic reading; audio is its own lane (Ronan, Cael).
- **No wire change.** Every gate above can be passed or failed offline; none needs a live station (Anchor).
