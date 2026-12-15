import gzip
import hashlib
import hmac
import json
import logging
import pickle
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from ..config import get_settings
from ..storage import get_storage

log = logging.getLogger("tallyframe.checkpoint")

VERSION = 1
MAC_SIZE = 32


@dataclass
class Checkpoint:
    frame: int
    builder: Any
    next_track_id: int


def prefix(job_id: UUID) -> str:
    return f"jobs/{job_id}/checkpoint/"


def _key(job_id: UUID) -> str:
    return prefix(job_id) + "state.bin"


def _mac(data: bytes) -> bytes:
    secret = get_settings().secret_key or "dev-secret"
    return hmac.new(f"checkpoint:{secret}".encode(), data, hashlib.sha256).digest()


def fingerprint(**parts: Any) -> str:
    return hashlib.sha256(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()


def save(job_id: UUID, fp: str, frame: int, builder: Any, next_track_id: int) -> None:
    state = {"version": VERSION, "fingerprint": fp, "frame": frame, "builder": builder, "next_track_id": next_track_id}
    data = gzip.compress(pickle.dumps(state, protocol=pickle.HIGHEST_PROTOCOL), compresslevel=3)
    get_storage().put_bytes(_key(job_id), _mac(data) + data, "application/octet-stream")


def load(job_id: UUID, fp: str) -> Checkpoint | None:
    storage = get_storage()
    key = _key(job_id)
    if not storage.size(key):
        return None
    try:
        blob = storage.get_bytes(key)
        mac, data = blob[:MAC_SIZE], blob[MAC_SIZE:]
        if not hmac.compare_digest(mac, _mac(data)):
            log.warning("Ignoring checkpoint for %s with a bad signature", job_id)
            return None
        state = pickle.loads(gzip.decompress(data))
    except Exception:
        log.exception("Ignoring unreadable checkpoint for %s", job_id)
        return None
    if state.get("version") != VERSION or state.get("fingerprint") != fp:
        log.info("Ignoring checkpoint for %s made with different inputs", job_id)
        return None
    return Checkpoint(frame=int(state["frame"]), builder=state["builder"], next_track_id=int(state["next_track_id"]))


def clear(job_id: UUID) -> None:
    try:
        get_storage().delete_prefix(prefix(job_id))
    except Exception:
        log.exception("Could not delete checkpoint for %s", job_id)
