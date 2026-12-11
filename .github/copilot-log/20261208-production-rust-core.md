# #237 Rust foundation — source-only receipt

## SOURCE_ONLY_INIT_OK

- Issue: #237 (parent #236).
- Base / source contract: `0fe4f1ca95f116c3a924d34b399597354d4028c7`.
- Worktree: `/home/figs/.openclaw-data/workspace/silas-canticle-rust-core-20261208` on `silas/20261208-production-rust-core`.
- Persistent lane: `silas-bc237-codex`; parent-reported model `gpt-6.2-sol xhigh`. `MODEL_OK` passed; the earlier `gpt-5.5` smoke was unsupported.
- Phase: SOURCE-ONLY. TESTS NOT RUN — held for parent quiet-window release.

## SOURCE_READY_TESTS_HELD

The worktree holds the source candidate for the frame-v2 verifier, not a
tested build, release, or full #237 implementation.

### Changed paths

- Workspace: `Cargo.toml`, `.gitignore`.
- Protocol: `crates/canticle-protocol/Cargo.toml`,
  `crates/canticle-protocol/src/lib.rs`, `crates/canticle-protocol/src/cbor.rs`,
  `crates/canticle-protocol/src/frame.rs`, `crates/canticle-protocol/src/ids.rs`,
  `crates/canticle-protocol/tests/cbor.rs`, `crates/canticle-protocol/tests/wire.rs`.
- Offline CLI: `crates/canticle-cli/Cargo.toml`,
  `crates/canticle-cli/src/main.rs`, `crates/canticle-cli/tests/offline.rs`.
- Docs: `docs/development/rust-foundation.md`, `docs/design/archive-map.md`.
- Checkpoint: `.github/copilot-log/20261208-production-rust-core.md`.
  The pre-existing untracked `.specify/workorders/WO237-source-first.md` was
  read and left unchanged.

### Source-boundary review

- `canticle-cli` depends on `canticle-protocol` and hex. Only the CLI calls
  file/stdin and output I/O. It reads at most 1,201 bytes, passes no clock to
  the verifier, and renders metadata. `--show-body` alone renders inline
  bytes as hex. There is no fleet trust, freshness or admission verdict.
- `frame` uses `ids` for the key-id and `cbor` for strict bounded decode.
  `verify_frame` checks header, key-id, CBOR, critical keys, fields and optional
  stateless time before checking S and calling Dalek on the domain plus the
  original unsigned bytes. The CBOR encoder is not on that call path;
  `ids` is a pure derivation module. No transport, service, keys, or runtime
  configuration was touched. No RFC, prototype, archive or fixture moved.
- Static whitespace inspection of the candidate was clean. The original
  vectors compared byte for byte with the base and hash to
  `9b6a1eda96cfa68105a538d3a8013dfca9bbe786db347bd24965bcb1cabfb2f0`.
  Manual module/call-site review is the interim source-only review, not the
  final shared exact-base/head/index review.
- No local commit was made. This linked worktree's index/refs are in the
  sibling repository's read-only Git metadata, outside the writable
  worktree. The checkpoint is the worktree plus this receipt.

### Tests and next gate

**TESTS NOT RUN.** Authored 17 Rust test functions, including 33 eligible
parse candidates plus an explicit revoked-key non-parity case, CBOR and
wire boundaries, signature-domain and signed-extension checks, TTL/offset
edges, and CLI output/usage checks. Both executables and the dependency
graph remain unverified. No Cargo/rustup, formatting, build, tests,
dependency resolution/fetch, Python product imports or runtime load ran.

Manifest/revocation, stateful freshness and replay, receive service,
receptor records, station/signer, MCP and operations are deferred. The
single-key diagnostic, strict crypto edge compatibility and other
differences are recorded in the foundation notes. Remaining risks include
the unverified dependency/toolchain floor, crypto backend parity, and
untested format, build and behavior. Nothing here is a §22 conformance claim.

