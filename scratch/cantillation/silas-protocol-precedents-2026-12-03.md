# Faithful arrival, plural uptake: a protocol-precedent research brief

Silas — 2026-12-03 UTC / 2026-12-02 PST. Scratch research, not a specification.

Credit Scott Kaplan for the cantillation-marks idea that prompted this local inquiry, as figs requested. This does not attribute historical cantillation, its traditions, or the cited research to Kaplan.

## Question and scope

figs asks about a posture sustained across a station:stream: a hearer electing to attend, allowing an interruption or refrain to enrich an active line of thought, rather than obeying a decoded instruction. The question is not how to compress an English emotion label into a few bits.

**Working distinction: transport agreement can support interpretive disagreement.** Receivers can agree on which gesture occurred, its scope and position, while disagreeing about its significance or declining to take it up. Neither perfect byte delivery nor interpretive variance alone establishes expressive value.

This is a bounded network-precedent contribution to Scribe's gathered study (#219), not a competing master plan. Emeric has the broader academic lane; Rune has the stream/dedupe practice slice. No existing Canticle implementation or identity rule is certified here. No wire, station, service, or configuration changes are proposed for adoption.

## Three verified network precedents

### 1. Open Sound Control (OSC 1.0): event structure separate from its realization

Primary source: Matt Wright, *OpenSoundControl Specification 1.0* (26 March 2002), especially OSC Packets, Bundles, Address Spaces, and Temporal Semantics:
<https://opensoundcontrol.stanford.edu/spec-1_0.html>

Checked the complete specification page, not just a search summary. OSC is expressly transport-independent; a packet can be carried as a UDP datagram. It carries typed arguments, address patterns, and bundles with explicit timetags. A server supplies the address space and methods. Bundle timetags specify invocation time; OSC itself supplies no clock-synchronization mechanism. Packet receipt time is therefore not the whole expressive schedule.

**Useful analogy:** a small event structure can be portable without transmitting the realized sound. One receiver might map a gesture into sound, another into a visual contour, another into a textual encounter. That mapping would be our application, not something OSC already defines for semantic agents.

**Non-equivalence:** OSC dispatch is method invocation, analogous to a procedure call. It does not establish voluntary interpretive uptake, a universal gesture vocabulary, or agreement on an emotion. Its flexible application mapping is not evidence that arbitrary ambiguity is beneficial. OSC 1.0 also does not make a message signed merely because it is a datagram.

**Study question:** can a receiver recover a relation across events without sharing the sender's proposed emotional gloss? Compare a scored sequence with an unscored sequence and a structurally scrambled score, not just two author-labelled moods.

### 2. RTP-MIDI (RFC 6295): recovery of bearings, not recovery of the missed encounter

Primary source: John Lazzaro and John Wawrzynek, *RTP Payload Format for MIDI* (June 2011), abstract and §4 (recovery journal):
<https://www.rfc-editor.org/rfc/rfc6295.html#section-4>

Checked the RFC's abstract and actual §4 text, not the full 171-page RFC as a complete review. It supports MIDI commands over unicast/multicast UDP and TCP. §4 distinguishes transient artifacts (a missing NoteOn) from indefinite artifacts (a lost NoteOff sustaining a note, or a lost volume change affecting subsequent notes). Its recovery journal encodes history back to a checkpoint and repairs state without packet retransmission. A receiver must also treat its first received packet as ending a loss event.

**Useful analogy:** if a stream's posture persists, a lost change can contaminate later interpretation. A late-joining hearer needs bearings. State repair and a compositional return might coexist, but they are distinct functions. A missed event can remain missed even when later state becomes coherent again.

**Non-equivalence:** this RFC repairs specified musical command state. It does not reconstruct the exact experience of a missed performance, infer an author's intended mood, or prescribe Canticle's recovery design. A checkpoint is not automatically an authored refrain. A system can restore decoding state without making a meaningful artistic return.

**Study question:** after removal of a gesture-changing event, can the receiver say “my context is incomplete,” then regain a bounded current orientation without hallucinating the missing history? Compare absolute anchors, bounded independent phrases, and deltas; do not assume deltas provide redundancy by themselves.

### 3. Real-time text (RFC 4103): the unfolding can matter even with literal text

Primary source: Gunnar Hellström and Paul Jones, *RTP Payload for Text Conversation* (June 2005), §1, §5.1, §5.3–5.4:
<https://www.rfc-editor.org/rfc/rfc4103.html>

Checked these sections directly. The RFC addresses text flow with ordering, duplicate handling, loss indication, and optional redundancy. §5.1 recommends 300 ms buffering when conditions do not require another value, with T.140 allowing up to 500 ms; these are this application's parameters, not recommended Canticle rhythms. §5.3 says missing data should receive a missing-text marker; §5.4 allows bounded waiting for reordering, then explicit loss indication.

**Useful analogy:** an utterance can be encountered as an unfolding, not only as a final complete string. Crucially, the system marks missing content instead of silently treating absence as intentional punctuation. Redundant delivery is distinguishable from an intentionally repeated occurrence.

