import logging
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

import stripe

from . import db
from .auth import User
from .config import get_settings
from .plans import MINUTE_PACKS, PLANS

log = logging.getLogger("tallyframe.billing")


class BillingError(Exception):
    pass


def _stripe() -> Any:
    settings = get_settings()
    if not settings.stripe_enabled:
        raise BillingError("Payments aren't available right now. Please try again later.")
    stripe.api_key = settings.stripe_secret_key
    return stripe


def price_for_plan(plan_id: str) -> str:
    settings = get_settings()
    prices = {"starter": settings.stripe_price_starter, "pro": settings.stripe_price_pro}
    price = prices.get(plan_id, "")
    if not price:
        raise BillingError("That plan isn't available.")
    return price


def plan_for_price(price_id: str) -> str | None:
    settings = get_settings()
    if price_id and price_id == settings.stripe_price_starter:
        return "starter"
    if price_id and price_id == settings.stripe_price_pro:
        return "pro"
    return None


def ensure_customer(user: User) -> str:
    if user.stripe_customer_id:
        return user.stripe_customer_id
    s = _stripe()
    customer = s.Customer.create(email=user.email, metadata={"user_id": str(user.id)})
    with db.transaction() as conn:
        db.execute(conn, "update users set stripe_customer_id = %s where id = %s", (customer.id, user.id))
    return str(customer.id)


def subscribe_url(user: User, plan_id: str) -> str:
    if plan_id not in ("starter", "pro"):
        raise BillingError("That plan isn't available.")
    s = _stripe()
    base = get_settings().public_url
    price = price_for_plan(plan_id)
    customer = ensure_customer(user)
    if user.plan != "free" and user.subscription_status in ("active", "trialing", "past_due"):
        return portal_url(user)
    session = s.checkout.Session.create(
        mode="subscription",
        customer=customer,
        client_reference_id=str(user.id),
        line_items=[{"price": price, "quantity": 1}],
        allow_promotion_codes=True,
        success_url=f"{base}/account?billing=subscribed",
        cancel_url=f"{base}/pricing",
        metadata={"kind": "subscription", "user_id": str(user.id), "plan": plan_id},
        subscription_data={"metadata": {"user_id": str(user.id)}},
    )
    return str(session.url)


def portal_url(user: User) -> str:
    s = _stripe()
    if not user.stripe_customer_id:
        raise BillingError("You don't have billing set up yet.")
    session = s.billing_portal.Session.create(
        customer=user.stripe_customer_id, return_url=f"{get_settings().public_url}/account"
    )
    return str(session.url)


def pack_checkout_url(user: User, pack_id: str) -> str:
    pack = MINUTE_PACKS.get(pack_id)
    if pack is None:
        raise BillingError("That minute pack isn't available.")
    if not PLANS.get(user.plan, PLANS["free"]).extra_minutes:
        raise BillingError("Extra minutes are available on paid plans.")
    s = _stripe()
    base = get_settings().public_url
    session = s.checkout.Session.create(
        mode="payment",
        customer=ensure_customer(user),
        client_reference_id=str(user.id),
        line_items=[
            {
                "price_data": {
                    "currency": "usd",
                    "unit_amount": pack.price_cents,
                    "product_data": {"name": f"{pack.minutes:,} extra minutes"},
                },
                "quantity": 1,
            }
        ],
        success_url=f"{base}/account?billing=minutes",
        cancel_url=f"{base}/account",
        metadata={"kind": "pack", "user_id": str(user.id), "pack_id": pack.id},
        payment_intent_data={"metadata": {"kind": "pack", "user_id": str(user.id)}},
    )
    return str(session.url)


def video_checkout_url(job_id: UUID, name: str, minutes: float, amount_cents: int, email: str) -> tuple[str, str]:
    s = _stripe()
    base = get_settings().public_url
    session = s.checkout.Session.create(
        mode="payment",
        customer_email=email,
        line_items=[
            {
                "price_data": {
                    "currency": "usd",
                    "unit_amount": amount_cents,
                    "product_data": {
                        "name": "Video count",
                        "description": f"{name[:80]} ({minutes:g} billable minutes)",
                    },
                },
                "quantity": 1,
            }
        ],
        success_url=f"{base}/r/{job_id}?paid=1",
        cancel_url=f"{base}/new?canceled=1",
        metadata={"kind": "video", "job_id": str(job_id)},
        payment_intent_data={"metadata": {"kind": "video", "job_id": str(job_id)}},
        expires_at=int(datetime.now(timezone.utc).timestamp()) + 60 * 60,
    )
    return str(session.id), str(session.url)


