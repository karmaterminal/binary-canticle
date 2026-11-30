# Where a host keeps canticle's files

The README's onboarding steps and the example units in [`systemd/`](systemd/) assume the layout
below. Five paths are defaults built into the code: `~/.binary-canticle/stations.toml`, the
listener's state directory, the control socket, and the host daemon's state directory and socket. Everything else is a path you pass on the command
line, so another layout works as long as each process is given the same paths every time it starts.

```text
~/.binary-canticle/                      configuration (RFC §13.6 names this directory)
├── stations.toml                        locators: manifest, listener bind, multicast (stations-toml.md)
├── fleet.json                           the fleet manifest, UNSIGNED in this spike (canticle manifest verify)
├── station-cael.env                     the example station unit's streams: CANTICLE_STATION_ARGS=--stream ...,
│                                        and on a LAN pilot host its peer: CANTICLE_STATION_TO=ADDR:PORT
├── pilot.env                            LAN pilot host only (below): the daemon's CANTICLE_BIND
├── canticle-pilot-guard.sh              LAN pilot host only: the daemon's start guard
└── keys/                                mode 0700
    ├── cael.key                         Ed25519 seed, hex; mode 0600, written by canticle keygen, never overwritten
    ├── cael.key.epoch                   the station's epoch counter (§5.2)
    ├── cael.key.epoch.lock              taken while the counter is read and replaced
    └── cael.key.lease                   held while `canticle station` runs: one station per key (§5.1)

$XDG_STATE_HOME/canticle/                listener safety state; ~/.local/state/canticle when XDG_STATE_HOME is unset
├── listener-<tag>.json                  dedup digests, sticky PLUCKs, supersession marks, epochs (§7.4-§7.8)
├── listener-<tag>.json.lease            held while that listener runs; doctor reads it to recognise "this listener"
├── listener-<tag'>.json(.lease)         the same for `canticle tuner`
├── heard.jsonl                          the example listener unit's output: heard events, with their text
└── daemon/                              `canticle daemon`'s state (--state-dir), mode 0700
    ├── daemon.lease                     held while the daemon runs: one daemon per state directory
    └── listener.json                    its listener's safety state, as listener-<tag>.json above, and under
                                         "receptor" the tuples it surfaced and keys it quarantined

$XDG_RUNTIME_DIR/canticle-<name>.sock    a station's control socket (mode 0600, peer uid checked). Without
                                         --control it is canticle-<key_id>.sock, in /tmp if XDG_RUNTIME_DIR is unset
$XDG_RUNTIME_DIR/canticle/daemon.sock    the host daemon's record socket (§11.1): directory 0700, socket 0600,
                                         peer uid checked. No /tmp fallback: without XDG_RUNTIME_DIR pass --socket
$XDG_RUNTIME_DIR/canticle/daemon.metadata.sock
                                         the host daemon's metadata-only socket (#201): the same directory, mode and
                                         peer uid check; every record projected to metadata fields, never payload.
                                         Beside --socket by default; --no-metadata-socket serves none

~/.venvs/canticle/                       the venv the package is installed into (README, example units)
```

## Keys

- `canticle keygen --out` refuses to overwrite a file and creates the key with mode 0600. With
  `--manifest` it checks the new entry and writes the new manifest beside the old one first, writes
  the key, then moves the new manifest into place. A refused or failed command leaves no key and the
  old manifest as it was.
- Two keys may carry one name: that is how RFC §10.3 rotates a key, with the old and new keys listed
  side by side. `keygen` says so when the name already has a key.
- The seed is plain hex on disk, and nothing else protects it in this spike: keep `keys/` at 0700,
  and out of any repository, backup or sync you would not trust with the key. RFC §15.7's daemon
  key store is not implemented.
- **Never run one key on two hosts, and never restore `<key>.epoch` from an older copy.** The
  counter is what stops a restart from reusing a `seq` (§5.2). An old copy can repeat an epoch
  already used whenever the counter had run ahead of the clock, and two hosts on one key can start
  in the same second. Listeners then see equivocation (§7.4). The lease guards one host only.
