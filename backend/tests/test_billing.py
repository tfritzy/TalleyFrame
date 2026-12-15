import hashlib
import hmac
import json
import time

import stripe

from tests.conftest import CSRF, sign_in, user_row

SECRET = "whsec_test_dummy"


def post_event(client, event: dict, secret: str = SECRET):
    payload = json.dumps(event)
    timestamp = int(time.time())
    signature = hmac.new(secret.encode(), f"{timestamp}.{payload}".encode(), hashlib.sha256).hexdigest()
    return client.post(
        "/api/billing/webhook",
        content=payload,
        headers={"Stripe-Signature": f"t={timestamp},v1={signature}", "Content-Type": "application/json"},
    )


def subscription(user_id: str, status: str, price: str, sub_id: str = "sub_1") -> dict:
    return {
        "id": sub_id,
        "object": "subscription",
        "status": status,
        "customer": "cus_1",
        "metadata": {"user_id": user_id},
        "current_period_end": 1900000000,
        "items": {"data": [{"price": {"id": price}}]},
    }


def test_checkout_completed_upgrades_and_cancel_downgrades(client, sent_links):
    user = sign_in(client, sent_links)
    checkout = {
        "id": "evt_1",
        "type": "checkout.session.completed",
        "data": {"object": {"client_reference_id": user["id"], "customer": "cus_1", "subscription": "sub_1",
                            "metadata": {"user_id": user["id"], "plan": "starter"}}},
    }
    assert post_event(client, checkout).status_code == 200
    assert user_row(user["id"])["plan"] == "starter"

    upgraded = {"id": "evt_2", "type": "customer.subscription.updated",
                "data": {"object": subscription(user["id"], "active", "price_pro_test")}}
    assert post_event(client, upgraded).status_code == 200
    row = user_row(user["id"])
    assert row["plan"] == "pro"
    assert row["current_period_end"].startswith("2030")

    deleted = {"id": "evt_3", "type": "customer.subscription.deleted",
               "data": {"object": subscription(user["id"], "canceled", "price_pro_test")}}
    assert post_event(client, deleted).status_code == 200
    assert user_row(user["id"])["plan"] == "free"

    assert post_event(client, upgraded).json()["duplicate"] is True
    assert user_row(user["id"])["plan"] == "free"


def test_unpaid_subscription_falls_back_to_free(client, sent_links):
    user = sign_in(client, sent_links, plan="pro")
    event = {"id": "evt_9", "type": "customer.subscription.updated",
             "data": {"object": subscription(user["id"], "unpaid", "price_pro_test")}}
    post_event(client, event)
    assert user_row(user["id"])["plan"] == "free"


def test_bad_signature_rejected(client):
    event = {"id": "evt_x", "type": "checkout.session.completed", "data": {"object": {}}}
    assert post_event(client, event, secret="whsec_wrong").status_code == 400


def test_checkout_session_created(client, sent_links, monkeypatch):
    sign_in(client, sent_links)
    captured = {}

    class FakeSession:
        url = "https://checkout.stripe.test/session"

    def fake_create(**params):
        captured.update(params)
        return FakeSession()

    monkeypatch.setattr(stripe.checkout.Session, "create", staticmethod(fake_create))
    response = client.post("/api/billing/checkout", json={"plan": "pro"}, headers=CSRF)
    assert response.status_code == 200
    assert response.json()["url"] == FakeSession.url
    assert captured["line_items"][0]["price"] == "price_pro_test"
    assert captured["customer_email"] == "user@example.com"
    assert client.post("/api/billing/checkout", json={"plan": "free"}, headers=CSRF).status_code == 422


def test_portal_needs_billing_account(client, sent_links):
    sign_in(client, sent_links)
    assert client.post("/api/billing/portal", headers=CSRF).status_code == 404


def test_minute_pack_purchase(client, sent_links, monkeypatch):
    user = sign_in(client, sent_links)
    assert client.post("/api/billing/minutes", json={"packs": 1}, headers=CSRF).status_code == 403
    with __import__("app.db", fromlist=["transaction"]).transaction() as conn:
        conn.execute("UPDATE users SET plan = 'starter' WHERE id = ?", (user["id"],))

    class FakeSession:
        url = "https://checkout.stripe.test/minutes"

    captured = {}
    monkeypatch.setattr(stripe.checkout.Session, "create", staticmethod(lambda **p: captured.update(p) or FakeSession()))
    assert client.post("/api/billing/minutes", json={"packs": 2}, headers=CSRF).json()["url"] == FakeSession.url
    assert captured["mode"] == "payment"
    event = {
        "id": "evt_min", "type": "checkout.session.completed",
        "data": {"object": {"client_reference_id": user["id"], "customer": "cus_9", "payment_status": "paid",
                            "metadata": {"user_id": user["id"], "kind": "minutes", "packs": "2"}}},
    }
    assert post_event(client, event).status_code == 200
    assert user_row(user["id"])["bonus_seconds"] == 2 * 500 * 60
    assert user_row(user["id"])["plan"] == "starter"
