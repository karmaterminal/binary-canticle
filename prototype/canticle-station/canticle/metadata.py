"""The metadata-only view of the host daemon's records (#201): what a metadata-only connection is sent.

The daemon serves a second unix socket, ``daemon.metadata.sock`` beside ``daemon.sock`` (``metadata_socket_path``).
Every record it would send a binding is projected here first, and only the projection is encoded and queued for a
connection on that socket. So a metadata-only reader's process is never sent a payload byte: the body, purpose,
state key, lens, lineage, body reference, key ids, idems and the health detail stay in the daemon.

The projection is a whitelist, by record type and then by field, and each kept value is checked against its closed
set or grammar; a value that fails is sent as ``null``. A record type with no projection, or a record whose shape the
projection cannot read, raises ``ProjectionError``, whose message names the record type only. The daemon then closes
its metadata connections; it never writes the record, or any part of it, to them.

Lines carry ``v: "canticle-receptor-metadata/1"``, not record v1: they are not record v1 records (record v1's required
fields are missing), so no record v1 binding can take one for a full record. ``rec_seq`` and ``run`` are the full
record's own, so the gap rules of §14.18.3 apply unchanged. An item is named by ``ref``: 16 hex digits of
HMAC-SHA-256 under a key the daemon draws at start and never sends, over the item's idem. It is stable within one
daemon run, so a retract names the item it withdraws, and it is not the key id. Presence rows are named the same way,
over the station's key id.

This is a departure from RFC-0001: record v1 and the binding socket of §14.18 are unchanged, and the metadata socket is
not in the RFC (prototype README, *Departures*).
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
from typing import Optional

from .ids import CLASS_BY_NAME, SCOPES, STATION_NAME_RE, STREAM_NAME_RE
from .listener import Listener
from .records import ADMISSIONS, DISPOSITIONS, HEALTH_REASONS, RETRACT_REASONS

META_V = "canticle-receptor-metadata/1"
ENVELOPE = ("v", "type", "rec_seq", "run")
TIMES = ("issued_at", "expires_at", "heard_at", "local_expiry_at", "offset_ms")

# The closed sets each kept word must be in, imported from where the words are made (records.py and listener.py),
# never copied, so a word added there passes here (🌿's S2 on #201). Anything else is sent as null.
PRESENCE_STATES = Listener.PRESENCE_STATES
DEDUP = ("first", "resurfaced")        # records.Receptor._frame
KINDS = ("item", "pluck")              # records.Receptor._frame
HEALTH_STATES = ("ok", "degraded")     # records.Receptor.health
_REASON_RE = re.compile(r"^[a-z][a-z_]{0,31}\Z")
_HEX64_RE = re.compile(r"^[0-9a-f]{64}\Z")
_RUN_RE = re.compile(r"^[0-9a-f]{1,64}\Z")


class ProjectionError(Exception):
    """A record the metadata view cannot build. The message names the record type, never its content."""


def metadata_socket_path(socket_path: str) -> str:
    """The metadata socket beside a daemon socket: ``…/daemon.sock`` → ``…/daemon.metadata.sock``."""
    root, ext = os.path.splitext(socket_path)
    return f"{root}.metadata{ext or '.sock'}"


def _int(v) -> Optional[int]:
    return v if isinstance(v, int) and not isinstance(v, bool) else None


def _seq(v):
    """A sequence number: an int, or the decimal string record v1 uses above 2**53 - 1."""
    if isinstance(v, str) and v.isdigit() and len(v) <= 20:
        return v
    return _int(v)


def _word(v, allowed) -> Optional[str]:
    return v if isinstance(v, str) and v in allowed else None


def _name(v, grammar) -> Optional[str]:
    return v if isinstance(v, str) and grammar.match(v) else None


class Projector:
    """Builds metadata records. ``ref`` keys are drawn once per instance (one per daemon run) and never sent.

    ``names`` is the manifest's station names: a ``station.name`` goes out only if it is one of them (and is not the
    record's own key id), otherwise as null. The listener names a station that is not in the manifest by its key id
    (``Listener._name``), so a grammar check alone would let a key id out as a name (🌿's S1 on #201)."""

    def __init__(self, key: Optional[bytes] = None, names=()):
        self._key = key if key is not None else os.urandom(32)
        self.names = frozenset(names)

    def _station(self, st, key_id=None) -> dict:
        name = _name(st.get("name") if isinstance(st, dict) else None, STATION_NAME_RE)
        return {"name": name if name in self.names and name != key_id else None}

    def ref(self, kind: str, ident: str) -> str:
        return hmac.new(self._key, f"{kind}\0{ident}".encode(), hashlib.sha256).hexdigest()[:16]

    def _ident(self, kind: str, v) -> str:
        if not isinstance(v, str) or not v:
            raise ProjectionError(f"{kind} without an identity")
        return self.ref(kind, v)

    def frame(self, r: dict) -> dict:
        fr, times = r.get("frame"), r.get("times")
        if not isinstance(fr, dict) or not isinstance(times, dict):
            raise ProjectionError("frame without frame or times")
        scope = r.get("scope")
        return {
            "ref": self._ident("frame", r.get("idem")),
            "station": self._station(r.get("station"), (r.get("frame") or {}).get("key_id")),
            "stream": _name(r.get("stream"), STREAM_NAME_RE),
            "class": _word(r.get("class"), CLASS_BY_NAME),
            "scope": scope if _word(scope, SCOPES) else _int(scope),
            "frame": {"epoch": _int(fr.get("epoch")), "stream_id": _int(fr.get("stream_id")),
                      "seq": _seq(fr.get("seq")), "kind": _word(fr.get("kind"), KINDS)},
            "times": {k: _int(times.get(k)) for k in TIMES},
            "admission": _word(r.get("admission"), ADMISSIONS),
            "disposition": _word(r.get("disposition"), DISPOSITIONS),
            "dedup": _word(r.get("dedup"), DEDUP),
        }

    def presence(self, r: dict) -> dict:
        return {"ref": self._ident("presence", r.get("key_id")),
                "station": self._station(r.get("station"), r.get("key_id")),
                "state": _word(r.get("state"), PRESENCE_STATES)}

    def fields(self, type_: str, r: dict) -> dict:
        """The metadata fields of one record (without the envelope). Raises ProjectionError."""
        if not isinstance(r, dict):
            raise ProjectionError(f"{_word(type_, PROJECTIONS) or 'unknown'} record is not an object")
        if type_ == "hello":
            sha = r.get("manifest_sha256")
            return {"metadata_only": True, "join_snapshot": r.get("join_snapshot") is True,
                    "manifest_sha256": sha if isinstance(sha, str) and _HEX64_RE.match(sha) else None}
        if type_ == "frame":
            return self.frame(r)
        if type_ == "presence":
            return self.presence(r)
        if type_ == "retract":
            return {"ref": self._ident("frame", r.get("idem")), "reason": _word(r.get("reason"), RETRACT_REASONS)}
        if type_ == "health":
            reasons = r.get("reasons") if isinstance(r.get("reasons"), list) else []
            return {"state": _word(r.get("state"), HEALTH_STATES),
                    "reasons": [x for x in reasons if _word(x, HEALTH_REASONS)],
                    "last_datagram_at": _int(r.get("last_datagram_at"))}
        if type_ == "snapshot":
            entry = r.get("entry")
            if not isinstance(entry, dict) or len(entry) != 1:
                raise ProjectionError("snapshot without one entry")
            if isinstance(entry.get("frame"), dict):
                e = {"frame": self.frame(entry["frame"])}
            elif isinstance(entry.get("presence"), dict):
                e = {"presence": self.presence(entry["presence"])}
            else:
                raise ProjectionError("snapshot entry of an unknown kind")
            return {"snap_seq": _int(r.get("snap_seq")), "entry": e}
        if type_ == "snapshot_end":
            return {"watermark": _int(r.get("watermark")), "count": _int(r.get("count")),
                    "truncated": r.get("truncated") is True, "omitted": _int(r.get("omitted"))}
        if type_ == "fatal":
            return {"reason": _name(r.get("reason"), _REASON_RE)}
        if type_ in ("landing_state", "bye"):
            return {}
        raise ProjectionError(f"{_word(type_, PROJECTIONS) or 'unknown'} record has no metadata projection")

    def record(self, rec: dict) -> dict:
        """A whole record (envelope included) as its metadata record. Raises ProjectionError."""
        if not isinstance(rec, dict):
            raise ProjectionError("record is not an object")
        type_ = rec.get("type")
        seq, run = _int(rec.get("rec_seq")), rec.get("run")
        if seq is None or not isinstance(run, str) or not _RUN_RE.match(run):
            raise ProjectionError(f"{_word(type_, PROJECTIONS) or 'unknown'} record without a rec_seq or run")
        return {"v": META_V, "type": type_, "rec_seq": seq, "run": run, **self.fields(type_, rec)}


PROJECTIONS = frozenset(("hello", "landing_state", "frame", "presence", "retract", "health", "snapshot",
                         "snapshot_end", "fatal", "bye"))

#: The fields each metadata record carries besides the envelope (the README lists the same).
WHITELIST: dict = {
    "hello": ("metadata_only", "join_snapshot", "manifest_sha256"),
    "landing_state": (),
    "frame": ("ref", "station", "stream", "class", "scope", "frame", "times", "admission", "disposition", "dedup"),
    "retract": ("ref", "reason"),
    "presence": ("ref", "station", "state"),
    "health": ("state", "reasons", "last_datagram_at"),
    "snapshot": ("snap_seq", "entry"),
    "snapshot_end": ("watermark", "count", "truncated", "omitted"),
    "bye": (),
    "fatal": ("reason",),
}
