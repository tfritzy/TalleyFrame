from uuid import UUID

import pytest

from conftest import fake_upload, sign_in
from tallyframe import billing, db, jobs
from tallyframe.emails import OUTBOX
from tallyframe.pipeline import run


def _event(event_id: str, kind: str, obj: dict) -> dict:
    return {"id": event_id, "type": kind, "data": {"object": obj}}


def _customer(email: str, customer: str = "cus_1") -> None:
    with db.transaction() as conn:
        db.execute(conn, "update users set stripe_customer_id = %s where email = %s", (customer, email))


def _subscription(status: str = "active", price: str = "price_starter") -> dict:
    return {
        "id": "sub_1",
        "customer": "cus_1",
        "status": status,
        "items": {"data": [{"price": {"id": price}, "current_period_start": 1765000000, "current_period_end": 1767600000}]},
    }


def _plan(email: str) -> dict:
    with db.transaction() as conn:
        row = db.one(conn, "select plan, subscription_status, period_start from users where email = %s", (email,))
    assert row is not None
    return row


def test_subscription_updates_plan(client) -> None:
    sign_in(client)
    _customer("sam@example.com")
    billing.handle_event(_event("evt_1", "customer.subscription.updated", _subscription()), jobs.mark_paid)
    row = _plan("sam@example.com")
    assert row["plan"] == "starter"
    assert row["period_start"] is not None
    billing.handle_event(
        _event("evt_2", "customer.subscription.updated", _subscription(price="price_pro")), jobs.mark_paid
    )
    assert _plan("sam@example.com")["plan"] == "pro"
    billing.handle_event(
        _event("evt_3", "customer.subscription.deleted", _subscription(status="canceled")), jobs.mark_paid
    )
    assert _plan("sam@example.com")["plan"] == "free"


def test_paused_subscription_drops_to_free(client) -> None:
    sign_in(client)
    _customer("sam@example.com")
    billing.handle_event(_event("evt_p1", "customer.subscription.updated", _subscription()), jobs.mark_paid)
    assert _plan("sam@example.com")["plan"] == "starter"
    paused = {**_subscription(), "pause_collection": {"behavior": "void", "resumes_at": None}}
    billing.handle_event(_event("evt_p2", "customer.subscription.updated", paused), jobs.mark_paid)
    assert _plan("sam@example.com")["plan"] == "free"
    resumed = {**_subscription(), "pause_collection": None}
    billing.handle_event(_event("evt_p3", "customer.subscription.updated", resumed), jobs.mark_paid)
    assert _plan("sam@example.com")["plan"] == "starter"


def test_events_are_processed_once(client) -> None:
    sign_in(client)
    _customer("sam@example.com")
    with db.transaction() as conn:
        user = db.one(conn, "select id from users where email = 'sam@example.com'")
    assert user is not None
    event = _event(
        "evt_pack",
        "checkout.session.completed",
        {
            "id": "cs_pack",
            "payment_status": "paid",
            "metadata": {"kind": "pack", "pack_id": "pack_500", "user_id": str(user["id"])},
        },
    )
    billing.handle_event(event, jobs.mark_paid)
    billing.handle_event(event, jobs.mark_paid)
    with db.transaction() as conn:
        packs = db.all_rows(conn, "select tenths from minute_packs")
    assert packs == [{"tenths": 5000}]


