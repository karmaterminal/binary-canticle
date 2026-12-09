# WO237 — production Rust foundation, source-first phase

Canonical issue: https://github.com/karmaterminal/binary-canticle/issues/237. Parent #236. Coordinator/reviewer: Silas; implementation writer: this one persistent Codex lane. User commissioned real Rust software and authorized repository reshaping/archive planning; #236 comment7538035344 records the expanded scope. Do not require the unrelated full-RFC audit to finish before a precisely pinned codec slice, but do not invent unstated behavior.

## Ref / ownership table

- repository karmaterminal/binary-canticle
- product/base/source/contract: 0fe4f1ca95f116c3a924d34b399597354d4028c7
- lane branch silas/20261208-production-rust-core
- worktree /home/figs/.openclaw-data/workspace/silas-canticle-rust-core-20261208
- CI/workflow candidate N/A in source-only phase; no dispatch
- presentation N/A until candidate reviewed; parent alone publishes
- companion frond-ear reference956c515cb17fe712d8348ae04791d593a50245fd (no edits)
- own durable log .github/copilot-log/20261208-production-rust-core.md; retain checkpoints and next executable gate

Read AGENTS/CLAUDE/.github/copilot-instructions and applicable nested instructions. AGENTS's product-is-only-a-spike and RFC1-only hierarchy are stale against the three RFCs and this commissioned product transition; don't use that prose to discard current semantics or invent a release. Preserve actual safety/CI/wire rules. Read RFC1§5/9/22, RFC2§0.6/0.7 and relevant claims; current Python cbor.py/ids.py/wire.py and tests; original candidate-vector JSON. Don't edit/regenerate committed vectors. Read existing core/code first.

## Important current phase boundary

**SOURCE-ONLY during the shared proof quiet window.** You may read source, docs, package metadata, and author code/tests/docs. Do not run cargo build/check/test/fmt/clippy/metadata/update, rustup, dependency installs/resolution/fetch, Python product imports/test/vector generators, workload/native execution, sockets/listeners, runtime/DB/log/credential reads, services/config, load or CI. No subprocess daemon startup. No keys/manifests/trust/host writes. Write explicit TESTS NOT RUN / held for quiet-window release in the receipt. Do not silently finish as verified. Pause with durable source candidate and await parent steering to the test phase. Harmless source grep/read/gitstatus/diff and your agent generation are allowed.

## First code-bearing deliverable

Not another prototype folder: root Cargo workspace and standalone library/client foundation, then small executable offline verification. Build for ordinary install/package conventions, MIT root license, explicit rust-version/toolchain selection justified from current source metadata rather than invented availability. Dependency versions/MSRV need verification, lock/resolution and build deferred until release of quiet window. Set publish=false initially to prevent accidental registry release; document changing it only at package-name/ownership/license/release acceptance. No registry writes.

1. crates/canticle-protocol: independent Rust implementation of the actual strict bounded deterministic CBOR subset, key/stream identifiers, frame-v2 header/domain/signature and ITEM/BEACON/PLUCK shape admission as scoped by pinned contract. Use vetted cryptography/hash crates, safe Rust and explicit byte/allocation/depth/entry/time limits. Preserve rejection reasons/order needed by oracle; document every known difference and unimplemented clause instead of relaxing it. Unknown keys remain covered by the signature; unknown critical required fields refuse. All source-byte comparisons belong to exact signed bytes, no decode/re-encode signature surrogate.
2. Offline native CLI, e.g. canticle frame verify --public-key HEX --input PATH|- with bounded input. Return metadata by default, body only explicitly chosen; report signature_verified separately from trust/freshness/admission (not assessed). A caller-supplied public key is NOT a trusted station, and successful crypto is NOT allowed model delivery. No network, station, MCP or fake success stubs in this first source slice. Do not claim the full #237 receive service is implemented.
3. Focused unit/golden-vector tests authored against unchanged Python candidate vectors, no dependency on Python at Rust runtime. Include truncation, oversize, unknown kinds/version, malformed/noncanonical/duplicate CBOR, invalid UTF8/unsupported map keys/types/depth, signature tamper/noncanonical S, wrong domain/key, field/range/expiry/unknown critical cases. Test valid and malicious sibling paths; don't pretend every compatibility edge is solved if not covered. Verify actual preconditions and API contracts rather than just copying test names.
4. docs/development/rust-foundation.md: exact implemented/unimplemented surface, future test commands, dependencies/MSRV and source authority pins. docs/design/archive-map.md: proposed explicit old-to-new/retain-as-oracle/archive dispositions and reference/restore rules. **No physical archive/move/delete of existing source, docs, RFCs, research or evidence yet**, because active PRs/tests refer to these paths. Preserve lineage; no pretending that an archive makes unmet contracts disappear.
5. Keep root docs/agent guidance coherent with current partial product status, but avoid wholesale rewrite of README/AGENTS/Copilot/CLAUDE before the source candidate's actual surface is known. If touching these, keep three agentguidancefiles consistent and preserve existing workflow rules. No hidden generated residue.

## Scope and forbidden actions

Write only this isolated worktree: root Cargo.toml/.gitignore additions, crates/, selected docs/development/rust-foundation.md and docs/design/archive-map.md, focused source tests/fixtures copied byte-for-byte with sourceSHA+digest manifest, own .github/copilot-log/, and this workorder. Root license reuse; no C ringserver vendoring (Apache dependencies not assumed MIT). Do not edit existing RFCs, prototype source, candidate vectors, installed skills, runtime configuration, other writers' branches, live DBs, plugin deployment, trust/key/issuer policy. No GH writes, pushes, PRs, merge, service actions, external publication, further subagents or delegation. No unrelated cleanup/renames.

Rootworkspace may initially hold protocol+offlineCLI only; don't make seven empty crates and call that a product. Note precise remaining vertical slices (bounded service, real MCP/client, operations) on #237/238/239; parent handles issue updates.

## Future validation gate, not permission to run now

After parent explicitly releases source-only hold: resolve/pin deps and toolchain; cargo fmt --check, cargo test --workspace --all-targets, clippy -Dwarnings, differential vectors/reason traces, negative/patch-revert controls and binary help/offline smoke. No real keys/hosts/network. Parent independently verifies exact candidate. Run frond shared gitnexus:gitnexus-pr-review against exact base/head/index before a PR candidate. If exact fork/index unavailable, disclose; this workorder explicitly allows source-boundary review + Rust module dependency map/manual nontrivial-symbol callsite/flow inspection as an interim review fallback for the **source-only draft**; final PR needs the shared review route or a separately accepted exact substitute. No unsafe/performance claim from a green unit suite.

## Completion / pause receipt

Mandatory initial action after MODEL_OK smoke and parent submission: log worktree/base/issue/model/phase, write SOURCE_ONLY_INIT_OK in your own log. At source-ready checkpoint, record exact changed paths, scope, not-implemented/deviations, tests authored versus not run, risks and next gate; produce a local commit only after coherent diff inspection, no network. If untested do not label done/green; report SOURCE_READY_TESTS_HELD and wait in the persistent TUI for the parent. Preserve one lane, no replacement branch. Parent will verify, steer fixes, authorize later tests and publish canonical receipts.
