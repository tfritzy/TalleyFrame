import gzip
import hmac
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse
from uuid import UUID, uuid4

from . import billing, counting, db, quota
from .auth import User
from .config import get_settings
from .emails import send_results_ready
from .models import MODELS, JobSettings, parse_settings
from .pipeline.media import MediaError, probe
from .plans import MAX_UPLOAD_BYTES, PAY_PER_VIDEO, PLANS
from .pricing import Quote, quote
from .security import sign
from .storage import LocalStorage, get_storage, job_prefix, upload_key
from .streams import validate_stream_url

ACTIVE_STATUSES = ("queued", "running")
VIDEO_TYPES = ("video/", "application/octet-stream")


class JobError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


def access_token(job_id: UUID | str) -> str:
    return sign(f"job:{job_id}")[:40]


def token_matches(job_id: UUID | str, token: str | None) -> bool:
    return bool(token) and hmac.compare_digest(access_token(job_id), token or "")


def results_url(job_id: UUID | str) -> str:
    return f"{get_settings().public_url}/r/{job_id}?key={access_token(job_id)}"


def _clean_name(raw: str) -> str:
    name = " ".join(Path(raw).stem.replace("_", " ").split())
    return name[:120] or "Untitled video"


def create_upload(user: User | None, filename: str, size: int, content_type: str) -> dict:
    if size <= 0:
        raise JobError("That file is empty.")
    if size > MAX_UPLOAD_BYTES:
        raise JobError(f"Videos can be up to {MAX_UPLOAD_BYTES // (1024 ** 3)} GB.")
    ctype = content_type or "application/octet-stream"
    if not ctype.startswith(VIDEO_TYPES):
        raise JobError("Choose a video file.")
    upload_id = uuid4()
    key = upload_key(str(upload_id), filename)
    with db.transaction() as conn:
        db.execute(
            conn,
            """
            insert into uploads (id, user_id, object_key, filename, size_bytes, content_type)
            values (%s, %s, %s, %s, %s, %s)
            """,
            (upload_id, user.id if user else None, key, filename[:255], size, ctype),
        )
    return {
        "id": str(upload_id),
        "upload_url": get_storage().upload_url(key, ctype),
        "headers": {"Content-Type": ctype},
    }


def _upload_for(conn: db.Conn, upload_id: UUID, user: User | None) -> db.Row:
    row = db.one(conn, "select * from uploads where id = %s", (upload_id,))
    if row is None:
        raise JobError("Upload not found.", 404)
    if row["user_id"] is not None and (user is None or row["user_id"] != user.id):
        raise JobError("Upload not found.", 404)
    return row


def _source_for_probe(key: str) -> str:
    storage = get_storage()
    if isinstance(storage, LocalStorage):
        return str(storage.path(key))
    return storage.download_url(key)


def complete_upload(upload_id: UUID, user: User | None) -> dict:
    with db.transaction() as conn:
        row = _upload_for(conn, upload_id, user)
    if row["status"] == "ready":
        return upload_view(row)
    storage = get_storage()
    if storage.size(row["object_key"]) is None:
        raise JobError("The upload didn't finish. Try again.")
    try:
        info = probe(_source_for_probe(row["object_key"]))
    except MediaError as exc:
        with db.transaction() as conn:
            db.execute(conn, "update uploads set status = 'failed' where id = %s", (upload_id,))
        raise JobError(str(exc)) from exc
    with db.transaction() as conn:
        updated = db.one(
            conn,
            """
            update uploads set status = 'ready', duration_seconds = %s, width = %s, height = %s, fps = %s,
                completed_at = now()
            where id = %s returning *
            """,
            (info.duration, info.width, info.height, info.fps, upload_id),
        )
    assert updated is not None
    return upload_view(updated)


def upload_view(row: db.Row) -> dict:
    return {
        "id": str(row["id"]),
        "filename": row["filename"],
        "size_bytes": row["size_bytes"],
        "status": row["status"],
        "duration_seconds": row["duration_seconds"],
        "width": row["width"],
        "height": row["height"],
        "fps": row["fps"],
    }


