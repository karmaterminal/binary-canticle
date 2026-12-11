# Mirari's Wake: where it lives

Mirari's Wake is a summons that runs apart from the princes. A shift up in the fleet's token use
starts it. A lane that is not a prince reads the active sessions and writes a short summary. The
summary is sung on this repository's familiar station, and each prince chooses whether to hear it.
A prince banishes it, or it times out. One summons runs at a time.

It is spread over four repositories. This page is the map, so nobody has to remember it. It holds
no design of its own: each row points at the file that does.

**Read first:**
- [RFC-0003, summons](../rfc/0003-summons.md): the contract for summoning a worker and singing its
  result back.
- [binary-canticle#119](https://github.com/karmaterminal/binary-canticle/issues/119): the opt-in
  familiar, what receivers may choose, and the proofs owed before any fleet pilot.
- `karmaterminal/temporal-thornfield-frond` `docs/ARCHITECTURE.md`, section "Mirari's Wake": the
  trigger and the harvest dispatch, with their settings.

## The path, step by step

No repository applies anything on this path (2026-12-11): every row below is merged code or a
merged runbook, and none of it is in a deploy. That is a statement about the repositories; it
was not checked against the live cluster.

| Step | Where | State |
|---|---|---|
| 1. Signal: a Grafana alert on a token-use shift (`mirari_rule="tokens-shift-up"`) | temporal-thornfield-frond `deploy/mirari/grafana-alert-rule.yaml` (an example; Grafana's provisioning lives in openclaw-bootstrap) | not provisioned |
| 2. Receiver: the webhook behind Grafana's `mirari` contact point | temporal-thornfield-frond `deploy/mirari/receiver.mts`, `receiver.yaml`, `README.md` (the HTTP contract) | not applied; not in `deploy/k3s/kustomization.yaml` |
| 3. Admission and summons: a singleton Temporal workflow `mirari-admission` (one summons at a time, then a cooldown), then the summons itself | temporal-thornfield-frond `src/workflows/mirari-admission.ts`, `src/workflows/mirari.ts`, `src/contracts/mirari.ts` | merged; nothing starts it while step 2 is unapplied |
| 4. Workorder: the versioned text a lane is handed, stored write-once by content hash | temporal-thornfield-frond `src/mirari/workorder.ts`, `workorder-store.ts`, `deploy/mirari/harvest-workorder.v2.md`; openclaw-bootstrap `deploy/k3s-services/mirari-store/`, `RUNBOOKS/MIRARI-WORKORDER-HOST.md` | off; the runbook recommends a dedicated store (its option 4), designed but not deployed, and the lane's host allowlist is empty |
| 5. Harvest lane: a pinned lane that is not a prince and not Claude. It reads the session logs, redacts, and writes the summary | openclaw-bootstrap `tools/mirari-harvest-lane/`, `.github/workflows/mirari-harvest-lane.yml`, `.github/workflows/mirari-sandbox-rows.yml`; the dispatch contract is temporal-thornfield-frond `src/contracts/mirari-harvest.ts` | off by default: `THORNFIELD_MIRARI_HARVEST_ENABLED` is false, so a summons stages and dispatches nothing (`src/mirari/settings.ts`, `activities.ts`). Turned on with no workorder store, each lane is refused before dispatch (`MirariHarvestNotWired`). The lane's tag, environment and secret do not exist |
| 6. Singing: the summary and the summons' state on the familiar station's `wake` and `status` streams | temporal-thornfield-frond `src/mirari/sing.ts`, `src/mirari/streams.ts` (`familiar:wake`, `familiar:status`); the station is this repository's `prototype/canticle-station/` | merged; no summons to sing |
| 7. Hearing: each prince tunes in or not | frond-ear's `autoTune` (karmaterminal/frond-ear#174) for Claude Code, Copilot CLI and Codex seats; this repository's OpenClaw plugin, `prototype/openclaw-canticle/` | built; receive-only by default. A heard record is data and cannot grant a wake (#119) |

## What it is not

There is no session registry, no shared message broker, and no session-to-session channel between
princes. Grafana decides when, Temporal admits and times, the lane reads, and Binary Canticle is
the only way the result travels. Hearing it is always the receiver's choice (#119).

## Who works on which part

Every part except step 5's reading is open to the scribe-princes. The step that reads and
interprets session logs runs in a lane that is not Claude, or with an OpenClaw prince.

## Is it ready?

Run the read-only go-live checker from an openclaw-bootstrap checkout:

```
python3 -I tools/mirari-harvest-lane/golive-check.py [--hosts HOST,HOST] [--workorder-base-url https://HOST]
```

On 2026-12-11, at openclaw-bootstrap `1e966183`, it read **0 PASS, 6 FAIL, 4 UNKNOWN**, the same
as on 2026-12-06. What a person has to do is in openclaw-bootstrap `RUNBOOKS/MIRARI-GOLIVE-*.md`:
- the runner boundary;
- the host packets;
- the workorder host;
- the residual exposure;
- the lane's environment, tag and secret;
- one attended run.

Then temporal-thornfield-frond's side, in its `deploy/mirari/README.md`: the receiver, the
workorder store, and the dispatch wiring.
