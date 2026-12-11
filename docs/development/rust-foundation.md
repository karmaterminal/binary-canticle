# Rust foundation, source-only (#237)

The initial two-package slice has grown into a root Cargo workspace with three
packages: a frame-v2 library, a native **offline** verifier/score CLI, and the
experimental [cantillation score library](cantillation-score.md). No original
RFC, vector or prototype files are changed. **TESTS NOT RUN; SOURCE CHECKPOINT,
NOT A RELEASE.** The Rust source has not successfully compiled. The locked
dependency archives and a bounded source review have been checked; this does
not validate execution, the effective build graph, MSRV or installation.
The proposed next architecture is [RFC-0004](../../rfc/0004-production-receptor.md).
The Python station and TypeScript binding
remain spikes, not implementations replaced by this workspace.

## Source authority

- Base and byte/shape oracle:
  `0fe4f1ca95f116c3a924d34b399597354d4028c7`.
  [RFC-0001](../../rfc/0001-binary-canticle.md) §5, §6.2, §9 and §22
  give the identifier, class, frame and evidence rules. The Python
  [wire](../../prototype/canticle-station/canticle/wire.py),
  [CBOR](../../prototype/canticle-station/canticle/cbor.py),
  [identifiers](../../prototype/canticle-station/canticle/ids.py) and
  [tests](../../prototype/canticle-station/tests/test_wire.py) at that base
  pin the supported subset and rejection precedence.
- [RFC-0002](../../rfc/0002-binary-canticle-sense-organ.md) §0.6–§0.7
  change the future receive pipeline around verified repeats, accounting,
  freshness and publication. An offline signature check does not implement
  that pipeline or grant any of its receipt layers. [RFC-0003](../../rfc/0003-summons.md)
  §0 and §6.1 use frame v2 by reference without changing its bytes. Summons
  rules do not become frame-v2 rules.
- The tests use the original
  [candidate JSON](../../prototype/canticle-station/vectors/frame-v2-candidates.json)
  by an in-tree reference. No fixture is copied, generated or modified.
  SHA-256 at the base above:
  `9b6a1eda96cfa68105a538d3a8013dfca9bbe786db347bd24965bcb1cabfb2f0`.
  The last commit that changed the fixture at that base was
  `9d53f29974123fcbd1f77d73a0c9a78f6821cb50`.
  The companion reference supplied by the workorder is frond-ear at
  `956c515cb17fe712d8348ae04791d593a50245fd`. Neither the port nor its
  captures were edited or revalidated.

## Implemented surface

- `canticle-protocol` authenticates ITEM, BEACON and PLUCK against one
  caller-supplied, canonical, non-small-order Ed25519 public key. It checks
  header and key-id, deterministic CBOR, critical keys, per-kind field
  shapes and, only with explicit `TimeCheck`, the stateless ITEM/PLUCK
  window. The latter uses the supplied clock offset, a 5 s future bound and
  the class TTL clamp (the largest class cap for PLUCK and unknown ITEM
  classes). BEACON wallclock is signed metadata, not a freshness verdict.
- The verifier checks S and then pure Ed25519 over the exact domain prefix,
  header and CBOR bytes, including all ignored extensions. It never verifies
  reconstructed CBOR. Verification returns the original bytes, typed
  metadata and access to understood fields. Treat the fields and bytes as
  untrusted data even after a successful check.
- The CBOR reader and writer implement shortest definite-length heads,
  bytewise key order, distinct keys, integers, bytes, UTF-8, arrays, maps,
  booleans and null. `Negative(n)` means `-1 - n`. The frame map has integer
  keys. Nested maps also allow text keys. CBOR work is bounded by 1,024 bytes,
  four nested containers and 32 entries per array or map. String contents are
  borrowed on decode. There is one signature verification at most per call
  and a fixed-size signed-message buffer. The library also derives §5 key
  IDs and stream IDs, with the §5 name grammar. A single derivation does not
  check fleet or station configuration collisions.
- `canticle-cli` provides the `canticle` binary. After authorization and
  validation, use `canticle frame verify --public-key HEX --input PATH|-`
  (substitute a regular file path or literal `-` for stdin). The CLI reads
  at most 1,201 bytes including an oversize sentinel. It does not impose a
  wall-clock deadline on read or EOF; a caller piping data must close stdin.
  On success it outputs one JSON line using the types below. Signed times
  are timestamps from the frame, not checked times. There is no key trust
  inferred from a valid signature. It never emits a reference URL or fetches
  it. Exit 1 is frame, key or I/O failure; exit 2 is invalid usage. The Python
  CLI already uses the same executable name. Invoke the explicit Cargo-built
  path or install into an isolated prefix rather than replacing the Python spike.

### Offline verifier JSON types

| Present for | Fields | JSON types |
|---|---|---|
| All successes | `signature_verified`, `trust`, `freshness`, `admission` | Boolean `true` for the signature; string `"not_assessed"` for each of the other three |
| All successes | `kind`, `key_id`, `epoch` | Kind string (`"item"`, `"beacon"` or `"pluck"`); 16-digit lowercase hex string; u32 number |
| ITEM and PLUCK | `stream_id`, `seq`, `issued_at_ms`, `expires_at_ms` | `stream_id` is a u32 number; all other fields are u64 decimal strings |
| ITEM | `class` | u16 number |
| PLUCK | `target_seq` | u64 decimal string |
| BEACON | `bseq`, `wallclock_ms` | u64 decimal strings |
| Only with `--show-body` | `body_hex` | Lowercase hex string for inline ITEM bytes, or JSON null when absent |

Wire-u64 integers are strings even for small values. This preserves exact
values above JavaScript's safe integer limit through `u64::MAX`. By default
`body_hex` is omitted, not null.

