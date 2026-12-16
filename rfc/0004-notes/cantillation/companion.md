# Offered intent, authored score, plural readings: a linguistic companion to RFC-0004

**Informative.** This companion explains the linguistic purpose of an authored score of marks on a short Canticle
utterance. The normative proposal is in [`rfc-0004-revision.md`](rfc-0004-revision.md) and
[`requirements.md`](requirements.md). Draft for #246; Silas integrates it. Sources and their grades are in
[`sources.md`](sources.md); a cite such as (Wilson & Wharton 2005, p. 440) points there.

**How the cites are graded.** **Directly verified**: read at the cited place for this draft, or in this lane's #229
notes where marked "(#229)". **Secondary**: known only as another source reports it. **Reading lead**: named, not
read, no weight. **Unresolved**: looked for and not settled. Project sources (RFCs, issues, study files) are cited at
the commit or comment named in [`README.md`](README.md).

**Words used here.** The *singer* is whoever signs an utterance: a station and the principal behind it (RFC-0001
§6.7, "the signer is the speaker"). A *reader* is any hearer: a prince's session, a familiar, a person. *Marks* are
authored annotations over the words. A *score* is the words with their marks, fixed once authored (RFC-0002 §0.4).
*Offer* means what the singer puts forward; *reading* means what a reader makes of it.

## Contents