def _ready_upload(conn: db.Conn, upload_id: Any, user: User | None) -> db.Row:
    try:
        uid = UUID(str(upload_id))
    except ValueError as exc:
        raise JobError("Upload not found.", 404) from exc
    row = _upload_for(conn, uid, user)
    if row["status"] != "ready":
        raise JobError("The upload isn't ready yet.")
    in_use = db.one(conn, "select id from jobs where upload_id = %s and status <> 'awaiting_payment'", (uid,))
    if in_use:
        raise JobError("This upload was already used. Upload the video again to count it with new settings.")
    return row


def _parse(payload: dict) -> JobSettings:
    try:
        return parse_settings(payload.get("settings") or {})
    except ValueError as exc:
        raise JobError(str(exc)) from exc


def build_quote(payload: dict, user: User | None) -> tuple[Quote, JobSettings, dict]:
    settings = _parse(payload)
    if payload.get("stream_url"):
        minutes = int(payload.get("stream_minutes") or 0)
        if minutes <= 0:
            raise JobError("Choose how long to record.")
        return quote(minutes * 60, settings), settings, {"source": "stream"}
    with db.transaction() as conn:
        upload = _ready_upload(conn, payload.get("upload_id"), user)
    return quote(float(upload["duration_seconds"]), settings), settings, {"source": "upload", "upload": upload}


def quote_view(q: Quote, user: User | None) -> dict:
    data = q.to_json()
    if user is not None:
        plan = quota.plan_for(user)
        with db.transaction() as conn:
            bal = quota.balance(conn, user)
        data["account"] = {
            "plan": plan.id,
            "available_minutes": bal.available / 10,
            "enough": q.billable_tenths <= bal.available,
            "within_length_limit": q.duration_seconds <= plan.max_video_seconds,
            "max_video_seconds": plan.max_video_seconds,
        }
    data["pay_per_video"] = {
        "cents": q.pay_per_video_cents,
        "within_length_limit": q.duration_seconds <= PAY_PER_VIDEO.max_video_seconds,
    }
    return data


def _check_limits(conn: db.Conn, user: User, q: Quote, source: str, stream_minutes: int) -> None:
    plan = quota.plan_for(user)
    if source == "stream":
        if not plan.streams:
            raise JobError("Live streams are available on paid plans.", 402)
        if stream_minutes > plan.max_stream_minutes:
            raise JobError(f"Your plan records up to {plan.max_stream_minutes} minutes per stream.")
    elif q.duration_seconds > plan.max_video_seconds + 0.5:
        limit = plan.max_video_seconds
        text = f"{limit // 60} minute" if limit < 3600 else f"{limit // 3600} hour"
        suffix = "" if limit in (60, 3600) else "s"
        raise JobError(f"Your plan handles videos up to {text}{suffix} long.", 402)
    active = db.one(
        conn, "select count(*) as n from jobs where user_id = %s and status in ('queued', 'running')", (user.id,)
    )
    if active and active["n"] >= plan.concurrent_jobs:
        raise JobError(
            f"You can run {plan.concurrent_jobs} count{'s' if plan.concurrent_jobs > 1 else ''} at a time. "
            "Wait for one to finish.",
            429,
        )


def create_job(user: User, payload: dict) -> db.Row:
    q, settings, source = build_quote(payload, user)
    stream_url = None
    stream_minutes = 0
    if source["source"] == "stream":
        try:
            stream_url = validate_stream_url(str(payload["stream_url"]))
        except ValueError as exc:
            raise JobError(str(exc)) from exc
        stream_minutes = int(payload.get("stream_minutes") or 0)
        name = str(payload.get("name") or "").strip()[:120] or f"Stream from {urlparse(stream_url).hostname}"
    else:
        name = str(payload.get("name") or "").strip()[:120] or _clean_name(source["upload"]["filename"])
    job_id = uuid4()
    with db.transaction() as conn:
        db.one(conn, "select id from users where id = %s for update", (user.id,))
        _check_limits(conn, user, q, source["source"], stream_minutes)
        try:
            row = db.one(
                conn,
                """
                insert into jobs (id, user_id, upload_id, source, stream_url, stream_minutes, name, settings,
                    status, multiplier, billable_tenths, billing, duration_seconds)
                values (%s, %s, %s, %s, %s, %s, %s, %s, 'queued', %s, %s, 'plan', %s)
                returning *
                """,
                (
                    job_id,
                    user.id,
                    source["upload"]["id"] if source["source"] == "upload" else None,
                    source["source"],
                    stream_url,
                    stream_minutes or None,
                    name,
                    db.json_value(settings.to_json()),
                    q.multiplier,
                    q.billable_tenths,
                    q.duration_seconds if source["source"] == "upload" else None,
                ),
            )
            quota.reserve(conn, user, job_id, q.billable_tenths)
        except quota.QuotaError as exc:
            raise JobError(str(exc), 402) from exc
    assert row is not None
    from .worker import enqueue

    enqueue(job_id)
    return row


