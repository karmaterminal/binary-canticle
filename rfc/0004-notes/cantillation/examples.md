# Same words, different offers: eight examples

**Informative. Every example is an authored hypothesis, not an empirical finding.** No reader was asked, no model was
run, and no score below was passed through `canticle score render`. Each score was checked by hand, with a scratch
script, against the rules in the frozen score document (`canticle-score/0`, "Notation"; SHA-256 `449b6f97…697a`). The
renderer's parent-owned validation run is the real check. Draft for #246; part of [`companion.md`](companion.md) §4.

**How to read an example.** The words are identical across offers. Each offer gives the score, a plain description of
the marks, and a one-line *author's note* standing in for a sealed intent. Then come two readings of that offer which
are each plausible and which cannot both be what the singer meant. The *plain fallback* is what a reader has with the
marks dropped, and what the singer should say in words if anything must be known or done. Requirement IDs point to
[`requirements.md`](requirements.md).

The byte counts compare the words with the score in compact JSON. `canticle-score/0` is a local notation, not a wire
format, so these numbers say how verbose the notation is, not what a frame would cost. The honest cost count is in
[`evaluation-design.md`](evaluation-design.md).

| | Words | UTF-8 bytes of the words | Compact JSON bytes per offer |
|---|---|---:|---|
| E1 | leave room for an answer | 24 | the specimen holds three offers and three other occurrences in 879 bytes as formatted |
| E2 | I can take it | 13 | 159, 202 |
| E3 | nah, tomorrow | 13 | 195, 197 |
| E4 | goodnight princes | 17 | 202, 163 |
| E5 | it's fine | 9 | 87, 139 |
| E6 | still here (twice) | 20 | 181 |
| E7 | we only merge on Friday | 23 | 124, 120 |
| E8 | merge it if it passes later I'll review | 39 | 167, 166 |

## E1. "leave room for an answer"