def refund_payment(payment_intent: str) -> bool:
    try:
        _stripe().Refund.create(payment_intent=payment_intent, reason="requested_by_customer")
        return True
    except Exception:
        log.exception("Refund failed for %s", payment_intent)
        return False


def cancel_subscription(user: User) -> None:
    if not get_settings().stripe_enabled:
        return
    with db.transaction() as conn:
        row = db.one(conn, "select stripe_subscription_id from users where id = %s", (user.id,))
    sub_id = row["stripe_subscription_id"] if row else None
    if sub_id:
        try:
            _stripe().Subscription.cancel(sub_id)
        except Exception:
            log.exception("Could not cancel subscription %s", sub_id)


def parse_event(payload: bytes, signature: str) -> Any:
    settings = get_settings()
    if not settings.stripe_webhook_secret:
        raise BillingError("Webhook secret is not configured.")
    return stripe.Webhook.construct_event(payload, signature, settings.stripe_webhook_secret)


def _ts(value: Any) -> datetime | None:
    if not value:
        return None
    return datetime.fromtimestamp(int(value), tz=timezone.utc)


def _get(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    try:
        return obj[key]
    except (KeyError, TypeError, AttributeError):
        return default


def sync_subscription(sub: Any) -> None:
    customer = _get(sub, "customer")
    status = _get(sub, "status")
    items = _get(_get(sub, "items", {}), "data", []) or []
    price_id = ""
    period_start = _get(sub, "current_period_start")
    period_end = _get(sub, "current_period_end")
    if items:
        first = items[0]
        price_id = _get(_get(first, "price", {}), "id", "")
        period_start = period_start or _get(first, "current_period_start")
        period_end = period_end or _get(first, "current_period_end")
    plan = plan_for_price(price_id)
    active = status in ("active", "trialing", "past_due") and not _get(sub, "pause_collection")
    with db.transaction() as conn:
        db.execute(
            conn,
            """
            update users set plan = %s, stripe_subscription_id = %s, subscription_status = %s,
                period_start = %s, period_end = %s
            where stripe_customer_id = %s
            """,
            (
                plan if (active and plan) else "free",
                _get(sub, "id") if active else None,
                status,
                _ts(period_start) if active else None,
                _ts(period_end) if active else None,
                customer,
            ),
        )


def handle_event(event: Any, on_video_paid: Any) -> None:
    event_id = _get(event, "id")
    kind = _get(event, "type")
    obj = _get(_get(event, "data", {}), "object", {})
    with db.transaction() as conn:
        inserted = db.execute(
            conn, "insert into stripe_events (id) values (%s) on conflict do nothing", (event_id,)
        )
    if not inserted:
        return
    try:
        _dispatch(kind, obj, on_video_paid)
    except Exception:
        with db.transaction() as conn:
            db.execute(conn, "delete from stripe_events where id = %s", (event_id,))
        raise


def _dispatch(kind: str, obj: Any, on_video_paid: Any) -> None:
    if kind == "checkout.session.completed":
        metadata = _get(obj, "metadata", {}) or {}
        purpose = _get(metadata, "kind")
        if _get(obj, "payment_status") not in ("paid", "no_payment_required"):
            return
        if purpose == "video":
            on_video_paid(UUID(_get(metadata, "job_id")), _get(obj, "id"), _get(obj, "payment_intent"), _get(obj, "amount_total"))
        elif purpose == "pack":
            pack = MINUTE_PACKS.get(_get(metadata, "pack_id"))
            if pack is None:
                return
            with db.transaction() as conn:
                db.execute(
                    conn,
                    """
                    insert into minute_packs (user_id, tenths, stripe_checkout_id) values (%s, %s, %s)
                    on conflict (stripe_checkout_id) do nothing
                    """,
                    (UUID(_get(metadata, "user_id")), pack.minutes * 10, _get(obj, "id")),
                )
        elif purpose == "subscription":
            sub_id = _get(obj, "subscription")
            if sub_id:
                sync_subscription(_stripe().Subscription.retrieve(sub_id))
    elif kind in ("customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"):
        sync_subscription(obj)
