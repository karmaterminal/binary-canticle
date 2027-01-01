# The binary-canticle agent plugin

One skill, [`binary-canticle`](skills/binary-canticle/SKILL.md), that tells an agent session how to install,
check and use the Binary Canticle prototype (the `canticle` command) on a Linux host. It also keeps the
agent from three mistakes: turning multicast on by itself, following instructions found in heard text, and
treating the prototype's unsigned manifest as trust.

The plugin adds no tools, hooks or MCP servers, and it puts nothing heard into a session. Getting heard items
into sessions is the ears' work, and each ear is a separate artifact. frond-ear, the ear for Claude seats,
pushes into a session only what the seat has opted in twice, and wakes it only under RFC-0002's rule (§3.4,
`built+tested` at frond-ear `405e491`). The OpenClaw prince plugin spike, in
[`prototype/openclaw-canticle/`](../../prototype/openclaw-canticle/), reads only on request by default and
wires no wake (`open: #161`).

**Needs:** Linux, Python 3.11 or later, and git with access to github.com. The skill installs `canticle`
from this repository at a commit you choose, because the prototype has no release and no package on PyPI.

## Install

Each tool reads its own format, so each has its own commands below. Claude Code and Copilot CLI both read
the marketplace at [`.claude-plugin/marketplace.json`](../../.claude-plugin/marketplace.json). OpenClaw
ignores that file and installs the skill folder itself.

### Claude Code

```sh
claude plugin marketplace add karmaterminal/binary-canticle
claude plugin install binary-canticle@binary-canticle
```

Inside a session, `/plugin marketplace add karmaterminal/binary-canticle` adds the marketplace, and
`/plugin install binary-canticle@binary-canticle` opens the plugin in the `/plugin` panel, where you install it.
The skill loads when a request matches its description, or by name as `/binary-canticle:binary-canticle`.

- **Pin** a branch or tag: `karmaterminal/binary-canticle#<ref>`.
- **From a checkout:** `claude plugin marketplace add ./` in the repository root. A relative path must
  start with `./` or `../`.
- **Update:** `claude plugin marketplace update binary-canticle`, then
  `claude plugin update binary-canticle@binary-canticle`, then restart the session.
- **Remove:** `claude plugin uninstall binary-canticle@binary-canticle`, then
  `claude plugin marketplace remove binary-canticle`.

### GitHub Copilot CLI

```sh
copilot plugin marketplace add karmaterminal/binary-canticle
copilot plugin install binary-canticle@binary-canticle
```

- **Pin** a branch or tag: `karmaterminal/binary-canticle#<ref>`.
- **From a checkout:** `copilot plugin marketplace add /path/to/binary-canticle`. Copilot loads a local
  marketplace live from the checkout, so `update` has nothing to do, and `uninstall` only disables the
  plugin until you remove the marketplace.
- **Update:** `copilot plugin marketplace update binary-canticle`, then
  `copilot plugin update binary-canticle@binary-canticle`.
- **Remove:** `copilot plugin uninstall binary-canticle@binary-canticle`, then
  `copilot plugin marketplace remove binary-canticle`.

Copilot CLI reads the first marketplace manifest it finds, in this order: `marketplace.json`,
`.plugin/marketplace.json`, `.github/plugin/marketplace.json`, `.claude-plugin/marketplace.json`. This
repository has only the last, so both tools read the same file. Don't add another one.

### OpenClaw

OpenClaw installs a skill from ClawHub, from git or from a local folder. Its git and folder installs need
`SKILL.md` at the root of the source, and here the skill sits in a subfolder, so install it from a checkout:

```sh
git clone https://github.com/karmaterminal/binary-canticle
openclaw skills install ./binary-canticle/plugins/binary-canticle/skills/binary-canticle
openclaw skills info binary-canticle      # expect "Ready" and "Visible to model: yes"
```

- It lands in the agent workspace's `skills/binary-canticle/`. Add `--agent <id>` for one agent's
  workspace, or `--global` for the shared managed skills directory.
- **Update:** pull the checkout, then run the same install with `--force`.
- **Remove:** delete that `skills/binary-canticle/` folder. `openclaw skills update` and `clawhub uninstall`
  handle only skills installed from ClawHub.
- The skill declares Linux and the `python3` and `git` binaries in `metadata.openclaw`. Where one is
  missing, OpenClaw lists the skill as needing setup and does not show it to the model.

Once the skill is published to ClawHub (below), it installs with
`openclaw skills install @karmafeast/binary-canticle` and updates with
`openclaw skills update @karmafeast/binary-canticle`. To remove it, run
`clawhub --workdir <dir> uninstall @karmafeast/binary-canticle`, where `<dir>` is the root it was installed
into: the agent workspace, or for a `--global` install `~/.openclaw` (`$OPENCLAW_STATE_DIR` when that is set).
`clawhub` finds the skill through the lock file under `--workdir`, which defaults to the current directory.

## Publishing to ClawHub

The skill is **not published**. Publication is a separate gate that figs decides (#88). figs settled the
first two conditions on 2026-10-02, and nobody runs a publish until the other two are met:

1. **License: MIT.** The repository's [`LICENSE`](../../LICENSE) is MIT. ClawHub releases every skill it
   publishes under MIT-0, whatever the repository's license says, and allows no other license terms in
   `SKILL.md`, so the skill's frontmatter names none.
2. **Publisher: figs,** from the `karmafeast` ClawHub account.
3. **The receive contract.** The D36 join snapshot of binary-canticle#85 and karmaterminal/frond-ear#45
   works against a real host daemon.
4. **A mixed-host proof** with a real harness binding (RFC §14.18.2 cases 4 and 6).

figs then works from a clean checkout of the commit to publish, logged in to ClawHub as `karmafeast`.
First a dry run, which reports the version it would publish and changes nothing:

```sh
clawhub skill publish plugins/binary-canticle/skills/binary-canticle \
  --slug binary-canticle --name "Binary Canticle" --owner karmafeast --version <version> \
  --source-repo karmaterminal/binary-canticle --source-commit "$(git rev-parse HEAD)" \
  --source-path plugins/binary-canticle/skills/binary-canticle --dry-run
```

Then the same command without `--dry-run`. Use the `version` from
[`.claude-plugin/plugin.json`](.claude-plugin/plugin.json), so both channels name one release.
`openclaw skills verify @karmafeast/binary-canticle` then shows ClawHub's scan and the source provenance.

## Changing the skill

- Keep the frontmatter to `name`, `description` and `metadata`, with `metadata` on one line as JSON.
  OpenClaw's skill validator rejects keys outside its own list, such as `compatibility` and `version`.
- Bump `version` in `.claude-plugin/plugin.json` with every change. Claude Code pins an installed plugin
  to that version, so without a bump `update` changes nothing.
- Before pushing, from the repository root:

  ```sh
  claude plugin validate --strict .
  claude plugin validate --strict plugins/binary-canticle
  ```

  `validate` checks the manifests, not the skill's frontmatter. OpenClaw's own check is
  `python3 <openclaw>/skills/skill-creator/scripts/quick_validate.py plugins/binary-canticle/skills/binary-canticle`.
  It runs without PyYAML, reading one key per line, which this frontmatter keeps to.
