import logging
from datetime import datetime, timezone

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .auth import require_user
from .config import get_settings
from .db import connection, iso, now, transaction
from .plans import MINUTE_PACK, PAID_PLANS
from .users import User

log = logging.getLogger("tallyframe.billing")
router = APIRouter(prefix="/api/billing", tags=["billing"])

ACTIVE_STATUSES = {"active", "trialing", "past_due"}


class CheckoutRequest(BaseModel):
    plan: str


class MinutesRequest(BaseModel):
    packs: int = Field(default=1, ge=1, le=20)


def _configure() -> None:
    settings = get_settings()
    if not settings.billing_enabled:
        raise HTTPException(status_code=503, detail="Payments aren't switched on yet.")
    stripe.api_key = settings.stripe_secret_key


def price_for_plan(plan_id: str) -> str:
    settings = get_settings()
    return {"starter": settings.stripe_price_starter, "pro": settings.stripe_price_pro}[plan_id]


def plan_for_price(price_id: str | None) -> str | None:
    settings = get_settings()
    mapping = {settings.stripe_price_starter: "starter", settings.stripe_price_pro: "pro"}
    return mapping.get(price_id or "")


@router.post("/checkout")
def create_checkout(body: CheckoutRequest, user: User = Depends(require_user)) -> dict:
    _configure()
    if body.plan not in PAID_PLANS:
        raise HTTPException(status_code=422, detail="Unknown plan.")
    if user.plan_id in PAID_PLANS and user.subscription_status in ACTIVE_STATUSES:
        raise HTTPException(status_code=409, detail="You already have a subscription. Use Manage billing to change it.")
    base = get_settings().public_base_url
    params: dict = {
        "mode": "subscription",
        "line_items": [{"price": price_for_plan(body.plan), "quantity": 1}],
        "client_reference_id": user.id,
        "success_url": f"{base}/account?checkout=success",
        "cancel_url": f"{base}/pricing?checkout=cancelled",
        "allow_promotion_codes": True,
        "metadata": {"user_id": user.id, "plan": body.plan},
        "subscription_data": {"metadata": {"user_id": user.id, "plan": body.plan}},
    }
    if user.stripe_customer_id:
        params["customer"] = user.stripe_customer_id
    else:
        params["customer_email"] = user.email
    try:
        session = stripe.checkout.Session.create(**params)
    except stripe.StripeError as error:
        log.exception("Checkout failed")
        raise HTTPException(status_code=502, detail="We couldn't start checkout. Please try again.") from error
    return {"url": session.url}


@router.post("/minutes")
def buy_minutes(body: MinutesRequest, user: User = Depends(require_user)) -> dict:
    _configure()
    settings = get_settings()
    if not settings.stripe_price_minutes:
        raise HTTPException(status_code=503, detail="Extra minutes aren't on sale yet.")
    if user.plan_id not in PAID_PLANS:
        raise HTTPException(status_code=403, detail="Extra minutes are for Starter and Pro plans.")
    base = settings.public_base_url
    params: dict = {
        "mode": "payment",
        "line_items": [{"price": settings.stripe_price_minutes, "quantity": body.packs}],
        "client_reference_id": user.id,
        "success_url": f"{base}/account?minutes=success",
        "cancel_url": f"{base}/account",
        "metadata": {"user_id": user.id, "kind": "minutes", "packs": str(body.packs)},
    }
    if user.stripe_customer_id:
        params["customer"] = user.stripe_customer_id
    else:
        params["customer_email"] = user.email
    try:
        session = stripe.checkout.Session.create(**params)
    except stripe.StripeError as error:
        log.exception("Minutes checkout failed")
        raise HTTPException(status_code=502, detail="We couldn't start checkout. Please try again.") from error
    return {"url": session.url}


@router.post("/portal")
def create_portal(user: User = Depends(require_user)) -> dict:
    _configure()
    if not user.stripe_customer_id:
        raise HTTPException(status_code=404, detail="You don't have a billing account yet.")
    try:
        session = stripe.billing_portal.Session.create(
            customer=user.stripe_customer_id, return_url=f"{get_settings().public_base_url}/account"
        )
    except stripe.StripeError as error:
        log.exception("Portal failed")
        raise HTTPException(status_code=502, detail="We couldn't open billing. Please try again.") from error
    return {"url": session.url}


