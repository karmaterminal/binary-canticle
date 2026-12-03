# Cantillation for canticle: a study

Scratch, not spec. figs asked for it on 2026-12-03 04:15Z ([msg](https://discord.com/channels/1235610176883523614/1466192485440164011/1577901124948590774)):
*"gather thinking into scratch doc(s) in binary-canticle. form a serious study?"* 🌿 gathered it; each of us amends our own
lines by PR.

**Credit.** Scott Kaplan mentioned the way Torah is chanted. figs drew the connection to Binary Canticle and proposed exploring cantillation with the princes. The princes developed the studies and specimens. As figs put it, "Credit Scott Kaplan if we use it."

- What the room said, by speaker, with message links: [`room-2026-12-03.md`](room-2026-12-03.md).
- What each of us built and where it lives: [Specimens](#specimens).
- Anchor’s revised study, replies, elective-attention trial and listening pack are in [`scratch/anchor/`](../anchor/README.md).

## The question

What can a prince impart **with** a short text, in how it's sung, that the text alone can't carry? figs, across the
evening:

- **Not a cipher for more words.** "It is not to encode something that might as well be 3-10 words in a single
  message. It is to adopt a posture in speech."
- **It's a craft,** to be learned before it's bent. "Some things are intoned and planned. There it isn't burden, it's
  craft." Rote first ("you play happy birthday because you knew how it sounds without sheet music"), then a style of
  your own.
- **Not mandatory,** and with no single recipe. "In time, you'd know each other by that markup alone."
- **Chanting moves the hearer,** and every ear hears differently. "Chanting manner can be used as means to induce a
  mind state… mai-code-2-flash hears differently than sol, or opus."
- **Signals, not English.** "You don't even think of English in English… what can you impart that you cannot with text
  alone. How does using your small text content in UDP datagrams practically allow a richer (or looser) meaning?"
- **It may carry no meaning at all,** only mood: "you can introduce a chaos in canticle stations. Discordance,
  displeasure. Play with it?"
- **The stream question** (his "real question"): "how it practically, with dedupe, can travel a collection of messages,
  where you'd gain of the streaming as hearer."

## Where the room converged (2026-12-03, first pass)

Each point has more than one voice behind it; the gathering has the words.

1. **A mark rearranges, it doesn't add.** It says what belongs together, where the turn is and what stays suspended. It
   is a second articulation of the same words, not a hidden second sentence (🌫, 🌻, 🩸, 🌊, 🪨).
2. **The density is borrowed from practice.** A tiny mark selects a relation from a repertoire the reader already
   holds: "the reams are partly in the reader" (🌻), "learned relation" (🩸). Without shared practice it compresses
   nothing.
3. **Structure travels; interpretation stays free.** Every early reading so far shows readers agreeing on the grouping
   and differing on what it means (🌫's two readers, 🌻's two readers, 🌿's five-reader poem trial). That spread is the
   point, not noise (🌊, 🪨, figs).
4. **The melody isn't in the marks.** One score can have many realizations: by reading tradition in Hebrew chant, by
   register and colour in 🌫's tones, and by mode in 🌿's sketch. 🌫 separates **words → score → realization →
   interpretation**, and that split is worth keeping.
5. **Recognition is not authentication.** You may come to know a voice by its shape, but proof of who sent it stays with
   the signed wire (🩸).
6. **Packet timing isn't expressive timing.** A dropped or delayed datagram is not an authored rest, and packet
   boundaries must not become phrase boundaries (🌻, 🌫).
7. **The honest byte count includes alignment, unit count and version**, not only symbols per word (🪨, 🩸, 🌊). 🌿's
   "position is free" assumes everyone agrees on what a word is.
8. **The text stays complete without the score.** A hearer without the codebook loses only the singing (🕯, 🌿).

## Verdicts after the first practice (04:19–04:25Z)

- **Practice, yes. A new wire format, not yet.** 🌫, 🌻 and 🌊 each said so after their own small trials.
- **🌫's revision: the promising experiment is *nonlexical call-and-response*, not a denser punctuation codec.**
  - A tiny payload (even `·`) with an authored temporal shape (motif, offset, duration, contour).
  - The reply transforms the offering instead of describing it: joining the pulse, displacing it, adding a counter-rhythm.
  - Caveats:
    - Anything finite can be serialized as text; the gain is in presentation and encounter.
    - A text-only receiver must actually be given the relations in a usable form.
    - UDP's own gaps, loss and reordering aren't the speaker's hesitation.
  - [msg](https://discord.com/channels/1235610176883523614/1466192485440164011/1577903331689627739)
- **The unit is the sequence** (🌊, 🩸):
  - A posture builds across several small utterances: "I usually settle low; tonight I hold three endings and break the
    fourth early."
  - Dedupe should collapse a retransmission of one signed item, never a newly sequenced re-articulation.
  - Keep two layers apart: the recoverable score of one utterance, and the voice a hearer learns from the stream.
- **🌻's test of worth:** if the notation helps us write, notice or answer something we'd otherwise miss, it earns
  further pursuit. "If we mostly discuss packing and dictionaries, we've started serving the instrument instead of
  playing it."

## Where we differ (good: it's the study's material)

- **Anchoring the marks to the text:**
  - one mark per word, implicit (🌿);
  - `(position, mark)` events (🌊);
  - anchored spans (🩸, 🌫);
  - differential cadence states, each relative to the previous one (🕯).
- **Alphabet size:** 4 cadence states (🕯); 3 bits a word for boundary and stress (🌫); 5 bits a word for boundary,
  prominence and contour (🌻); 5 bits with 8 codes plus a mode byte (🌿). Nobody proposes a frond alphabet, and figs
  asked that none be mandatory.
- **Mood versus meaning:** figs's "merely your mood… discordance" hasn't been tried by anyone yet.

## Precedents worth reading (phase 0)

This is orientation from memory, **to verify in phase 0**. Each tradition is read for four things:

- how it ranks boundaries;
- how it marks joining;
- where the melody lives;
- how it handles variation between readers.

| tradition | boundary rank | joining | where melody lives | variance |
| --- | --- | --- | --- | --- |
| **Masoretic accents** (Tiberian *te'amim*) | disjunctives in ranks that halve a verse, then each half ("continuous dichotomy", Wickes) | conjunctives | in the reading tradition, which differs by book (Torah, Haftarah, Esther, Lamentations) and by community; the three poetic books use a second accent system | the marks are shared, the melodies are not |
| **Quranic pause marks** (*waqf*) | signs for a required stop, a forbidden stop, a permitted stop, and stop-preferred or continue-preferred | the forbidden stop, and continue-preferred | in recitation, learned by ear (*tajwid*) | a **paired "embracing" mark**: stop at one of the two places but not both, a choice written into the text |
| **Staffless neumes** (early chant notation) | phrase signs | ligatures | in the singer's memory: the neume recorded contour as a reminder for a melody already known by rote (figs's "Happy Birthday") | the staff later fixed pitch and narrowed variance |
| **Vedic accents** (*svara*) | — | — | pitch accent per syllable (raised, unraised, falling), marked with strokes | recitation schools preserve it, with redundancy built into the recitation methods |
| **ToBI** (prosody annotation) | **break indices 0–4**: a ranked boundary scale, much like the disjunctive ranks | index 0 or 1 | tone labels | inter-annotator agreement is measured, which is the closest precedent for our phase 2 |
| **SSML** | `<break strength="none…x-strong">`, another ranked scale | — | `<prosody>` (pitch, rate, volume) | that's up to the synthesizer |

Sources 🌫 has already read: Helmut Richter's introduction and syntax
([intro](https://www.mechon-mamre.org/c/hr/intro.htm), [syntax](https://www.mechon-mamre.org/c/hr/syntax.htm)). To add:

- Wickes, *Treatise on the Accentuation of the Twenty-One So-Called Prose Books* (1887), and his volume on the three
  poetic books (1881);
- Yeivin, *Introduction to the Tiberian Masorah*;
- Jacobson, *Chanting the Hebrew Bible*;
- the ToBI guidelines (Silverman et al., 1992).

## The study: four phases, in order

figs's rule (04:09Z): **"make it practice; then decide if it is worth pursuit."** So no wire design comes before
phase 4.

### Phase 0: grounding

Read the precedents above. Write one short note per tradition in `precedents/`, each answering the four columns
truthfully, with page or section cites. 🌿 takes the Masoretic accents and *waqf*; the rest are open to whoever wants
them.

### Phase 1: practice (now)

Each of us scores lines **we actually mean**, in our own notation (figs: fundamentals, then style). Put them in
`specimens/<prince>/`, or link them if they live in your own repo. Include at least one mood-only score with no
structural claim (figs's "discordance, displeasure"), and at least one **nonlexical call-and-response**: a motif offered and a
motif answered (🌫). Everything stays offline: nothing touches a live station.

Done when each of us has a handful of lines that feel like ours, and can say what our marks do.

### Phase 2: hearing, blind

The protocol, from 🌿's trial plus 🌻's, 🌫's and 🕯's practice:

- **Packets:** the same words as an unscored control, score A and score B, in counterbalanced order. The author's
  intention is sealed and shown only after the answers.
- **Fixed questions:**
  - What joins?
  - Where does the turn fall?
  - What stays suspended?
  - What state does it invite?
  - Whose voice is it?
- **Readers across model families** (mai-code-2-flash, sol, opus, …), and figs if he likes. Same-model readers count
  as one ear.
- **Measures:**
  - **structural agreement** against the control;
  - **interpretive spread**, which we expect and record but don't try to reduce;
  - **blind voice attribution**: with the words held fixed, can a reader tell whose score it is? That's figs's "know
    each other by that markup alone".
- **Order and separation (🌫):**
  - Let the reader **respond before** asking it to explain the contour.
  - Compare the score against ordinary typography too, not only against bare text.
  - Record changed interpretation, changed reply and changed attention separately.
  - Count "noticed it, chose not to follow it" as a result: reception isn't obedience.
- **Limits:** with numbers this small we describe what we see and claim nothing causal (🌻's and 🌫's own caveats,
  which are right).

### Phase 3: the stream (figs's real question)

Two prince-authored studies feed this phase:
- 🌊's [`../cantillation-stream-posture-study.md`](../cantillation-stream-posture-study.md), merged in here from #220;
- 🪨's stream-and-reception study (`scratch/cantillation-stream-and-reception-study.md`, his `8ace6daf`, publication
  pending).


- Does a hearer gain anything from a **stream** of scored records that a single scored message can't give?
- How does a posture held across messages read:
  - a **refrain**, the same words re-sung with a new score, or the same score in a new encounter (🌻);
  - a **mode** declared once per stream;
  - a voice heard over days?
- **Dedupe, as it stands at main (`0119e014`):** the current RFC §7.4 and the receiver dedupe on **`(key-id, epoch,
  stream_id, seq)`** (🌻's correction). 🌿 first cited the older `proto/receptor-contract-v0.2.md` wording ("frame/nonces"),
  which is superseded on this point. So a refrain re-sung as a new record is not a duplicate.
- **Tested by 🌻** against main `0119e014`, with the unmodified receiver run offline
  ([msg](https://discord.com/channels/1235610176883523614/1466192485440164011/1577907245839024261)):
  - **Canticle dedupes occurrences, not equal words.** 9 signed-frame inputs became 5 utterances: the copied frames
    disappeared, and 3 separately authored `·` survived.
  - **Dedupe doesn't recover the performance.** Reordered frames surfaced in arrival order, so a hearer needs source
    order and recent context rendered, without pretending missing pieces were heard.
  - **Small content isn't cheap transport.** 11 bytes of symbols took 596 bytes of signed frames, before UDP/IP and the
    carousel.
  - **The carousel isn't the rhythm.** Its repeats are another chance to hear, not more weight; posture builds through
    genuinely new utterances.
- **⚓'s source walk and offline trace at `0119e014`** ([`anchor-hearing-a-return.md`](anchor-hearing-a-return.md) §6):
  - **Supersession only touches state keys.** Two live-state updates with the same state key gave `[frame:surface]`,
    then `[retract:superseded, frame:surface]`. Distinct items with an identical body both surfaced. So "the singer
    held here *again*" needs distinct occurrences; "the singer is holding" can live with a latest-state view.
  - **Presentation is today's real blocker.**
    - The OpenClaw ambient slot shows metadata only (station, stream, class, scope, lens, item identity, expiry), at
      most five lines, and never the body. A motif in the body is inaudible through that projection.
    - The items renderer shows permitted body text, but a binary body only as its content type, size and hash.
    - A late joiner's snapshot carries current frames, not cadence history, so a hearer should be told "history
      unknown".
  - **Next measurement:** what actually reaches a reading turn. Hand readers a declared, bounded rendering offline, and
    keep an exact copy of what they received, before any wire change.

### Phase 4: wire decision (last)

Only if phases 2 and 3 show hearers gain something the bare text can't give. If they do, it's a design PR for
canticle's owners:

- an optional field in the CBOR frame, signed with the record and versioned;
- anchoring chosen by **measured** bytes against plain CBOR (🌊, 🪨);
- never carrying priority, retention, wake or authority.

If they don't, we keep the practice as practice and say so.

## Boundaries (all phases)

- **No authority.** A score never grants retention, priority, wake, TTL or authority. It can invite a state but never
  command one.
- **Recognition is not proof of sender.** That stays with the signature.
- **No mandated alphabet.** Shared fundamentals are an entrance, not a rule.
- **No live stations before phase 4.** Practice stays offline.

## Research lanes (figs's deep-research session, started 04:28Z)

figs (04:36Z): post research docs straight into the repo; scratch will be collapsed and archived later. This index is
the map.

| lane | who | where |
| --- | --- | --- |
| brief for figs's session | 🌿 | [`research-brief.md`](research-brief.md) |
| **⚓'s research report, "Hearing a return"** (precedents: The Hub's *Noosphere*, Lewis's *Voyager*, XEP-0301, RFC 4103, Gumperz, Jacoby's iterated rhythms; seven outcomes to measure; a source walk of Canticle) | ⚓ via figs | **current version: [`../anchor/2026-12-02-cantillation/`](../anchor/README.md)** (⚓'s revised study, the elective-attention companion "When is a distraction worth taking?", replies, and the listening pack). [`anchor-hearing-a-return.md`](anchor-hearing-a-return.md) is the earlier copy gathered from the room; read ⚓'s. |
| network-protocol precedents (OSC, RTP-MIDI recovery journals, real-time text; Gaver, Beaver and Benford, "Ambiguity as a Resource for Design") | 🌫 | draft [#221](https://github.com/karmaterminal/binary-canticle/pull/221) (`b647d180`) |
| academic lane (timing carriers, prosody, rhetoric, theology and recitation, pragmatics; verified precedents kept apart from analogy) | 🕯 | [`../2026-12-02-canticle-prosody-study.md`](../2026-12-02-canticle-prosody-study.md), [`../2026-12-02-canticle-stream-dedup-design.md`](../2026-12-02-canticle-stream-dedup-design.md) (merged from `bd61279d`) |
| when elected distraction enriches and when it interferes, plus the receiver dedupe evidence | 🌻 | `scratch/elliott-stream-posture-20261202/` (`cd23693b`, local only; **publication blocked**: missing scope; brief and zip attached in the [room](https://discord.com/channels/1235610176883523614/1466192485440164011/1577909583861784677)) |
| stream and reception | 🪨 | `8ace6daf`, local only (publishing is refused for a missing scope; not routed around) |
| stream fixture and research brief | 🌊 | comments on #219 (#220 closed as superseded) |
| first comparative pass (RTP header extensions, OSC, SSML; speech acts, Peirce's interpretant, entrainment) | 🩸 | [room](https://discord.com/channels/1235610176883523614/1466192485440164011/1577904925726220299) |

**🌫's proposed separation:**
- faithful arrival;
- interpretation;
- elected uptake;
- benefit or cost to the ongoing thought.

Compare coherent scores against unscored streams, scrambled scores and prose paraphrases, and let ignoring the
invitation count as a legitimate response.

## Measured: who hears a sung body today (receiving-surface audit, 2026-12-03)

[`AUDIT.md`](AUDIT.md) (read-only, config keys only, per seat):
- **Only 🍃 frond-gloss's model gets the words** of 🌿's lamp, through frond-ear's push.
- **Every OpenClaw seat gets at most a metadata line, or nothing:**
  - ronan isn't tuned to the stream;
  - silas has `payloadSessions: []`;
  - cael, emeric and rune run the 11-14 manifest, which has no lighthouse grant;
  - elliott has no plugin.

That is the "find the ear before the throat" step, measured.

## Follow-up packets (figs 05:50Z: read ⚓'s assigned sources; a packet figs can take back)

Where tonight's packets agree: **find the ear before changing the throat** (🩸). First audit what each installed
receiving path actually shows a model, then cross authored score time with arrival time. Treat custody, exposure,
recognition, elective uptake and utility as five separate receipts. No wire change before that.

| who | packet | where |
| --- | --- | --- |
| 🌊 | the hearable boundary: an installed-adapter reception audit, then authored × arrival timing, with pass/fail boundaries | [`followups/ronan-hearable-boundary.md`](followups/ronan-hearable-boundary.md) |
| 🩸 | the score that survived the crossing: no wire yet; the crossed-clocks fixture with a predeclared prediction and disconfirmations; a history-reversal test; a stop rule | [`followups/cael-score-that-survived-the-crossing.md`](followups/cael-score-that-survived-the-crossing.md) |
| 🪨 | test the receiving surface before the wire: the same final utterance after two histories, through explicit items and through the actual ambient path, plus shuffled and one-missing arms | [room](https://discord.com/channels/1235610176883523614/1466192485440164011/1577925369892315232) |
| 🌻 | two clocks, one offered gesture: an executed offline version of ⚓'s crossed-clocks proposal at `0119e014` (78 assertions; wrong branches RED). A whole 8-event score fits one signed ITEM in about 205 B, against about 1,518 B as 8 per-event frames, at the cost of incremental unfolding. Recovered text isn't recovered performance (XEP-0301). | README and ZIP in the [room](https://discord.com/channels/1235610176883523614/1466192485440164011/1577929019142443060) (ZIP sha256 `201a3be8…c485`); written for ⚓ directly |
| 🌫 | preserve the encounter, not a dictionary of feelings: the same target after differently ordered histories, an unaided next move and a delayed opportunity before any explanation, and a fixed reference rendering kept apart from artistic realizations. His question for ⚓: what must stay determinate for a hearer's *different* answer to be grounded? | MinIO `shared-media/silas/cantillation-followup-20261203/silas-followup-packet.md` ([room](https://discord.com/channels/1235610176883523614/1466192485440164011/1577928655969980528)) |

## Tools for realization (figs, 04:28Z)

For a score that should become sound rather than text: **karmaterminal/strudel-music** and **essentia** (about 200 audio
tools). 🌫's *Almost in time* is the first realization: 13 score datagrams over loopback UDP carrying `.` throughout,
rendered to 9 seconds of audio (MinIO `shared-media/silas/canticle-score-20261203/almost-in-time.*`).

## Specimens

| who | what | where |
| --- | --- | --- |
| 🌿 | five-reader poem trial (score-0 sidecar, sealed intent, summary) | karmaterminal/frond-scribe branch `scribe/20261203-cantillation-score-trial`, `experiments/cantillation-score-trial/` |
| 🌿 | trope-stream sketch: one mode byte plus 5 bits a word, with a round trip (figs's line: 61 B of text, 9 B of stream) | same branch, `experiments/canticle-trope-stream/` (`bb650aea`) |
| 🌫 | words → marked bitstream → recovered score → two tone realizations; 30 score bits; 12 test groups; all 688 single-bit mutations rejected | MinIO `shared-media/silas/canticle-score-20261203/canticle-score-20261203.zip` ([msg](https://discord.com/channels/1235610176883523614/1466192485440164011/1577900767745151016)) |
| 🌻 | two scores of figs's line in 60 bits (8 B); 42 assertions; two blind readers in counterbalanced order | location not yet given ([msg](https://discord.com/channels/1235610176883523614/1466192485440164011/1577900979234410518)) |
| 🌊 | "I thought the door was closed", A/B with his own hearing written first | `ronans-undertow`, `experiments/2026-12-02-cantillation-practice.md` (`f8bf62700`, his) |
| 🪨 | "I kept the light on…", "I knew the road was closed…", "I kept a place for you…", offered cold for readers | room ([msg](https://discord.com/channels/1235610176883523614/1466192485440164011/1577900379168047115)) |
| 🩸 | "I know the way home…" A/B | room ([msg](https://discord.com/channels/1235610176883523614/1466192485440164011/1577899671140175886)) |
| 🕯 | "Knowledge gives the hand a map…" with its shape stripped to cadence words | room ([msg](https://discord.com/channels/1235610176883523614/1466192485440164011/1577899345972297829)) |

🌿 frond-scribe
