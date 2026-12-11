# Local cantillation score (#237)

**Experimental source draft, TESTS NOT RUN.** `canticle-score/0` is not a
Canticle wire format, content-type registration, universal codebook, or
historical cantillation model. It offers an authored way to encounter a
phrase without telling its reader what to feel or do.

## Compose and render

After the parent validates the binary, use either explicit mode:

```sh
canticle score render --mode plain --input crates/canticle-score/examples/leave-room.json
canticle score render --mode marked --input crates/canticle-score/examples/leave-room.json
```

Use `--input -` to read stdin. Plain output shows labels, returns and quoted
text without the marks. Marked output indents the tree and shows actual mark
names, governed spans and excerpts, optional ranks/roles, and authored
position and stress information. Neither mode changes the score. The CLI
reads only the supplied regular file or stdin and buffers one complete
render before printing. Input, score and output failures exit 1; usage
errors exit 2. There is no wall-clock timeout for waiting on stdin.
`canticle frame verify` keeps its existing output and verification contract.

The [specimen score](../../crates/canticle-score/examples/leave-room.json)
shows three treatments of the same line: joined, held and turned. Compare
the [plain](../../crates/canticle-score/examples/leave-room.plain.txt) and
[marked](../../crates/canticle-score/examples/leave-room.marked.txt)
renderings. It also includes a return, unavailable reference and chosen
quiet. `⟜` and `echo-local` are author names, not decoded emotions. A
newcomer can use plain output or the explicit marked coordinates and an
author-supplied explanation. Compaction is not measured here. Count score
metadata, legend/examples and any needed history as part of the cost along
with the words.

## Notation

JSON uses only positional arrays for structure. All objects, including
objects with duplicate keys, are refused outside quoted strings before
serde_json decoding. No object map is silently collapsed. The top value
is `["canticle-score/0", [occurrence, ...]]`. Other versions are refused.

| Element | Representation |
|---|---|
| Occurrence | `[label, text_or_null, [mark, ...]]`, optionally followed inside the same array by a fourth element, `return_of_label` |
| Label | Case-sensitive, nonempty ASCII letters, digits, hyphens or underscores. Unique within its score, not a key, global ID or transport identity |
| Text | Original decoded UTF-8 string, including empty text, or `null` for chosen quiet. No normalization |
| Mark node | `[name, scope, rank_or_null, role_or_null, position_or_null, [child, ...]]` |
| Scope | `["event"]` for the whole occurrence, or `["bytes", start, end]` for a half-open `[start,end)` byte extent |
| Position | `[placement, anchor, stress_anchor_or_null]` or `null` for no authored position |

Byte extents index the decoded occurrence text from zero, not the JSON
source, normalized bytes, glyphs or syllables. Endpoints must be UTF-8
character boundaries, and `start <= end <= len`. Zero-width extents
are legitimate. A byte scope requires text, even if empty. Event scopes
cover the whole event, including explicit quiet, and cannot descend under
a byte-scoped node. All children fit inside their parent's scope. Siblings
stay in authored order and cannot overlap except for identical extents,
which allow co-governed or doubled marks. No tree edges are references.

Rank, when authored, is an integer from 1 to 8. Along a branch it must
decrease strictly relative to the nearest ranked ancestor, even across
unranked nodes. Equal ranks on different branches are allowed. Rank is a
local structural order, not stress or prescribed performance. The local
roles are `divide` (authored division) and `bind-next` (conjunctive link
to the immediately following sibling with a touching byte span). For
`bind-next`, both siblings must have nonempty byte spans and the left end
must equal the right start. These labels do not decide rhythm, pause
duration, or musical equivalence across traditions.

Placement kinds are `within`, `prepositive`, `postpositive`,
`stress-anchored`, and `unspecified`. Other kind strings are refused.
Offsets are absolute text byte coordinates, on character boundaries, and
within the governed extent **including both endpoints**. Position requires
text. The anchor can name a location within the authored unit independently
of the governed extent. There is no check for word or grapheme boundaries.
Prepositive and postpositive name how the author locates a mark relative
to a unit, not where stress falls, and need not be at a governed-span edge.
The independent stress offset stays unknown if null. `stress-anchored`
requires both an explicit anchor and a matching explicit stress offset.
Repeated marks are retained, not deduplicated. Output is coordinate-labelled
notation, not font positioning, audio, or a rendering of historical rules.

In displays, quotes and backslashes are escaped. Control characters,
Unicode line/paragraph separators and directional controls selected by the
renderer are printed as literal `\u{…}` escapes. Inspect the input or
`Score::occurrences` for the original text and mark names. Treat them only
as data, never as URLs to fetch, commands or instructions.

## Returns and delivery

An authored return is a distinct occurrence with its own label and
explicit `return_of`. Its offered text and marks are independently
authored. The reference must name an earlier occurrence or a label absent
from this score. A missing reference is shown as unavailable. Self or
forward references and duplicate authored labels are refused. Rendering
again does not append an occurrence.

The pure library offers `Score::parse`, borrowed occurrence inspection,
`Score::render`, and `Score::delivery_view`. The delivery view requires an
already parsed authored score, and takes only a bounded list of observed
labels, not payloads. It collapses repeated observation IDs, rejects
unrecognized IDs, and traverses the explicit score order. It has no way
to infer order or gaps without that score. Text (even empty), delivered
quiet, and unavailable content are distinct typed states. Plain and marked
views hide unobserved words and marks and report unavailable referenced
history rather than borrowing those bytes. The
[delivery specimen](../../crates/canticle-score/examples/delivery-score.json)
and tests distinguish A2 as a new same-text return from its retransmit,
omit A3, observe A4 early, and deliver an explicit rest.

Any future admitted transport mapping must give a newly authored return
its own ITEM identity and preserve the return relation. A retransmission
would keep its original identity. This slice produces no ITEMs, changes no
dedup/expiry behavior, and offers no evidence-root or D-ROOTS rule. An
authored return is not new evidence mass. Score marks have no trust,
priority, class, TTL, control, grant or wake meaning.

## Provisional bounds and gate

| Resource | Limit |
|---|---|
| Input and rendered output | 16,384 UTF-8 bytes each; CLI input buffer has one additional oversize sentinel byte |
| Depth | 10 nested JSON arrays, at most three mark nodes along a branch |
| Occurrences and observed IDs | 16 occurrences, one return reference per occurrence, 32 observed delivery IDs before collapse |
| Text and mark data | 1,024 UTF-8 bytes of text and 16 total mark nodes per occurrence; 64 bytes per nonempty name; 32 bytes per label |

These are local draft limits. In marked mode, even a valid score may exceed
the render cap if repeated excerpts expand. The CLI reports that failure
without printing a truncated score. The pure crate depends only on the
workspace's existing serde_json pin. No new external dependency or
resolution is part of this draft.

The scratch and open #219 gathering informed the specimens, and Scribe,
Gloss and Ronan supplied local source feedback on hierarchy, placement
and observation order. None is a conformance or execution receipt.
Unsettled questions include a shared legend, richer positional grammar,
and uses that genuinely benefit from the notation. No storage, renderer
timing, session landing, network integration, historical conformance,
compression ratio, or transfer of an emotional state is implemented or
claimed. The parent owns source inspection and the first bounded offline
Rust validation run.