- To retire a key, set `"revoked": true` on its manifest entry (by hand: the spike has no command
  for it) and generate a new key. A new key always has a new key-id.

## Listener state

- `canticle listen` and `canticle tuner` keep their safety state by default. The file name comes
  from the manifest and the bind address: `<tag>` is the first 12 hex digits of
  SHA-256(`<absolute manifest path>|<bind>`), and the tuner uses `<bind>|tuner`. Changing either
  starts a new state file; the old one is no longer read.
- The `.lease` file is locked (flock) for the life of the process, and a second listener on the
  same state refuses to start. `canticle doctor` probes the lease without creating it, to tell
  "this listener holds the port" from "something else does". A listener that starts while doctor
  is probing waits up to half a second for the lease instead of refusing.
- `--state PATH` overrides the derived name. Give `canticle doctor` the same `--state PATH` and it
  recognises that listener too.
- Deleting a state file gives up restart safety for what is still on air: the next start can
  surface stale or withdrawn items (§7.4-§7.8). Stop the listener first, and never edit the file.
- `XDG_STATE_HOME` must be the same for the listener and for the shell you run `canticle doctor`
  from, or doctor looks for the lease in the wrong place. The example listener unit pins it to
  `~/.local/state`.

## Host daemon state

- `canticle daemon` keeps everything under one directory, `$XDG_STATE_HOME/canticle/daemon` by default
  (`--state-dir` overrides it). Its lease stops a second daemon on the same directory; its UDP port, bound
  without `SO_REUSEADDR`, stops any other listener on the same address.
- `listener.json` holds the listener's guards (dedup, sticky PLUCKs, supersession marks, epochs) and, under
  `"receptor"`, the tuples the daemon told bindings were surfaced and not yet retracted and the keys it
  quarantined on equivocation. Both parts are written in one atomic replace per datagram, after that
  datagram's records, so a crash never keeps a PLUCK or a mark without the retract it implies; at start the
  daemon also retracts any surfaced tuple the guards say is withdrawn, before it serves a connection. Deleting
  the file (daemon stopped) loses the retractions owed after a restart and lifts every local quarantine. Never
  edit it.
- `canticle doctor` recognises the daemon holding the address through its default lease. A daemon run with
  `--state-dir` is reported as "in use, and not by this listener".

## LAN pilot host

A host whose daemon hears a station on another host adds the pilot-host kit ([`pilot-host/`](pilot-host/README.md),
#103). Its files, all written by the host owner:

- `~/.binary-canticle/pilot.env` holds `CANTICLE_BIND`, the one LAN address and port the daemon binds. The kit's
  drop-in for the daemon unit reads it.
- `~/.binary-canticle/canticle-pilot-guard.sh` runs before every daemon start. It refuses a wildcard or malformed
  `CANTICLE_BIND`, and refuses unless `table inet canticle` drops datagrams to exactly that address and port
  from other interfaces and other sources.
- `~/.binary-canticle/station-NAME.env` adds `CANTICLE_STATION_TO`, the peer host's daemon, so the station sends
  there instead of to this host's listener.
- `/etc/canticle/canticle-pilot.nft` is the table and `/etc/systemd/system/canticle-nft.service` loads it at
  boot; `/etc/sudoers.d/canticle-pilot`, when the kit's step 3 needs it, lets the seat read the table back. Root
  owns all three.

## Logs

The spike keeps no log files of its own. Each command writes status lines to stderr, and `canticle
listen` writes one JSON event per line to stdout.

- **Heard events carry item text.** RFC §19.7 keeps payloads out of observability exports, so the
  example listener unit appends stdout to `heard.jsonl` in the state directory, not to the journal.
  Its `UMask=0077` makes the directory 0700 and the file 0600 when the unit creates them. Nothing
  rotates the file; a harness that tails it can truncate it.
- **Status lines** (a station's start line, `listener_state`, warnings) carry paths, key-ids and
  addresses, but no item text. Under systemd they go to the user journal.
- `canticle ambient --log` appends the emitter's JSON records, including item text, to the file you name.
- `canticle tuner` has no `--log` option. It exposes only the synthetic-only human view and does not retain or
  publish listener events, item text, binary bodies, findings, body references, digests or state keys.
