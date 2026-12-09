# Archive map proposal (#237)

This is a disposition map, not a move. All existing paths, source,
specifications, research and evidence remain in place in the source-only
candidate. The comparison base is
`0fe4f1ca95f116c3a924d34b399597354d4028c7`. A Rust equivalent below refers
only to the slice named, not to the whole old directory.

| Current path | New owner or disposition | Condition |
|---|---|---|
| `prototype/canticle-station/canticle/{cbor,ids,wire}.py` | Rust receiving primitives in `crates/canticle-protocol/`; retain the Python oracle in place | Differential byte and reason evidence, including negative controls. Python signing, key resolution and station collision handling are not replaced. |
| `prototype/canticle-station/vectors/` and `tests/test_wire.py` | Retain as the pinned comparison oracle | Include the unchanged fixture by reference. Keep generation and source attribution at the original path; do not hand-edit or repoint the companion copy. |
| `prototype/canticle-station/canticle/` remainder, tests and docs | Keep active; no Rust daemon replacement | #237 service, listener policy, station and operations need separately reviewed migrations. Only the offline verification operation maps to `crates/canticle-cli/`. |
| `prototype/openclaw-canticle/` | Keep the receptor-record client and interop baseline | #238 needs a real harness binding, schema/receipt parity and the approved rollout gate. |
| `prototype/canticle-station/proofs/`, `prototype/ringserver-proofs/` | Retain evidence and run cards at their cited paths | Annotate what a receipt actually shows. A new run is new evidence, not a rewrite of the old run. |
| `prototype/protocol-dynamics/`, `prototype/load-testing/` | Retain measurement harnesses and stamped results | Keep test and measurement entrypoints distinct. No new performance claims without separately authorized measurements. |
| `prototype/ringserver-udp-cue/` | Donor; candidate for lineage archive after its references migrate | Do not vendor its external C dependencies or mistake its legacy cue for frame v2. |
| `rfc/`, `docs/design/sense-organ.md`, `reports/`, `references/` | Retain normative drafts, explanatory design, assessments and source references in place | Keep RFC links and revision history intact; preserve third-party terms. The parent owns the three-RFC audit. |
| `proto/`, `spike/`, `scratch/` | Lineage; candidates for a future archive index keyed by RFC-0001 Appendix A | Audit active links and PRs first. No historic file is needed to justify new wire behavior. |
| `plugins/binary-canticle/`, `.claude-plugin/`, `.github/workflows/` | Keep current plugin and CI entrypoints | Change only under a separate approved update with compatibility and CI gates preserved. |

## Reference and restore rules

Before any later move, inventory references in RFCs, CI, tests, fixtures and
companion repositories, plus active branches and PRs. Maintain an old-to-new
path index with the last intact commit and per-fixture digests. Keep stable
pointers for cited paths and verify representative links and test entrypoints
before accepting any deprecation. Do not move an oracle before its
replacement evidence has been reviewed.

To restore evidence, read the exact old path at its recorded commit (for
example `git show <source-commit>:<old-path>`) and verify its recorded
digest before copying it back. Restore source and attribution together.
Do not regenerate an attested capture or force-push history to recover a
path. If a proposed move breaks a consumer or loses provenance, keep or
restore the original path until that consumer explicitly migrates.
