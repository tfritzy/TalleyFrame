import json
import logging
from datetime import timedelta
from pathlib import Path

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .auth import client_ip, create_login_link, find_or_create_user, normalize_email, optional_user
from .config import get_settings
from .db import connection, iso, now, transaction
from .dispatch import dispatch
from .email_sender import button, send_email
from .jobs import VIDEO_EXTENSIONS, _probe_upload, validate_options
from .media import InvalidMedia
from .plans import SINGLE_VIDEO, single_video_price_cents
from .ratelimit import limiter
from .security import hash_token, new_id, new_token
from .storage import get_storage
from .users import User

log = logging.getLogger("tallyframe.single")
router = APIRouter(prefix="/api/single", tags=["single video"])

CHECKOUT_MINUTES = 120
UNPAID_TTL = timedelta(hours=3)
RESULTS_LINK_LIFETIME = timedelta(days=3)


class SingleUploadRequest(BaseModel):
    filename: str
    size_bytes: int = Field(gt=0)
    content_type: str = "video/mp4"


class QuoteRequest(BaseModel):
    upload_id: str
    upload_token: str | None = None
    model_id: str = "everyday"
    classes: list[str] = Field(default_factory=list)
    prompts: list[str] = Field(default_factory=list)
    confidence: float = 0.35
    detail: str = "standard"
    annotate: bool = False


class SingleCheckoutRequest(QuoteRequest):
    email: str | None = None


def _max_bytes() -> int:
    return SINGLE_VIDEO["max_upload_mb"] * 1024 * 1024


@router.post("/uploads")
def create_single_upload(body: SingleUploadRequest, request: Request, user: User | None = Depends(optional_user)) -> dict:
    filename = Path(body.filename).name[:200] or "video.mp4"
    extension = Path(filename).suffix.lower()
    if extension not in VIDEO_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Please upload a video file such as MP4, MOV, MKV or WebM.")
    if body.size_bytes > _max_bytes():
        raise HTTPException(status_code=413, detail=f"Single videos can be up to {SINGLE_VIDEO['max_upload_mb']} MB.")
    if user is None and not limiter.allow(f"single-upload:{client_ip(request)}", 10, 3600):
        raise HTTPException(status_code=429, detail="Too many uploads. Please wait a bit and try again.")
    content_type = body.content_type if body.content_type.startswith("video/") else "application/octet-stream"
    upload_id = new_id("upl")
    token = None if user else new_token()
    owner = user.id if user else "guest"
    key = f"uploads/{owner}/{upload_id}{extension}"
    with transaction() as conn:
        conn.execute(
            "INSERT INTO uploads (id, user_id, guest_token_hash, storage_key, filename, size_bytes, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (upload_id, user.id if user else None, hash_token(token) if token else None, key, filename,
             body.size_bytes, iso(now())),
        )
    signed = get_storage().presign_put(key, content_type)
    return {"upload_id": upload_id, "upload_token": token, "url": signed["url"], "headers": signed["headers"]}


def _find_upload(body: QuoteRequest, user: User | None):
    with connection() as conn:
        upload = conn.execute("SELECT * FROM uploads WHERE id = ?", (body.upload_id,)).fetchone()
    if upload is None:
        raise HTTPException(status_code=404, detail="Upload not found.")
    owns = user is not None and upload["user_id"] == user.id
    holds_token = bool(body.upload_token and upload["guest_token_hash"]) and hash_token(body.upload_token or "") == upload["guest_token_hash"]
    allowed = owns or holds_token
    if not allowed:
        raise HTTPException(status_code=404, detail="Upload not found.")
    if upload["used_at"]:
        raise HTTPException(status_code=409, detail="That upload was already used.")
    return upload


def _quote(body: QuoteRequest, user: User | None) -> tuple:
    spec, options = validate_options(
        None, body.model_id, body.classes, body.prompts, body.confidence, body.annotate, body.detail
    )
    upload = _find_upload(body, user)
    size = get_storage().size(upload["storage_key"])
    if size is None:
        raise HTTPException(status_code=409, detail="The upload hasn't finished yet.")
    if size > _max_bytes():
        get_storage().delete(upload["storage_key"])
        raise HTTPException(status_code=413, detail=f"Single videos can be up to {SINGLE_VIDEO['max_upload_mb']} MB.")
    try:
        probe = _probe_upload(upload["storage_key"])
    except InvalidMedia as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if probe.duration > SINGLE_VIDEO["max_video_minutes"] * 60 + 1:
        raise HTTPException(
            status_code=413,
            detail=f"Single videos can be up to {SINGLE_VIDEO['max_video_minutes']} minutes. "
                   f"This one is {probe.duration / 60:.1f} minutes.",
        )
    options["video_seconds"] = round(probe.duration, 2)
    billable = probe.duration * options["multiplier"]
    price = single_video_price_cents(billable)
    quote = {
        "video_seconds": round(probe.duration, 2),
        "multiplier": options["multiplier"],
        "billable_minutes": round(billable / 60, 2),
        "price_cents": price,
        "minimum_applied": price == SINGLE_VIDEO["minimum_cents"],
        "model_name": spec.name,
    }
    return spec, options, upload, billable, quote