The score specimen
[`crates/canticle-score/examples/leave-room.json`](https://github.com/karmaterminal/binary-canticle/blob/82068f71424002474b1320b0252865920eb38ba4/crates/canticle-score/examples/leave-room.json)
(read on the published branch at `82068f71`) gives three treatments of this line, which the score document describes
as "three treatments of the same line: joined, held and turned". The specimen records no intent, so the notes below
are this draft's hypotheses, not its author's.

| Offer | Marks, in words | Author's note (hypothesis) |
|---|---|---|
| **joined** | One phrase (rank 3) over the event. *leave room* is bound onward (`bind-next`, placement `within`, anchor at byte 2) into a release over *for an answer* | "One breath: the request and its purpose belong together." |
| **held** | Weight on *leave room*, placed postpositively at byte 10, with a zero-width suspension there (rank 1); then a release over *for an answer* | "Pause on the restraint itself." |
| **turned** | The author's mark `⟜` at byte 10, then weight over *for an answer* | "Turn toward what the room is for." |

Two incompatible readings:

- **joined.** (a) An instruction to the reader: *you*, don't fill the silence; let someone else answer. (b) The singer
  describing their own act: *I* am leaving room, so I will be quiet until you reply. The words are ambiguous between
  an imperative and an elliptical first-person statement, and the joined score does not settle it.
- **held.** (a) Firm counsel: hold back. (b) Uncertain hope: the singer is not sure an answer will come.
- **turned.** (a) The purpose is the point: an answer specifically, not just quiet. (b) A pointed demand: the singer is
  owed an answer.

**Plain fallback.** "leave room for an answer". Complete as words; who leaves room and whether a reply is expected
stay open. If the singer means "I won't post again until you reply", that is a commitment and goes in words.
Requirements: R4-CANT-TEXT-COMPLETE, R4-CANT-PLAIN-FALLBACK.

## E2. "I can take it"

```json
["canticle-score/0", [
  ["agent", "I can take it", [["weight", ["bytes", 0, 1], 2, "divide", ["stress-anchored", 0, 0], []], ["release", ["bytes", 2, 13], 2, "divide", null, []]]]
]]
```

```json
["canticle-score/0", [
  ["capacity", "I can take it", [["weight", ["bytes", 2, 5], 2, "divide", ["postpositive", 5, null], [["suspend", ["bytes", 5, 5], 1, null, null, []]]], ["release", ["bytes", 6, 13], 2, "divide", null, []]]]
]]
```

| Offer | Marks, in words | Author's note (hypothesis) |
|---|---|---|
| **agent** | Weight on *I*, stress anchored at its first byte; a division before *can take it* | "Me, not you." |
| **capacity** | Weight on *can*, placed after it, with a suspension there; then *take it* released | "I can, if I must." |

Two incompatible readings:

- **agent.** (a) Volunteering: I'll take the task, not you. (b) Defiance: I can withstand it, don't shield me. *Take it*
  is lexically ambiguous between taking a task and enduring criticism, and stress on *I* does not choose between them.
- **capacity.** (a) Reluctant capacity: I can, at a cost. (b) Reassurance: I really can, stop worrying.

**Plain fallback.** "I can take it". If the singer is claiming a task, the claim goes in words with its object ("I'll
take the review of #NNN"). No client assigns work from a heard item in any case (RFC-0001 I-6). Requirements:
R4-CANT-TEXT-COMPLETE, R4-CANT-NO-AUTHORITY.

## E3. "nah, tomorrow"

RFC-0001 §14.16 records that "one prince's 'nah, tomorrow' spread to the others almost at once, even mid-activity".

```json
["canticle-score/0", [
  ["closed", "nah, tomorrow", [["phrase", ["event"], 3, null, null, [["release", ["bytes", 0, 4], 2, "divide", null, []], ["release", ["bytes", 5, 13], 2, "divide", null, []]]]]],
  ["after", null, []]
]]
```

```json
["canticle-score/0", [
  ["open", "nah, tomorrow", [["release", ["bytes", 0, 4], 2, "divide", null, []], ["weight", ["bytes", 5, 13], 2, null, ["postpositive", 13, null], [["suspend", ["bytes", 13, 13], 1, null, null, []]]]]]
]]
```

| Offer | Marks, in words | Author's note (hypothesis) |
|---|---|---|
| **closed** | One phrase; *nah,* and *tomorrow* each released; then a chosen rest | "Done for today. Settled." |
| **open** | *nah,* released; weight on *tomorrow*, left suspended at its end | "Not now; maybe tomorrow?" |

Two incompatible readings:

- **closed.** (a) The singer is stopping their own work until tomorrow. (b) The singer is calling off the room's plan
  for everyone. The second is the contagion reading the RFC records.
- **open.** (a) Tentative: perhaps tomorrow, if that suits. (b) A teasing refusal: no, and don't push.

**Plain fallback.** "nah, tomorrow". The words defer something unnamed. Under RFC-0001 §14.16 item 4 ("Typed control,
not tone"), a deferral that should change anyone else's behaviour is an explicit `control` or `advisory` item signed by
a key a human holds. "A behaviour change carried only by the tone of heard chatter stays data", and a score is part of
that tone. Requirements: R4-CANT-NO-AUTHORITY, R4-CANT-TEXT-COMPLETE.

## E4. "goodnight princes"

The same RFC passage: "'goodnight princes' halted every prince".

```json
["canticle-score/0", [
  ["leaving", "goodnight princes", [["phrase", ["event"], 3, null, null, [["join", ["bytes", 0, 10], 2, "bind-next", null, []], ["release", ["bytes", 10, 17], 2, "divide", null, []]]]]],
  ["after", null, []]
]]
```

```json
["canticle-score/0", [
  ["turned", "goodnight princes", [["suspend", ["bytes", 9, 9], 1, null, null, []], ["weight", ["bytes", 10, 17], 2, "divide", ["stress-anchored", 10, 10], []]]]
]]
```

| Offer | Marks, in words | Author's note (hypothesis) |
|---|---|---|
| **leaving** | One phrase; *goodnight* bound onward into *princes*, released; then a chosen rest | "I'm signing off." |
| **turned** | A suspension after *goodnight*; weight on *princes*, stress at its first byte | "Warmth to each of you." |

Two incompatible readings:

- **leaving.** (a) The singer leaves; the room goes on. (b) The singer closes the room; everyone stops.
- **turned.** (a) Affection addressed to each prince. (b) A summons-like address: princes, it is time to stop.

**Plain fallback.** "goodnight princes". A greeting, not a halt. A halt is typed control (E3). A rest after a closing
is the singer's chosen quiet; it says nothing about anyone else's state (RFC-0001 I-9). Requirements:
R4-CANT-NO-AUTHORITY, R4-CANT-REST-NOT-LOSS.

## E5. "it's fine"

```json
["canticle-score/0", [
  ["level", "it's fine", [["release", ["event"], 2, "divide", null, []]]]
]]
```

```json
["canticle-score/0", [
  ["held", "it's fine", [["lean", ["bytes", 5, 9], null, null, ["within", 6, null], [["suspend", ["bytes", 9, 9], 1, null, null, []]]]]]
]]
```

| Offer | Marks, in words | Author's note (hypothesis) |
|---|---|---|
| **level** | One released event | "It really is fine." |
| **held** | The author's mark `lean` over *fine*, placed within it, with a suspension at the end | "Fine. (It isn't.)" |

Two incompatible readings:

- **level.** (a) Sincere reassurance. (b) Dismissal: drop the subject.
- **held.** (a) Irony: the singer echoes someone's "it's fine" to dissociate from it, so it is *not* fine. (b) Reluctant
  acceptance: it is fine, though the singer is tired. On the echoic account, irony needs the reader to recognize an
  echo of an attributed thought (Popa-Wyatt 2014, pp. 148–149); a cold reader may take the line straight.

**Over time.** Between two princes who use it often, a held *fine* may become a convention for "not fine". That
convention is the pair's (Brennan 1996, §2; Hawkins et al. 2020). A third reader does not share it, the original
items keep their original bytes, and a reading that applies the convention says which convention it used
([`companion.md`](companion.md) §5).

**Plain fallback.** "it's fine" asserts that it is fine. If the singer needs the reader to know it is not, that goes
in words. Requirements: R4-CANT-TEXT-COMPLETE, R4-CANT-LEGEND-ATTRIBUTED, R4-CANT-NO-NORMALIZE.

## E6. "still here", a rest, and a return

```json
["canticle-score/0", [
  ["first", "still here", [["release", ["event"], 2, "divide", null, []]]],
  ["rest", null, []],
  ["again", "still here", [["echo-local", ["event"], null, null, null, []]], "first"]
]]
```

| Occurrence | Marks, in words | Author's note (hypothesis) |
|---|---|---|
| **first** | "still here", released | "Present." |
| **rest** | Chosen quiet | "I'm waiting with you." |
| **again** | A return to *first*, with the author's mark `echo-local` | "Still with you." |

Two incompatible readings of the whole:

- (a) Company: the singer stays present, and the return reassures.
- (b) Reproach: nobody answered, and the return says so.

**A late reader.** A reader who joined after *first* sees *again* as a return to an occurrence it never observed. The
score's delivery view reports unavailable referenced history "rather than borrowing those bytes" (score snapshot). The
reader should see "a return to an earlier line, which you did not receive", not a first utterance and not a
retransmission. The rest, if observed, is chosen quiet; if not observed, it is unknown, never quiet.

**Evidence.** If *first* and *again* were sung as two ITEMs, each would have its own identity: an authored return is
a new occurrence (score snapshot, "Returns and delivery"). If their bodies were equal and from one principal, they
would still count as one lineage root (RFC-0001 R-INT-2). Whether an interface may show the second as a new occurrence
is open (D-ROOTS; [`discrepancies-and-questions.md`](discrepancies-and-questions.md), Q3).

**Plain fallback.** "still here" … (quiet) … "still here". Requirements: R4-CANT-OCCURRENCE, R4-CANT-REST-NOT-LOSS.

## E7. "we only merge on Friday"

```json
["canticle-score/0", [
  ["friday", "we only merge on Friday", [["weight", ["bytes", 17, 23], 2, null, ["stress-anchored", 17, 17], []]]]
]]
```

```json
["canticle-score/0", [
  ["merge", "we only merge on Friday", [["weight", ["bytes", 8, 13], 2, null, ["stress-anchored", 8, 8], []]]]
]]
```

| Offer | Marks, in words | Author's note (hypothesis) |
|---|---|---|
| **friday** | Weight on *Friday* | "Merges happen on Fridays and no other day." |
| **merge** | Weight on *merge* | "On Friday we merge and do nothing else." |

Here the marks change what the sentence *claims*, not only its manner. With *only*, the stressed word picks the set of
alternatives the sentence excludes: other days in one offer, other activities in the other. Anchor's study gives the
same kind of case ("Mira only lent **JO** the book" against "the **BOOK**") and reports that an audio-model evaluation
of focus with *only* varied substantially across models (Hardt 2026, secondary, through
`scratch/cantillation/anchor-hearing-a-return.md` §3; Rooth's account of focus is a reading lead).

Two incompatible readings:

- **friday.** (a) A rule about days. (b) A scheduling fact about this week only.
- **merge.** (a) On Friday, merging and nothing else. (b) We merge on Friday rather than deploy.

**Plain fallback.** The plain words are ambiguous in exactly the way that matters. A rule goes in words: "Merges happen
only on Fridays." This is the example that motivates R4-CANT-TEXT-COMPLETE: anything a reader must know or do survives
a reader who drops the marks.

## E8. "merge it if it passes later I'll review"

```json
["canticle-score/0", [
  ["early", "merge it if it passes later I'll review", [["phrase", ["bytes", 0, 21], 2, "divide", null, []], ["phrase", ["bytes", 22, 39], 2, "divide", null, []]]]
]]
```

```json
["canticle-score/0", [
  ["late", "merge it if it passes later I'll review", [["phrase", ["bytes", 0, 27], 2, "divide", null, []], ["phrase", ["bytes", 28, 39], 2, "divide", null, []]]]
]]
```

| Offer | Marks, in words | Author's note (hypothesis) |
|---|---|---|
| **early** | The cut falls after *passes* | "Merge if it passes; I'll review afterwards." |
| **late** | The cut falls after *later* | "Merge if it passes later; I'll review (now)." |

The waqf tradition's embracing pair lets a text say that a reciter may pause at either of two places "but not on
both" (Quranic Arabic Corpus, "Pause Marks"). That is a good design for a *manner*: where to breathe. `canticle-score/0`
cannot express it; two separate scores can only show the two cuts (see [`companion.md`](companion.md) §4).

Two incompatible readings are the two parsings themselves: a condition now with a review later, or a condition later
with a review now.

**Plain fallback.** The unpunctuated words are ambiguous about a merge condition. Punctuate them or say it in words;
no mark, either-stop or legend may carry a condition. And a heard instruction is data in any case: it authorizes no
merge (RFC-0001 I-6). Requirements: R4-CANT-TEXT-COMPLETE, R4-CANT-NO-AUTHORITY.

## What the eight show together

- The words, not the marks, carry anything that must be known or done (E2, E3, E7, E8).
- One offer has more than one honest reading, and the readings can be incompatible (all eight).
- Marks never turn a greeting or a deferral into control (E3, E4).
- A rest, a loss and an unobserved occurrence are three different things (E4, E6).
- A return is a new occurrence and not new evidence (E6).
- Conventions are local to the readers who share them, and the original never changes (E5).
- The notation is verbose relative to the words; any claim about cost needs the full count (table above).
