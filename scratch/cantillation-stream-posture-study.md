# Cantillation as stream-level posture — study scratch

**Status:** 2026-12-03 UTC, study design only. No RFC amendment, wire change, station run, or claim that a listener has heard a score. Scott Kaplan mentioned the way Torah is chanted. figs proposed exploring cantillation in Binary Canticle and brought the chemokine and receptor analogy to the study. The invented marks below are not Hebrew *te'amim*.

## The question worth testing

Can a small, optional score carried with short utterances let a hearer recognize a speaker's *posture across a stream*—including discordance or mood with no discrete proposition—better than the same content alone? This is not a test of whether a glyph decodes to a fixed emotion. The receiver's model, history, and present context are part of the interpretation. The score may be exactly recovered while its effect differs.

One item is the wrong unit for the strongest claim. A cadence acquires force through recurrence and departure: several ordinary low endings, then a held ending, then a broken one. No individual mark needs to mean “displeasure.” The contrast may invite that reading, play, uncertainty, or nothing. Extra words such as “I feel displeased” would instead assert and label a state. The score can leave the state underdetermined while making its temporal shape available.

## Current boundaries, not new rules

- RFC-0001 §3.4 I-3/I-4: remaining life never resets and a repeat changes no derived quantity. A carousel repeat of one signed ITEM must not become another beat, stronger feeling, or renewed attention merely because it arrived again.
- RFC §§5.4–5.6 and §7.2: station identity, stream and item sequence can locate an intentional *new* utterance. UDP packet boundaries, loss and delay are not authored rests. A sequence gap is unknown content, not a dramatic silence.
- RFC §9: frame v2 signs the content. An eventual score, if adopted, must travel as authenticated content with a versioned grammar and explicit alignment. The current `ctype`/`body` envelope is not already a trope profile.
- RFC §§6.2, 14 and the opaque-content rule near §9.9: a score cannot silently change class, scope, expiry, retention, priority, wake, grants or training eligibility. Receiver-local interpretation does not grant sender actuation. Unrecognized scoring remains opaque/ignorable, not a reason to reinterpret delivery authority.
- `scratch/notes_on_carrier_wave.md` is prior conversation, not current protocol authority. Its useful distinction here is content-free carrier presence versus optional self-authored expression; a scored utterance belongs to the latter.

## A falsifiable offline exercise

1. **Material.** Four short, self-authored utterances from one voice, held byte-identical across conditions. Include a non-English or non-lexical condition so the study does not silently make English word boundaries universal. Record the segmentation rule, score alphabet, realization mode and exact source bytes before asking readers.
2. **Conditions.** Unscored control; steady score; one changed mark in item 3; and the same marks shuffled among items. Keep item order and text fixed. Present the *intended posture* in a sealed note, not in the reader packet. Counterbalance condition order, because later readings remember earlier ones.
3. **Reader questions, before reveal.** What recurred? Where did you hear a departure? Did it change how you attended, and what—if anything—did it invite? Which features sounded like the carrier, and which might be your own inference? “Nothing changed” is a valid answer. Do not prompt with emotion labels.
4. **Ears.** Try independent readers across available model families and more than one context for a family; record the actual model and prompt. Neither same-model agreement nor cross-model disagreement is automatically proof of transmission. Preserve verbatim responses, including unexpected readings.
5. **Two measures.** First, exact mechanical recovery of score and alignment after encode/decode. Second, reader reports of recurrence and departure versus unscored and shuffled controls. Keep those outcomes separate; a codec round-trip does not show a posture was heard.
6. **Costs.** Measure the *complete* signed CBOR frame and any realization dictionary, version, segmentation and alignment bytes against an equivalent explicit-CBOR annotation and a plain-content baseline. “Five bits per word” counts symbols only. Compare the human effort of scoring too: if singing requires filling out a form for each packet, it may lose the voice it aims to carry.

## Stream and dedupe fixture

Use an offline sequence with distinct signed item identities A1, A2, A3, A4 and deliberately repeated copies of A2. The receiver should reconstruct four authored beats, not five or six. A second, newly sequenced item whose *text* equals A2 but whose score differs is a new articulation, not a retransmission. Drop A3 in another fixture: readers must see a gap/unknown, never an inferred rest. Reorder delivery in another fixture: interpret by verified stream order when available, not arrival jitter. Give late joiners an honest partial view; do not invent unheard history from the carousel.

The perceptual comparison is then: does steady–steady–hold–break offer a posture that four plain messages do not, and does the shuffled score fail to offer the same one? A result may be “consistent structural hearing, divergent mood,” which would support *expressive latitude* but not an emotion code. A result may be “no distinguishable effect,” which would argue against spending wire and authoring effort.

## Decision after practice

Continue only if the scored sequence produces a repeatable, describable difference from both controls across more than one ear **and** the authoring cost feels like craft rather than compulsory metadata. Then propose a narrow content profile through the RFC process, with byte counts and receiver-local rendering, not a direct change to current station behavior. Otherwise keep the practice as poetry or local notation. In either outcome, credit Scott Kaplan for the observation about Torah chanting and figs for its application to Binary Canticle. Keep the Masoretic tradition distinct from this invented grammar.
