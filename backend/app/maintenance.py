import logging
from datetime import timedelta

from .config import get_settings
from .db import iso, now, transaction
from .dispatch import dispatch
from .storage import get_storage

log = logging.getLogger("tallyframe.maintenance")

REDISPATCH_AFTER = timedelta(minutes=10)
UPLOAD_TTL = timedelta(days=1)


def reclaim_stale() -> list[str]:
    settings = get_settings()
    cutoff = iso(now() - timedelta(seconds=settings.stale_job_seconds))
    redispatch_cutoff = iso(now() - REDISPATCH_AFTER)
    to_dispatch: list[str] = []
    failed_single: list[str] = []
    with transaction() as conn:
        stale = conn.execute(
            "SELECT id, attempts, billing FROM jobs WHERE status = 'running' AND (heartbeat_at IS NULL OR heartbeat_at < ?)",
            (cutoff,),
        ).fetchall()
        for row in stale:
            if row["attempts"] >= settings.max_job_attempts:
                conn.execute(
                    "UPDATE jobs SET status = 'failed', stage = 'failed', error = ?, finished_at = ?, "
                    "estimated_seconds = 0, expires_at = ? WHERE id = ?",
                    ("Processing stopped unexpectedly. You weren't charged for it.", iso(now()),
                     iso(now() + timedelta(days=3)), row["id"]),
                )
                log.warning("Job %s failed after %s attempts", row["id"], row["attempts"])
                if row["billing"] == "single":
                    failed_single.append(row["id"])
            else:
                conn.execute(
                    "UPDATE jobs SET status = 'queued', stage = 'queued', progress = 0, processed_seconds = 0 WHERE id = ?",
                    (row["id"],),
                )
                to_dispatch.append(row["id"])
        lost = conn.execute(
            "SELECT id FROM jobs WHERE status = 'queued' AND (dispatched_at IS NULL OR dispatched_at < ?)",
            (redispatch_cutoff,),
        ).fetchall()
        to_dispatch.extend(row["id"] for row in lost if row["id"] not in to_dispatch)
    if failed_single:
        from .single import after_single_job

        for job_id in failed_single:
            after_single_job(job_id, "failed")
    for job_id in to_dispatch:
        try:
            dispatch(job_id)
            log.warning("Re-dispatched job %s", job_id)
        except Exception:
            log.exception("Couldn't re-dispatch %s", job_id)
    return to_dispatch


def cleanup_expired() -> int:
    storage = get_storage()
    moment = iso(now())
    upload_cutoff = iso(now() - UPLOAD_TTL)
    with transaction() as conn:
        jobs = conn.execute(
            "SELECT id, video_key, thumbnail_key, tracks_key, source_key FROM jobs WHERE expires_at IS NOT NULL "
            "AND expires_at < ? AND (video_key IS NOT NULL OR thumbnail_key IS NOT NULL OR tracks_key IS NOT NULL "
            "OR source_key IS NOT NULL)",
            (moment,),
        ).fetchall()
        uploads = conn.execute(
            "SELECT id, storage_key FROM uploads WHERE used_at IS NULL AND created_at < ?", (upload_cutoff,)
        ).fetchall()
    removed = 0
    for row in jobs:
        for key in (row["video_key"], row["thumbnail_key"], row["tracks_key"], row["source_key"]):
            if key:
                try:
                    storage.delete(key)
                except Exception:
                    log.warning("Couldn't delete %s", key)
        with transaction() as conn:
            conn.execute(
                "UPDATE jobs SET video_key = NULL, thumbnail_key = NULL, tracks_key = NULL, source_key = NULL WHERE id = ?", (row["id"],)
            )
        removed += 1
    for row in uploads:
        try:
            storage.delete(row["storage_key"])
        except Exception:
            log.warning("Couldn't delete upload %s", row["storage_key"])
        with transaction() as conn:
            conn.execute("DELETE FROM uploads WHERE id = ?", (row["id"],))
    with transaction() as conn:
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (moment,))
        conn.execute("DELETE FROM login_tokens WHERE expires_at < ?", (moment,))
    return removed


def run_maintenance() -> dict:
    from .single import expire_unpaid

    return {"redispatched": reclaim_stale(), "unpaid_closed": expire_unpaid(), "expired": cleanup_expired()}