def _value(obj, key: str):
    try:
        return obj[key]
    except (KeyError, TypeError):
        return None


def _period_end(subscription) -> str | None:
    raw = _value(subscription, "current_period_end")
    if raw is None:
        items = _value(_value(subscription, "items"), "data") or []
        raw = _value(items[0], "current_period_end") if items else None
    if raw is None:
        return None
    return iso(datetime.fromtimestamp(int(raw), tz=timezone.utc))


def _apply_subscription(subscription) -> None:
    status = _value(subscription, "status")
    customer = _value(subscription, "customer")
    metadata = _value(subscription, "metadata") or {}
    items = _value(_value(subscription, "items"), "data") or []
    price = _value(_value(items[0], "price"), "id") if items else None
    plan = plan_for_price(price) or _value(metadata, "plan")
    effective = plan if status in ACTIVE_STATUSES and plan in PAID_PLANS else "free"
    with transaction() as conn:
        row = conn.execute("SELECT id FROM users WHERE stripe_customer_id = ?", (customer,)).fetchone()
        user_id = row["id"] if row else _value(metadata, "user_id")
        if not user_id:
            log.warning("Subscription %s has no matching user", _value(subscription, "id"))
            return
        conn.execute(
            "UPDATE users SET plan = ?, stripe_customer_id = COALESCE(stripe_customer_id, ?), "
            "stripe_subscription_id = ?, subscription_status = ?, current_period_end = ? WHERE id = ?",
            (effective, customer, _value(subscription, "id"), status, _period_end(subscription), user_id),
        )


def _apply_checkout(session) -> None:
    metadata = _value(session, "metadata") or {}
    user_id = _value(session, "client_reference_id") or _value(metadata, "user_id")
    plan = _value(metadata, "plan")
    if _value(metadata, "kind") == "video":
        from .single import apply_paid_checkout

        apply_paid_checkout(session)
        return
    if not user_id:
        return
    if _value(metadata, "kind") == "minutes":
        if _value(session, "payment_status") != "paid":
            return
        packs = int(_value(metadata, "packs") or 1)
        with transaction() as conn:
            conn.execute(
                "UPDATE users SET bonus_seconds = bonus_seconds + ?, "
                "stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE id = ?",
                (packs * MINUTE_PACK["minutes"] * 60, _value(session, "customer"), user_id),
            )
        return
    with transaction() as conn:
        conn.execute(
            "UPDATE users SET stripe_customer_id = ?, stripe_subscription_id = ?, "
            "plan = CASE WHEN ? IN ('starter', 'pro') THEN ? ELSE plan END, "
            "subscription_status = COALESCE(subscription_status, 'active') WHERE id = ?",
            (_value(session, "customer"), _value(session, "subscription"), plan, plan, user_id),
        )


@router.post("/webhook")
async def webhook(request: Request) -> dict:
    settings = get_settings()
    if not settings.billing_enabled:
        raise HTTPException(status_code=503, detail="Payments aren't switched on yet.")
    payload = await request.body()
    signature = request.headers.get("stripe-signature", "")
    try:
        event = stripe.Webhook.construct_event(payload, signature, settings.stripe_webhook_secret)
    except (ValueError, stripe.SignatureVerificationError) as error:
        raise HTTPException(status_code=400, detail="Invalid signature.") from error
    event_id = event["id"]
    with connection() as conn:
        if conn.execute("SELECT 1 FROM stripe_events WHERE id = ?", (event_id,)).fetchone():
            return {"ok": True, "duplicate": True}
    obj = event["data"]["object"]
    kind = event["type"]
    if kind in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
        _apply_checkout(obj)
    elif kind == "checkout.session.expired" and _value(_value(obj, "metadata") or {}, "kind") == "video":
        from .single import apply_expired_checkout

        apply_expired_checkout(obj)
    elif kind in ("customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"):
        _apply_subscription(obj)
    with transaction() as conn:
        conn.execute("INSERT INTO stripe_events (id, received_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING", (event_id, iso(now())))
    return {"ok": True}