Await explicit parent test authorization. Then resolve and review the pinned
dependencies on the proposed toolchain, lock the graph, and run formatting,
workspace tests, Clippy, differential reason traces, negative controls and
offline CLI smoke. Parent owns the final shared review, all-RFC audit,
service steering and publication.

## SOURCE_READY_TESTS_HELD_REV1

Same #237 lane, base and worktree. The parent reviewed the initial source
snapshot (`INITIAL-MANIFEST.json` SHA-256
`8ca4e7af3ee71587c5a19c60216c87cb21c6b6a343a9b75c3f6a15a03df1d16b`).
That was a source review, not compilation, cryptographic backend parity,
conformance or release approval.

- Offline JSON now renders `seq`, `target_seq`, `bseq`, `issued_at_ms`,
  `expires_at_ms` and `wallclock_ms` as exact decimal strings. `epoch`,
  `stream_id` and `class` stay numbers. No body by default; trust,
  freshness and admission are still `not_assessed` even with a valid signature.
- Added seven test functions (24 authored total, one Unix-only). Signed CLI
  cases cover all metadata kinds, values above 2^53 and `u64::MAX`. Signed
  BEACON cases cover 9/10-element entries, length/type/width refusals, the
  head/trail edges and optional page, digest, capsid and relay fields.
  Stateless time cases check all nine class caps plus unknown, the PLUCK
  maximum cap, and BEACON wallclock without a freshness gate. Regular-file
  cases generate private temporary fixtures at test time and guard cleanup
  for valid, oversize and bad-signature inputs.
- No change to protocol library behavior, vectors, workorder, archive map
  or service scope. Static whitespace inspection was clean. The vector
  bytes matched the base again. The workorder digest stayed
  `075f6baf19717244d2107d71facb5647792fec8c56b1ada92e402f5becc43c4c`.

Rev1 file digests (SHA-256, relative to the same initial snapshot; the
receipt itself is not part of this delta list):

```text
02008c18d8e7922f3851e42cdbaf37fe0ae4d3779dec58914dde56fa0462a336  crates/canticle-cli/Cargo.toml
c45580ee16b4a7d2747aee4fe033e708eec391f8f4c51a00e324ba71f24de4ad  crates/canticle-cli/src/main.rs
6e181098bda5c8534b0b21a5c88cd2e3787f060742bde0cdf4841e1daf6e9ec3  crates/canticle-cli/tests/offline.rs
a822d244ccef85e4e94ff18fc4f02359a670f46c3c74c03710b2421b54ab2b1d  crates/canticle-protocol/tests/wire.rs
39bd1866457997f00c55a6f7be25161ce35a0b8f6cdd51ec42461138f7542e19  docs/development/rust-foundation.md
```

**TESTS NOT RUN.** No Cargo, formatter, imports, dependency resolution,
fixture execution, workload, CI, service action or commit. No stateful
freshness, first-heard, replay, manifest or receive service claim. The
initial validation gate above still applies, now including the new tests.
Paused for explicit parent quiet-window release and test authorization.

## CANTILLATION_SOURCE_IN_PROGRESS

Same #237 lane on parent checkpoint `249570f87b68ccb90883eb37bd73937c61519750`.
Peer feedback from Scribe and Ronan is pending, not received. #219 is
open lineage, not merged behavior. No wire or authority change is planned.

Initial local plan (superseded at the checkpoint below): `canticle-score/0`,
an array-only JSON document of ordered
occurrences. Each has a local label, Unicode text (or explicit chosen quiet),
ordered author-named event/UTF-8 byte span marks, and at most one earlier
occurrence label. Absent reference material stays visibly unavailable. The
pure `canticle-score` API parses, exposes immutable occurrences and renders
plain or marked text. No object keys are allowed, avoiding duplicate-key
ambiguity. Display escapes terminal controls without rewriting stored text.
Provisional caps: 16 KiB input and output, six array levels, 16 occurrences,
16 marks per occurrence, 1 KiB text per occurrence, 64 bytes per mark name,
32 bytes per label and one reference per occurrence. The CLI adds only
`score render --mode plain|marked --input PATH|-`. All execution remains held.

