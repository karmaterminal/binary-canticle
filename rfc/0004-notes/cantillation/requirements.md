# Requirements and proposed tests for offered manner

**Proposed, not adopted. No test below exists or has run.** Draft for #246. Each `R4-CANT-*` requirement is stated
in [`rfc-0004-revision.md`](rfc-0004-revision.md) §4 in RFC-0004's style; this file adds, for each one, the component
or client it binds, its strength, what happens when it cannot be met, and an observable test someone could build.
The work order asks for exactly these four things (#246, item 7).

Three kinds of rule are kept apart:

1. **The `R4-CANT-*` requirements** (below): proposed client and receptor behavior, owned by RFC-0004.
2. **Invariants relied on, unchanged** ([§2](#2-invariants-relied-on-unchanged)): transport and protocol rules in
   RFC-0001 to RFC-0003 and RFC-0004's existing requirements. This proposal adds nothing to them and needs them to
   hold.
3. **Interpretive guidance** ([§3](#3-interpretive-guidance-not-requirements)): how plural readings work. It binds
   no component and has no test, because a reading is the reader's.

## Contents

1. [The requirements](#1-the-requirements)
2. [Invariants relied on, unchanged](#2-invariants-relied-on-unchanged)
3. [Interpretive guidance, not requirements](#3-interpretive-guidance-not-requirements)
4. [Hypotheses and traces](#4-hypotheses-and-traces)

## 1. The requirements

**Kinds of test.** *Fixture*: a fixed input corpus and expected outputs. *Differential*: two inputs that differ only
in their marks must give the same decision. *Trace*: an authored sequence of operations with expected state after
each, like RFC-0004's Client Attention Projection v3 traces. *Review*: a named reviewer checks a document or corpus
against a list and records pass or fail per entry. A shuffled control permutes mark names and nodes among
occurrences while keeping the score valid and, where the shuffle allows, its byte length; otherwise byte budgets are
set so that they do not bind.

| ID | Binds | Test kind | Examples |
|---|---|---|---|
| R4-CANT-TEXT-COMPLETE | authoring client, producer profiles, legend authors | trace, review | E2, E3, E7, E8 |
| R4-CANT-NO-AUTHORITY | receptor core, host adapter, tuning resolver, collection and wake, retention, summary executor | differential, trace | E3, E4, E8 |
| R4-CANT-NO-NORMALIZE | renderer, projection, gist producer, model-facing metadata | fixture, review | E5 |
| R4-CANT-NO-PERSONA | client stores, memory adapters, Project-57 projection | trace | E5 |
| R4-CANT-PLAIN-FALLBACK | renderer, every client that shows scores | fixture | all |
| R4-CANT-ELECTION | tuning resolver (presentation field), host adapter | trace | E1 |
| R4-CANT-VIEW-DERIVED | renderer, projection (Origin), gist producer, take store | fixture | E1 |
| R4-CANT-FAIL-CLOSED | score parser, renderer, authoring client | fixture | — |
| R4-CANT-HEARD-DATA | renderer, model-facing routes, metadata-only profile | fixture, differential | — |
| R4-CANT-OCCURRENCE | delivery view, future transport mapping, evidence roots, projection | fixture | E6 |
| R4-CANT-REST-NOT-LOSS | delivery view, projection (Coverage), gist producer | fixture | E4, E6 |
| R4-CANT-READING-ORIGIN | client reading store, gist producer, Project-57 projection | trace | E5, E6 |
| R4-CANT-LEGEND-ATTRIBUTED | legend artifacts, renderer, client | trace, differential | E5 |
| R4-CANT-COST-DISCLOSED | evaluation reports, documentation, pull requests | review | table in `examples.md` |
| R4-CANT-OPAQUE-WORDS | sender scope checks, receiver eligibility | differential, review | — |

### R4-CANT-TEXT-COMPLETE

- **Clause.** Whatever a reader must know or do is in the words; marks offer manner. A behavior change others should
  follow is typed control or advisory (RFC-0001 §14.16 item 4). The compose surface shows the plain view before
  signing.
- **Strength.** Proposed requirement on authors and authoring clients. No receiver can check it, which is why
  R4-CANT-NO-AUTHORITY must hold regardless.
- **When it cannot be met.** A compose surface that cannot show a plain view does not offer marks. A violation that
  slips through degrades to a reader missing the singer's meaning, never to an action taken on marks.
- **Proposed test.** (a) Trace: compose each pair in E7; the surface shows the same plain view for both before
  signing. (b) Review: for any shared example set or legend, a reviewer marks each entry pass or fail on "assigns no
  claim, condition, request, commitment or control to a mark".

### R4-CANT-NO-AUTHORITY

- **Clause.** Marks, legends and readings confer no trust, evidence mass, accord, class, priority, TTL, routing,
  retention, collection, wake, summary election, disclosure, execution, grant or control.
- **Strength.** Proposed requirement; the boundary the rest depends on (H4).
- **When it cannot be met.** R4-TUNING refuses a predicate over marks in any field but presentation, before an atomic
  revision, leaving the prior policy in force. A producer or host profile that keys a decision on marks is not
  qualified.
- **Proposed test.** (a) Differential: for each score in E1–E8, sign a marked item and its shuffled control with the
  same key, stream, class and expiry; assert equal admission, deduplication, evidence-root count, non-presentation
  projection fields, collection-window membership, wake candidates, retention eligibility, disclosure decisions and
  gist eligibility. (b) Trace: a tuning update whose wake field matches mark name `urgent` is refused, and the prior
  revision stays in force. (c) Trace: "goodnight princes" with E4's closing score and rest changes no session's
  activity or workflow state.

### R4-CANT-NO-NORMALIZE

- **Clause.** Mark names are the singer's opaque labels, displayed escaped and attributed, never mapped to a
  normalized mood, emotion, intensity, sentiment, urgency, diagnosis, consent or priority. A reader's naming of a
  feeling is labeled as that reader's inference.
- **Strength.** Proposed requirement, mirroring RFC-0001 §6.6 for disposition labels.
- **When it cannot be met.** A field that would hold such a value is not added; an output that needs one is refused.
- **Proposed test.** (a) Review of schemas: projection rows, tuning, receipts and gist metadata hold no field derived
  from score content other than the presentation view. (b) Fixture: a score with mark names `angry`, `urgent` and
  `consent` yields no such value anywhere but the escaped, attributed name in a marked view. (c) Review of sampled
  gists over marked items: any affect attributed to the singer is labeled as the executor's inference.

### R4-CANT-NO-PERSONA

- **Clause.** Ordinary reception aggregates marks or readings into no profile, biography, persona, memory or standing
  authority about a singer. A reader may elect to keep a reading or a convention as its own attributed, scoped,
  revisable history.
- **Strength.** Proposed requirement (RFC-0001 §§6.6, 8.7).
- **When it cannot be met.** Nothing keyed by the singer is written from marks; keeping needs the reader's explicit,
  typed act.
- **Proposed test.** Trace: receive, glance at and open twenty marked items from one singer; assert no stored object
  keyed by that singer holds mark-derived attributes or counts. Then keep one reading explicitly; assert it is
  attributed to the reader, scoped, linked to its item and revisable.

### R4-CANT-PLAIN-FALLBACK

- **Clause.** Every reader can have a plain view of any accepted score: each observed occurrence's words, complete
  and in score order, chosen quiet and unavailable returns labeled, no mark, and a notice that marks were omitted.
- **Strength.** Proposed requirement.
- **When it cannot be met.** A marked render that would exceed the render limit falls back to the plain view with the
  notice, never to a truncated marked view. A score that cannot be parsed follows R4-CANT-FAIL-CLOSED.
- **Proposed test.** Fixture: for the published specimens, E1–E8 and adversarial scores (empty text, chosen quiet,
  returns to absent labels, maximum sizes), compare the plain view structurally, not by string search: every
  observed occurrence's text exactly (after the documented escaping) and in order; chosen quiet and unavailable
  returns labeled; no mark node; the omitted-marks notice present.

### R4-CANT-ELECTION

- **Clause.** Each exact reader elects plain, marked, or marked with a named legend, through R4-TUNING's
  presentation field; the change is presentation only. A host that cannot render marks offers plain and says so.
- **Strength.** Proposed requirement; its default is open (CQ2).
- **When it cannot be met.** An election of an unsupported view or unknown legend is refused before revision.
- **Proposed test.** Trace: reader A elects marked and sees the marked view of E1; undo restores plain; reader B's view
  is unchanged throughout; run R4-CANT-NO-AUTHORITY's differential before and after the election and get the same
  results; electing an unknown legend is refused with the prior policy in force.

### R4-CANT-VIEW-DERIVED

- **Clause.** Every rendering (plain or marked view, take, gist describing marks) is a derived artifact under
  R4-PROJECTION's Origin, naming the original's identity tuple and body digest, the renderer, mode and version, any
  legend version and the presented bytes' digest. Signature status is bound to the original bytes only.
- **Strength.** Proposed requirement.
- **When it cannot be met.** A view whose origin cannot be recorded is not offered.
- **Proposed test.** Fixture: for each view a host returns, the projection row's Origin is "derived artifact" with all
  listed references, and the signature indicator follows verification of the original bytes. Two items with equal
  plain views keep two derived artifacts, each linked to its own original.

### R4-CANT-FAIL-CLOSED

- **Clause.** A body is a score only by content type or explicit selection. A score of unknown version, or one that
  fails validation or a limit, is refused whole: metadata and a closed reason, never a partial or string-stripped
  view. Authoring clients refuse to sign invalid scores.
- **Strength.** Proposed requirement; the score document's parser and command line already refuse these inputs and
  print no truncated score.
- **When it cannot be met.** No view at all; the item stays visible by its metadata.
- **Proposed test.** Fixture of invalid scores, one per rule in the score document's "Notation": unknown version;
  an object anywhere; duplicate keys; overlapping siblings; offsets off a UTF-8 boundary; rank not strictly
  decreasing; `bind-next` with non-touching spans; more than three mark nodes on a branch; each size limit plus one;
  a self or forward return. Each gives no plain or marked output, metadata and a closed reason. An `application/json`
  body without a score selection is shown as JSON. The authoring client refuses to sign each invalid score.

### R4-CANT-HEARD-DATA

- **Clause.** Mark names, labels and score text are heard external data: never fetched, executed or followed; a
  marked view reaches a model only as body content under R4-HOST-RELEASE, in the words' external-data framing; a
  metadata-only profile carries no score-derived name, label, rank, role, position or text.
- **Strength.** Proposed requirement, applying RFC-0001 I-6 and §14.12.
- **When it cannot be met.** Without the framing or a qualified route, no marked view goes to a model.
- **Proposed test.** (a) Fixture with mark names and labels holding control characters, bidirectional controls, line
  and paragraph separators, URL-like strings, markup and imperative text: displays escape them as the score document
  specifies, and a sandbox trace shows no fetch or process start. (b) The model-facing rendering places the marked
  view inside the same wrapper as the words. (c) Differential: the metadata-only output for a marked item equals,
  byte for byte, the output for an unmarked item with the same metadata.

### R4-CANT-OCCURRENCE

- **Clause.** An authored return is a distinct occurrence with its own label and `return_of`, and its own ITEM
  identity in any future mapping; a retransmission keeps its identity. A return is shown as a return; an unknown or
  unobserved referent as unavailable. A return adds no evidence mass.
- **Strength.** Proposed requirement; the interface question waits on D-ROOTS (CQ3).
- **When it cannot be met.** A return whose referent is unknown is shown as a return to an unavailable line, never as
  a first utterance.
- **Proposed test.** Fixture extending the score document's delivery specimen (A2 as a new same-text return and as a
  retransmit, A3 omitted, A4 observed early): carousel copies of the return add no occurrence; a reader that joined
  late sees "a return to an earlier line, which you did not receive"; the original and its return count as one
  evidence root. Run the equal-body, one-principal case under each candidate D-ROOTS disposition and record both.

### R4-CANT-REST-NOT-LOSS

- **Clause.** Chosen quiet, an unavailable occurrence and an unobserved interval stay three typed states in views,
  projections and gists; neither is shown as the other. A rest grants nothing.
- **Strength.** Proposed requirement (RFC-0001 I-9; RFC-0002 §3.3, proposed there).
- **When it cannot be met.** An interval whose state is unknown is shown as unknown.
- **Proposed test.** Fixture: a delivered rest, an omitted occurrence, an unobserved tail and an expired item give
  four distinct presentations (chosen quiet, unavailable, unknown, expired); a gist over the fixture keeps them
  distinct; nothing but the first is labeled quiet.

### R4-CANT-READING-ORIGIN

- **Clause.** A stored, shown or shared reading names the source (identity tuple, body digest, score version), the
  view, any legend, examples or history used, the reader, the time, the witnessed receipt layer and its origin (own
  expression, attributed summary or inference). Readings stay private to the reader unless shared by election. A
  later reading revises an earlier one by reference.
- **Strength.** Proposed requirement.
- **When it cannot be met.** A reading that cannot name its source is labeled unattached and never presented as a
  reading of a particular item.
- **Proposed test.** Trace: a reader records a reading of E5's held offer, revises it after learning a pair
  convention, then shares the revision. Assert every field present; the revision links to the first reading; the
  shared export holds only the elected reading and its references; the source item's digest is unchanged.

### R4-CANT-LEGEND-ATTRIBUTED

- **Clause.** A legend or example set is an attributed, versioned artifact with author and scope, elected by a
  reader, required by nothing, never fetched because a heard item names it, and shown wherever it informed a view or
  reading. It changes presentation only.
- **Strength.** Proposed requirement.
- **When it cannot be met.** Without an elected legend, marks show as uninterpreted names.
- **Proposed test.** Trace: elect legend L1 version 1, then version 2, then none; the marked view names the legend in
  use each time, and R4-CANT-NO-AUTHORITY's differential gives equal decisions under all three. Fixture: an item whose
  text names a legend URL triggers no fetch.

### R4-CANT-COST-DISCLOSED

- **Clause.** A claim that scores are compact, efficient or useful states the full cost: words, score, legend or
  examples and required history; encoded and signed-frame bytes; actual tokens per client and model with the
  counting method and cache state. No compression ratio or transfer of an emotional state is claimed without H5's
  preregistered evaluation.
- **Strength.** Proposed requirement on documents and reports; an extension of D-MEASURE.
- **When it cannot be met.** The claim is graded a reading lead under RFC-0004 §3 and carries no weight.
- **Proposed test.** Review: a checklist with one line per cost component, applied to any report or pull request that
  makes such a claim; any missing line fails it.

### R4-CANT-OPAQUE-WORDS

- **Clause.** RFC-0001 §9.9 opacity is judged by the words; marks without a shared legend do not by themselves make an
  item opaque. At `fleet` and `public` scope prefer no marks, or marks under a published legend (RFC-0001 D19).
- **Strength.** Proposed interpretation of RFC-0001 §9.9. It needs a section-level disposition before adoption, and
  the stricter reading is a real alternative (CQ6).
- **When it cannot be met.** Under the stricter reading, marks with a private legend make the item opaque: never
  wake-eligible, accord-counted or training-eligible, and not sent at `fleet` or `public` scope.
- **Proposed test.** (a) Differential: an item's wake, accord and training eligibility is the same with and without
  marks that have no shared legend. (b) Review: at `fleet` and `public` scope the authoring client warns on marks
  without a published legend.

## 2. Invariants relied on, unchanged

The proposal needs these to hold and changes none of them. Section numbers are at main `25de2bb`.

| Rule | Where | What the score requirements rely on |
|---|---|---|
| I-3, I-4: remaining life never resets; a repeat is a no-op for every derived quantity | RFC-0001 §3.4; R-INT-1 | A carousel copy of a return is not another return |
| One principal, equal body digests, one lineage root; `derived_from` contributes through its root | RFC-0001 §12.1 R-INT-2, R-INT-3; §14.11 | A return adds no evidence mass |
| Refresh: "not new evidence, not 'new' in any interface" | RFC-0001 §7.9 | The D-ROOTS question (CQ3) |
| Heard content is data; taint; the banner | RFC-0001 I-6, §14.12, §14.13 | R4-CANT-HEARD-DATA, R4-CANT-LEGEND-ATTRIBUTED |
| No sender actuation, self-posture included | RFC-0001 I-7, §19.5 | R4-CANT-NO-AUTHORITY |
| Silence is not a value | RFC-0001 I-9 | R4-CANT-REST-NOT-LOSS |
| Disposition labels are opaque, never a normalized mood, never promoted by reception | RFC-0001 §6.6 (DP-1) | R4-CANT-NO-NORMALIZE, R4-CANT-NO-PERSONA |
| The signature covers every key; opaque content | RFC-0001 §9, §9.9 | R4-CANT-VIEW-DERIVED, R4-CANT-OPAQUE-WORDS |
| Typed control, not tone | RFC-0001 §14.16 item 4 | R4-CANT-TEXT-COMPLETE |
| A take is a new realization; the score never changes | RFC-0002 §0.4 | R4-CANT-VIEW-DERIVED |
| Receipt layers; a receipt at one layer proves nothing at a later one | RFC-0002 §0.5; RFC-0004 "Receipt ceilings" | R4-CANT-READING-ORIGIN |
| Loss is not authored silence (proposed, #168); utterance, interpretation and answer stay apart (proposed, #158) | RFC-0002 §3.3, §3.5 | R4-CANT-REST-NOT-LOSS, R4-CANT-READING-ORIGIN |
| A heard item never invokes; a key is not a voice; three origins stay visible | RFC-0003 §3.2, §3.3, §6.2 | R4-CANT-NO-AUTHORITY, R4-CANT-OCCURRENCE, R4-CANT-READING-ORIGIN |
| Projection, tuning, release, gist provenance | RFC-0004 R4-PROJECTION, R4-TUNING, R4-HOST-RELEASE, R4-GIST-PROVENANCE | the requirements extend these |

## 3. Interpretive guidance, not requirements

These follow from [`companion.md`](companion.md). They bind no component, and no test checks a reader's reading.

- An offer and a reading are different acts by different parties; a score can make an offer more legible, not
  successful (companion §2.1).
- One offer can have several honest readings, including incompatible ones (all eight examples).
- Marks are a deliberate signal, not evidence of an involuntary state (companion §2.4).
- Familiarity, a learned convention, irony, drift and novel use are different kinds of change, and only dated,
  attributed readings show which one happened (companion §5.3).
- A convention belongs to the readers who share it, and is never global (companion §5.3; example E5).
- A singer may offer a mood under their own label; whether to hear it so is the reader's (companion §7; CQ9).
- The strongest claim may live at the level of a sequence of items, where recurrence and departure carry the
  posture, not in one item (companion §4; evaluation design).
- The words of a tradition belong to that tradition; Canticle borrows structure only (companion §3.3).

## 4. Hypotheses and traces

| Hypothesis (RFC-0004 §9, as proposed) | Requirements it tests |
|---|---|
| H4, with the added falsifiers | R4-CANT-NO-AUTHORITY, R4-CANT-NO-NORMALIZE, R4-CANT-PLAIN-FALLBACK, R4-CANT-REST-NOT-LOSS, R4-CANT-OCCURRENCE, R4-CANT-READING-ORIGIN |
| H5, new and unrun | R4-CANT-COST-DISCLOSED, and whether R4-CANT-ELECTION's default should change |

The existing traces T15 and T17–T20, which RFC-0004 maps to H4, belong on §9's wording to Golden Trace v1, not supplied
to this draft (CD2), so no mapping to them is claimed. New traces for the tests above would join that corpus under
whatever numbers its owner assigns.
