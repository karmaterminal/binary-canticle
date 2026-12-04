# Upstream digest: openclaw/openclaw `7e596ee0..88dca109`

> Source: openclaw/openclaw `7e596ee06d73f1f11fa12886d4c11f9507e66c86..88dca10913d01df29f87f77db45ddf7bef10077d` (1,724 commits, 2026-11-30 to 2026-12-03), read 2026-12-04 for karmaterminal/binary-canticle#226. Upstream stays authoritative; re-measure before reuse.

What upstream changed between the continuation composite's upstream base and the absorb target, and why, for the karmaterminal fork's next absorb. The absorb scout (`codeagent/absorb-scout-88dca109` at `d66eb7c7`, its `SCOUT.md`) maps conflicts and proposes resolutions. This digest maps meaning and proposes none.

**Conventions.** Every line cites the upstream PR and its commit on upstream `main` as `#PR sha`. A commit pushed without a PR number cites its sha alone. "Why" is upstream's own commit message, condensed. **UNVERIFIED** marks anything inferred or not checked against a tree. `S1`…`S11` and `T1`…`T23` are the scout's conflict and trap rows. 🌫 is Silas, the P57 coordinator.

## Where to look

| You need | Section |
| --- | --- |
| The short version | [At a glance](#at-a-glance) |
| What one subsystem did over the three days | [§1 Themes](#1-themes-by-subsystem) |
| What can break fork code at build or run time: modules, exports, config, schema, protocol, ratchets, Node, dependencies | [§2 Contracts](#2-breaking-and-contract-changes) |
| Upstream commits in the fork's hot paths, with what and why | [§3 Hotspots](#3-hotspots-for-the-fork) |
| Upstream changes that might clear a red the composite shows | [§4 Known reds](#4-upstream-fixes-to-known-fork-reds) |
| Where upstream #209262 sits, for 🌫's P57 Q5 fix (karmaterminal/openclaw#1596) | [§5 #209262](#5-upstream-209262-and-p57-q5) |
| How the numbers were made; the composite's move after the scout | [§6 Method](#6-method-and-receipts) |

## At a glance

- **No schema bump.** `OPENCLAW_AGENT_SCHEMA_VERSION` stays 45 and `OPENCLAW_STATE_SCHEMA_VERSION` stays 42 at both ends (`src/state/openclaw-schema-versions.ts`, `package.json` `schemaVersions`). A new CI gate fails any PR that raises a reader floor (#209950 `2dd098fdb0`).
- **Line-count ratchets are gone** (#210294 `1d823ecb64`): the line-cap, max-lines and test-lines ratchets, their baselines, 426 `config/test-lines-allocations/*` files and the `max-lines` overrides in `.oxlintrc.json`. A new `check:lint-disables` forbids all-rule lint disables.
- **A run cancellation must now name its cause** (#209944 `7182d5b264`, 203 files): an abort without a cause no longer compiles. This is the widest semantic change for the fork (scout S1, T3).
- **Stop and session authority were reworked**: who may stop unowned work (#208792 `ddf89d0942`), one chat-membership rule for Stop and withdrawal (#209497 `2a9fc67da2`), an exact Stop that reaches runs without a chat source (#211205 `73ed4d9266`), and work stopped or re-authorized when access changes (#209423 `0114889dc9`, #211255 `a9366d6c27`, #211256 `a503a06803`, #211257 `a78b27ec84`).
- **Agent tools lost model-supplied `gatewayUrl` and `gatewayToken`** (#211406 `fa0f0f4725`).
- **Channel input provenance**: #209262 `95fba4f96a` adds a private direct-input marker (used by Telegram and Claude CLI plugins) and makes the Gateway `agent` method need admin scope to carry `inputProvenance`. 🌫's Q5 candidate applies at `88dca109` and not at the composite (§5).
- **Versions**: 2026.11.12 to 2026.11.13 (#209725 `94c51f8191`) to 2026.12.1 (#210593 `a9eedf83fc`); bundled plugin floors follow to `>=2026.12.1`. Node engine and pnpm are unchanged, no dependency changed major, and one runtime dependency is new: `agentprofiles` 0.2.0 (#210863 `c9256e5866`).
- **Hot paths**: `src/auto-reply/continuation/**` has no upstream copy (fork-only) and `src/agents/spawn-pipeline.ts` is untouched upstream in the window. 122 commits touch the other five hot paths (§3).
- **One clean-merging fork file breaks on a removed export**: fork-only `test/discord-room-ambient-owner-echo.integration.test.ts` imports `buildInboundUserContextPrefix`, which #198092 `8a85547fbe` removed. SCOUT.md does not list it (§2, §6).
- **The composite moved after the scout pinned it** (`abd870c5` to `16d33a13`, 12-04 04:54Z). Two of its new edits overlap #209944 `7182d5b264`; see §6 before reusing the scout's conflict list.

## 1. Themes by subsystem

Selection: every non-test feature, performance, improvement and refactor commit, and the fixes that touch what the fork carries (sessions, subagents, Stop, provenance, memory, workers, Discord, update). Platform fixes the fleet does not run share one line. The full classified list of 1,724 commits can be rebuilt with §6's commands.

### Gateway

- #209944 `7182d5b264` Every run cancellation names its cause and logs it once. About 25 silent sources (announce deadline, subagent kill, reset, delete and archive, worker placement, compaction, Talk, the embedded runtime) now pass one. Stored `stopReason` values do not change. Scout S1, T3.
- #208792 `ddf89d0942` Only an admin, the session creator or the run's starter may stop unowned work. Before, a run with no recorded owner device or connection could be stopped by any writer of the session.
- #209497 `2a9fc67da2` Stop (`chat.abort`, `sessions.abort`), queued-input withdrawal and the compaction and rewind settlement wait select work by chat membership in one place, not by per-site copies of the run's source.
- #211205 `73ed4d9266` An exact Stop (`chat.abort` with a run id) reaches restart-resumed, cron and goal runs that have no chat source, and reports what it stopped.
- #209423 `0114889dc9` A preparing or streaming send stops when its sender loses write access.
- #211255 `a9366d6c27` Queued work recovers under its original requester's authority after a restart (`admitOperatorSessionTarget`, `operatorAuthority`; scout S2, T4).
- #211256 `a503a06803` Permission changes apply to the requesting session.
- #211257 `a78b27ec84` A removed member's work stops across paired workers; adds capability `node-worker-requester-process-stop-v1` (scout T5).
- #209468 `b9b2839239` Read requester authority is checked once, at admission.
- #209429 `bdacbf076b` Started runs are retained on their fence instead of by a second authority check (scout T21).
- #210195 `074c90554b` Read-all guests can work in sessions they are invited to: view and suggest roles accept invitation ceilings.
- #210400 `8e489a5e21` Approval reviewers are attributed, and verified node invoke call ids are bound.
- #206131 `c70574e97e` Authorized approval reviewers are notified.
- #210419 `36cd4ef7f3` Worker-local model calls and HTTP attempts are reported to Gateway observers.
- #209171 `1070a357d8` Read paths find a run's chat through its controller owner.
- #211330 `2effc43df3` Heartbeat broadcasts require `operator.read`.
- #207798 `8701fc9281`, #207817 `6ab64239ed`, #208525 `b5c5cdb525`, #208573 `45de3e4e68`, #208625 `54a8d519f1`, #209039 `b643d28bad` Notifications: a transport-neutral content layer, inbox notifications to linked chat-app DMs, OpenClaw ID owner alerts, brief summaries at Detailed, links that open on the OpenClaw ID address when remote access is on, and agent replies notified only in sessions involving you, never into the conversation they came from.
- #204674 `ecef59f3db`, #204683 `b38f948113`, #211333 `93f0d7106d` Talk: its own speech-to-text provider (new config key `talk.transcription.provider`), Talk thinking level and Fast mode applied to STT and TTS replies (capability `talk-chat-settings`), and Gemini 4 for live conversation and speech translation.
- #210037 `6a71ead871` Channel health recovery waits through plugin startup.
- #210163 `e80db701a3` Scheduled reads use the selected agent's Discord bot.
- #211079 `c6deab4b1c` The first chat history read stays available while agents re-register after a restart.
- #211227 `03b09971b5` Adopted cloud workers stay alive after a Gateway restart.
- #211509 `8b106b1b9b` Removes the shadowed Gateway update handler (`src/gateway/server-methods/update.ts` and its outcome observer; 3,319 lines deleted).
- #211413 `b686e9c820`, #211125 `797e841ecb`, #211260 `19a43f1589` Shutdown notices name update restarts (capability `shutdown-update-run-id`, frame field `updateRunId`); update outcomes and completion notices survive, and late notices from older runs stop.
- #209285 `5f8418bbc1`, #210554 `d8560c61df`, #210660 `b2b12cd740`, #210751 `81c222584c`, #211118 `caa9c84f1b`, #211139 `9c9279be87`, #210201 `9fa6fd9ef3`, #209333 `2df5c33c20` Performance: reused ancestor row fingerprints and chat history delta projections, less main-thread manifest comparison, no fleet-wide metadata scans on store registration, no scan of older sessions for recent activity, deferred usage scans on lean hosts, trimmed cron and exec-approval SQLite replies, lighter tracing of incoming frames (#209333 `2df5c33c20` is scout S10).

### Agents and subagents

- #209262 `95fba4f96a` Claude CLI plugins recognize direct requests from their owner: a private direct-channel input marker, CLI mixed-input attribution, and an admin-scope gate on the Gateway `agent` method's `inputProvenance` (§5; scout S9).
- #211406 `fa0f0f4725` Removes model-supplied `gatewayUrl` and `gatewayToken` from every agent tool (`nodes`, `cron`, `gateway`, `message`, `computer`, `mobile_ui`, `canvas`, `file_fetch`, `dir_list`, `dir_fetch`). Why: a call carrying either field left the in-process dispatcher, so in a hosted run a `gatewayUrl` pointing at the Gateway's own loopback port ran over a new connection with the shared Gateway credential instead of the path that applies the caller's role scopes. Old prompts that still pass them run, with the fields ignored. #211276 `561532df41` then resolves tool `gatewayUrl` for a configured remote like the default connection.
- #210863 `c9256e5866`, #211164 `39f5823436`, #211177 `7ae3ae95fb`, #211188 `88dca10913`, #211121 `bb9814133a` Model profiles: Tool Search defaults resolve from profiles (adds the `agentprofiles` dependency), one profile carries through prompt and tool preparation, GPT-5 prompt and generation defaults move into profiles, and other harnesses inherit the base profile (scout T7).
- #210409 `e9d7b2bcf7` Tool execution attempts and automatic exec reviews are observable (scout S5).
- #206821 `f71e961cd5` The Codex parent thread survives a chat resume after a Gateway restart (scout T16).
- #209909 `c327a5c434`, #210843 `2a3ee5b1f2` Claude CLI forks carry the spawning prompt and accepted steering (scout T16).
- #209000 `a295f17a20`, #209379 `0eec8f7865`, #209281 `eb6807a421`, #209790 `f45252aea9`, #209772 `0ecadacc22` Stopped turns stay in forked Claude chats after a silent reply, compaction, a message-tool reply, and in compacted forks.
- #209083 `24b3c49201` Later parent turns stay out of forked Claude chats.
- #176964 `7d0c76d7b5` New turns preempt background context-engine maintenance.
- #209731 `fd0eca6050`, #210644 `18babd6ae3`, #210841 `3e9a820ed8`, #210969 `f75319d182`, #209625 `95da6c4d23` Compaction and small windows: long chats resume after compaction in small windows, first-turn facts survive when a checkpoint cannot fit recent messages, small-window chats go on when output headroom is tight, no false overflow in screenshot-heavy chats, no re-compaction when resuming from a text checkpoint.
- #211105 `a4e529481f` A turn recovers once when a provider rejects earlier history.
- #210102 `57fe010dd2` Child results are released when queued turns finish with a pending tool.
- #210267 `09784b75db` CLI agent turns return after a subagent yield.
- #209137 `ee9bc5d37a` Direct tool turns end at their final answer, with no hidden "Continue unfinished work" turn after it.
- #208288 `9499fdd81b`, #209449 `55b8a1b745`, #210653 `81c4ff9f26`, #211136 `6b452323c4`, #209193 `f93e80589d` MCP: server refusals kept on protocol 2026-07-28, session stdio servers start on first use, one-reply sign-in as a button, configured MCP tools work in spawned runs, sign-in guidance kept for fenced refreshes.
- #208922 `a3a38ffd6a`, #209290 `bac6e3a922`, #209871 `218f3c0f73`, #210238 `3b91a9d283`, #210411 `c6bcc7a6f8`, #210671 `209d85db59`, #210223 `58dc1faccf` Managed worktrees: restore from bare primaries, keep GC failure details, no hours-long hang at the worktree cap, creates keep moving at the cap, reclamation blocks are reported, cleanup defers when the repository root is missing, slimmer registry receipts.
- #210504 `71330d4fbe`, #210836 `1302b36f96`, #208854 `31014aaa7a` Exec: a model timeout below the default returns a handle instead of killing; script cron background exec returns while the command keeps running; `pgrep` and `ps` stop matching the command itself.
- #210269 `5c745f1a49`, #210968 `1d62ecb861`, #211198 `233aa67784`, #211230 `a15be631f8`, #211231 `731c973d1c`, #209261 `f55caa1faa` Performance: managed history images resized once, less tool-preparation memory, reused token estimates during mid-turn compaction, reused system prompt instructions and skill read roots, Anthropic SSE reader deferred.
- Subagents: #206529 `fda3a5674c` no missed or duplicate parent turns after worker replies; #208197 `9eb6202cc4` the parent turn survives a paused worker's resume; #209660 `8dfaf6f55b` a Stop says what it actually stopped; #209796 `c52fb7d3d8` and #209824 `26edc989b1` a Stop that retires a wake records an already-committed result as delivered, under the completion kernel's requester-batch rule (scout T15); #209887 `b653ab694d` the sweeper keeps going when one requester transcript is archived (scout S4, T9); #209842 `afe8426b50` subagent results carry network provenance into the parent (scout S3, T8); #210762 `11a524887d` the agent CLI exits when a yielded session is stopped.

### Memory core

- #209073 `fcba24911f` Startup skips size scans for sessions with no index row; they queue for the deferred indexing pass.
- #209389 `816a267d57` Plugin reloads stop timing out during background memory maintenance: detached maintenance embeddings are cancelled on retirement, and adopted SQLite rebuilds finish before close.
- #208840 `0a4051225f` Restored session messages backfill once: live and archived copies match by transcript identity, and interrupted imports recover from the rollback journal.
- #209328 `763bc60e59` Recalled untrusted notes keep their recorded source and stay out of trusted memory (scout T13).
- #211342 `f7b15e7845` Embedding loaders share one deadline control.
- #211054 `57e219e501` Memory dreaming failures name the failing step.
- #209327 `ffbb6995ae` Memory search stays visible after a long query finds nothing.
- #211274 `95fe76f36f` Recalled memories show their recorded attribution (knowledge plugin, not memory-core).

### Auto-reply and continuation

Upstream has no `src/auto-reply/continuation/` (§3). These commits change the reply pipeline the fork's continuation runs in.

- #198092 `8a85547fbe` Recent history is separated explicitly from the current request. Removes the export `buildInboundUserContextPrefix` (§2).
- #198085 `f259ce540b`, #198091 `fc440d729a` Channel history reconciliation follows completed-run identity and bounded candidate coverage.
- #209105 `ebe3cf1b46` Slack queued DM answers deliver once without reopening the conversation; adds `originatingDeliveryTo` and `prepareQueuedOriginDelivery` across `get-reply-run-execute.ts` and the queue (scout S8, T11).
- #208791 `aceab11c69` WhatsApp quotes the first queued swipe-reply answer; the same commit touches `agent-runner-result-accounting.ts` (scout S6).
- #209592 `deeea1863d` The answer is delivered before an unfinished-plan follow-up turn.
- #209929 `b364ffc183` A steered person sees the missing-answer or failure notice when an automatic turn ends silent.
- #193024 `674ae3e14b` Goals keep pursuing after native child-result handoffs (scout T12).
- #209357 `87215ed1db` An automation turn in a chat counts as that chat's run.
- #209590 `4cd7ec6566` No channel typing for an automatic turn that says nothing.
- #210130 `c85c4b0c26` The chat reply is delivered after repeated Gateway restarts.
- #211037 `decf962f80` A typed `/acp cancel` stops the running ACP turn.
- #211417 `f6f331a48e` A channel sender's linked operator state is decided once (scout T17).
- #207812 `50656e4d8d` Members link their own chat accounts with a code from their profile.

### Sessions, state and SQLite

- #208920 `d0befc6ffe` The Gateway keeps its state database lock during startup classification. Opening and closing a second descriptor of the live file released all of the process's POSIX `fcntl` locks on it.
- #202277 `fe225d72e4` Shared state workers keep serving until active leases release.
- #209891 `b2e2ebdfdd` Plugin maintenance stays available during Gateway shutdown.
- #209097 `ede38a6cd8` Gateway errors name the state lock and its holder.
- #209648 `36f46331b7` Doctor waits when the Gateway's own startup holds the maintenance lock.
- #209939 `777c1bd415` The first Gateway start after an upgrade applies deterministic config and automation migrations. The converged build is stored as `state.upgrade.convergedBuild` in the existing `config_machine_state` table, with no schema change.
- #210299 `22b62949e3`, #210589 `29d3e4765b` Startup repair needs legacy evidence before preserving a model, and unrelated config saves no longer choose a chat model.
- #203444 `11fcd2cfdb` One message over the 8 MiB page limit no longer makes a session unreadable.
- #208713 `0f7a7a7bb0` Queued turns no longer replay rejected thinking.
- #208799 `f7a38092d5` Child task results reach chats in cold storage.
- #209293 `1c18859013`, #209378 `24c68d5834` Delete archives verified cold history before reclaiming rows, reset removes owned cold files, and delete retries recover pending transcript exports.
- #210007 `c31951ede8`, #210078 `2c71e58e91` Cold-storage discovery skips agent databases that do not exist yet.
- #209869 `c30587a9c6`, #209667 `58da67ce96`, #209614 `09d98ca4ff`, #211339 `c9034ea58c` Long sessions: turns start faster after compaction, SQLite context reads cost less, transcript searches skip the indexing backlog and return sooner.
- #210164 `94f01e6ecc`, #210178 `a6c4d18ea7`, #210771 `9e26d139ae`, #210986 `4fce785b49` The session actor stops sending saved message bodies back to the Gateway and copies fewer append payloads.
- #210480 `6adcc28c4b`, #210822 `d92d48b623`, #210972 `e78ef9fbf1`, #211035 `61d4eff0c4` Resets: explicitly chosen runtimes survive a reset, automatic resets work after a placed background result, a goal can be the first message of a new session, and a chat paused on provider review can be reset.
- #210187 `86e3c91fab`, #210518 `c2adeab284` Skill Workshop reviews survive later reply changes; unfinished GitHub publications stay active during maintenance.
- #211440 `a356ee8002` The message tool definition stays stable when a session alternates sources; it had been rewriting the whole Anthropic prompt cache (scout T6).
- #210713 `00ddf417dc`, #210581 `b2d41a0101` The first Gateway status query survives a rollback; Doctor shows how to upgrade an older agent database.
- #210008 `61ad09191d`, #209609 `463dcc4337`, #208889 `c045a928db` PostgreSQL: shorter Gateway restarts during legacy checks without longer cron deadlines; Doctor and update repair finish.
- #210544 `a2650406c0`, #210065 `fa2de02de9`, #210620 `e6af01b78a`, #210856 `f63fb5a6d0`, #211273 `6d6b1a8fef` Performance: immutable transcript snapshots, compiled report queries, cheaper archive cleanup and selection, and Discord thread resets and plugin session lookups scoped to matching keys.

### Plugins and SDK

- #195469 `66264e8784` New SDK subpath `openclaw/plugin-sdk/status-page`.
- #208885 `f756160951` Plugins bring their own sidebar icon.
- #209436 `2dd031641f` Public SDK declarations shrink while worker error types are preserved.
- #210943 `d75578a91b` Legacy SDK shims stay pending migration proof.
- #211449 `a03c1b954f` Plugins reload when a provider selection moves the plugin set.
- #207777 `bb019d6984` Channel plugins map a user id to a direct-message target.
- #210600 `41baedb2f2` Account-qualified command owners: `commands.ownerAllowFrom` accepts `account:<channelId>:<accountId>:<senderId>` (SDK `channel-config-helpers.ts`; scout T17).
- #211376 `2fbcca69e3` Plugins from an interrupted install no longer load without capability approval.
- #209488 `d2668c49ea`, #209511 `7ec23d96fa`, #210012 `171c282b1a`, #210247 `af639db19e`, #210341 `76ea83c94b`, #206886 `a7fe327406`, #209898 `7c0fd783b3`, `bf8bec5636` Install and reload: every entry of a discovered package reloads, package owners resolve by root, cached provider policies resolve per instance, host links repair and stay quiet, local archives classify as origin-path, plugin ids survive renamed compiled entries, reinstalled plugins are enabled again.
- #210731 `b59537afdd` Plugin index writers stay out of model catalog startup.
- #211262 `18fb015a36` The published Google Meet plugin keeps loading after a host upgrade.

### CLI, update and Doctor

- #209939 `777c1bd415` (above) moves deterministic Doctor config and cron migrations into the first start after an upgrade.
- #211217 `34e41b9ba4`, #211459 `6d08076b28` Doctor recovers model capabilities before other config repairs, and finishes config repair after a plugin refresh.
- #210735 `3a1fe9f5c4`, #209450 `c33577adf6`, #210162 `66b93fcdb2`, #211294 `4b5d0be5b4` systemd: updates stop when systemd pins the old Gateway, unidentified cross-account wrappers are refused, another account's unit is diagnostic-only, and a stopped Linux Gateway stays stopped on reinstall.
- #209356 `5035fb1ad0` Dev update builds keep local commits.
- #208822 `4f15f4ed85`, #209092 `6f9fb0dc72`, #209316 `512de0201e`, #209719 `cc2248f9b3` Update preparation uses the serving release, isolates Git release build dependencies, verifies the restored release workspace, and removes published releases when preparation fails.
- #210857 `66d4c85530`, #210893 `569802869b`, #210931 `488f45439f`, #210775 `9c75960a81`, #211138 `dfc7cbd8c9` Update messages and timeouts: how to finish a pending release switch, the overall timeout honored in release checks, monitoring timeouts explained, previews after a global npm install, npm kept inside a Homebrew checkout.
- #209753 `63305d14c8` Credential saves stop writing the auth order.
- #210992 `7abe45cb1c`, #211223 `149d82eb1c`, #211430 `ee75aecdc4` Reset can skip newer databases; Doctor migrates a database separate from another account's Gateway; startup shows state upgrade timing.
- #209691 `b9464e6284` `openclaw skills` lints an agent's installed skill references.
- #208966 `d083478c45`, #209893 `e5f4725694` The Google AI Ultra plan pilot state moved to the google provider, then its Doctor migration was removed.
- Windows and macOS service fixes the fleet does not run: #208540 `6c5c1107ee`, #208440 `1363a8c22c`, #209288 `8f3686e3fa`, #210055 `fd1793305f`, #210149 `6591302b82`, #210283 `f5768d296d`, #211158 `bf6f1dcb31`, #208597 `e37f62296a`, #209072 `c0319c74d9`, #209319 `57e5e9c87b`, #209533 `41bde47a13`, #209645 `cf90414538`, #209646 `689b959d4e`, #211011 `697a6622c8`, `2931d096f7`, `bb3c19bf1b`.

### UI and apps

- #211104 `2dc51bb77d` The OpenClaw ID Access page moved from the `openclaw-id-access` plugin into core Control UI, and the plugin is deleted (scout T23).
- #204505 `b21c28dc47` Separate dictation and Talk buttons in the chat composer.
- #207784 `bb6351e45e`, #186052 `d347a98cfb` Chat accounts link to people when DM access is approved; activity cards show a Guest badge.
- #209658 `8955a36d0f`, #211001 `0081f93b35`, #211012 `fc9b50e878`, #209861 `e1b9e29450` Templates from the New agent dialog, skills with broken links offered a fix in chat, a failed automation opened from its group's failure dot, provider icons beside subagent models.
- #207318 `b3cb9dc9a9` Worktrees show the owning session name (new method `worktrees.sessionOwners`).
- #210166 `23c10c1397` Saved MCP sign-ins show in Settings (new method `mcp.authStatus`).
- #208947 `420078fac4`, #208965 `c4eac40849`, #209270 `b38a2a6516` Google AI Ultra plan sign-in, finishing it from another computer, and a warning a day before it ends.
- #210542 `63883f59f7` Control UI locales refreshed (90 files).
- #209979 `d062ee44ec`, #211096 `3e634ace56` Android: batched refresh of older chat messages added `restoreRange` to `chat.history` behind capability `chat-history-range-restore-v1`; #211096 `3e634ace56` removed both again inside the window, so neither is in `88dca109`.
- iOS shared chats: #210412 `897971099a`, #210421 `8595eb0f59`, #210422 `a68c8830af`, #210426 `12e77204c0`, #210432 `1ed1e5b7c3`, #210438 `79f8b54963`, #210440 `1260d9db13`, #210552 `b0f5aa3f0a`, #210557 `9c41e5673e`, #210569 `c4a589cd3b`, #210571 `5ffa077a46`, #210579 `7a989c709e`, #210580 `6f8a105828`, #210635 `31646c457b`, #210637 `f0d57d2637`. Other iOS: #207462 `3cc4367696`, #208944 `85c1339062`, #163765 `864c7aa621`, #210594 `2e80440be9`, #210606 `9d020c3ecd`, #210607 `7d229a40f5`, #210649 `2d17c8f696`, #210687 `5bb94a1698`, #210697 `efa2bfb4be`, #211032 `7f2bb7f964`. #210774 `ab2a82e80f` stops sending other chats' live updates to the iPhone (capability `session-scoped-stream-deltas`).
- macOS: #201296 `3d0e232d5a`, #210053 `8e127bfbb0`, #204362 `ad2aa39368`.

### CI and tooling

- #210294 `1d823ecb64` Removes repository line-count limits "and lets the fork transport enforce file size": deletes `check:line-cap-ratchet`, `check:max-lines-ratchet`, `check:test-lines-ratchet` and their scripts, `config/max-lines-baseline.txt`, 426 test-line allocation files and the `max-lines` overrides in `.oxlintrc.json`. It adds `check:lint-disables` (an all-rule `oxlint-disable` or `eslint-disable` is refused; naming the rules passes) and runs `check:env-var-count` with the ratchets in `ci.yml` (scout T1). The commit has no description; what "the fork transport" refers to is UNVERIFIED.
- #209739 `bc8357351e`, #210261 `7aa7a71254`, #210278 `5d642c441e` A `src/update` growth budget (`config/update-lines-baseline.txt`, recorded at 4,659 lines) existed for about a day; #210294 `1d823ecb64` deleted it.
- #209950 `2dd098fdb0`, #210784 `575cba62e1` New CI job `schema-reader-floor` (`pnpm check:schema-reader-floor <base>`) fails PRs that raise a store's reader floor (`min_reader`) or change tables older builds cannot read; release evidence waits for it (scout T2).
- #209124 `d43a762ecd` Hourly `main` fails when the Control UI exceeds its budgets.
- #209015 `00e45b0355` Trims low-value Gateway startup and session tests (§4).
- #210835 `661f7edfb9` Permission-sensitive tests and bootstrap checks run under a restrictive umask (§4).
- #210849 `0ec7a8ed6b` Active Vitest runs stay alive during compilation.
- #210424 `c319382274`, #209912 `2a8947eca1`, #210000 `4eecc6dee0`, #210100 `e0b7e58ea7` PR gate and upgrade checks: the PR gate uses workflow run order, requested upgrade checks no longer silently disappear, and workflow upgrades and reviewed selections stay stable when `main` advances.
- #211074 `ab8e3b8139` Schema and benchmark checks stop false-alarming on comment edits.
- #209042 `2e4acbefd6`, #209738 `cd16e2f37f`, #209241 `4e486fd917`, #211161 `3fa8f28564` Knip and dead-export cleanups (scout T19). Knip runs as `pnpm dlx --package knip@6.40.0`, a pin already present at `7e596ee0`, so the pin is not a change in this window.
- #209725 `94c51f8191`, #210593 `a9eedf83fc`, #209763 `07862f886e`, #210662 `78a3005261` Release closeouts for 2026.11.13 and 2026.12.1, with appcasts. #210593 `a9eedf83fc` also forward-ports shipped release fixes: cron child completion handed off during finalization (`subagent-announce-direct-delivery.ts`), a relay required for protected Codex context continuation, recovery of interrupted managed update finalizers, cron notices only to the captured session, and stopped replies fenced to the captured store.

### Channels and providers the fork runs

- Discord: #209126 `270252f128` forwarded messages stay with their notes in a burst, #209839 `b3fa57f66f` bot replies stay on the standalone mention, #209237 `dba031d8de` requests stay separate from mentions aimed at others (together scout S7 and T10); #208923 `82c6df86fd` lone messages unquoted in batched reply mode; #209181 `98d4a2de86` only the first chunk of a batched answer is quoted; #209245 `2027a809c1` voice replies honor the spoken text; #211451 `06d71378e1` voice transcripts are labelled without calling the sender untrusted.
- Slack: #209105 `ebe3cf1b46` (above); #211321 `eb99c06a7f` a stopped turn shows Stopped, not Completed; #211411 `8f1c989c99` the native progress card shows the model's commentary as rows.
- Telegram: #209262 `95fba4f96a` marks a single direct text as direct input; #209743 `634f2ceeac` OpenClaw notifications in Telegram; #209875 `d55ddb60fd` counts batched messages a channel drops for a Stop.
- Codex: #208783 `1084d22f8e` scheduled automations read a complete checkpoint in revision-pinned pages; the same commit renames `recordCodexThreadForkSettings` to `recordThreadSettings`, which now also records the thread's tool-result byte limit (`client-fork-settings.ts`, `thread-lifecycle-io.ts`; scout S11); #211269 `4380890e30` one allow-once runs one Codex MCP call when identical calls run in parallel.
- Other providers, outside the fork's hot paths: Google #208947 `420078fac4`, #211333 `93f0d7106d`; MiniMax #210123 `ee25306612`, #210127 `fd91ec8b51`, #210117 `0806e61ef4`; ClawRouter #209879 `6ccd46982c`, #191971 `066ceba68e`, #209977 `d40495f7ea`; vLLM #208821 `5a21961196`, `ad0a1fe984`; ACPX #210487 `916b49dea0` (adds the `acp-antigravity` agent).

## 2. Breaking and contract changes

| Area | Change | Citation | What it means for fork code (facts, no resolutions) |
| --- | --- | --- | --- |
| Agent schema | `OPENCLAW_AGENT_SCHEMA_VERSION` 45 at both ends; per-step constants up to `AGENT_ARCHIVE_UNDO_SCHEMA_VERSION = 45` unchanged | `src/state/openclaw-schema-versions.ts` lines 7 and 23 at `7e596ee0` and `88dca109` | No upstream step to renumber against. Scout T2 notes the fork's own agent step 46 has no `minReader`. |
| State schema | `OPENCLAW_STATE_SCHEMA_VERSION` 42 at both ends; `package.json` `schemaVersions` `{ "state": 42, "agent": 45 }` unchanged | same file, line 63; `package.json` | None. |
| Reader floor gate | New `check:schema-reader-floor <base>` and CI job `schema-reader-floor`: red for a rejected per-agent SQLite step, every shared-state bump, a PostgreSQL step without a lower `minReader` or with a raised one, an allowlist bypass, and any edit to the classifier or floor-publisher files. One runtime rule (`isValidSchemaMinReader`, `src/infra/database-engine/schema-floor.ts`) now decides floor validity | #209950 `2dd098fdb0`, #210784 `575cba62e1` | Runs only when schema files change (scout T2). |
| Startup migrations | The first start of a new build runs Doctor's deterministic config and cron migrations; records `state.upgrade.convergedBuild` in `config_machine_state`. "No schema, column, version, reader-floor, launcher-format, or update protocol change" (commit message) | #209939 `777c1bd415`; follow-ups #210299 `22b62949e3`, #210589 `29d3e4765b` | Startup now writes config on an upgraded build. |
| Run cancellation | The cause is a required argument (`ChatAbortDiagnosticReason`, moved to `agents/run-termination.ts`); `createAgentRunDirectAbortError(cause)` replaces the optional `userInitiated` flag; "an abort without a cause no longer compiles"; `resolveChatAbortDiagnosticReason` no longer falls back to `"aborted"`. Stored `reason` and `stopReason` values unchanged | #209944 `7182d5b264` | Fork call sites that create or pass aborts need a cause to compile (scout S1, T3 lists 22 fork-touched files). |
| Agent tool schemas | `gatewayUrl` and `gatewayToken` removed from every agent tool; `GatewayCallOptions` is `{ timeoutMs }`; `shouldUseInProcessGatewayTool` removed | #211406 `fa0f0f4725` | Fork tools or tests that pass or read these fields compile against a smaller type. Unknown keys are ignored at run time. |
| Gateway `agent` provenance | A Gateway `agent` call that carries `inputProvenance` needs admin scope (`call-scopes.ts`); preflight refuses "system provenance fields require admin scope" unless the caller is a backend synthetic or local backend client with host-generated provenance (`internal_system`, `inter_session`) | #209262 `95fba4f96a` | §5. |
| Gateway methods | Added: `templates.add.status` (operator.admin), `mcp.authStatus` (operator.read), `worktrees.sessionOwners` (operator.write). None removed | `892fa9ed68`, #210166 `23c10c1397`, #207318 `b3cb9dc9a9` | New rows append to `src/gateway/methods/core-descriptors.appended.ts`. |
| Capabilities | Client: `question-form-message`, `session-scoped-stream-deltas`, `session-search-match-lines`, `shutdown-update-run-id`. Server: `node-worker-requester-process-stop-v1`, `talk-chat-settings`. `chat-history-range-restore-v1` was added and removed inside the window | #208154 `a54e58b0ef`, #210774 `ab2a82e80f`, #208832 `babdd477cb`, #211413 `b686e9c820`, #211257 `a78b27ec84`, #204683 `b38f948113`; #209979 `d062ee44ec`, #211096 `3e634ace56` | `packages/gateway-protocol/src/client-info.ts`, `server-capabilities.ts`. |
| Protocol fields | `sessions.delete` `expectedSessionId` accepts `null`; `sessions.patch` `expectedLifecycleRevision` accepts `null` (legacy rows); search hits gain `matchLines`; sharing replies gain `workStop`; users gain `isGuest`; channel identity gains a `code` action and `unreachable` senders; frames gain `updateRunId`; `chat.send` params gain `useTalkSettings`; `workerHost` gains `requesterProcessStop`; the plugins schema's `mcpAuth` now reuses the `mcp.authStatus` result shape | #209378 `24c68d5834`, #211256 `a503a06803`, #208832 `babdd477cb`, #211257 `a78b27ec84`, #186052 `d347a98cfb`, #207812 `50656e4d8d`, #209743 `634f2ceeac`, #211413 `b686e9c820`, #204683 `b38f948113`, #211257 `a78b27ec84`, #210166 `23c10c1397` | All optional or widened. Every field line removed from `packages/gateway-protocol/src` comes back in a widened or shared form; no field is dropped. |
| Config keys | Documented keys (labels and help) 1,080 to 1,081: added `talk.transcription.provider`; none removed | #204674 `ecef59f3db` | Key count from `src/config` label and help files (§6). |
| Config meaning | `commands.ownerAllowFrom` accepts `account:<channelId>:<accountId>:<senderId>`; invitation ceilings (`maxInvitedAccess`, invited tools) also apply to view and suggest roles; the models "hosted" flag now also hides generation speed; ACPX accepts `acp-antigravity` | #210600 `41baedb2f2`, #210195 `074c90554b`, #209827 `a7709e4423`, #210487 `916b49dea0` | Help text and schema widened, nothing renamed. |
| Modules deleted | `extensions/openclaw-id-access/**` (plugin, config schema, `gateway.openclawId.enabled` activation), `src/flows/doctor-openclaw-id-access.ts`, `src/gateway/openclaw-id/access-plugin.ts` | #211104 `2dc51bb77d` | Browser files moved to `ui/src/pages/access/` (scout T23). |
| Modules deleted | `src/gateway/server-methods/update.ts`, `update-outcome-observation.ts`, `update.test-harness.ts` | #211509 `8b106b1b9b` | |
| Modules deleted | `src/commands/models/auth-profile-promotion.ts` | #209753 `63305d14c8` | |
| Modules deleted | `src/skills/runtime/resource-candidates.ts` | #211231 `731c973d1c` | |
| Modules deleted | `ui/src/components/mcp-app-resource*.ts(x)` (4 files) | #210284 `8b289b7092` | |
| Modules deleted | `extensions/xai/src/web-search-response.types.ts` | #191971 `066ceba68e` | |
| Modules deleted | `scripts/lib/oxlint-changed-scope.mts`, `scripts/check-{line-cap,max-lines,test-lines}-ratchet.*`, `config/max-lines-baseline.txt` | #210294 `1d823ecb64` | Fork-only `config/test-lines-allocations/*.txt` files still name `check-test-lines-ratchet` in the merged tree (scout T1). |
| Modules moved | `ui/src/components/sidebar-attention-openclaw-id.ts` to `sidebar-attention-health.ts`; `ui/src/pages/plugins/middle-truncated.tsx` to `ui/src/components/solid/`; `docs/providers/liquid-inference.md` to `architect-inference.md` | #209270 `b38a2a6516`, #192243 `6ca38b50c4`, #205280 `d180f5981a` | |
| Exports removed | 150 exported names present at `7e596ee0` are absent at `88dca109` (name-level, non-test `src`, `extensions`, `packages`). Three still appear in the reproduced merge tree: `buildInboundUserContextPrefix` in fork-only `test/discord-room-ambient-owner-echo.integration.test.ts` lines 12 and 84 (the file merges cleanly); `recordCodexThreadForkSettings` (renamed `recordThreadSettings`) only inside the S11 conflict hunk of `extensions/codex/src/app-server/thread-lifecycle-io.ts`; `Member` only as a word in a comment | #198092 `8a85547fbe` removes `buildInboundUserContextPrefix`; #208783 `1084d22f8e` renames the Codex recorder | The Discord ambient-owner test imports a symbol upstream no longer exports. SCOUT.md does not list it. |
| Ratchets removed | Line-cap, max-lines and test-lines ratchets; the one-day `src/update` budget | #210294 `1d823ecb64`, #209739 `bc8357351e` | |
| Ratchets added | `check:lint-disables` (all-rule disables forbidden); `schema-reader-floor`; Control UI budgets fail hourly `main`; `check:env-var-count` runs with the PR ratchets | #210294 `1d823ecb64`, #209950 `2dd098fdb0`, #209124 `d43a762ecd` | A grep for all-rule disables finds none in `88dca109` or in the reproduced merge tree (UNVERIFIED: grep, not the check's parser; §6). |
| Plugin SDK | Subpaths 372 to 373: added `./plugin-sdk/status-page`, none removed. Surface budgets in `scripts/plugin-sdk-surface-report.mts` 3,952 to 3,957 and 2,275 to 2,278 | #195469 `66264e8784`; budget file touched by #210600 `41baedb2f2`, #211273 `6d6b1a8fef`, #211188 `88dca10913` | Which of the three moved which number is UNVERIFIED. |
| Versions | Root `package.json` 2026.11.12 to 2026.11.13 to 2026.12.1; bundled plugins' `pluginApi` (116 manifests) and peer `openclaw` (41) floors to `>=2026.12.1` | #209725 `94c51f8191`, #210593 `a9eedf83fc` | |
| Node and pnpm | `engines.node` `>=24.16.0 <25 \|\| >=26.1.0` and `packageManager` `pnpm@12.15.0` unchanged | `package.json` diff `7e596ee0..88dca109` | None. |
| Dependencies | No major version change. Added runtime dependency `agentprofiles` 0.2.0; `extensions/google` adds `zod` 4.6.7; the deleted `openclaw-id-access` package drops its `solid-js` and `esbuild` pins | #210863 `c9256e5866`, #211333 `93f0d7106d`, #211104 `2dc51bb77d` | 🌫's Q5 notes call out a reused dependency tree without `agentprofiles` running zero tests (karmaterminal/openclaw#1596). |

## 3. Hotspots for the fork

Counts are commits that touch each path in the window; one commit can touch several. "Why" condenses upstream's commit message; "(subject only)" means the commit has no description. Two sweeps touch every hot path with comments only and change no code there: #210294 `1d823ecb64` (removes `oxlint-disable max-lines` comments) and #210940 `2ff32dbd6c` (drops historical incident citations from comments). Release closeouts #209725 `94c51f8191` and #210593 `a9eedf83fc` bump `extensions/memory-core/package.json`.

### `src/auto-reply/continuation/**`: none

Upstream has no such directory at `7e596ee0` or `88dca109`; the composite carries 146 files there. Upstream changes around it are in §1 under Auto-reply.

### `src/agents/spawn-pipeline.ts`: none

The file exists upstream and no commit in the window touches it.

### `src/agents/subagents/**`: 25 commits, 15 with production files

- #206529 `fda3a5674c` `subagent-announce-obligation-lifecycle.ts`: skip waking the parent after a worker result was acknowledged; keep worker delivery when the parent detaches. Why: missed and duplicate parent turns after worker replies.
- #208197 `9eb6202cc4` `subagent-registry-run-recovery.ts`: keep the parent turn when a paused worker resumes (subject only).
- #209137 `ee9bc5d37a` `subagent-completion-instructions.ts`: direct tool turns end at their final answer. Why: a hidden "Continue unfinished work from the current results" turn could replace the answer on channels that send at run end, and it added time.
- #209796 `c52fb7d3d8` `subagent-announce.requester-settle-wake.ts`, `subagent-completion-mutation.kernel.ts`, `subagent-delivery-state.ts`, `subagent-registry-lifecycle-wake.ts`: a requester-wide Stop that retires a child's owed result records it as delivered when the result already reached the requester transcript. Why: two settle-wake races left a delivered result marked `pending`, or noisy state (scout T15).
- #209824 `26edc989b1` same kernel and wake files: settles a Stop-retired result through the kernel's requester-batch rule. Why: #209796 `c52fb7d3d8`'s `status !== "delivered"` guard was wider than that rule for yielded cohorts.
- #209887 `b653ab694d` `subagent-registry-sweeper.ts`: one failing run no longer stops the pass. Why: the once-a-minute sweeper settles interrupted runs, wakes requesters, reconciles kills and removes archived children; one throw stopped all of it on long-running Gateways (scout S4, T9).
- #209944 `7182d5b264` `subagent-announce-completion-delivery.ts`, `subagent-announce-delivery-retry.ts`, `subagent-control-kill-runtime.ts`, `subagent-registry-lifecycle-announce-cleanup.ts`, `subagent-registry-sweep-kill.ts`: subagent kill, the announce deadline and cleanup name their causes (`subagent-kill`, `announce-expired`). Why: cancellations recorded no reason (scout S1, T3).
- #209909 `c327a5c434` `subagent-spawn-context.ts`: a Claude CLI fork at a saved checkpoint carries the requesting user entry into its first request; the optional session field stays private to the host.
- #210843 `2a3ee5b1f2` `subagent-spawn-context.ts`: accepted steering carries into the forked Claude CLI session through its binding and replayable opener.
- #209842 `afe8426b50` six announce files (`subagent-announce.ts`, `-delivery.ts`, `-output.ts`, `-result.ts`, `.requester-settle-message.ts`, `.requester-settle-wake.ts`): a live subagent result carries its network provenance into the parent so memory writes classify like a direct fetch, across wake, steer and Code Mode collection. Closes upstream #209748 (scout S3, T8).
- #210762 `11a524887d` `cancel-descendants.ts`: the agent CLI exits when the yielded session it awaits is stopped. Closes upstream #210740.
- #211255 `a9366d6c27` `subagent-registry-run-launch.ts`, `subagent-registry-run-recovery.ts`: recovery keeps the original requester authority (scout S2, T4).
- #210593 `a9eedf83fc` `subagent-announce-direct-delivery.ts`: release closeout forward-port, "hand off child completion during finalization" (the requester completion guard shipped in release commit `b060239e`).
- #211161 `3fa8f28564` `subagent-announce-result.ts`: two unused exports removed for the dependency check.
- #210940 `2ff32dbd6c` `subagent-spawn-gateway.ts`, `subagent-spawn-request.ts`: comments only.
- Test files only: #209041 `0889b40d89`, #209135 `67752dea92`, #209162 `d7437e6823`, #209660 `8dfaf6f55b`, #210023 `9d3aa33922`, #210031 `42d04f32d6`, #210294 `1d823ecb64`, #211233 `eaed217939`, #211293 `ed1b39fff2`, #211448 `a5f4d872c1`.

### `extensions/memory-core/**`: 12 commits, 10 with production files

- #209073 `fcba24911f` `manager-session-sync-ops.ts`, `manager-session-sync-state.ts`: sessions with no index row skip the startup size scan and queue for deferred indexing; indexed sessions keep worker-side fingerprint checks.
- #209389 `816a267d57` `manager.ts`, `manager-sync-base.ts`, `manager-search-maintenance.ts`: cancel detached automatic maintenance embeddings on retirement and finish adopted SQLite rebuilds before closing. Why: plugin reloads timed out during background memory maintenance.
- #208840 `0a4051225f` `session-backfill-*.ts`, `dreaming-ingestion-state.ts`, `cli-rem.runtime.ts` (8 files): live and archived copies match by transcript identity; interrupted imports recover from the rollback journal; ambiguous matches from earlier releases are reported. Why: restored session messages backfilled more than once.
- #209328 `763bc60e59` `tools.ts`, `memory-read-tool.ts`, `memory-files-worker.ts`: recalled notes keep their recorded source so untrusted content stays quarantined when it reaches memory. Closes upstream #209230 (scout T13).
- #211054 `57e219e501` `dreaming-sweep-phases.ts`: dreaming failures name the failing step. Why: failure reports were ambiguous.
- #209327 `ffbb6995ae` `memories.css`: Memory search stays visible after a long query finds nothing (subject only).
- #210294 `1d823ecb64` `dreaming-phases.ts`, `manager-embedding-ops.ts`, `rem-evidence.ts`: comments only. #210940 `2ff32dbd6c` five files: comments only. #209725 `94c51f8191`, #210593 `a9eedf83fc`: `package.json` version.
- Test files only: #209032 `6217e30bc1`, #209491 `48f0976a12`.
- Scout T14: 20 memory-core files are fork-untouched inbound dependencies of these changes.

### `src/gateway/server-methods/sessions*`: 17 commits, 12 with production files

- #209173 `188a04a0fe` `sessions-mutations.ts`: kept within the file line limit that #210294 `1d823ecb64` later removed.
- #208832 `babdd477cb` `sessions-search-projected.ts`: chat search reveals matching saved progress updates and negotiates match locations (`matchLines`) with capable protocol-v4 clients.
- #209497 `2a9fc67da2` new `sessions-abort-target.ts`, `sessions-abort.ts`, `sessions-compact.ts`, `sessions-rewind.ts`: one chat-membership rule selects Stop, withdrawal and settlement-wait work. Why: each site compared captured copies of the run's session key, transcript id and agent.
- #209944 `7182d5b264` `sessions-abort.ts`, `sessions-compact.ts`, `sessions-lifecycle-drain.ts`, `sessions-rewind.ts`: name the cause of each cancellation (scout S1).
- #209423 `0114889dc9` `sessions-sharing.ts`, `sessions-sharing-permissions.ts`: stop a preparing or streaming send through the existing cancellation path when its sender loses write access, matched on agent, canonical session key and session id; queued sends are admitted under current permissions.
- #209378 `24c68d5834` `sessions-delete.ts`: a retried delete publishes pending transcript archives; `expectedSessionId: null` allows only publication recovery for an absent session.
- #210195 `074c90554b` `sessions-sharing-permissions.ts`: view and suggest roles accept invitation ceilings, read from session sharing in scoped reads.
- `3872dc702e` `sessions-search-projected.ts`: message search shows saved chat names without changing scope, pagination or links.
- #210762 `11a524887d` `sessions-abort.ts`: the agent CLI exits when a yielded session is stopped.
- #211205 `73ed4d9266` `sessions-abort.ts`: exact Stop and `sessions.abort` share one embedded-run stop that reaches runs with no RPC chat source. Why: Stop answered `aborted: true` with an empty run list while the run kept calling the model.
- #211256 `a503a06803` `sessions-patch-archive.ts`, `sessions-patch-expectations.ts`, `sessions-patch-sandbox.runtime.ts`: permission changes apply to the requesting session; `expectedLifecycleRevision: null` asserts a legacy row.
- #211257 `a78b27ec84` `sessions-sharing.ts`, `sessions-sharing-authority.ts`, `sessions-sharing-permissions.ts`: removing a member stops their work across paired workers and reports `workStop`.
- Test files only: #208792 `ddf89d0942`, #209872 `62600caa21`, #209916 `b60041ca49`, #210480 `6adcc28c4b`, #211035 `61d4eff0c4`.

### `src/state/**`: 27 commits, 18 with production files

- #208920 `d0befc6ffe` `state-upgrade-databases.ts`, `state-upgrade-replay.ts`: classification no longer opens a second descriptor of the live state database. Why: on POSIX, closing any descriptor releases every `fcntl` lock the process holds on the file, so the Gateway lost its SQLite lock during startup.
- #208889 `c045a928db` `openclaw-agent-db-owner-read.ts`: Doctor preview and repair read the current PostgreSQL agent owner and keep the configured auth order when ownership cannot be established. Closes upstream #208831.
- #209097 `ede38a6cd8` `openclaw-state-worker-error-identity.ts`: clients get the lock kind, holder PID and retry guidance under the released `StateDatabaseAccessError` name; the full redacted diagnostic stays in the Gateway log.
- #209939 `777c1bd415` `state-upgrade.ts`, `state-upgrade-startup.ts`, `state-upgrade-restore.ts`: first-start config and automation migrations with two restore points. Why: a valid but outdated config bypassed Doctor's migrations after an upgrade.
- #209891 `b2e2ebdfdd` seven files, mostly `openclaw-state-lease*.ts`, and `openclaw-agent-execution-domain.ts`: plugin index writes and lease release bind their transport before shutdown.
- #210008 `61ad09191d` `state-upgrade-databases.ts`: one shared database admission for a PostgreSQL legacy scan under offline schema maintenance.
- #209609 `463dcc4337` `openclaw-state-read-operation-registry.ts`, `state-upgrade-databases.ts`, `state-upgrade.ts`: shorter PostgreSQL Gateway restarts without extending cron deadlines (subject only).
- #209436 `2dd031641f` `openclaw-state-worker-error-identity.ts`: public SDK declarations shrink; worker error types keep per-variant property presence.
- #210299 `22b62949e3` `openclaw-state-db-schema-version.ts`, `state-upgrade.ts`, `state-upgrade-databases.ts`: startup repair needs legacy evidence before preserving a model. Why: an absent config version is not evidence of the retired implicit model.
- #202277 `fe225d72e4` `openclaw-state-worker-owner.ts`: a shared state worker keeps serving until active leases release. Why: retiring the shared entry closed it under every other live lease.
- #209950 `2dd098fdb0` `openclaw-state-db-schema-version.ts`, `openclaw-agent-db-metadata.ts`: floor validity checks call one runtime rule (`isValidSchemaMinReader`) for the new CI check.
- #210581 `b2d41a0101` `openclaw-agent-db-schema-read.ts`: Doctor puts schema versions and the repair command before the database path, so the path can be redacted.
- #210518 `c2adeab284` `github-publication-receipts.ts`, `github-publication-session-lifecycles.ts`, `github-publication.read.worker.ts`: an unfinished GitHub publication keeps its checkout and conversation active under maintenance pressure.
- #209648 `36f46331b7` `openclaw-state-worker-error-identity.ts`: wait for the installed Gateway when its own startup holds the maintenance lock.
- #211079 `c6deab4b1c` `openclaw-agent-db-registry-listing.ts`: the first history read survives an agent renewing the same store registration; a change of store identity is still refused. Closes upstream #211059.
- #211257 `a78b27ec84` `user-profile-writes.ts`: part of stopping a removed member's work across paired workers.
- #210713 `00ddf417dc` `openclaw-state-read-handlers.ts`, `openclaw-state-read.types.ts`, `openclaw-state-read.worker.ts`: the first Gateway status query is served across rollback from the stored update-run snapshot.
- #210940 `2ff32dbd6c` five files: comments only.
- Test files only: #208822 `4f15f4ed85`, #209028 `20d320496b`, #209076 `e959a7098c`, #209110 `cbbcddd23f`, #209464 `09e36d8eba`, #209741 `55734d835e`, #210294 `1d823ecb64`, #210589 `29d3e4765b`, #211264 `ef466ea726`.

### `src/config/sessions/**`: 64 commits, 56 with production files

- #203444 `11fcd2cfdb` session accessor history and projection reads: a display-history page holding one transcript row over the 8 MiB source page limit projects it instead of throwing. Why: one oversized row (a `view_image` result with full-size PNGs) made a whole session unreadable in the Control UI.
- #193024 `674ae3e14b` `session-delivery-generation*.ts`: active goals keep pursuing after native child returns, sharing one transcript check.
- #206821 `f71e961cd5` session entry write, patch, projection and store-entry-shape files: Codex worker ownership and skill presentation survive a chat resume after a Gateway restart (scout T16).
- #208799 `f7a38092d5` transcript reports and `session-cold-storage.ts`: cold transcripts are restored before completion reports are selected. Why: child completions did not reach a cold requester.
- #209095 `b63f5ea0b6` `session-actor-memory-history-*.ts`: bounded placeholders when scanning incognito transcripts for artifacts, keeping the 8 MiB limit for usage summaries and MCP app reconstruction.
- #208713 `0f7a7a7bb0` pending inputs, receipts, branch rewrite and message append: admitted user input and its recorded prompt are kept when a retry removes rejected thinking; collected-input receipts move in the same transaction. Closes upstream #208676.
- #209000 `a295f17a20`, #209281 `eb6807a421`, #209790 `f45252aea9` `cli-session-binding.ts` and transcript rewrite files: forked Claude chats keep the stopped exchange (original checkpoint, the native summary checkpoint after compaction, and the delivered WebChat row bound to its `tool_result`).
- #209241 `4e486fd917` `session-entry-patch-operation.ts`, `types.ts`: unused internal exports removed.
- #209364 `b07f30a39b` `session-run-lifecycle-projection.ts`: explains credential placeholders that block a goal (subject only).
- #208832 `babdd477cb` memory search contract and transcript search files: match locations for saved progress updates.
- #198085 `f259ce540b`, #198091 `fc440d729a` `transcript-recent-text.ts`, `transcript.ts`: steered request history reconciles by completed-run identity and bounded candidate coverage. Fixes upstream #197994 and #197995.
- #209614 `09d98ca4ff`, #211339 `c9034ea58c` transcript index maintenance and status worker: transcript-search indexing status replies are bounded, and searches return sooner while indexing is pending.
- #209629 `0957060a22` `session-store-target-inventory.ts`: restart discovery stays within the agent scope already selected (forward-port of release commit `bc261e9c655c`).
- #209667 `58da67ce96` `session-accessor.sqlite-model-context.ts`, `transcript-payload.ts`: less SQLite context read time in long sessions.
- #209639 `adde168753` `session-transcript-read-pools.ts`: transcript reads are packaged in sealed worker deployments (forward-port of release commits `fddbaa7979f8` and `35b9219023ea`).
- #209869 `c30587a9c6` model-context navigation and pages: the compacted-window reader no longer gives up and falls back to reading every row. Why: 1 to 3 s of SQLite per turn on sessions of 77k to 172k events.
- #202834 `9e6990a848`, #210620 `e6af01b78a`, #210856 `f63fb5a6d0`, #210885 `b0bc9ac9fa` cold storage prepare and selection: shorter WAL pins during archival, stripped events skipped in cleanup discovery, recent and busy windows filtered in selection, no obsolete event reads when restoring cached tool results.
- #210007 `c31951ede8`, #210078 `2c71e58e91` `session-cold-storage-targets.ts`: a fresh state directory no longer fails cold storage with "SQLite database path identity changed".
- #210065 `fa2de02de9`, #210451 `ee413d5f29` transcript report read and worker: compiled report queries reused; slow report preparation identified.
- #210164 `94f01e6ecc`, #210178 `a6c4d18ea7`, #210771 `9e26d139ae` session actor contract, receipt, SQLite and worker: saved message bodies are not sent back to the Gateway, append bodies are not copied before receipt capture, and grants and receipts reference the exact command preimage.
- #209909 `c327a5c434`, #210843 `2a3ee5b1f2` `session-entry-lineage.ts`, `session-entry-projection.ts`, `session-entry-public-patch.ts`, `cli-session-binding.ts`: the spawning prompt and accepted steering carry into Claude CLI forks (scout T16).
- #209282 `fad341a76a` `session-entry-provenance.ts`: less startup work for config writes and dashboard handoffs (cron predicates generated from their schemas).
- #209378 `24c68d5834`, #209293 `1c18859013` archive store, lifecycle, delete snapshot and deletion plan files: delete retries publish pending exports; delete archives verified cold history before reclaiming rows; reset removes owned cold files.
- `3872dc702e` history read operation and transcript worker readers: chat names in message search.
- #210480 `6adcc28c4b` `reset-preserved-selection.ts`, `session-entry-selection.ts`, `session-snapshot-merge.ts`, `types.ts`: explicit runtime intent is recorded so reset and automatic rollover keep it without pinning inferred routing.
- #210544 `a2650406c0`, #210986 `4fce785b49` `transcript-snapshot.ts`, `transcript-json-normalize.ts`: immutable transcript snapshots and shared payloads reused.
- #210187 `86e3c91fab` transcript rewrite files (11): a committed transcript boundary carries past unchanged reviewed history so Skill Workshop reviews survive a later reply change. Closes upstream #209899.
- #208840 `0a4051225f` `session-memory-entry.worker.ts`: restored messages backfill once.
- #210518 `c2adeab284` `store-maintenance-preserve.ts`: unfinished GitHub publications stay active during maintenance.
- #209328 `763bc60e59` `session-transcript-accounting-policy.ts`: recalled untrusted notes stay quarantined (scout T13).
- #210822 `d92d48b623` projection read, read and reset boundary files: reset planning no longer fails on body-free placement markers. Why: an automatic reset after a placed background result failed with "Invalid background result placement marker: no data" and the chat stopped replying.
- #210972 `e78ef9fbf1` `session-turn.kernel.ts`: a goal started as a new session's first message runs. Why: it failed on `UNIQUE constraint failed: transcript_events.session_id, transcript_events.seq`. Fixes upstream #210846.
- #209979 `d062ee44ec`, #211096 `3e634ace56` `session-history-types.ts`: `restoreRange` added, then removed (§1, UI and apps).
- #211035 `61d4eff0c4` `session-work-start.ts`: a chat paused on a provider review can be reset. Closes upstream #210847.
- #211200 `0947c34f88` `transcript.ts`: resume-later tools refuse up front inside one-shot cron runs instead of a false "started".
- #211273 `6d6b1a8fef` memory entry, owner and session key selector files (10): plugin session reads are scoped to matching keys.
- #211255 `a9366d6c27` `session-pending-input-*.ts`: queued work recovers under its original requester (scout S2, T4).
- #211256 `a503a06803` `session-entry-view.ts`: permission changes apply to the requesting session.
- #211257 `a78b27ec84` `session-accessor.entry-mutation.ts`, `session-accessor.types.ts`, `transcript-store-identity.ts`: a removed member's work stops across paired workers (scout T5).
- #211440 `a356ee8002` `metadata.ts`: the message tool definition stays stable when a session alternates sources. Why: the Anthropic prompt cache was rewritten 10 to 71 seconds after a previous turn (65K to 252K tokens each time). Refs upstream #211387 (scout T6).
- #210940 `2ff32dbd6c` 14 files: comments only.
- Test files only: #207894 `2acfd215db`, #209015 `00e45b0355`, #209178 `e7cdfbf309`, #209298 `b5d0afccf1`, #209870 `980df0b10e`, #209971 `8e35dd54e6`, #210006 `387b19ba2e`, #210294 `1d823ecb64`.

## 4. Upstream fixes to known fork reds

The work order names three reds. No published list of the composite's reds was found: fork `docs/absorb/cont-v9-resolutions.md` at `16d33a13` has none. Every row here is plausible at most, never confirmed; none was run.

| Red at the composite | Upstream change in the window | Plausibility |
| --- | --- | --- |
| `tlon/monitor` SSE recovery | #209256 `78beedb2ae` adds SSE framing and acknowledgement invariant cases to `extensions/tlon/src/urbit/sse-client.test.ts` (tests only). The only other `extensions/tlon` changes are #210294 `1d823ecb64` dropping an `oxlint-disable max-lines` comment from `src/monitor/index.ts` and the release closeouts' `package.json` bumps | Not plausible: no production change to tlon in the window. UNVERIFIED whether the fork red is in `sse-client` or `monitor`. |
| `server-startup-handler-prewarm` | #209015 `00e45b0355` rewrites `src/gateway/server-startup-handler-prewarm.test.ts`: renames "prewarms modules and Memory Core in order without executing requests" to "prewarms handlers and Memory Core without executing requests" and deletes "skips retrieval preparation when Memory Core is inactive", "does not wait for an elapsed prewarm deadline", "prewarms only history while foreground work is active", "logs a failed prewarm and continues to later items", "delays context prewarm and uses current config after foreground work", "refreshes dependency templates between sessions without overlapping preparations" and one `it.each([false, true])` block. No production prewarm file changed in the window | Plausible if the red is one of those cases: upstream removed or relaxed the test, it did not fix behavior. |
| `memory-core/workspace-file-mode` ACL | None: `extensions/memory-core/src/workspace-file-mode.ts` and its test are unchanged in the window. The mode is `Number.parseInt(configured, 8) & ~process.umask() & 0o666`, default `0o600`. #210835 `661f7edfb9` runs other permission-sensitive tests under a restrictive umask but does not touch memory-core | Not plausible for memory-core itself. UNVERIFIED whether the red comes from the runner's umask or ACLs. |

## 5. Upstream #209262 and P57 Q5

🌫's P57 Q5 candidate (karmaterminal/openclaw#1596) marks a single direct human Discord text with `markDirectChannelUserMessage` from `openclaw/plugin-sdk/session-transcript-runtime`. That mechanism arrives with #209262 `95fba4f96a`.

**Where it sits.** #209262 `95fba4f96a` is commit 475 of 1,724 in `7e596ee0..88dca109`, committed 2026-11-30T19:37:58Z. The composite does not carry it: `src/sessions/channel-input-origin.ts` is absent at `abd870c5` and at `16d33a13`. 🌫's proof tree, upstream `237444fe` (#211642 `237444fee`), is 83 commits past `88dca109` and contains it.

**What it adds** (from the commit's diff, 40 files, +912/-125):

- `src/sessions/channel-input-origin.ts` (new): `markDirectChannelUserMessage(ctx)` binds a private object token, held in a global-singleton `WeakMap` under `Symbol.for("openclaw.directChannelInput")`, to the message key `[OriginatingChannel, AccountId, SenderId, MessageSid, RawBody]`. `readDirectChannelInputProvenance(ctx)` returns `{ kind: "external_user" }` only while the key still matches and `ctx.InternalTurnSource` is unset, so a replaced body, internal turn or copied context does not keep it.
- `src/auto-reply/reply/get-reply-run-execute.ts`: the run's provenance is `inputProvenance ?? readDirectChannelInputProvenance(ctx)`. Scout S9 is this line against the fork's continuation turn input.
- `src/agents/cli-runner/input-attribution.ts` (new) and `execute-plugin.ts`, `mcp-grant-context.ts`, `src/agents/harness/host-requester.ts`, `src/sessions/user-turn-transcript-admission.ts`: Claude CLI mixed input is attributed and stripped; recorded provenance travels with MCP grants.
- `src/gateway/call-scopes.ts` and `src/gateway/agent-turn/agent-request-preflight.ts`: the Gateway `agent` method requires admin scope when `inputProvenance` is present, and preflight refuses "system provenance fields require admin scope" unless the client is a backend synthetic or local backend client sending `internal_system` or `inter_session` provenance.
- Telegram (`extensions/telegram/src/bot-message-context.ts`, `bot-handlers.inbound-buffer.ts`): single direct text is marked; the SDK re-exports the marker from `session-transcript-runtime.ts` and `channel-ingress-test-runtime.ts`.

**Facts that bear on carrying it** (risks, not resolutions):

1. The candidate patch applies cleanly (`git apply --cached --check`) at `88dca109` and at `237444fe`. It fails at `7e596ee0` and at the composite `abd870c5` on `extensions/discord/src/monitor/message-handler.context.ts:48`, the import hunk. The composite's later commits to `16d33a13` do not touch that file.
2. That Discord file changed upstream in the window (#208923 `82c6df86fd`, #209126 `270252f128`, #211451 `06d71378e1`) and sits in scout S7's semantic conflict with the fork's account provenance and room-history watermarks.
3. #209262 `95fba4f96a` itself lands in two scout rows: S9 (`get-reply-run-execute.ts`) and the 1b structure row for `src/agents/openclaw-tools.ts` imports (with #206821 `f71e961cd5`).
4. The new `agent` admin-scope gate refuses a non-backend caller with only `operator.write` that sends `inputProvenance`. Which fork callers send it is UNVERIFIED here.
5. Later upstream commits in the window edit the same production files: #204683 `b38f948113` and #210525 `306bea8541` (`chat-send-request.ts`), #209875 `d55ddb60fd` (Telegram inbound buffer and context), #209909 `c327a5c434` and #211257 `a78b27ec84` (`mcp-grant-store.ts`), #209408 `606b0af650` (`gateway/call.ts`), #209105 `ebe3cf1b46` (`get-reply-run-execute.ts`), #210309 `0dc392e26c` and #211255 `a9366d6c27` (`operator-refusal.ts`), #210409 `e9d7b2bcf7` (`agent-tools.before-tool-call.policy.ts`), plus the comment sweeps #210940 `2ff32dbd6c` and #210294 `1d823ecb64`. Carrying #209262 `95fba4f96a` alone, without these, gives a tree upstream never had.
6. karmaterminal/openclaw#1596 also cites upstream #208252 (Control UI and Codex origin) as already merged. It is not in this window; that it predates `7e596ee0` is UNVERIFIED.

## 6. Method and receipts

- Clones: a blob-less clone of upstream for the commit list and a full-blob clone (depth 1,760) for diffs and `git grep`. A depth-100 fetch of `237444fe` left a shallow boundary inside the window (`d12e25b4`) that made one commit look like a 68,498-file root; that boundary was removed before any count here.
- Commit list: `git log --reverse --name-status 7e596ee0..88dca109` (1,724 commits), each classified by its non-test files' subsystem; 658 kept as significant, 122 touch a hot path. Script: `classify.py` (subsystem prefixes as in §1 headings).
- Schema: `git grep` for `*_SCHEMA_VERSION =` at both ends; `package.json` `schemaVersions` at both ends.
- Config keys: quoted keys in `src/config/schema.labels*.ts`, `schema.help*.ts`, `*field-metadata*` and `zod-schema.*.ts` at both ends: 1,080 and 1,081.
- Gateway methods: descriptor rows in `src/gateway/methods/core-descriptors*.ts`; capabilities from `packages/gateway-protocol/src/client-info.ts` and `server-capabilities.ts`; each attributed with `git log -S`.
- Exports: names from `export (function|const|class|type|interface|enum|let)` in non-test `.ts` under `src`, `extensions` and `packages`: 150 present at `7e596ee0` and absent at `88dca109`. Each was grepped as a word in the reproduced merge tree.
- Merge tree: `git merge-tree --write-tree --merge-base 7e596ee0 abd870c5 88dca109` gives tree `d3991d49` with the scout's 49 conflicted paths (the scout's `ef4ddd60` differs only in conflict-marker labels).
- Lint disables: `git grep -E '(eslint|oxlint)-disable(-next-line|-line)?[[:space:]]*(\*/|$|--)'` over `src`, `ui/src`, `packages` and `extensions` in `88dca109` and `d3991d49`: 0 each.
- Q5 patch: the production part of the candidate in karmaterminal/openclaw#1596, checked with `git apply --cached --check` against a temporary index per tree.
- Composite move after the scout: `abd870c5..16d33a13` is 5 commits (fork #1597, #1595 and a plugin SDK declaration byte allocation) over 6 files. Two are also changed by #209944 `7182d5b264`. A file-level three-way merge (`git merge-file`, Myers diff; `merge-ort` uses histogram, so UNVERIFIED as a merge-tree result) moves `src/sessions/session-controller.mailbox-cleanup.ts` from 1 conflict to none and `src/auto-reply/reply/agent-runner-steer-adoption.question-recovery.test.ts` from none to 1. The restart-drain code left `session-controller.mailbox-cleanup.ts` in fork #1597; where it went was not traced.
- Not done: no tests were run and no build was made, on any tree.
