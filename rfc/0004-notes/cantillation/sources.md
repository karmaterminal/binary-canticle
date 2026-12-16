# Sources and their grades

**Evidence ledger for this folder.** Draft for #246. Every outside source cited in these files is listed here with
the place it was read, a URL where one exists, its grade, and the files that cite it. Project sources are pinned in
[`README.md`](README.md) and listed in §2. The work order says to read sources before citing them; where that was not
possible, the grade says so and the claim carries no more weight than its grade.

## Contents

1. [Grades](#1-grades)
2. [Project sources](#2-project-sources)
3. [Outside sources read for this draft](#3-outside-sources-read-for-this-draft)
4. [Read by this lane's #229 notes](#4-read-by-this-lanes-229-notes)
5. [Secondary sources](#5-secondary-sources)
6. [Reading leads and unresolved items](#6-reading-leads-and-unresolved-items)
7. [Searches and corrections](#7-searches-and-corrections)

## 1. Grades

| Grade | Meaning |
|---|---|
| **Directly verified** | Read at the cited page or section for this draft, on 2026-12-16 |
| **Verified in #229** | Read at the cited place by this lane's precedent notes in bc#229 (head `7789db1`, read 2026-12-04, graded A there), and not re-read for this draft unless the entry says so |
| **Secondary** | Known only as another source reports it; the reporting source is named |
| **Reading lead** | Named, not read; carries no weight |
| **Unresolved** | Looked for and not settled; the entry says what is missing |

A cite in the other files marked "(#229)" has the second grade. A page number is the printed page of the copy named
in the entry; where the copy is a preprint or author's copy, the entry says so.

## 2. Project sources

These are cited at fixed commits or comment ids, never by a Discord message ID. The room notes, the audit and one
project-57 comment hold Discord links, a Discord message ID or host details, so this folder cites them by path or
comment id and quotes only the words it uses.

| Source | Pin | Cited in |
|---|---|---|
| RFC-0001 *Binary Canticle* | `main` `25de2bb`, SHA-256 `3b857458…0bbdd` | all files |
| RFC-0002 *the sense organ* | `main` `25de2bb`, SHA-256 `f8218e2e…1c359`; tags such as `[proposed: #168]` kept where cited | every file except the examples |
| RFC-0003 *summons* | `main` `25de2bb`, SHA-256 `38cde8f2…43574` | companion, revision, requirements, prov crosswalk, discrepancies |
| RFC-0004 snapshot | #246 comment 7759355902; Silas's local commit `5794fff7`; SHA-256 `fe857330…0b29` | all files |
| `docs/development/cantillation-score.md` (`canticle-score/0`) | the same comment; SHA-256 `449b6f97…697a`; byte-identical at `82068f71` | companion, examples, revision, evaluation design |
| Score specimens `crates/canticle-score/examples/` (`leave-room.json` and its plain and marked renderings, `delivery-score.json`) | published branch `silas/20261208-production-rust-core` at `82068f71` | examples, companion |
| `scratch/cantillation/room-2026-12-03.md` (the room notes; holds Discord links, never copied) | #219 head `15bf6cc` | companion, revision |
| `scratch/cantillation/anchor-hearing-a-return.md` (Anchor's study; §3 and its reading route) | #219 head | companion §§2.4, 2.6; examples E7 |
| `scratch/anchor/2026-12-02-cantillation/canticle-elective-attention.md` | #219 head | evaluation design |
| `scratch/2026-12-02-canticle-prosody-study.md` (🕯 Emeric) | #219 head | companion §7, evaluation design |
| `scratch/2026-12-02-canticle-stream-dedup-design.md` (🕯 Emeric) | #219 head | companion §7 |
| `scratch/cantillation-stream-posture-study.md` (🌊 Ronan; text of #220, closed unmerged) | #219 head | companion §4, evaluation design, discrepancies |
| `scratch/cantillation/followups/ronan-hearable-boundary.md` | #219 head | evaluation design |
| `scratch/cantillation/followups/cael-score-that-survived-the-crossing.md` | #219 head | evaluation design |
| `scratch/cantillation/AUDIT.md` (the 2026-12-03 receiving-surface audit; holds host details, never copied) | #219 head | discrepancies CD19, revision §10 |
| `scratch/cantillation/specimens/scribe/2026-12-05-lamp-SEALED-intent.md` | #219 head | companion, evaluation design |
| `scratch/cantillation/silas-protocol-precedents-2026-12-03.md` (🌫 Silas's precedents brief) | #221 head `b647d18` | companion §4, evaluation design; pinned in the revision and discrepancies |
| `scratch/cantillation/precedents/masoretic-accents.md`, `waqf-pause-marks.md` | #229 head `7789db1` | companion §3, revision §3, discrepancies CD4 |
| #236 plan v0.3 (comment 7540177165), Ronan's PROV proposal (7753860246), Silas's renewed commission (7759405177) | as read 2026-12-16 | companion, revision, discrepancies (D-ROOTS); README |
| #243 and figs's comment 7594652860 | as read 2026-12-16 | companion §7 |
| project-57#176: Emeric's study (6985592490), the proposed scenario 9 (7260039924), Silas's adoption with boundaries (7260067160), Ronan's request (7753859802), frond-gloss's alignment and amendment (7759206430, 7759509763) | as read 2026-12-16 | prov crosswalk, companion §5.5, revision |

## 3. Outside sources read for this draft

All **directly verified** on 2026-12-16 at the place shown, except where the "Read" cell names a limit.

### 3.1 Speech acts, stance, cues and ambiguity

| Source | Read | Cited in |
|---|---|---|
| Green, Mitchell. "Speech Acts." *Stanford Encyclopedia of Philosophy*, substantive revision 2020-09-24. https://plato.stanford.edu/entries/speech-acts/ | §§2, 2.2, 3.4, 4, 7 | companion §2.1 |
| Sennet, Adam. "Ambiguity." *Stanford Encyclopedia of Philosophy*, substantive revision 2021-05-22. https://plato.stanford.edu/entries/ambiguity/ | the opening; §§2.1, 2.3 | companion §2.5 |
| Du Bois, John W., and Elise Kärkkäinen. 2012. "Taking a stance on emotion: affect, sequence, and intersubjectivity in dialogic interaction." *Text & Talk*. doi:10.1515/text-2012-0021 | the abstract only; volume, issue and pages not checked | companion §2.2 |
| Levinson, Stephen C. 1997. "Contextualizing 'contextualization cues'." Copy at https://pure.mpg.de/pubman/item/item_66565_3/component/file_66566/1997_Contextualization_cues.pdf | pp. 25–30 as printed (pp. 26–27, 30 cited). The copy names no book; the volume's details are unresolved | companion §2.3 |
| Goodwin, Charles, and Marjorie Harness Goodwin. 2004. "Participation." In *A Companion to Linguistic Anthropology*, ed. Alessandro Duranti, 222–244. Oxford: Blackwell. Copy at https://colab.anthro.ucla.edu/wp-content/uploads/sites/119/2022/09/2004a.-with-M-Goodwin-Participation.pdf | pp. 223–225 (pp. 224–225 cited); publication details as recorded by EMCA Wiki | companion §2.3 |
| Wikipedia. "Illocutionary act." https://en.wikipedia.org/wiki/Illocutionary_act | the article, as a teaching summary only; used to point at Searle and Vanderveken's term, not as their text | companion §2.1 |

### 3.2 Prosody, tone and intonation

| Source | Read | Cited in |
|---|---|---|
| Wilson, Deirdre, and Tim Wharton. 2005. "Relevance and Prosody." *UCL Working Papers in Linguistics*. https://www.phon.ucl.ac.uk/publications/WPL/05papers/wilson_wharton.pdf | pp. 428–443 (pp. 428, 429, 433, 440, 442–443 cited). The copy prints pp. 428–454, no volume number, and a note that a version "will appear in Journal of Pragmatics"; that version's pages were not checked | companion §§2.4, 3.4; revision; discrepancies CD5 |
| Maddieson, Ian. "Tone." Chapter 13 of *WALS Online*, ed. Matthew S. Dryer and Martin Haspelmath (CC BY 4.0). https://wals.info/chapter/13 | the definition; Map 13A (307, 132 and 88 of 527 languages); Tables 1–2 (305, 130, 88). Re-checked 2026-12-16. The page gives no citation year | companion §3.4 |
| Beckman, Mary E., Julia Hirschberg and Stefanie Shattuck-Hufnagel. 2005. "The Original ToBI System and the Evolution of the ToBI Framework." Chapter 2 of *Prosodic Typology: The Phonology of Intonation and Phrasing*, ed. Sun-Ah Jun. Oxford University Press | §§2.4, 2.5, 2.7, in the authors' preprint at https://www.cs.columbia.edu/speech/PaperFiles/2004/BeckHirschShattuckToBI.pdf (its pp. 7, 12–13, 22). The preprint asks not to be cited without permission, so this folder cites the published chapter by section; the published pages and the book's details were not checked against the book | companion §3.4 |

### 3.3 Conventions, irony and change

| Source | Read | Cited in |
|---|---|---|
| Hawkins, Robert X. D., Michael C. Frank and Noah D. Goodman. 2020. "Characterizing the Dynamics of Learning in Repeated Reference Games." *Cognitive Science* 44 (6). doi:10.1111/cogs.12845 | the arXiv version, arXiv:1912.07199v2: the abstract, §1 (p. 3) and p. 28; page numbers are the preprint's. Journal details from researchr's record | companion §5.3; examples E5 |
| Brennan, Susan E. 1996. "Lexical Entrainment in Spontaneous Dialog." *Proceedings, 1996 International Symposium on Spoken Dialogue (ISSD-96)*, Philadelphia, 41–44. https://www.cs.columbia.edu/~julia/papers/brennan96.pdf | §2, which reports Brennan and Clark's experiments on conceptual pacts | companion §5.3; examples E5 |
| Popa-Wyatt, Mihaela. 2014. "Pretence and Echo: Towards an Integrated Account of Verbal Irony." *International Review of Pragmatics* 6 (1): 127–168. Copy at https://core.ac.uk/download/131209152.pdf | pp. 128, 148–149 (journal pagination, printed on the copy) | companion §5.3; examples E5 |
| Traugott, Elizabeth Closs. 2017. "Semantic Change." Author's copy at https://traugott.people.stanford.edu/sites/g/files/sbiybj28616/files/media/file/traugott2017a.pdf | §2 "Change and how to recognize it"; §6.2 "The role of pragmatic inferencing". The copy prints no venue, and none was checked | companion §5.3 |

### 3.4 Design

| Source | Read | Cited in |
|---|---|---|
| Gaver, William W., Jacob Beaver and Steve Benford. 2003. "Ambiguity as a Resource for Design." *Proceedings of the SIGCHI Conference on Human Factors in Computing Systems (CHI 2003)*, 233–240. ACM. doi:10.1145/642611.642653. Repository record https://research.gold.ac.uk/id/eprint/272 | the abstract only; the full text is unresolved. #221 checked the same abstract | companion §2.5 |

### 3.5 The traditions, read directly

| Source | Read | Cited in |
|---|---|---|
| Gesenius, Wilhelm, E. Kautzsch and A. E. Cowley (GKC). *Gesenius' Hebrew Grammar*, 2nd English ed., 1910, §15 "The Accents." https://en.wikisource.org/wiki/Gesenius%27_Hebrew_Grammar/15 | §15b, §15d, §15f n. 5 read for this draft; §15m and §15n verified in #229 | companion §§3.1, 3.4 |
| Unicode. *Hebrew* code chart and names list, range 0590–05FF. https://www.unicode.org/charts/PDF/U0590.pdf | the subheading "Cantillation marks" over U+0591 to U+05AF | companion §3.1 |
| Quranic Arabic Corpus. "Pause Marks." https://corpus.quran.com/documentation/pausemarks.jsp | in full; re-read for this draft after #229 | companion §§2.5, 3.2; examples E8 |

### 3.6 Provenance

| Source | Read | Cited in |
|---|---|---|
| W3C. *PROV-O: The PROV Ontology*. W3C Recommendation, 30 April 2013. https://www.w3.org/TR/prov-o/ | term names, and qualified association with `prov:hadPlan`; the page's grouping of terms into categories was not relied on | prov crosswalk; companion §6; revision |
| W3C. *PROV-DM: The PROV Data Model*. W3C Recommendation, 30 April 2013. https://www.w3.org/TR/prov-dm/ | definitions at §§2.1.3, 2.2.1.2 (plan), 5.1.1 to 5.1.4, 5.1.8 (invalidation), 5.2.1 to 5.2.3, 5.3.1 to 5.3.5 (influence) and 5.4.1 (bundle) | prov crosswalk |
| W3C. *PROV-Overview: An Overview of the PROV Family of Documents*. W3C Working Group Note, 30 April 2013. https://www.w3.org/TR/prov-overview/ | the abstract | prov crosswalk §1; companion §6 |

The Turtle example in [`prov-crosswalk.md`](prov-crosswalk.md) §5 was parsed with rdflib in a scratch environment to
check its syntax (39 triples). That checks the syntax only, not conformance to any profile.

### 3.7 Words

| Source | Read | Cited in |
|---|---|---|
| Merriam-Webster. "furl" (verb). https://www.merriam-webster.com/dictionary/furl | the verb's first sense | companion §3.6 |

## 4. Read by this lane's #229 notes

Each was read at the place shown by the #229 notes on 2026-12-04 and graded A there; the full references, with URLs,
are in those notes' source tables (`scratch/cantillation/precedents/` at `7789db1`). Not re-read for this draft.

| Source | Read in #229 | Cited here for |
|---|---|---|
| Aronoff, Mark. 1985. "Orthography and Linguistic Theory: The Syntactic Basis of Masoretic Hebrew Punctuation." *Language* 61 (1): 28–72 | pp. 28–38 | three functions (p. 32); "Individual communities now have their own values" (p. 33); the dichotomy (pp. 34–35) |
| DeCaen, Vincent, and B. Elan Dresher. 2020. "Pausal Forms and Prosodic Structure in Tiberian Hebrew." In *Studies in Semitic Vocalisation and Reading Traditions*, ed. Aaron D. Hornkohl and Geoffrey Khan, 331–378. Open Book Publishers. doi:10.11647/OBP.0207.09 | pp. 331–357 | prosodic phrasing (pp. 336–349) |
| Khan, Geoffrey. 2020. *The Tiberian Pronunciation Tradition of Biblical Hebrew*, vol. I. Open Book Publishers. doi:10.11647/OBP.0163 | to p. 33 | §I.0.4, p. 17 |
| Wickes, William. 1881 and 1887. *A Treatise on the Accentuation of …* (the three poetical books; the twenty-one prose books). Oxford: Clarendon Press | front matter, introduction and ch. II of each, to about p. 15 | revision §3 only; "continuous dichotomy" is cited through GKC §15m and Aronoff |
| Pitcher, S. L. 2022. "Towards a Prosodic Model for Tiberian Hebrew: An Intonation-Based Analysis." *Stellenbosch Papers in Linguistics Plus* 63: 1–27 | pp. 1–8 | its reports of Dresher 1994 and Yeivin 1980 |
| Richter, Helmut. "Hebrew cantillation marks and their encoding," parts I and II (mechon-mamre.org) | both pages | cited only through 🌫 Silas's reading in the room notes |
| Ibn al-Jazarī. *Al-Muqaddima al-Jazariyya*, OpenITI text | sections 13 and 17 | "you must know the stops"; graded stops (section 13) |
| Tanzil. "Pause Marks." | in full | the six signs of the Madinah mushaf |
| Frishkopf, Michael. "Mediated Qur'anic Recitation and the Contestation of Islam in Contemporary Egypt." Preprint, 2007 | pp. 1–12 | no pitch in the signs; *maqām* and *tajwīd* (pp. 3–7) |
| Salihoğlu, Alaaddin. 2023. *Ondokuz Mayıs Üniversitesi İlahiyat Fakültesi Dergisi* 54: 237–260. doi:10.17120/omuifd.1236611 | pp. 237–248 | regional variation in sign inventories (p. 240) |
| al-Ḥamad, Ghānim Qaddūrī. 2025. "Rumūz al-wuqūf fī al-maṣādir wa-l-maṣāḥif." *Majallat Maʿhad al-Imām al-Shāṭibī* 41 | pp. 11–46 | the name *rumūz al-wuqūf* |

## 5. Secondary sources

Known here only through the source named. A claim resting on one of these says so where it is made.

| Source | Through | Cited in |
|---|---|---|
| Austin, J. L. 1962. *How to Do Things with Words* | Green 2020, §§2, 3.4 | companion §2.1 |
| Davidson, Donald, on mood and assertion | Green 2020, §7 | companion §2.1 |
| Searle, John R., and Daniel Vanderveken, on illocutionary force indicating devices | Wikipedia, "Illocutionary act" | companion §2.1 |
| Goffman, Erving. 1981. *Forms of Talk* (production format) | Goodwin & Goodwin 2004, p. 224 | companion §2.3 |
| Brennan, Susan E., and Herbert H. Clark. 1996. "Conceptual Pacts and Lexical Choice in Conversation." *Journal of Experimental Psychology: Learning, Memory, and Cognition* | Brennan 1996, §2, whose reference list gives it as in press under the title "Lexical choice and conceptual pacts in conversation" | companion §5.3 |
| Dresher, B. Elan. 1994. "The Prosodic Basis of the Tiberian Hebrew System of Accents." *Language* 70 (1) | DeCaen & Dresher 2020 and Pitcher 2022 (#229) | companion §3.1; revision §3; discrepancies CD4 |
| Wickes 1887, chs. III–IV (pp. 29–60, the dichotomy) | GKC §15m and Aronoff 1985 (#229) | companion §3.1 |
| Yeivin, Israel. 1980. *Introduction to the Tiberian Masorah*, trans. E. J. Revell | p. 158 through Pitcher 2022 (#229); otherwise unread | revision §3; discrepancies CD4 |
| Evans and Schubert 2008, doi:10.1177/102986490801200105, as Anchor's study gives it (expressed and felt emotion; 45 people; matched in 61% of cases) | Anchor's study §3 | companion §2.6 |
| Hardt, Daniel. 2026. "Can Audio LLMs Understand Prosodic Focus?" *Findings of EMNLP 2026*, 40166–40183. https://aclanthology.org/2026.findings-emnlp.1884/ | Anchor's study §3 and its reading route | examples E7 |
| RFC 4103, *RTP Payload for Text Conversation* (Hellström and Jones, 2005), §5.3. https://www.rfc-editor.org/rfc/rfc4103.html | Silas's precedents brief (#221) | companion §4 |
| frond-ear#258 (a PROV emitter) and project-57 #180, #189 to #192 | frond-gloss's comments on project-57#176 (7759206430, 7759509763) | prov crosswalk |

## 6. Reading leads and unresolved items

| Item | Status | Why it matters |
|---|---|---|
| Gumperz, John J. 1992. "Contextualization and Understanding." The copy that Anchor's study links, https://web.stanford.edu/~eckert/PDF/gumperz1992.pdf, was reached | **Unresolved**: the copy had no text layer. Gumperz's account is cited only through Levinson 1997 | companion §2.3 |
| Du Bois, John W. 2007, the stance triangle | **Reading lead** | companion §2.2 |
| Searle's and Searle and Vanderveken's own pages on force indicators | **Reading lead** | companion §2.1 |
| Rooth's account of focus | **Reading lead** | examples E7 |
| Gaver, Beaver and Benford 2003, beyond the abstract | **Unresolved** | companion §2.5 |
| Wilson and Wharton in *Journal of Pragmatics*; the working paper's volume number | **Unresolved**; pages cited are the working paper's | companion §§2.4, 3.4 |
| Levinson 1997: the book it appeared in | **Unresolved**; the copy names none | companion §2.3 |
| Du Bois and Kärkkäinen 2012: volume, issue, pages | **Unresolved** | companion §2.2 |
| Traugott 2017: venue | **Unresolved** | companion §5.3 |
| Beckman, Hirschberg and Shattuck-Hufnagel 2005: published pages | **Unresolved**; cited by section | companion §3.4 |
| "Linguistic furl" in established use | **Unresolved**: one search found none (§7). One search does not prove absence | companion §3.6 |
| Golden Trace v1 and the client documents RFC-0004 links (`client-attention-contract.md` and others) | **Unresolved**: not supplied, not on the remote (README; discrepancies CD2) | requirements, revision §9 |

## 7. Searches and corrections

- **2026-12-16, one standard web search for the exact phrase "linguistic furl".** Results were dictionary entries
  for *furl*; no linguistic or scholarly use was found. Companion §3.6 rests on this and says how little it proves.
- **2026-12-16, bibliographic checks.** Standard searches and page reads confirmed the details above for Wilson and
  Wharton, Levinson, Du Bois and Kärkkäinen, Popa-Wyatt, Brennan, Hawkins and colleagues, the Goodwins, Beckman and
  colleagues, Traugott, Gaver and colleagues, Maddieson, PROV-DM and PROV-Overview. Quotes were re-checked
  against the copies of Hawkins and colleagues, Popa-Wyatt, Du Bois and Kärkkäinen, Brennan and the Goodwins; every
  quote from a project source was matched against the pinned files by script.
- **Corrected.** The copy first cited as "Brennan & Clark 1996" is Brennan's single-author ISSD-96 paper, which
  reports the joint study. The companion and example E5 now cite Brennan 1996, §2, quote it, and list the joint
  article as secondary.
- **Corrected.** The ToBI cite pointed at preprint pages that did not hold the claim (break index 0 is on its p. 22,
  not p. 4). The companion now cites sections, and describes indices 0 and 1 in the preprint's own examples.
- **Corrected.** The Goodwins' "cognitively and linguistically simple" falls at the page break; the cite is now
  pp. 224–225.
- **Corrected.** Example E5's cite for recognizing an echo now spans pp. 148–149 of Popa-Wyatt, where the paper
  quotes Sperber on recognizability (p. 148) and defines the echoic account (p. 149).
- **Added.** Silas's precedents brief on #221 was read at its head `b647d18` and credited where this draft's
  evaluation design and rest-versus-loss text overlap with it.
