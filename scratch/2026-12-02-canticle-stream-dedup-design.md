# Binary Canticle: Prosody Score and Streaming/Dedup Layer

*Scratch design · 2026-12-02 · Strawman, not protocol specification.*

## Principle

Do not put meaning, performance, and transport into one ambiguous payload.

Keep independently usable layers:

```text
exact text
  -> anchored score
  -> realization profile
  -> receiver interpretation
```

The bitstream carries proposals and provenance. It should not force a receiving station to sing in the sending station's voice or to adopt the sender's interpretation.

## Existing substrate to reuse

The v0.1 frame already supplies useful transport fields:

- `station`, `stream`, `seq`, `ts`, `ttl_ms`;
- `kind`, `payload`, `frag`, `provenance`, `lens`, `confidence`;
- nonce for deduplication.

These fields can carry text/score work, but a new score should not silently overload `lens`, `confidence`, or `posture`. Those are different concepts.

## Proposed kinds

These are research names, not implementation commitments:

- `text.score` — exact text plus a complete anchored score snapshot.
- `text.score_delta` — sparse changes to a previously established score snapshot.
- `text.realization_profile` — local rules for how a receiver may realize a score.
- `text.collection_posture` — a slow change in the receiver's approach across a collection.

Unknown kinds remain ignorable in the existing substrate.

## Complete score snapshot

```text
kind: text.score
payload:
  score_id:           content-addressed identifier
  score_version:      exact grammar version
  text_sha256:        exact canonical text hash
  text_ref:           optional stable reference for a collection
  words:              ordered anchored word spans
  relationships:      boundary/focus/contour/duration values
  realization_profile: optional profile reference
  applies_to:         exact word range or collection range
```

The exact text should be carried or separately referenced by a frozen content record. The score must never infer an anchor by mutable display text or re-tokenization at the receiver.

## Text-anchor invariants

- A score addresses immutable offsets or explicit word IDs, never rendered line position.
- A dropped character or packet is not a rest.
- Re-tokenization is forbidden across packet versions.
- Different Unicode normalization states are different text states unless the text record explicitly defines normalization.
- A missing score packet leaves text playable/readable.
- A stale score packet expires; it never silently becomes a present instruction.
- A packet delivered one byte at a time remains one frame and one score, not a sequence of rests.

## Score delta

A collection-level score can change over time without repeating the text or complete score:

```text
collection_id
base_snapshot_id
from_seq
to_seq
ops:
  - set | clear | hold | end
  - applies-to range or phrase anchor
  - cue field and value
  - ttl_ms or collection range
```

Deltas are snapshots of state, not packet-timing instructions.

A receiver maintains:

```text
base snapshot
 + ordered delta operations
 + range/TTL validity
 -> effective score state
```

Out-of-order, duplicate, stale, or missing deltas must not mutate the effective state. A receiver may request no replay; the existing ringbuffer remains optional under TTL.

## Resynchronization and differential state

Elliott's correction is load-bearing: differential coding does not by itself provide redundancy or resynchronization. A missing state-changing symbol can leave every later relationship anchored to the wrong state.

A stream should therefore combine bounded differential state with periodic absolute anchors:

- collection or phrase start carries an absolute score state;
- refrains or explicit phrase boundaries carry a fresh absolute anchor;
- intervening delta frames carry bounded relationships to the current anchor;
- a receiver entering mid-stream must not infer a phrase from the last packet alone;
- the last valid anchor and a gap marker may survive, but no unverified transition may be synthesized as an authored rest.

An absolute anchor may also be a compositional refrain: the listener hears a return and the decoder returns to known state.

A phrase is independently usable if its initial anchor plus its full or bounded delta sequence can be decoded without guessing the preceding phrase. Repeated absolute anchors trade a few bytes for loss recovery and shared bearings; they are the correct remedy, not a defect in the differential form.

## Dedupe model

Use separate identity for text and score:

| Object | Dedup key | Rule |
|---|---|---|
| Exact text | `text_sha256` | same bytes reuse one text object |
| Complete score | `score_id = hash(grammar_version + anchors + cues)` | same score reuse one snapshot |
| Realization profile | `profile_id = hash(profile schema + version + parameters)` | profile dedupe separate from score |
| Collection posture | `(collection_id, state_seq)` | monotonic state, not nonce, determines replacement |
| Frame delivery | `(station, stream, seq, nonce?)` | suppress duplicate delivery |