def create_paid_job(payload: dict, email: str) -> dict:
    q, settings, source = build_quote(payload, None)
    if source["source"] != "upload":
        raise JobError("Live streams need an account on a paid plan.")
    if q.duration_seconds > PAY_PER_VIDEO.max_video_seconds + 0.5:
        raise JobError(f"Pay per video handles videos up to {PAY_PER_VIDEO.max_video_seconds // 3600} hours long.")
    upload = source["upload"]
    name = str(payload.get("name") or "").strip()[:120] or _clean_name(upload["filename"])
    job_id = uuid4()
    with db.transaction() as conn:
        db.execute(
            conn,
            "delete from jobs where upload_id = %s and status = 'awaiting_payment'",
            (upload["id"],),
        )
        db.execute(
            conn,
            """
            insert into jobs (id, upload_id, source, name, settings, status, multiplier, billable_tenths,
                billing, email, amount_cents, duration_seconds)
            values (%s, %s, 'upload', %s, %s, 'awaiting_payment', %s, %s, 'payment', %s, %s, %s)
            """,
            (
                job_id,
                upload["id"],
                name,
                db.json_value(settings.to_json()),
                q.multiplier,
                q.billable_tenths,
                email,
                q.pay_per_video_cents,
                q.duration_seconds,
            ),
        )
    settings_cfg = get_settings()
    if settings_cfg.stripe_enabled:
        try:
            session_id, url = billing.video_checkout_url(
                job_id, name, q.billable_minutes, q.pay_per_video_cents, email
            )
        except billing.BillingError as exc:
            raise JobError(str(exc), 503) from exc
        with db.transaction() as conn:
            db.execute(conn, "update jobs set stripe_checkout_id = %s where id = %s", (session_id, job_id))
    elif settings_cfg.is_dev:
        url = f"{settings_cfg.public_url}/api/v1/_dev/checkout/{job_id}"
    else:
        raise JobError("Payments aren't available right now. Please try again later.", 503)
    return {"job_id": str(job_id), "access_key": access_token(job_id), "checkout_url": url}


def mark_paid(job_id: UUID, checkout_id: str | None, payment_intent: str | None, amount: int | None) -> None:
    with db.transaction() as conn:
        row = db.one(
            conn,
            """
            update jobs set status = 'queued', stripe_checkout_id = coalesce(%s, stripe_checkout_id),
                stripe_payment_intent = %s, amount_cents = coalesce(%s, amount_cents)
            where id = %s and status = 'awaiting_payment'
            returning id, email, name
            """,
            (checkout_id, payment_intent, amount, job_id),
        )
    if row is None:
        return
    from .worker import enqueue

    enqueue(job_id)


def get_job(job_id: Any, user: User | None, token: str | None) -> db.Row:
    try:
        jid = UUID(str(job_id))
    except ValueError as exc:
        raise JobError("Not found.", 404) from exc
    with db.transaction() as conn:
        row = db.one(conn, "select * from jobs where id = %s", (jid,))
    if row is None:
        raise JobError("Not found.", 404)
    owner = user is not None and row["user_id"] == user.id
    if not owner and not token_matches(jid, token):
        raise JobError("Not found.", 404)
    return row


def list_jobs(user: User, limit: int = 50, before: datetime | None = None) -> list[db.Row]:
    with db.transaction() as conn:
        return db.all_rows(
            conn,
            """
            select * from jobs where user_id = %s and created_at < %s
            order by created_at desc limit %s
            """,
            (user.id, before or datetime.now(timezone.utc) + timedelta(days=1), min(max(limit, 1), 100)),
        )


