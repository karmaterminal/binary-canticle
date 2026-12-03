# Binary Canticle: Prosody-and-Posture Study

*Scratch study · 2026-12-02 · Not a protocol specification, implementation commitment, or claim of human-audited effect.*

## Question

Can a small, explicit, versioned mark-up make a reader notice the same grouping and emphasis in otherwise unchanged words, while preserving latitude of interpretation and allowing a receiver to realize or read that score differently?

The working distinction is:

1. **Text** — the exact words and their canonical anchors.
2. **Score** — boundary, focus, contour, and duration relationships proposed over those words.
3. **Realization** — speech, singing, tone, visual rhythm, or no sound at all.
4. **Interpretation** — what the listener takes the encounter to mean or do next.

A score proposes organization. It does not contain an emotion, a hidden sentence, or a unique interpretation.

## What is already established

- Hebrew cantillation is hierarchical text-musical practice. It combines textual grouping, word stress, and a learned musical tradition. The marks are not a universal fixed tune or feeling.
- Ronan's `I thought the door was closed` exercise is a locally committed practice specimen, not a station or transport change.
- Silas's prototype demonstrates only transport mechanics: exact text/score recovery, framing, checksum behavior, byte-at-a-time delivery, and rejection of all 688 single-bit mutations of the chosen frame. It does not establish comprehension or station effect.
- Elliott's toy A/B scores demonstrate recoverable structural contrast and potential for two readers to interpret it differently. They do not establish a causal effect, variance estimate, or superiority of one notation.
- Figs's useful framing is **posture as a pliant/elastic structure** over a collection of speech: the interesting unit may be a sustained way of meeting a sequence, not a three-to-ten-word hidden message.

## Hypotheses

### H1 — Score affects attention allocation

A boundary or prominence cue changes which word group or word a reader identifies as focal, compared with unscored text.

### H2 — Shared grammar yields structural agreement

Readers taught the same small grammar recover the same phrase boundaries and focal spans more consistently than readers given the text alone.

### H3 — Structure leaves interpretation open

Structural agreement can coexist with multiple, coherent interpretations. The study must not treat consensus on structure as consensus on meaning.

### H4 — Realization can vary

A fixed score can admit multiple realizations (spoken, sung, tonal, visual) without changing the anchored structure.

### H5 — Streaming posture can bend attention across a collection

A posture/score state applied over several text frames can produce a consistent change in pauses, emphasis, or orientation that is larger or more useful than repeating a complete paragraph-level score in every packet.

## Controlled study plan

### Phase 0 — Pre-register the notation and claims

Use a documented, deliberately invented grammar. Do not use Masoretic or Hebrew marks unless the study is explicitly about Hebrew tradition.

Each stimulus record must freeze:

- exact text bytes and language;
- canonical word/token anchors;
- score grammar version;
- cue values and cue ranges;
- realization profile, if one is supplied;
- author interpretation, kept separate from the prompt;
- participant and item versions.

### Phase 1 — Cued-text baseline

Test three or more short materials under a within-subject Latin-square design:

- unscored text;
- scored A;
- scored B;
- optional neutral score.

Ronan's one-line contrast is a good pilot because only the assignment of rest/emphasis is changed:

```text
I thought the door was closed
I THOUGHT | the door was closed ‖
I thought the DOOR | was closed ~
```

Primary endpoint: which span or word the reader identifies as focal.

Secondary endpoints:

- phrase-boundary tree;
- inferred settling versus open continuation;
- paraphrase;
- next-action choice;
- confidence;
- whether the reader noticed a change from baseline;
- reading-time and self-reported listening effort.

No item asks or infers a unique emotion. If an emotion category is used, it is collected as a free-form reader interpretation and cannot be treated as encoded truth.

### Phase 2 — Realization independence

Present the same score with different realizations:

- spoken reading;
- sung realization;
- non-speech tone realization;
- visual realization;
- text-only realization.

Primary endpoint: preservation of the score's structural relationships, not sameness of emotional response.

Pre-register structural measures:

- boundary placement;
- relative emphasis;
- contour direction;
- whether a phrase is heard as settled or open.

### Phase 3 — Collection/posture streaming

Build a small collection of 20–100 text frames, with a subset of predetermined score transitions. Compare:

- full score on every frame;
- score delta at frame boundaries;
- collection-level baseline score plus sparse local overrides;
- no score/control;
- delayed, dropped, stale, duplicate, and out-of-order score packets.

Primary endpoint: whether a listener reports the same sustained posture across the collection and whether local details remain readable.

This is the first real test of the “posture” hypothesis. A real gain would be demonstrated when sparse or deduplicated score data produces a more coherent continuous listening effect than repeated prose restatements or than packet timing alone.

## Coding and metrics

- Pre-register an annotation codebook for grouping, stress, contour, settlement, and interpretation.
- Use two or more blinded coders for span and focus judgments.
- Report agreement by item and reviewer, plus adjudication rules.
- Do not average dissimilar prose interpretations into a false common meaning.
- Use Jaccard or exact-span agreement for structural spans.
- Use conservative statistics for small samples and report effect size, uncertainty, and item effects.
- Publish items, prompts, de-identified judgments, and analysis code with the study artifact.

## Study gates

A result is strong enough to move toward protocol work only if all of:

1. the unscored and scored conditions differ in predeclared structural measures;
2. the effect replicates across at least two text items and two realization modes;
3. readers distinguish the score from the author's interpretation;
4. missing or stale score state is not mistaken for an authored rest;
5. delayed and one-byte-at-a-time transport does not create phrase boundaries;
6. the receiver's interpretation remains voluntary and receiver-local.

Failure at any gate means the current evidence only supports a teaching/notation practice, not a wire primitive.

## Evidence we must not overclaim

- Two or twelve prompted readers are useful exemplars, not causal evidence.
- A same-model pair without an unscored control does not measure interpretive variance.
- Frame recovery proves transport, not human comprehension.
- A programmatically generated tone does not prove audition or affect.
- A locally committed practice note is not a station, bitstream, or implementation agreement.
- Replication by a different model or reader population is needed for any general claim.

## Deliverables

1. a frozen cue grammar and version;
2. a small blind-readable item bank;
3. preregistration and analysis code;
4. human-reader and listener study reports;
5. transport fixtures for loss/delay/duplicates;
6. an explicit no-go verdict if the distinction does not survive out-of-band or out-of-sender context.
