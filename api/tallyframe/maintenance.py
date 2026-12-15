import logging
from uuid import UUID

from . import db
from .pipeline.run import MAX_ATTEMPTS, fail_job
from .plans import STUCK_JOB_MINUTES, UNPAID_UPLOAD_HOURS
from .storage import get_storage, job_prefix
from .worker import enqueue

log = logging.getLogger("tallyframe.maintenance")


def recover_stuck_jobs() -> dict[str, int]:
    retried = failed = 0
    with db.transaction() as conn:
        rows = db.all_rows(
            conn,
            """
            select id, attempts from jobs
            where (status = 'running' and heartbeat_at < now() - make_interval(mins => %s))
               or (status = 'queued' and created_at < now() - interval '2 hours'
                   and coalesce(heartbeat_at, created_at) < now() - interval '1 hour')
            """,
            (STUCK_JOB_MINUTES,),
        )
    for row in rows:
        job_id: UUID = row["id"]
        if row["attempts"] >= MAX_ATTEMPTS:
            fail_job(job_id, "Processing stopped unexpectedly.")
            failed += 1
        else:
            with db.transaction() as conn:
                db.execute(conn, "update jobs set status = 'queued', heartbeat_at = now() where id = %s", (job_id,))
            try:
                enqueue(job_id)
                retried += 1
            except Exception:
                log.exception("Could not requeue %s", job_id)
    return {"retried": retried, "failed": failed}


def expire_results() -> int:
    storage = get_storage()
    with db.transaction() as conn:
        rows = db.all_rows(
            conn, "select id from jobs where expires_at < now() and status = 'succeeded' limit 500"
        )
    for row in rows:
        storage.delete_prefix(job_prefix(str(row["id"])))
        with db.transaction() as conn:
            db.execute(
                conn,
                """
                update jobs set status = 'expired', video_key = null, tracks_key = null, poster_key = null
                where id = %s
                """,
                (row["id"],),
            )
    return len(rows)


def remove_stale_uploads() -> int:
    storage = get_storage()
    with db.transaction() as conn:
        rows = db.all_rows(
            conn,
            """
            select u.id from uploads u
            where u.created_at < now() - make_interval(hours => %s)
              and not exists (
                select 1 from jobs j where j.upload_id = u.id and j.status in ('queued', 'running')
              )
            limit 500
            """,
            (UNPAID_UPLOAD_HOURS,),
        )
        db.execute(
            conn,
            "delete from jobs where status = 'awaiting_payment' and created_at < now() - make_interval(hours => %s)",
            (UNPAID_UPLOAD_HOURS,),
        )
    for row in rows:
        storage.delete_prefix(f"uploads/{row['id']}/")
        with db.transaction() as conn:
            db.execute(conn, "delete from uploads where id = %s", (row["id"],))
    return len(rows)


def prune_auth() -> None:
    with db.transaction() as conn:
        db.execute(conn, "delete from login_tokens where expires_at < now() - interval '1 day'")
        db.execute(conn, "delete from sessions where expires_at < now()")
        db.execute(conn, "delete from rate_limits where window_start < now() - interval '1 day'")


def run_all() -> dict[str, int]:
    result = recover_stuck_jobs()
    result["expired"] = expire_results()
    result["uploads_removed"] = remove_stale_uploads()
    prune_auth()
    return result