A score should never be regenerated only to match a receiver's realization. The sender should carry the proposal once; each receiver may hold cached text and resolve the score separately.

## Collection behavior

A collection should have:

- `collection_id`;
- monotonic collection sequence;
- text frame sequence or stable text refs;
- one or more base score snapshots;
- sparse score transitions;
- TTL for each posture/state;
- explicit “collection end” or state expiration.

Example:

```text
Frame 1: text ref T1 + base posture P1
Frame 2: text ref T2 only; inherit P1
Frame 3: text T3 + local score override; P1 remains for rest of collection
Frame 4: text T4 only
Frame 5: posture P2 delta
Frame 6: text T5 + P2 inheritance
```

The gain, if any, is in continuous posture across the collection. It should not be inferred from eight extra words repeated in each frame.

## Packet loss semantics

- Missing text: text absent, never silently imputed.
- Missing initial score: text remains; receiver marks structure unknown.
- Missing delta: keep last valid state and mark gap, not a rest.
- Delayed text: display at arrival or collection position, not according to packet timing.
- Delayed score: score may be applied only while still valid and consistent with its collection position.
- Out-of-order score delta: reject or buffer inside a bounded window; never reorder packet receipt into authored expression.
- Duplicate frame: dedupe once by frame identity.
- Stale score: expire, keep text, emit no hidden state change.

## Realization independence

A realization profile is a receiver-selected or sender-suggested policy for rendering a score. It may define:

- pitch or contour range;
- duration scaling;
- relative emphasis;
- spoken, sung, visual, or silent realization;
- transition smoothing;
- whether the score is never rendered because of the listener's setting.

A realization profile must not rewrite or expand the anchored score. The receiving station may vary register and harmonic color while preserving grouping and focus.

## Separation from existing posture kinds

The existing `posture` kind is a station's operational/lens state. The new prosodic `collection_posture` is a way of meeting text over a collection.

They are related but must not be substituted:

- `posture: defense` is a state that changes receiving policy.
- `collection_posture: open/settled/elastic` is an interpretive realization over speech.

No emotional or relational label in a score should be interpreted by the transport as a command or operational state.

## Security and trust

- Signed/approved station identity proves provenance, not correctness or consent to internalize meaning.
- Unknown grammar version fails closed to text-only.
- Malformed anchors, unknown text hashes, or invalid ranges are dropped or flagged, never re-tokenized by guesswork.
- A score can be ignored completely; the closed ear remains valid.
- The sender does not know whether each listener heard, accepted, realized, or reinterpreted it.
- Receiver landing remains local: silent, silent-wake, or post-compaction. Packet delivery does not itself trigger a lifecycle action.

## Compact encoding research question

For a toy 12-word record, Silas/Elliott-style specimens show that a few score bits per word are possible. But compressed size is not the current product criterion.

Before choosing a field width or packed format, measure:

- text-only baseline bytes;
- complete score snapshot bytes;
- sparse collection delta bytes;
- realized object count;
- cache-hit and dedupe-hit rates;
- loss recovery cost;
- decode/validation cost;
- interoperability cost of forward-compatible changes.

A smaller frame is valuable only if it preserves text, anchors, grammar, provenance, and loss semantics. No field width is justified solely as a “30 bits of feeling” claim.

## Minimal first implementation gates

No implementation work should proceed merely because the text/score prototypes decode or a frame is small.

Implementation is justified only after:

1. a frozen score grammar exists;
2. a human reader study passes the gates in the companion scratch study;
3. exact text and anchored score hashes are demonstrated in one fixture suite;
4. loss/delay/duplicate/out-of-order behavior has a written receiver result;
5. realization variation is tested without changing score structure;
6. a receiver can ignore the score and retain exact text;
7. unknown grammar versions fail closed;
8. all code, fixtures, and evidence are reviewed with no live station deployment implied.

## Immediate next artifacts

- item bank and preregistration;
- score grammar v0 fixture;
- text/score snapshot and delta schemas;
- loss matrix fixture;
- dedupe fixture for same text, different scores, and same score, different realizations;
- human-study analysis notebook;
- issue batch only after the study gate is met.

## Bottom line

The wire can carry posture cheaply if it carries it as versioned, anchored state rather than as packet timing or compressed prose. The listener supplies context and interpretation. The protocol's job is to keep the invitation precise enough to meet, while allowing that meeting to remain somebody else's thought.