def _model_label(settings: dict) -> str:
    info = MODELS.get(settings.get("model", ""))
    return info.name if info else ""


def job_view(row: db.Row, include_urls: bool = True) -> dict:
    storage = get_storage()
    settings = row["settings"]
    data: dict[str, Any] = {
        "id": str(row["id"]),
        "name": row["name"],
        "source": row["source"],
        "stream_url": row["stream_url"],
        "stream_minutes": row["stream_minutes"],
        "status": row["status"],
        "step": row["step"],
        "progress": round(float(row["progress"] or 0), 4),
        "message": row["message"],
        "settings": settings,
        "model_name": _model_label(settings),
        "regions": row["regions"],
        "duration_seconds": row["duration_seconds"],
        "billable_minutes": (row["billable_tenths"] or 0) / 10,
        "multiplier": row["multiplier"],
        "billing": row["billing"],
        "amount_cents": row["amount_cents"],
        "refunded": row["refunded_at"] is not None,
        "width": row["width"],
        "height": row["height"],
        "fps": row["fps"],
        "summary": row["summary"],
        "created_at": row["created_at"].isoformat(),
        "finished_at": row["finished_at"].isoformat() if row["finished_at"] else None,
        "expires_at": row["expires_at"].isoformat() if row["expires_at"] else None,
        "urls": {},
    }
    if include_urls and row["status"] != "expired":
        urls: dict[str, str] = {}
        if row["video_key"]:
            urls["video"] = storage.download_url(row["video_key"])
        if row["poster_key"]:
            urls["poster"] = storage.download_url(row["poster_key"])
        if row["tracks_key"]:
            urls["tracks"] = storage.download_url(row["tracks_key"])
        data["urls"] = urls
    return data


def update_regions(row: db.Row, raw: Any) -> list[dict]:
    try:
        regions = counting.parse_regions(raw)
    except ValueError as exc:
        raise JobError(str(exc)) from exc
    value = [r.to_json() for r in regions]
    with db.transaction() as conn:
        db.execute(conn, "update jobs set regions = %s where id = %s", (db.json_value(value), row["id"]))
    return value


def load_tracks(row: db.Row) -> dict:
    if not row["tracks_key"]:
        raise JobError("Results aren't ready yet.", 409)
    raw = get_storage().get_bytes(row["tracks_key"])
    try:
        raw = gzip.decompress(raw)
    except OSError:
        pass
    return json.loads(raw)


def counts(row: db.Row, regions_raw: Any | None) -> dict:
    data = load_tracks(row)
    try:
        regions = counting.parse_regions(row["regions"] if regions_raw is None else regions_raw)
    except ValueError as exc:
        raise JobError(str(exc)) from exc
    events = counting.compute_events(data, regions)
    return {
        "regions": [r.to_json() for r in regions],
        "totals": counting.totals(data, regions, events),
        "events": [e.to_json() for e in events],
    }


def delete_job(row: db.Row) -> None:
    if row["status"] in ACTIVE_STATUSES:
        raise JobError("Wait for this count to finish before deleting it.", 409)
    get_storage().delete_prefix(job_prefix(str(row["id"])))
    with db.transaction() as conn:
        db.execute(conn, "delete from jobs where id = %s", (row["id"],))


def notify_ready(row: db.Row) -> None:
    if row["billing"] == "payment" and row["email"]:
        send_results_ready(row["email"], row["name"], results_url(row["id"]))
        return
    if row["user_id"] is None or row["source"] == "upload" and (row["duration_seconds"] or 0) < 120:
        return
    with db.transaction() as conn:
        owner = db.one(conn, "select email from users where id = %s", (row["user_id"],))
    if owner:
        send_results_ready(owner["email"], row["name"], f"{get_settings().public_url}/jobs/{row['id']}", shareable=False)


def retention_days(row: db.Row, user_plan: str | None) -> int:
    if row["billing"] == "payment" or not user_plan:
        return PAY_PER_VIDEO.retention_days
    return PLANS.get(user_plan, PLANS["free"]).retention_days