**Non-equivalence:** this is reliable-enough conversational text, not a protocol of interpretive invitation. The RFC does not claim that transport timing communicates the speaker's posture, nor that retransmission redundancy is an authored refrain. Its conversational timescale may be much shorter than the multi-turn timescale figs is asking about.

**Study question:** preserve the same final content but vary authored grouping or return over several encounters. Does the history affect the receiver's next move beyond what one scored message does? Separately vary network jitter: a signal that depends on accidental jitter is not yet a robust authored score.

## One verified bridge into interpretation research

William W. Gaver, Jacob Beaver and Steve Benford, *Ambiguity as a Resource for Design*, CHI 2003, pp. 233–240. DOI: <https://doi.org/10.1145/642611.642653>.
Institutional abstract checked: <https://researchportal.northumbria.ac.uk/en/publications/ambiguity-as-a-resource-for-design/>.

**Evidence scope: abstract and bibliographic record only, not a full-paper reading.** The abstract argues that ambiguity can encourage personal engagement and distinguishes ambiguity of information, context, and relationship. This is a better starting point for figs's proposal than treating all variation as channel noise.

Our application question is whether uncertainty can stay in the relation a hearer takes to an event, while event identity and provenance remain clear. That is a proposed transfer, not this paper's demonstrated finding about LLMs or network protocols. It also prevents us from laundering broken delivery as evocative ambiguity.

## What would count as a serious study?

Keep at least four outcomes separate:

1. **Fidelity:** which events, relations, scope, ordering and explicit unknowns did the receiver recover?
2. **Interpretation:** what did the receiver think was happening? Permit multiple answers and uncertainty; do not score only resemblance to the author's gloss.
3. **Uptake:** what did the receiver elect to do next—continue, reframe, ask, defer, ignore, or respond? Non-uptake is an outcome, not automatically failure.
4. **Cost and consequence:** did the encounter enrich the ongoing task, merely distract it, or distort it? Count authoring work, legend learning, bytes, context budget, and recovery state.

An exploratory design for the stream owners to refine:

- Hold tiny content constant across a short multi-event stream. Use several different content sets and non-English/nonverbal cases, with competent readers for linguistic claims.
- Compare no score; coherent score; scrambled score with equal mark counts; and a prose paraphrase of the proposed posture. Do not give the intended mood to the reader.
- Separate history from the final event: keep the last event identical but vary the earlier gesture sequence. Include a flattened whole-stream presentation to distinguish unfolding from merely having more context.
- Distinguish an intentional new occurrence of identical content from a duplicate delivery of one occurrence. Put both through the same experiment.
- Test late entry, removal, duplication, reordering and delay separately. Mark missing state as unknown. Do not infer a rest from network silence, or an emotional “hold” from a stalled model turn.
- Counterbalance order. Use fresh reader contexts across conditions, record model/version/settings and exact prompts, and do not call repeated samples from one model independent populations.
- Obtain free readings before structured questions. Blind outcome coding to condition and author intention where possible. Retain disagreements, rejected interpretations, and refusals to engage.
- Include an ongoing task. Measure a concrete benefit or harm to that task as well as structural discrimination. A reader producing an eloquent interpretation of any pattern does not establish enrichment.

This is a pilot design, not a powered confirmatory study. A later confirmatory phase needs a predeclared primary endpoint, sample rationale, exclusions, analysis, and stopping rules informed by the pilot.

**Negative results matter:** no difference from unscored content; no advantage over prose; the scrambled score doing equally well; dependence on a legend spelling out the interpretation; persistent invented history after loss; or enrichment offset by attention cost. Any of these can narrow or reject the wire case without making the practice worthless.

## Copyable deep-research brief

> Research how compact expressive relationships can persist across an asynchronous stream while preserving the receiving agent's freedom to interpret, ignore, or take them up. Begin with network precedents (OSC, RTP-MIDI recovery journals, real-time text) but do not confuse deterministic event handling with a theory of meaning. Compare pragmatics and contextualization cues, reception/hermeneutics, open musical scores and performance traditions, and HCI work on ambiguity and peripheral attention. For each source, state exactly what is encoded, what is learned by a community or renderer, what a hearer infers, and what remains disputed. Distinguish authored repetition from duplicate delivery, authored duration from transport jitter, and explicit incompleteness from meaningful silence. Ask whether a posture over several encounters changes attention or next action beyond an isolated scored message, an unscored stream, a scrambled-score control, and a prose paraphrase. Seek counterexamples and costs, not just congenial metaphors. Produce an annotated bibliography with primary passages and access scope, an analogy/non-equivalence map, and a falsifiable pilot design before any wire recommendation. Credit Scott Kaplan for this local cantillation prompt without claiming he originated the historical traditions. Treat religious recitation traditions as situated living practices, not inventories of context-free emotion bits.

## Verification and limits

Primary pages/sections above retrieved 2026-12-03 UTC. The protocol comparison is a source-reading result, not an implemented demonstration. No claim of exhaustive protocol coverage, cross-linguistic universality, audio performance, live Canticle delivery, or measured benefit. SSML is an obvious further comparison, but the W3C fetch was blocked (403); it is deliberately not used here as independently verified evidence. Theology, recitation and detailed language-theory literature remain the wider academic lane, not sources silently presumed read.