## CANTILLATION_SOURCE_READY_TESTS_HELD

Same persistent #237 lane, on parent source checkpoint
`249570f87b68ccb90883eb37bd73937c61519750`; original frame contract and vector
baseline `0fe4f1ca95f116c3a924d34b399597354d4028c7`. Scribe, Gloss and Ronan
feedback was received and incorporated before source freeze (memos 02/03/04).
These are local source corrections, not endorsement, tests, or release.
The #219 study remains open lineage, not normative behavior here.

- Scribe: bounded governed span trees with ordered children, optional rank
  and structural roles, a conjunctive next-sibling link, and an equal-text,
  equal-mark-multiset hierarchy minimal pair. Authored returns have distinct
  labels and `return_of`; rendering is read-only. Future distinct ITEM
  identity is documentation only, not a wire, evidence-root or expiry change.
- Gloss: separate placement, anchor and optional stress offsets over
  unnormalized UTF-8. Inclusive boundary rules, no inference of stress from
  prepositive/postpositive placement, and no deduplication of doubled marks.
  The display is coordinate notation, not grapheme/font/audio performance.
- Ronan: a pure bounded authored-order delivery projection by observed
  labels only. The A2 return is distinct from A1 and appears once despite
  a repeated observation. Missing A3 stays unknown, early A4 stays in
  authored order, and a delivered explicit rest is distinct from both.
  No payload matching, invented history, transport or numeric-label inference.
- The pure `canticle-score` crate uses the existing serde_json pin. The
  experimental array-only JSON refuses all objects, limits input/output
  to 16 KiB each, array depth to 10, mark-tree depth to 3, marks and
  occurrences to 16 each (marks per occurrence), and observations to 32.
  Text, labels and mark names have separate byte limits. Only the existing
  CLI opens an explicitly supplied input. Plain and marked modes escape
  display controls; the frame verifier keeps its 1,201-byte read sentinel
  and prior metadata output. No new external dependency or lockfile.

### Exact changed paths from the parent checkpoint

- `Cargo.toml`
- `crates/canticle-cli/Cargo.toml`
- `crates/canticle-cli/src/main.rs`
- `crates/canticle-cli/src/score_cli.rs`
- `crates/canticle-cli/tests/offline.rs`
- `crates/canticle-cli/tests/score.rs`
- `crates/canticle-score/Cargo.toml`
- `crates/canticle-score/src/lib.rs`
- `crates/canticle-score/tests/score.rs`
- `crates/canticle-score/examples/delivery-score.json`
- `crates/canticle-score/examples/leave-room.json`
- `crates/canticle-score/examples/leave-room.plain.txt`
- `crates/canticle-score/examples/leave-room.marked.txt`
- `docs/development/cantillation-score.md`
- `.github/copilot-log/20261208-production-rust-core.md`

**TESTS NOT RUN.** Authored 16 score-library and three score-CLI tests;
strengthened the existing frame-CLI output assertion. Only static source
inspection and whitespace checks were done. Original vectors matched the
contract base byte for byte. No workorder, protocol library, RFC, archive
or prototype edits, and no Cargo, formatter, resolution/fetch, imports,
runtime/fixtures, network/CI, service or Git commit/push.

Ronan's memo 05 releases the restricted load reservation for **one parent
runner after this pause and independent source inspection**. The writer
does not run Cargo. Parent refreshes load/process checks, then owns
offline/nice+10/single-build-job/serial-test validation. If an offline
cached crate is missing, stop and name it. Toolchain, dependency resolution,
format/build/tests and exact source acceptance remain unverified. Questions
about a shared legend, usefulness, richer placement semantics, and any
future admitted transport shape stay open. Parent owns publication.