@router.post("/quote")
def quote(body: QuoteRequest, user: User | None = Depends(optional_user)) -> dict:
    return _quote(body, user)[4]


@router.post("/checkout")
def checkout(body: SingleCheckoutRequest, request: Request, user: User | None = Depends(optional_user)) -> dict:
    settings = get_settings()
    if not settings.stripe_secret_key or not settings.stripe_webhook_secret:
        raise HTTPException(status_code=503, detail="Payments aren't switched on yet.")
    email = user.email if user else normalize_email(body.email or "")
    if user is None and not limiter.allow(f"single-checkout:{client_ip(request)}", 20, 3600):
        raise HTTPException(status_code=429, detail="Too many attempts. Please wait a bit and try again.")
    spec, options, upload, billable, quoted = _quote(body, user)
    job_id = new_id("job")
    with transaction() as conn:
        owner = conn.execute("SELECT * FROM users WHERE id = ?", (user.id,)).fetchone() if user else find_or_create_user(conn, email)
        claimed = conn.execute(
            "UPDATE uploads SET used_at = ?, user_id = ? WHERE id = ? AND used_at IS NULL",
            (iso(now()), owner["id"], upload["id"]),
        )
        if claimed.rowcount == 0:
            raise HTTPException(status_code=409, detail="That upload was already used.")
        conn.execute(
            "INSERT INTO jobs (id, user_id, status, stage, source_type, source_name, source_key, model_id, "
            "options_json, estimated_seconds, billing, price_cents, created_at) "
            "VALUES (?, ?, 'awaiting_payment', 'awaiting_payment', 'upload', ?, ?, ?, ?, ?, 'single', ?, ?)",
            (job_id, owner["id"], upload["filename"], upload["storage_key"], spec.id, json.dumps(options),
             billable, quoted["price_cents"], iso(now())),
        )
    stripe.api_key = settings.stripe_secret_key
    base = settings.public_base_url
    success = f"{base}/jobs/{job_id}?paid=1" if user else f"{base}/single/thanks?job={job_id}"
    minutes_label = f"{quoted['video_seconds'] / 60:.1f}".rstrip("0").rstrip(".")
    params: dict = {
        "mode": "payment",
        "line_items": [{
            "price_data": {
                "currency": "usd",
                "unit_amount": quoted["price_cents"],
                "product_data": {"name": f"Count objects in {upload['filename'][:80]} ({minutes_label} min, {spec.name})"},
            },
            "quantity": 1,
        }],
        "client_reference_id": owner["id"],
        "metadata": {"kind": "video", "job_id": job_id, "user_id": owner["id"]},
        "payment_intent_data": {"metadata": {"kind": "video", "job_id": job_id}},
        "success_url": success,
        "cancel_url": f"{base}/single?cancelled={job_id}",
        "expires_at": int((now() + timedelta(minutes=CHECKOUT_MINUTES)).timestamp()),
    }
    if owner["stripe_customer_id"]:
        params["customer"] = owner["stripe_customer_id"]
    else:
        params["customer_email"] = email
    try:
        session = stripe.checkout.Session.create(**params)
    except stripe.StripeError as error:
        log.exception("Single video checkout failed")
        _abandon(job_id, "We couldn't start checkout.")
        raise HTTPException(status_code=502, detail="We couldn't start checkout. Please try again.") from error
    with transaction() as conn:
        conn.execute("UPDATE jobs SET checkout_id = ? WHERE id = ?", (session.id, job_id))
    return {"url": session.url, "job_id": job_id, "price_cents": quoted["price_cents"]}


def _abandon(job_id: str, reason: str) -> None:
    with transaction() as conn:
        conn.execute(
            "UPDATE jobs SET status = 'cancelled', stage = 'cancelled', error = ?, estimated_seconds = 0, "
            "finished_at = ?, expires_at = ? WHERE id = ? AND status = 'awaiting_payment'",
            (reason, iso(now()), iso(now()), job_id),
        )


