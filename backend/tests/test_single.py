import hashlib
import hmac
import json
import time
from types import SimpleNamespace

import pytest
import stripe

from app import single as single_module
from app.counting import ModelCache
from app.maintenance import run_maintenance
from app.pipeline import run_job
from app.plans import single_video_price_cents
from tests.conftest import CSRF, FIXTURES, sign_in, user_row

STREET = FIXTURES / "street.mp4"
SECRET = "whsec_test_dummy"


@pytest.fixture(scope="module")
def cache() -> ModelCache:
    return ModelCache("cpu")


@pytest.fixture
def stripe_calls(monkeypatch) -> dict:
    calls: dict = {"sessions": [], "refunds": []}

    def create_session(**params):
        calls["sessions"].append(params)
        return SimpleNamespace(id=f"cs_{len(calls['sessions'])}", url="https://checkout.stripe.test/pay")

    def create_refund(**params):
        calls["refunds"].append(params)
        return {"id": "re_1"}

    monkeypatch.setattr(stripe.checkout.Session, "create", create_session)
    monkeypatch.setattr(stripe.Refund, "create", create_refund)
    return calls


@pytest.fixture
def emails(monkeypatch) -> list[dict]:
    sent: list[dict] = []
    monkeypatch.setattr(single_module, "send_email", lambda to, subject, text, html: sent.append({"to": to, "subject": subject, "text": text}))
    return sent


def guest_upload(client, headers: dict | None = None) -> dict:
    response = client.post(
        "/api/single/uploads",
        json={"filename": STREET.name, "size_bytes": STREET.stat().st_size, "content_type": "video/mp4"},
        headers=headers or {},
    )
    assert response.status_code == 200, response.text
    signed = response.json()
    stored = client.put(signed["url"].removeprefix("http://testserver"), content=STREET.read_bytes(), headers=signed["headers"])
    assert stored.status_code == 200
    return signed


def paid_event(job_id: str, event_id: str = "evt_pay") -> dict:
    return {
        "id": event_id,
        "type": "checkout.session.completed",
        "data": {"object": {"id": "cs_1", "payment_status": "paid", "payment_intent": "pi_1", "customer": "cus_9",
                            "metadata": {"kind": "video", "job_id": job_id}}},
    }


def post_event(client, event: dict):
    payload = json.dumps(event)
    timestamp = int(time.time())
    signature = hmac.new(SECRET.encode(), f"{timestamp}.{payload}".encode(), hashlib.sha256).hexdigest()
    return client.post("/api/billing/webhook", content=payload,
                       headers={"Stripe-Signature": f"t={timestamp},v1={signature}", "Content-Type": "application/json"})


def test_price_has_a_minimum():
    assert single_video_price_cents(6) == 200
    assert single_video_price_cents(60 * 60) == 300
    assert single_video_price_cents(60 * 60 * 2) == 600


def test_guest_pays_then_job_runs_and_emails_results(client, stripe_calls, emails, sent_links, cache):
    signed = guest_upload(client)
    body = {"upload_id": signed["upload_id"], "upload_token": signed["upload_token"], "model_id": "describe", "prompts": ["bus"]}
    quote = client.post("/api/single/quote", json=body)
    assert quote.status_code == 200, quote.text
    assert quote.json()["price_cents"] == 200
    assert quote.json()["minimum_applied"] is True

    assert client.post("/api/single/quote", json={**body, "upload_token": "wrong"}).status_code == 404
    assert client.post("/api/single/checkout", json=body).status_code == 422

    started = client.post("/api/single/checkout", json={**body, "email": "Guest@Example.com"})
    assert started.status_code == 200, started.text
    job_id = started.json()["job_id"]
    params = stripe_calls["sessions"][0]
    assert params["mode"] == "payment"
    assert params["line_items"][0]["price_data"]["unit_amount"] == 200
    assert params["customer_email"] == "guest@example.com"
    assert run_job(job_id, cache) == "skipped"
    assert client.post("/api/single/checkout", json={**body, "email": "guest@example.com"}).status_code == 409

    assert post_event(client, paid_event(job_id)).status_code == 200
    assert run_job(job_id, cache) == "succeeded"
    assert emails and emails[0]["to"] == "guest@example.com" and "bus" in emails[0]["text"]

    link = emails[0]["text"].split("http://testserver")[1].split()[0]
    token = link.split("token=")[1].split("&")[0]
    me = client.post("/api/auth/verify", json={"token": token}).json()
    assert me["usage"]["used_seconds"] == 0
    job = client.get(f"/api/jobs/{job_id}").json()
    assert job["billing"] == "single" and job["price_cents"] == 200
    assert user_row(me["id"])["stripe_customer_id"] == "cus_9"


def test_signed_in_free_user_can_pay_for_a_long_video(client, stripe_calls, sent_links):
    sign_in(client, sent_links)
    signed = guest_upload(client, CSRF)
    assert signed["upload_token"] is None
    body = {"upload_id": signed["upload_id"], "model_id": "broad", "classes": [f"x{i}" for i in range(3)]}
    assert client.post("/api/single/quote", json=body, headers=CSRF).status_code == 422
    body["classes"] = ["person"]
    started = client.post("/api/single/checkout", json=body, headers=CSRF)
    assert started.status_code == 200, started.text
    assert "/jobs/" in stripe_calls["sessions"][0]["success_url"]
    assert client.get("/api/auth/me").json()["user"]["usage"]["reserved_seconds"] == 0


def test_failed_job_is_refunded_and_unpaid_jobs_close(client, stripe_calls, emails, cache, monkeypatch):
    signed = guest_upload(client)
    body = {"upload_id": signed["upload_id"], "upload_token": signed["upload_token"], "email": "a@example.com"}
    job_id = client.post("/api/single/checkout", json=body).json()["job_id"]
    post_event(client, paid_event(job_id, "evt_a"))

    def explode(*_args, **_kwargs):
        raise RuntimeError("boom")

    monkeypatch.setattr("app.pipeline.count_objects", explode)
    assert run_job(job_id, cache) == "failed"
    assert stripe_calls["refunds"][0]["payment_intent"] == "pi_1"
    assert "refunded" in emails[-1]["text"]

    second = guest_upload(client)
    unpaid = client.post("/api/single/checkout", json={"upload_id": second["upload_id"], "upload_token": second["upload_token"], "email": "b@example.com"}).json()["job_id"]
    from app.db import iso, now, transaction
    from datetime import timedelta
    with transaction() as conn:
        conn.execute("UPDATE jobs SET created_at = ? WHERE id = ?", (iso(now() - timedelta(hours=4)), unpaid))
    assert run_maintenance()["unpaid_closed"] == 1
    post_event(client, paid_event(unpaid, "evt_late"))
    assert stripe_calls["refunds"][-1]["metadata"]["job_id"] == unpaid