def test_pay_per_video_flow(client, monkeypatch) -> None:
    monkeypatch.setattr("tallyframe.config.Settings.stripe_enabled", property(lambda self: True))
    monkeypatch.setattr(
        billing, "video_checkout_url", lambda job_id, name, minutes, cents, email: ("cs_video", "https://checkout.test/1")
    )
    upload = fake_upload(150)
    payload = {"upload_id": upload, "email": "buyer@example.com", "settings": {"model": "everyday", "classes": ["car"]}}
    quote = client.post("/v1/quote", json=payload).json()
    assert quote["pay_per_video"]["cents"] == 200
    assert "account" not in quote
    response = client.post("/v1/checkout/video", json=payload)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["checkout_url"] == "https://checkout.test/1"
    job_id = body["job_id"]
    assert client.get(f"/v1/jobs/{job_id}").status_code == 404
    pending = client.get(f"/v1/jobs/{job_id}", params={"key": body["access_key"]}).json()["job"]
    assert pending["status"] == "awaiting_payment"
    billing.handle_event(
        _event(
            "evt_video",
            "checkout.session.completed",
            {
                "id": "cs_video",
                "payment_status": "paid",
                "payment_intent": "pi_1",
                "amount_total": 200,
                "metadata": {"kind": "video", "job_id": job_id},
            },
        ),
        jobs.mark_paid,
    )
    job = client.get(f"/v1/jobs/{job_id}", headers={"X-Access-Key": body["access_key"]}).json()["job"]
    assert job["status"] == "queued"
    assert job["amount_cents"] == 200


def test_unpaid_checkout_does_not_queue(client, monkeypatch) -> None:
    monkeypatch.setattr("tallyframe.config.Settings.stripe_enabled", property(lambda self: True))
    monkeypatch.setattr(billing, "video_checkout_url", lambda *a: ("cs_v", "https://checkout.test/2"))
    upload = fake_upload(30)
    body = client.post(
        "/v1/checkout/video",
        json={"upload_id": upload, "email": "b@example.com", "settings": {"model": "everyday"}},
    ).json()
    billing.handle_event(
        _event(
            "evt_x",
            "checkout.session.completed",
            {"id": "cs_v", "payment_status": "unpaid", "metadata": {"kind": "video", "job_id": body["job_id"]}},
        ),
        jobs.mark_paid,
    )
    with db.transaction() as conn:
        row = db.one(conn, "select status from jobs where id = %s", (UUID(body["job_id"]),))
    assert row == {"status": "awaiting_payment"}


def test_failed_paid_job_is_refunded(client, monkeypatch) -> None:
    refunds: list[str] = []
    monkeypatch.setattr(run, "refund_payment", lambda pi: refunds.append(pi) or True)
    with db.transaction() as conn:
        job = db.one(
            conn,
            """
            insert into jobs (source, name, settings, status, multiplier, billing, email, stripe_payment_intent)
            values ('upload', 'Gate', '{}', 'running', 1, 'payment', 'buyer@example.com', 'pi_9') returning id
            """,
        )
    assert job is not None
    run.fail_job(job["id"], "Broken file")
    assert refunds == ["pi_9"]
    with db.transaction() as conn:
        row = db.one(conn, "select status, refunded_at from jobs where id = %s", (job["id"],))
    assert row is not None and row["status"] == "failed" and row["refunded_at"] is not None
    assert "refunded" in OUTBOX[-1]["text"]


def test_failed_plan_job_releases_minutes(client) -> None:
    sign_in(client)
    upload = fake_upload(60, "sam@example.com")
    job = client.post("/v1/jobs", json={"upload_id": upload, "settings": {"model": "everyday"}}).json()["job"]
    assert client.get("/v1/account").json()["balance"]["plan_used_minutes"] == 1.0
    run.fail_job(UUID(job["id"]), "Broken")
    assert client.get("/v1/account").json()["balance"]["plan_used_minutes"] == 0.0


def test_billing_unavailable_without_stripe(client) -> None:
    sign_in(client)
    response = client.post("/v1/billing/subscribe", json={"plan": "starter"})
    assert response.status_code == 400


def test_packs_need_paid_plan(client, monkeypatch) -> None:
    sign_in(client)
    response = client.post("/v1/billing/minutes", json={"pack_id": "pack_100"})
    assert response.status_code == 400
    assert "paid plans" in response.json()["error"]


@pytest.mark.parametrize("price, plan", [("price_starter", "starter"), ("price_pro", "pro"), ("price_other", None)])
def test_plan_for_price(price: str, plan: str | None) -> None:
    assert billing.plan_for_price(price) == plan