def _value(obj, key: str):
    try:
        return obj[key]
    except (KeyError, TypeError):
        return None


def refund(job_id: str) -> bool:
    with connection() as conn:
        row = conn.execute("SELECT payment_intent, refunded_at FROM jobs WHERE id = ?", (job_id,)).fetchone()
    if row is None or not row["payment_intent"] or row["refunded_at"]:
        return False
    settings = get_settings()
    stripe.api_key = settings.stripe_secret_key
    try:
        stripe.Refund.create(payment_intent=row["payment_intent"], metadata={"job_id": job_id},
                             idempotency_key=f"refund-{job_id}")
    except stripe.StripeError:
        log.exception("Refund failed for %s", job_id)
        return False
    with transaction() as conn:
        conn.execute("UPDATE jobs SET refunded_at = ? WHERE id = ?", (iso(now()), job_id))
    return True


def apply_paid_checkout(session) -> None:
    metadata = _value(session, "metadata") or {}
    job_id = _value(metadata, "job_id")
    if not job_id or _value(session, "payment_status") != "paid":
        return
    payment_intent = _value(session, "payment_intent")
    with transaction() as conn:
        row = conn.execute("SELECT status, checkout_id FROM jobs WHERE id = ?", (job_id,)).fetchone()
        if row is None:
            log.warning("Paid checkout for unknown job %s", job_id)
            return
        conn.execute(
            "UPDATE jobs SET payment_intent = COALESCE(payment_intent, ?) WHERE id = ?", (payment_intent, job_id)
        )
        started = conn.execute(
            "UPDATE jobs SET status = 'queued', stage = 'queued', created_at = ? WHERE id = ? AND status = 'awaiting_payment'",
            (iso(now()), job_id),
        ).rowcount
        customer = _value(session, "customer")
        if customer:
            conn.execute(
                "UPDATE users SET stripe_customer_id = COALESCE(stripe_customer_id, ?) "
                "WHERE id = (SELECT user_id FROM jobs WHERE id = ?)",
                (customer, job_id),
            )
    if started:
        dispatch(job_id)
    elif row["status"] == "cancelled":
        refund(job_id)


def apply_expired_checkout(session) -> None:
    job_id = _value(_value(session, "metadata") or {}, "job_id")
    if job_id:
        _abandon(job_id, "Payment wasn't completed.")


def after_single_job(job_id: str, status: str) -> None:
    refunded = False
    if status == "failed":
        refunded = refund(job_id)
    with connection() as conn:
        row = conn.execute(
            "SELECT jobs.*, users.email FROM jobs JOIN users ON users.id = jobs.user_id WHERE jobs.id = ?", (job_id,)
        ).fetchone()
    if row is None or status == "cancelled":
        return
    settings = get_settings()
    link = create_login_link(row["email"], f"/jobs/{job_id}", RESULTS_LINK_LIFETIME)
    name = row["source_name"]
    if status == "succeeded":
        result = json.loads(row["result_json"] or "{}")
        top = ", ".join(f"{item['total']} {item['name']}" for item in (result.get("classes") or [])[:5]) or "nothing we could see"
        subject = f"Your count for {name} is ready"
        text = f"We counted {top} in {name}.\n\nSee the full results, draw lines and zones, and download CSVs:\n{link}\n\nThe link signs you in and works for 3 days."
        html = (f"<p>We counted <b>{top}</b> in {name}.</p><p>See the full results, draw lines and zones, and download CSVs.</p>"
                + button(link, "Open results") + "<p style=\"color:#666\">The link signs you in and works for 3 days.</p>")
    else:
        money = "We've refunded your payment." if refunded else f"Reply to this email or write to {settings.support_email} and we'll refund you."
        subject = f"We couldn't count {name}"
        text = f"Something went wrong counting {name}: {row['error']}\n\n{money}\n\nDetails: {link}"
        html = f"<p>Something went wrong counting {name}: {row['error']}</p><p>{money}</p>" + button(link, "See details")
    try:
        send_email(row["email"], subject, text, html)
    except Exception:
        log.exception("Couldn't email results for %s", job_id)


def expire_unpaid() -> int:
    cutoff = iso(now() - UNPAID_TTL)
    with transaction() as conn:
        rows = conn.execute(
            "SELECT id FROM jobs WHERE status = 'awaiting_payment' AND created_at < ?", (cutoff,)
        ).fetchall()
    for row in rows:
        _abandon(row["id"], "Payment wasn't completed.")
    return len(rows)