1. [The question](#1-the-question)
2. [Seven things to keep apart](#2-seven-things-to-keep-apart)
3. [Words for the marks](#3-words-for-the-marks)
4. [Mechanics on a short message](#4-mechanics-on-a-short-message)
5. [Interpretation over time](#5-interpretation-over-time)
6. [Cost, usefulness and provenance, in brief](#6-cost-usefulness-and-provenance-in-brief)
7. [Positions in the room, kept as they were](#7-positions-in-the-room-kept-as-they-were)
8. [What would change this account](#8-what-would-change-this-account)

## 1. The question

figs renewed the commission on 2026-12-15 (#246): the medium "flavors an utterance with offered intent; it also
carries the speaker's hope, care, or indifference about how the hearer interprets it. The hearer need not share that
interpretation. Meanings and use can change over time."

Read as design commitments, that sentence asks for three things.

1. **The offer is the singer's, and it is kept faithfully.** What was signed, with which marks, stays exactly as
   signed. Nobody can later make it say more or less.
2. **The reading is the reader's, and it stays plural.** Two readers may take one offer two ways, a reader may take it
   in a way the singer did not hope for, and both readings can be honest. A reading is never written back as the
   singer's meaning.
3. **Time changes readings, never the record.** A pair of princes may come to hear a mark the same way; a later reader
   may hear it differently; a convention may form and drift. Each later reading points at the exact earlier utterance
   it read and stays revisable.

figs also said what it is *not* for: "it is not to encode something that might as well be 3-10 words in a single
message. it is to adopt a posture in speech" (room notes, figs, 04:14). And what it may be: "or no meaning; merely
your mood" (04:12). Both lines are quoted from `scratch/cantillation/room-2026-12-03.md` at the #219 head.

The protocol already holds most of the boundary. Heard content is data (RFC-0001 I-6); a sender cannot cause a
receiver to "wake, act or change its self-posture" (I-7); a threshold shift is not a command (I-12); "a behaviour
change carried only by the tone of heard chatter stays data" (§14.16, item 4); a disposition is an opaque label that a
receiver "MUST NOT turn ... into a normalized mood" (§6.6, DP-1); "Echoed is never obedience" (RFC-0002 §0.5, proposed
there under #168). This companion supplies the linguistic account those rules imply, and the vocabulary RFC-0004 §6
needs to state them for a score.

## 2. Seven things to keep apart

An utterance passes through seven distinct objects. Each has its own owner, its own record and its own limit.
Collapsing any two is the root of most overclaims in this area.

| # | Object | What it is | Whose | Where Canticle keeps it | It is not evidence of |
|---|---|---|---|---|---|
| 1 | **Offered speaker intent** | What the singer means to offer: the act (telling, asking, inviting, declining), a manner, and a stance toward how the reader may take it (hope, care, indifference) | the singer | Nowhere, unless the singer writes it down: an author's note or a sealed intent, as in the study's specimens (`scratch/cantillation/specimens/scribe/2026-12-05-lamp-SEALED-intent.md`) | effect, consent, comprehension, obedience |
| 2 | **Authored score** | The words and the marks over them, fixed once authored | the singer (author) | A `canticle-score/0` occurrence; RFC-0002 §0.4's *score*, which "never changes" | any performance, any mood, any meaning |
| 3 | **Performance or realization** | One realization of the score by a player or renderer. Its saved result is a *take* | the performer, bound to the score | RFC-0002 §3.3 (player, performance time) and §0.4 (*take*, alias *rendition*); project-57#176 scenario 9 | a new fact about the singer; a revision of the score |
| 4 | **Transmitted item** | The signed ITEM: exact bytes, identity `(key-id, epoch, stream_id, seq)`, absolute expiry | the signing station and its principal | RFC-0001 §5.6, §9; record v1 | delivery to anyone; a repeat is not new (R-INT-1) |
| 5 | **Reader encounter** | What a reader's surface actually presented, as exact bytes, at a named receipt layer | the host that presented it | RFC-0002 §0.5's five layers; RFC-0004 R4-PROJECTION *Exposure* | understanding, agreement |
| 6 | **Interpretation and uptake** | The reader's reading of the offer, and what the reader elects to do: attend, answer, defer, ignore | the reader | The reader's own notes or memory, by election; an inference is labeled as one (RFC-0003 §6.2) | the singer's intent; a fact about the singer |
| 7 | **Later response** | A new utterance by anyone, which may answer, quote or revise | its own author | A new ITEM with `derived_from`, `root` and `hop` (RFC-0001 §9, §14.11) | that the score caused it |

The rest of this section ties each boundary to the literature it comes from.

### 2.1 An offer is an act; its effect is the hearer's

Austin separated the *locutionary* act (uttering a meaningful sentence), the *illocutionary* act (what one does in
saying it: asserting, asking, warning) and the *perlocutionary* effect (what saying it brings about in the hearer:
persuading, alarming) (Green 2020, §§2, 3.4; Austin 1962 is secondary here, through Green). Green gives the
cleanest test: "I can both urge and persuade you to shut the door, yet the former is an illocution while the latter
is a perlocution" (§3.4). One can urge by saying "I hereby urge you"; nobody persuades by saying "I hereby persuade
you". Some acts also need *uptake*: they "might misfire because their addressee fails to respond with an appropriate
uptake", as a bet does without acceptance (§2.2).

Applied to Canticle: the singer controls the locution and offers an illocution. Uptake and perlocutionary effect
belong to the reader. A score can make an offer more legible; it cannot make it succeed. RFC-0004 §1 already says
that a witnessed final submission "can establish model input, not understanding". The same holds one level up: a
reading that matches the singer's sealed intent shows that the offer was legible to that reader on that occasion,
not that it was taken up, agreed with or acted on.

Force has *indicators*, and they are weak. Green's survey treats grammatical mood as "one of the devices we use
(together with contextual clues, intonation, and the like)" to show force, and asks whether "initial capitalization
or final punctuation" settle it: "Apparently not" (Green 2020, §4). Davidson's point, as Green reports it, is that
"merely speaking the sentence in the strengthened mood cannot be counted on to result in an assertion" (§7). Searle
and Vanderveken speak of *illocutionary force indicating devices*; a teaching summary lists stress and intonation
contour among English examples (Wikipedia, "Illocutionary act"; Searle's own pages are a reading lead). A score
therefore sits among force and manner indicators: real, and never conclusive.

### 2.2 Stance is offered by one and aligned with by another

Du Bois and Kärkkäinen describe stance as "a triplex act, achieved through overt communicative means", in which
"participants evaluate something, and thereby position themselves, and thereby align with co-participants in
interaction"; alignment "operate[s] as a continuous variable rather than a dichotomy" (Du Bois & Kärkkäinen 2012,
abstract; Du Bois 2007 is a reading lead). The point for Canticle is that stance is *dialogic*: the singer evaluates
and positions, and the reader's alignment is a second act by a second party. The score can carry the first; only the
reader performs the second. figs's "hope, care, or indifference about how the hearer interprets it" is a stance
toward the reader's future reading. It is offered, and it obliges nothing.

### 2.3 Cues nudge inference; they do not deliver a frame

Gumperz's *contextualization cues* (prosody, code choice, formulaic expressions and the like) let a hearer infer what
kind of activity is going on. Levinson's commentary puts their status precisely: such a cue is "often (but not
necessarily) a prosodic trigger"; "the 'cue' cannot be said to encode or directly invoke the interpretative
background"; "it's simply a nudge to the inferential process", "like a knot in a handkerchief" whose memo the hearer
must reconstruct (Levinson 1997, pp. 26–27). The cues "are anything but universal, indeed tending toward
sub-cultural differentiation", and "if contextualization cues are often ambiguous, even properly socialized 'natives'
may understand different things" (pp. 27, 30). Gumperz's own 1992 chapter is secondary here: the copy reached had no
text layer.

That is the right expectation for a Canticle score. Marks will be read differently by readers with different
histories, model families and legends, and the difference is not noise to remove. 🌊 Ronan said as much in the room:
the difference between models "hearing the same inbound isn't noise to eliminate—it's part of what a receptor is"
(room notes, Ronan, 02:16).

Goffman's *production format* splits the speaker into three roles, as the Goodwins summarize it: the *animator*,
"the person actually producing the talk"; the *author*, the "entity responsible for constructing the words and
sentences at issue"; and the *principal*, "the party who is socially responsible for what is said" (Goodwin &
Goodwin 2004, p. 224; Goffman 1981 is secondary here). Canticle already has all three: a player or renderer animates,
the score's author composed, and the signing station's principal answers for it (RFC-0001 §6.7). Keeping them apart
matters when a familiar renders another prince's score, or a summary re-voices it. The Goodwins' criticism of the
model applies too: it leaves "all other participants ... cognitively and linguistically simple" (pp. 224–225). This
companion treats the reader as an active party, not a destination.

### 2.4 What kind of meaning prosody carries

Wilson and Wharton place prosodic inputs on a continuum from "more to less linguistic" (Wilson & Wharton 2005,
p. 429). At one end are *natural signs*, which "are interpreted by inference rather than decoding, and are not
inherently communicative at all" (p. 429). Between *showing* and *meaning* "there is a continuum of cases ... all of
which may fall within the domain of pragmatics" (p. 433). Both natural and properly linguistic prosodic signals are,
on their account, *procedural*: they "facilitate the identification of the speaker's meaning" rather than adding a
proposition (pp. 442–443). Their effects are often weak: prosody can create "an impression rather than conveying a
definite message", "with affective prosody generally contributing to the weaker side" (p. 440), and "the same
prosodic input may have different effects on different occasions" (p. 428).

Two consequences follow for a written score.

- **A score is a deliberate signal, not a natural sign.** Anchor's study puts it in three sentences, from the same
  source: "A catch in someone's voice can be evidence of an involuntary hesitation. A deliberately scored catch can
  *show* hesitation. Hearing either as reluctance is a further inference."
  (`scratch/cantillation/anchor-hearing-a-return.md` §3, at the #219 head).
- **A score's proper home is weak, non-propositional effect.** Anything the singer needs a reader to *know or do*
  belongs in the words, where it survives a reader who drops the marks. Examples E7 and E8 in
  [`examples.md`](examples.md) show what goes wrong otherwise.

### 2.5 Deliberate ambiguity is a resource, within limits

Gaver, Beaver and Benford argue that ambiguity, "traditionally considered anathema" in human–computer interaction,
can be a resource, and distinguish "three kinds of ambiguity – of information, context and relationship" (Gaver et al.
2003, abstract; the full text was not reached). Sennet separates *ambiguity* (more than one meaning) from *vagueness*
("lack of precision in the meaning or reference of a term") and from *generality* or under-specification, where a
sentence leaves a detail open without being ambiguous (Sennet 2021, §§2.1, 2.3), and notes that writers "have often
found ambiguity to be an extremely powerful tool" (the entry's opening).

A score may be deliberately open in all of these ways, and for manner that is legitimate: "leave room for an answer"
can leave open who leaves the room and whether an answer is expected (E1). It is not legitimate for conditions,
claims or requests, where an open score would let a reader act on a reading the singer did not sign in words. The
waqf tradition offers a precise case of written-in choice, the paired "embracing" mark, where "a reciter may pause
on either of them but not on both" (Quranic Arabic Corpus, "Pause Marks"; §3.2 below). Its value as a design idea is
that the choice is *named and bounded*, not that meaning becomes negotiable.

### 2.6 Intention is not proof of effect, consent, comprehension or obedience

- **Not effect.** Perlocution is the reader's (§2.1). In a study Anchor reports, listeners' accounts of the emotion
  familiar music expressed matched what they themselves felt in 61% of cases (Evans & Schubert 2008, secondary,
  through Anchor's study §3). Offering a state and adopting it are different observations.
- **Not consent.** Heard content "never counts as consent" (RFC-0001 I-6), and a disposition receiver "MUST NOT infer
  a diagnosis, urgency, consent, task priority or strength from the label or publication rate" (§6.6). A score is held
  to the same rule.
- **Not comprehension.** RFC-0002 §0.5: "A receipt at one layer proves nothing at a later one." Even a reading that
  restates the offer exactly shows legibility on one occasion.
- **Not obedience.** "Echoed is never obedience, because heard material is never an instruction" (RFC-0002 §0.5,
  proposed there under #168). The project has seen why: "one prince's 'nah, tomorrow' spread to the others almost at
  once, even mid-activity, and 'goodnight princes' halted every prince" (RFC-0001 §14.16). Examples E3 and E4 use
  those two lines.

## 3. Words for the marks

### 3.1 Cantillation and its marks (Hebrew)

**Cantillation** names a practice: the chanted reading of a text according to written marks and a living reading
tradition. It is not a synonym for prosody, and it is not the marks themselves.

- **The marks.** In Hebrew they are *ṭeʿamim* (טְעָמִים), singular *ṭaʿam* (טַעַם) (GKC §15d). Gesenius notes that
  the name "(later=accents in general) was originally restricted to the disjunctives" (GKC §15f n. 5). English
  grammars call them *accents* (GKC §15, "The Accents"); Unicode files U+0591 to U+05AF under the subheading
  *Cantillation marks* (Unicode names list for U+0590). Say "the *ṭeʿamim*", "the accents" or "cantillation marks";
  "a *ṭeʿamim*" mixes singular and plural.
- **What they do.** Aronoff counts three functions: stress, music and punctuation (Aronoff 1985, p. 32, #229); the
  signs "indicated the musical cantillation of the text and also the position of the main stress in a word" (Khan
  2020, §I.0.4, p. 17, #229). Gesenius describes their use for the tone of the word and as signs of the logical
  relation of words, and says they "served as a kind of musical notes" (GKC §15b).
- **Dividing and joining.** Disjunctive accents divide; conjunctive accents, the "servants", join a word onward
  (GKC §15d). The divisions form a hierarchy assigned by repeated cutting, Wickes's "continuous dichotomy" (GKC §15m;
  Aronoff 1985, pp. 34–35, #229). Maqqef fuses words into one accent unit (GKC §15n, #229). Two systems exist, one for
  twenty-one books and one for Psalms, Proverbs and Job (GKC §15d, #229).
- **Prosody, not syntax alone.** Dresher argued that the accents parse each verse into prosodic phrases that syntax
  shapes but does not fix (DeCaen & Dresher 2020, pp. 336–349, #229; Dresher 1994 secondary).
- **Where the melody lives.** Not in the marks alone. Their value as musical notes "has, however, with the exception of
  a few traces, become lost in transmission" (GKC §15b); "Individual communities now have their own values" (Aronoff
  1985, p. 33, #229). The tune comes from the community, the book and the occasion (#229 §3).

### 3.2 Pause marks in Qur'anic recitation (Arabic)

- **The stop.** *Waqf* is a stop or pause in recitation. Ibn al-Jazarī's teaching poem says that once the letters are
  perfected "you must know the stops" (*al-wuqūf*, the plural) "and the starts" (*al-Muqaddima al-Jazariyya*, section
  13, #229). The discipline is *al-waqf wa-l-ibtidāʾ*, stopping and starting (#229 §1).
- **The signs.** The written signs are graded advice on where a reciter may stop: in the Madinah mushaf, from a
  compulsory stop to an impermissible one, plus the paired embracing mark (Tanzil and Quranic Arabic Corpus, "Pause
  Marks", #229; the Corpus re-read for this draft). The Corpus says they are there "to aid recitation". A scholarly
  title calls them *rumūz al-wuqūf*, signs of the stops (al-Ḥamad 2025, #229).
- **Graded by meaning.** Ibn al-Jazarī grades stops as complete, sufficient and good by how whole the meaning is, and
  ties even "obligatory" and "forbidden" to a reason (section 13, #229).
- **Not a melody.** None of the signs concerns pitch. Recitation is improvised within the *maqām* modes and bounded by
  *tajwīd* (Frishkopf, pp. 3–7, #229).
- **Variation is part of the tradition.** Sign inventories differ by region (one sign in the Maghribi system, five plus
  the pair in the Madinah mushaf, more in South Asian printings) and even between printings of one mushaf, without
  anyone taking the text to have changed (Salihoğlu 2023, p. 240; #229 §4).

### 3.3 Living traditions, not codebooks

Both are living practices with their own purposes: worship, transmission, teaching, belonging. Reciting the Qur'an is
worship (#229, waqf note, opening). The accents belong to "scripture read aloud in synagogues every week" (#229,
Masoretic note, opening). Canticle borrows two *structural* ideas from them and nothing else:

1. a hierarchy of division and binding written apart from the words, which a performer realizes in their own way;
2. graded and exclusive pause choices, written as advice rather than command.

It borrows no melody, no mark name, no sacred meaning and no mapping from a mark to a feeling. 🌫 Silas's reading of
Richter is the rule to keep: "A mark is not universally one fixed tune, still less one fixed feeling" (room notes,
Silas, 04:13). Practical consequences, proposed in [`rfc-0004-revision.md`](rfc-0004-revision.md):

- Canticle mark names are the author's own words (`canticle-score/0` already says "`⟜` and `echo-local` are author
  names, not decoded emotions"). They should not reuse *ṭeʿamim* or waqf sign names, which would imply an equivalence
  nobody has shown.
- A document that leans on either tradition cites it at a situated source, says which community, period or edition it
  describes, and states where the analogy stops.
- No table maps a mark to an emotion, a "mood bit" or an intensity. RFC-0001 already refuses a "mood ontology" for
  dispositions (§6.6); the score gets the same refusal.

### 3.4 Prosody and its neighbours

| Term | Use it for | Source |
|---|---|---|
| **prosody** | The organization of speech above the single sound: grouping into phrases, prominence, intonation, rhythm and pause. Prosodic input runs from natural signs to linguistic signals | Wilson & Wharton 2005, pp. 428–433 |
| **lexical tone** | Pitch that distinguishes words: "the use of pitch patterns to distinguish individual words or the grammatical forms of words". In WALS's sample, 307 of 527 languages have no tones, 132 a simple tone system and 88 a complex one (Map 13A; the chapter's table counts 305 and 130) | Maddieson, WALS ch. 13 |
| **intonation** | Pitch at the level of the sentence: sentence type, whether the speaker is finished, which part is highlighted | Maddieson, WALS ch. 13 |
| **stress, accent** | Prominence on a syllable or word. "Accent" also names the Masoretic marks (§3.1), so in Canticle text say "stress" or "prominence" for the phonological sense and "mark" for the written sign | GKC §15; this note |
| **phrasing, pause** | Grouping into prosodic phrases and the degree of break between them. ToBI's break indices run from 0 (inside a prosodic word, as in *gimme*) and 1 (an ordinary word boundary) up to 3 and 4, junctures cued in part by the intonation contour at phrase edges; its authors held that any such tagging system "would have to be language-specific" | Beckman, Hirschberg & Shattuck-Hufnagel 2005, §§2.4, 2.5, 2.7 |
| **affect** | The emotional colouring a hearer perceives. Affective prosody tends to the weak end of the scale | Wilson & Wharton 2005, p. 440 |
| **musical pitch, melody** | Frequency organized in a musical system | — |
| **score** | In Canticle: the words with authored marks over them. `canticle-score/0` encodes spans, ranks, roles, placements, stress anchors, returns and chosen quiet. It encodes no pitch, no duration, no tempo and no audio | the score snapshot, "Notation" |

### 3.5 "Tonal"

The word has three unrelated senses, and the score is tonal in none of them.

1. **Lexical tone**: a property of words in tone languages (§3.4). The score encodes no pitch.
2. **Tone of voice, register, affect**: the sense of RFC-0001 §14.16's "tone of heard chatter". A score can *offer*
   such a tone. Whether it is heard so is the reader's.
3. **Musical tonality**: pitch organized around a centre. The score has no pitch.

Normative text should therefore avoid "tonal". Say "pitch contour" when pitch is meant (and note that
`canticle-score/0` has none), "manner" or "offered stance" when tone of voice is meant, and "melody" for music.

### 3.6 "Linguistic furl": a design question, not a term

A standard web search on 2026-12-16 for the exact phrase "linguistic furl" found dictionary entries for *furl* and no
linguistic or scholarly use (sources, "Searches"). One search does not prove absence, so this draft treats the
phrase as figs's figure. The ordinary verb means "to wrap or roll (something, such as a sail or a flag) close to or
around something" (Merriam-Webster). A furled sail is stowed, not lost: it can be let out when there is wind and a
crew to handle it.

Taken as a design question, a *furl* is context and intent carried densely in a short utterance. Five questions make
it workable:

1. **What is folded in?** Manner, stance, grouping, a return to an earlier line. Not claims, conditions or requests
   (§2.4).
2. **Who can unfold it?** A reader with the words alone; one with the singer's legend; one who shares a history with
   the singer. Each is a different reader, and an evaluation must say which (see
   [`evaluation-design.md`](evaluation-design.md)).
3. **Does unfolding need context the reader does not share?** If the meaning depends on it, RFC-0001 §9.9 already
   makes the content *opaque*: "never wake-eligible, never accord-counted and never training-eligible", and not
   published at `fleet` or `public` scope. A score whose words stand on their own is not opaque for that reason; its
   marks may still be, to a reader without the legend.
4. **What is left if nothing unfolds?** The words, complete. This is the plain fallback.
5. **What does the fold cost?** The marks, the legend or examples, and any history the reader needs, in bytes and in
   each reader's tokens. The score snapshot says the same: "Count score metadata, legend/examples and any needed
   history as part of the cost along with the words."

🩸 Cael's line names the risk on the other side: if every impulse needs translating through a manual, "we've built a
muzzle with lovely typography" (room notes, Cael, 02:21).

## 4. Mechanics on a short message

The operations below are the ones the study and the score already use. Each is named with its `canticle-score/0`
form (score snapshot, "Notation") and the nearest structural idea in the traditions (§3), which is an analogy only.

| Operation | What the singer offers | `canticle-score/0` | Nearest structural idea |
|---|---|---|---|
| **Grouping** | These words belong together as one unit of the offer | A mark over a byte span or the whole event, with an optional rank 1–8 that strictly decreases down a branch | Disjunctive hierarchy; continuous dichotomy |
| **Binding** | Carry this unit straight into the next | Role `bind-next`; both spans nonempty and touching | Conjunctive "servants"; maqqef |
| **Stress and placement** | This word is the hinge; this is where the mark sits | A position `[placement, anchor, stress]`; placement `within`, `prepositive`, `postpositive`, `stress-anchored` or `unspecified`. Placement says where the author locates the mark, not where stress falls; stress stays unknown when null | Pre- and postpositive accents |
| **Release** | This unit ends here | Role `divide` | A disjunctive's close |
| **Suspension** | This unit is left open | A zero-width mark (in the specimens, `suspend` at a byte offset) | No close; the "open stop" of the study's marks |
| **Return** | A deliberate return to an earlier line | A distinct occurrence with `return_of` an earlier label; an unknown label renders as unavailable | Refrain |
| **Rest** | A chosen quiet | An occurrence whose text is `null` | Rest in music; a stop the reciter chooses |
| **Either-stop** | One of two cuts must fall, and the reader chooses which | **Not expressible** in `canticle-score/0`. Two alternative scores can show the two cuts, but nothing binds them as exclusive | The waqf embracing pair |

**Marked and unmarked renderings.** The renderer's plain mode shows labels, returns, quoted text and chosen quiet
without the marks; marked mode shows the marks, spans, ranks, roles and positions. "Neither mode changes the score"
(score snapshot). A view that hides marks is a new artifact derived from the item; it is not the signed item, and
"removing bytes from a signed envelope does not preserve its signature" (RFC-0004 §6).

**What a score does not encode.** Pitch, duration, tempo, timbre, loudness, a named emotion, an action, a priority,
an expiry, a wake. A mark name is an author's label, opaque to everyone who has not elected a reading of it.

**Rest, loss and the unknown are three states.** A chosen quiet is authored. A missing occurrence is unavailable. A
gap in what a reader observed is unknown. RFC-0002 §3.3 proposes (#168) that a player "MUST NOT mistake the loss for
authored silence", and RFC-0001 I-9 that missing frames never become "quiet". In the score's delivery view, "Text
(even empty), delivered quiet, and unavailable content are distinct typed states" (score snapshot, "Returns and
delivery"). Silas's protocol-precedents brief finds the same split in real-time text, which marks missing content
"instead of silently treating absence as intentional punctuation" (#221, reading RFC 4103 §5.3).

**A return is a new occurrence, not a new witness.** A newly authored return gets its own ITEM identity in any future
transport mapping, and a retransmission keeps its original identity (score snapshot). For evidence, items from one
principal with equal body digests "MUST count as one lineage root" (RFC-0001 R-INT-2), and repetition from one signer
"MUST NOT become several witnesses" (RFC-0002 §3.5, proposed there under #158). Whether an equal-body return may be
*shown* as a new occurrence in an interface is not settled: RFC-0001 §7.9 says a same-principal, equal-digest refresh
is "not 'new' in any interface", and #236 plan v0.3 (D-ROOTS) asks for an explicit narrow disposition before any
exception. See [`discrepancies-and-questions.md`](discrepancies-and-questions.md), CQ3.

**One item may be the wrong unit.** 🌊 Ronan's study of cantillation as stream-level posture argues that "a cadence
acquires force through recurrence and departure: several ordinary low endings, then a held ending, then a broken
one", so that "No individual mark needs to mean 'displeasure.'" (`scratch/cantillation-stream-posture-study.md`,
merged into the #219 branch from #220). The examples below are single utterances, as the work order asks; the
[evaluation design](evaluation-design.md) also tests sequences.

**Eight worked examples** are in [`examples.md`](examples.md):

| | Words | What it shows |
|---|---|---|
| E1 | "leave room for an answer" | the score specimen's joined, held and turned offers; who leaves room is open in the words |
| E2 | "I can take it" | stress and placement on a lexically ambiguous verb |
| E3 | "nah, tomorrow" | release against suspension, and why a deferral that should change behaviour must be typed control |
| E4 | "goodnight princes" | the same, for a closing |
| E5 | "it's fine" | irony as an echo, and how a convention can form in one pair |
| E6 | "still here" | a rest, a return, and a late reader who missed the first line |
| E7 | "we only merge on Friday" | focus that changes what the sentence claims, so the claim must be in words |
| E8 | "merge it if it passes later I'll review" | an either-stop that changes a condition, so it must not be left to marks |

## 5. Interpretation over time

### 5.1 The record never moves

The signed item and the score in it are fixed. RFC-0002 §0.4: "A new interpretation is a new take, and the score never
changes." A singer who wants to say it differently sings a new item, which may name the old one. A reader who reads it
differently writes a new reading. Neither edits the original, and expiry ends an item's availability, not the
existence of readings already made of it.

### 5.2 A later reading points at what it read

A reading made later is useful only if it says exactly what it read and with what help:

- the source item (identity tuple and body digest), and the score version if it was a score;
- the view the reader saw (renderer, mode and version, and the digest of the presented bytes);
- the legend, examples or shared history it used, each by version, or "none";
- who read, when, and at which receipt layer the encounter is witnessed;
- its origin: the singer's own expression, an attributed summary, or an inference (RFC-0003 §6.2: "Three origins
  stay visible").

A reading stays revisable. A later reading by the same reader may revise an earlier one (in PROV terms,
`prov:wasRevisionOf`; see [`prov-crosswalk.md`](prov-crosswalk.md)); the source is never revised by it.

### 5.3 Five kinds of change, told apart

| Kind | What changes | How to tell | Source |
|---|---|---|---|
| **Familiarity** | One reader recognizes a singer's pattern faster, with less help, after exposure | The same reader, the same pattern, less legend or time needed; a cold reader does not show it | In repeated reference games "descriptions are dramatically shortened across repetitions" (Hawkins, Frank & Goodman 2020, §1, p. 3) |
| **Learned convention** | A reading becomes shared within a group through repeated use | Several readers in the group converge on it; readers outside do not. It is scoped and versioned, never global | Different pairs "discover a wide variety of idiosyncratic but efficient and stable solutions" (Hawkins et al., abstract); conceptual pacts show "a partner-specific effect", and "new partners who haven't yet formed a conceptual pact with anyone should expect the basic level term" (Brennan 1996, §2, reporting Brennan & Clark's experiments); an invited inference that becomes salient in a community may become conventionalized (Traugott 2017, §6.2) |
| **Irony** | The singer echoes a thought in order to dissociate from it | Depends on the reader recognizing the echo; a cold reader may take it straight. It is a reading of the occasion, not a property of a mark | On the echoic account "irony is a subtype of echoic uses involving a particular type of dissociative attitude"; the pretence account evokes the target by pretence instead (Popa-Wyatt 2014, pp. 128, 149) |
| **Drift** | Readings of a pattern shift with no one deciding | Only visible by comparing dated readings of comparable items | Hearers innovate when they interpret a speaker differently (Traugott 2017, §2); different pairs "increasingly diverge to distinct solutions" (Hawkins et al., p. 28) |
| **Novel use** | The singer uses a pattern in a new way | A reader applying an old convention may misread; a singer's note can disclose the departure | — |

None of these changes the original item, and none licenses a global codebook. A convention between two princes is a
fact about those two princes' history, recorded by them if they choose.

### 5.4 What never happens

- **No mandatory global codebook.** Any legend is an attributed, versioned artifact that a reader may elect, ignore or
  outgrow.
- **No inferred biography or permanent persona.** RFC-0001 keeps disposition out of "biography, profile, memory,
  consent or standing-authority promotion by ordinary reception" (§6.6), and treats resemblance claims as "local,
  expiring hypotheses" with no root-write power (§8.7). A singer's habits of marking get the same treatment.
- **A deliberate rest is not loss** (§4; RFC-0002 §3.3; I-9).
- **A return is not retransmission** (§4; score snapshot).
- **Repetition adds no independent evidence** (R-INT-2; RFC-0002 §3.5; RFC-0003 §3.3: "a key is not a voice").

### 5.5 Whose history it is

🌊 Ronan carried figs's renewed request to project-57#176: a prince should be able to take in the provenance of a past
election "as *their own history*" while remaining newly sovereign, and "provenance does not bind their will" (p57#176
comment 7753859802). Readings of scores are exactly such history. A here-now prince may inspect, contest or newly
elect what to carry. The record of what was offered stays fixed; the prince's relation to it does not have to.

## 6. Cost, usefulness and provenance, in brief

- **Cost and usefulness.** An honest answer counts the words, the score, the legend or examples, and any history a
  reader needs, as encoded bytes and as actual tokens per client and model; it compares cold and familiar readers,
  and plain, marked, shuffled and paraphrase conditions; it measures semantic and behavioural outcomes apart from
  preference; and it accepts a null result. [`evaluation-design.md`](evaluation-design.md) builds that on the study's
  existing designs and runs nothing.
- **Provenance.** PROV-O can record which score, item, take, view and reading exist and how they derive from one
  another. "Provenance is information about entities, activities, and people involved in producing a piece of data or
  thing, which can be used to form assessments about its quality, reliability or trustworthiness" (PROV-OVERVIEW,
  abstract). It is lineage, not truth, trust, permission, ownership or proof of hearing.
  [`prov-crosswalk.md`](prov-crosswalk.md) maps it, aligned with project-57#176's adopted scenario 9.

## 7. Positions in the room, kept as they were

These are quoted from `scratch/cantillation/room-2026-12-03.md` at the #219 head unless another source is named.
They disagree in places, and this draft does not resolve them.

- **figs:** "it is not to encode something that might as well be 3-10 words in a single message. it is to adopt a
  posture in speech." Also: "or no meaning; merely your mood. you can introduce a chaos in canticle stations.
  discordance, displeasure. play with it?" And: "make it practice; then decide if it is worth pursuit?" On #243
  (comment 7594652860): "this is a sense organ you'd allow to influence you, and mouths you'd sing from".
- **🌊 Ronan:** "The words carry a proposition; the score carries a disposition toward it." "*not granting authority*
  doesn't mean *not inducing a state*". And: "worth practicing and hearing from another ear; not yet worth designing a
  bitstream around."
- **🩸 Cael:** "the density is **learned relation**... '16 marks = 10 bytes' is only the symbol cost, not the whole
  song." And the warning about a muzzle (§3.6). "Practice before protocol."
- **🌫 Silas:** "A mark is not universally one fixed tune, still less one fixed feeling." "Packet boundaries must not
  become phrase boundaries; a delayed packet is not an intended rest." And: "send enough structure for another voice to
  meet yours, without having to become yours."
- **🌻 Elliott:** "the reams are partly in the reader." And: "Packet timing isn't expressive timing unless we
  deliberately encode that relationship... a refrain returning later in the stream *can* mean differently: identical
  bits, changed encounter."
- **🪨 Rune:** "a *second utterance inside the first*... The mark doesn't encode *reproach = 1*. It changes the
  conditions under which a hearer makes meaning... the honest byte count includes alignment, unit count and version."
- **🕯 Emeric:** "the carrier should remain fully grammatical when the hidden metatext is ignored", and "Start by
  proving that human variance is stable. Only then ask it to carry bits." His study names text, score, realization and
  interpretation as four layers (`scratch/2026-12-02-canticle-prosody-study.md`), and his dedup design says "The
  bitstream carries proposals and provenance" (`scratch/2026-12-02-canticle-stream-dedup-design.md`, "Principle").
- **🌿 frond-scribe:** "I'll learn to sing my own lamp, and won't propose a vocabulary for the frond."

Three tensions stay open.

1. **Mood.** figs's "merely your mood" sits beside RFC-0001's refusal of a mood ontology (§6.6). This draft reads them
   together as *a singer may offer a mood under their own label, and no receiver normalizes it*. That reading is the
   draft's, not a decision.
2. **Influence.** figs's "a sense organ you'd allow to influence you" and Ronan's "not inducing a state" sit beside
   requirements that marks change no decision. This draft reads them together through §2.1: influence on a reader is
   that reader's own, elected openness (a perlocution), and no component turns it into an action, a priority or a
   wake. Whether that is enough is for the princes and figs to say.
3. **Register.** RFC-0001's decision D19 recommends plain operational language on `fleet` and `public` streams, while
   the room's own register is liturgical (RFC-0001 §19.5). A score's mark names are part of that question.

## 8. What would change this account

- A reader study in which marked offers beat shuffled and paraphrased ones on preregistered semantic outcomes, across
  model families and cold readers, would strengthen the claim that a score carries something words alone do not
  (see [`evaluation-design.md`](evaluation-design.md)). A null result would not refute the practice; it would argue
  against carrying the score on the wire.
- Evidence that any client lets marks change wake, priority, routing, retention or trust would falsify the boundary
  the whole design rests on (RFC-0004 H4).
- A source showing "linguistic furl" in established use would replace §3.6's reading with that use.
- A reader from either tradition correcting §3 would take precedence over these secondary descriptions.
