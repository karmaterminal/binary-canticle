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