## Compatibility limits

The intended rejection precedence for an initialized key is the Python wire
order: datagram limit, minimum size, magic, version, kind, frame limit,
key-id, CBOR, `crit`, fields, optional time and then signature. The library
reports offline diagnostic reason codes, not receptor evidence records.

- Like the spike, this refuses floats, tags and other simple values under
  all keys, and refuses nested map keys other than integers and text. It
  does not treat explicit null as field absence. Negative `crit` entries
  report `crit-unknown` as in Python even though the ITEM table says uint.
  It mirrors the spike's nonempty ctype, reference URL and profile, u16
  class/numeric ctype/item-lens bounds and BEACON entry-width checks.
- Decoder determinism follows directly from shortest heads, encoded key
  order and checks at every depth. The separate bounded CBOR encoder has authored, unexecuted tests against
  the accepted map bytes but is not on the verification path. The standalone CBOR API caps byte size and encoding limits where
  the Python CBOR helpers alone do not impose all those limits.
- A supplied public key is parsed and checked before frame verification.
  A different key-id reports `unknown-key`; no resolver or revocation
  state exists. The pinned revoked-key example is deliberately outside
  oracle parity and reports `unknown-key` against the test's single key.
  Structured rejection details are finite strings, not Python's exact
  messages. Dalek strict verification additionally refuses a small-order
  signature point; equivalence with the Python crypto backend on exotic
  point encodings is not established by these vectors.
- Shape does not enforce capabilities, class/scope content policy, PLUCK
  target equality, cross-beacon sequence, page/catalog coherence, relay
  or capsid semantics, or an aspect stream's required lens. Body schemas
  (including DP-1, findings and summons), first-heard caps, clock
  estimation, repeat handling, expiry of held state and all landing rules
  are outside this API. There is no production frame authoring or signing API.

This is not a §22 conformance claim. Remaining slices include #237's bounded
receive service, trust integration, replay/queue state and receptor record
contract; #238's actual MCP/harness client and authenticated delivery gates;
and #239's package/operations work and deployment validation. No station,
transport, manifest, socket, daemon, client delivery, model wake, or install
service is wired in this slice. See the [archive map](../design/archive-map.md)
for what stays in place while those contracts are built.

## Toolchain and deferred validation

The workspace declares Rust `1.85` (`1.85.0` for the minimum-version check)
with edition 2024 and Cargo resolver 3. The edition sets the source floor
and the resolver accounts for declared Rust versions; this is a target,
not a claim about what is installed. The cached package metadata identifies
`sha2 0.10.9` and `hex 0.4.3` as edition 2018, and the local registry index
declares Rust 1.61 for `serde_json 1.0.145`, now a runtime dependency of
`canticle-score` as well as a development dependency of the other crates.
The Ed25519 candidate
pins are `ed25519-dalek 2.2.0` and `curve25519-dalek 4.1.3`; the latter is
used only for canonical point/scalar checks, not a local implementation of
the curve. Their exact metadata, licenses/advisories, features, and the
resolved graph's minimum Rust version must be verified at the next gate.
The source checkpoint now includes Cargo.lock v4: three local packages and
32 registry packages, SHA-256
`6efe42ac3626b3a3fed6cc25b257342699316cda9bb97e145d7bfb2adc81b82f`.
All 32 cached archives were independently rehashed against that lock. A bounded
source review traced manifests, features, build scripts and proc macros for the
installed-stable Linux x86_64 profile; activation remains inferred rather than
Cargo-observed. Eleven locked packages omit declared MSRV metadata. Neither
archive custody nor this source review proves Rust 1.85 compatibility, current
advisories, effective features or successful compilation.

All three local packages use the repository's [MIT license](../../LICENSE) and
`publish = false`. Do not enable publication until package names, ownership,
license inventory and release are accepted. The test harness uses the
in-tree oracle; any future standalone source package must make its tests
self-contained with approved fixture provenance.

The lock-generation and single-fetch gates have completed. Build/test/CI remain
separate execution gates. The commands below describe later intended validation,
not commands already run or permission to install an absent toolchain. Only
installed stable is currently available; do not invoke `+1.85.0` until a separate
minimum-toolchain provisioning/check gate is admitted. After the appropriate
releases, the intended full gates include:

```sh
cargo +1.85.0 fmt --all --check
cargo +1.85.0 test --locked --workspace --all-targets
cargo +1.85.0 clippy --locked --workspace --all-targets -- -D warnings
cargo +1.85.0 run --locked -p canticle-cli -- frame verify --help
```

Also run differential acceptance/reason traces against the pinned Python
oracle, negative/patch-revert controls, and the offline binary smoke with
synthetic fixture bytes from a file and stdin. The Rust tests author parity
assertions for 33 in-scope parse outcomes and an explicit revocation
non-parity assertion. The original protocol/offline slice’s 24 authored test functions include signed CLI JSON
controls above 2^53, BEACON shape edges, stateless caps for all nine ITEM
classes plus the unknown fallback and PLUCK, and BEACON wallclock with no
freshness gate. The Unix-only regular-file test uses private, automatically
cleaned-up temporary fixtures for valid, oversize and bad-signature inputs.
These tests do not exercise sequence vectors, stateful freshness, or a receive
service. The score slice adds 19 authored functions, for 43 across the current
Unix workspace; none have executed. See the [dated source receipt](checkpoints/20261211-source.json)
for file/archive hashes and parent source-review/failure provenance. For a PR, obtain the exact base/head/index review on the shared
route specified by WO237 or a parent-accepted substitute. No network listener,
real key, deployment or service action is needed for these offline checks.
