from conftest import fake_upload, set_plan, sign_in
from tallyframe import db, quota
from tallyframe.auth import User


def job_payload(upload_id: str, **settings: object) -> dict:
    base: dict = {"model": "everyday", "classes": ["person"], "detail": "standard"}
    base.update(settings)
    return {"upload_id": upload_id, "settings": base}


def finish_all() -> None:
    with db.transaction() as conn:
        db.execute(conn, "update jobs set status = 'succeeded' where status in ('queued', 'running')")
        db.execute(conn, "update usage set status = 'committed' where status = 'reserved'")


def test_free_plan_rejects_videos_over_a_minute(client) -> None:
    sign_in(client)
    upload = fake_upload(75, "sam@example.com")
    response = client.post("/v1/jobs", json=job_payload(upload))
    assert response.status_code == 402
    assert "1 minute" in response.json()["error"]


def test_free_plan_allows_a_minute(client) -> None:
    sign_in(client)
    upload = fake_upload(60, "sam@example.com")
    response = client.post("/v1/jobs", json=job_payload(upload))
    assert response.status_code == 200, response.text
    job = response.json()["job"]
    assert job["status"] == "queued"
    assert job["billable_minutes"] == 1.0


def test_free_plan_monthly_minutes(client) -> None:
    sign_in(client)
    for _ in range(15):
        upload = fake_upload(60, "sam@example.com")
        assert client.post("/v1/jobs", json=job_payload(upload)).status_code == 200
        finish_all()
    upload = fake_upload(10, "sam@example.com")
    response = client.post("/v1/jobs", json=job_payload(upload))
    assert response.status_code == 402
    assert "Upgrade" in response.json()["error"]


def test_multiplier_counts_against_minutes(client) -> None:
    sign_in(client)
    upload = fake_upload(60, "sam@example.com")
    response = client.post("/v1/jobs", json=job_payload(upload, detail="high"))
    assert response.json()["job"]["billable_minutes"] == 3.0
    account = client.get("/v1/account").json()
    assert account["balance"]["plan_used_minutes"] == 3.0


def test_concurrency_limit(client) -> None:
    sign_in(client)
    first = fake_upload(10, "sam@example.com")
    assert client.post("/v1/jobs", json=job_payload(first)).status_code == 200
    second = fake_upload(10, "sam@example.com")
    response = client.post("/v1/jobs", json=job_payload(second))
    assert response.status_code == 429


def test_upload_used_once(client) -> None:
    sign_in(client)
    upload = fake_upload(10, "sam@example.com")
    assert client.post("/v1/jobs", json=job_payload(upload)).status_code == 200
    finish_all()
    assert client.post("/v1/jobs", json=job_payload(upload)).status_code == 400


def test_other_users_upload_is_hidden(client) -> None:
    sign_in(client, "owner@example.com")
    upload = fake_upload(10, "owner@example.com")
    client.post("/v1/auth/logout")
    sign_in(client, "other@example.com")
    assert client.post("/v1/jobs", json=job_payload(upload)).status_code == 404


def test_streams_need_paid_plan(client, monkeypatch) -> None:
    monkeypatch.setattr("tallyframe.jobs.validate_stream_url", lambda url: url)
    sign_in(client)
    payload = {
        "stream_url": "https://cams.example.com/live.m3u8",
        "stream_minutes": 5,
        "settings": {"model": "everyday", "classes": ["car"]},
    }
    assert client.post("/v1/jobs", json=payload).status_code == 402
    set_plan("sam@example.com", "starter")
    response = client.post("/v1/jobs", json=payload)
    assert response.status_code == 200, response.text
    assert response.json()["job"]["billable_minutes"] == 5.0
    too_long = dict(payload, stream_minutes=500)
    finish_all()
    assert client.post("/v1/jobs", json=too_long).status_code == 400


def test_private_stream_hosts_rejected(client) -> None:
    sign_in(client)
    set_plan("sam@example.com", "starter")
    payload = {
        "stream_url": "rtsp://127.0.0.1/cam",
        "stream_minutes": 5,
        "settings": {"model": "everyday", "classes": ["car"]},
    }
    response = client.post("/v1/jobs", json=payload)
    assert response.status_code == 400
    assert "internet" in response.json()["error"]


def _user(email: str) -> User:
    with db.transaction() as conn:
        row = db.one(conn, "select * from users where email = %s", (email,))
    assert row is not None
    return User.from_row(row)


def test_minute_packs_used_after_plan_minutes(client) -> None:
    sign_in(client)
    set_plan("sam@example.com", "starter")
    user = _user("sam@example.com")
    with db.transaction() as conn:
        db.execute(conn, "insert into minute_packs (user_id, tenths) values (%s, 1000)", (user.id,))
        db.execute(
            conn,
            """
            insert into usage (user_id, period_start, plan_tenths, pack_tenths, status)
            values (%s, %s, 3990, 0, 'committed')
            """,
            (user.id, quota.period_for(user)[0]),
        )
    upload = fake_upload(120, "sam@example.com")
    assert client.post("/v1/jobs", json=job_payload(upload)).status_code == 200
    with db.transaction() as conn:
        row = db.one(conn, "select plan_tenths, pack_tenths from usage where job_id is not null")
        bal = quota.balance(conn, user)
    assert row == {"plan_tenths": 10, "pack_tenths": 10}
    assert bal.pack_left == 990


def test_packs_not_usable_on_free_plan(client) -> None:
    sign_in(client)
    user = _user("sam@example.com")
    with db.transaction() as conn:
        db.execute(conn, "insert into minute_packs (user_id, tenths) values (%s, 1000)", (user.id,))
        bal = quota.balance(conn, user)
    assert bal.available == 150


def test_release_and_commit_with_actual() -> None:
    with db.transaction() as conn:
        user_row = db.one(conn, "insert into users (email, plan) values ('x@example.com', 'starter') returning *")
        assert user_row is not None
        user = User.from_row(user_row)
        db.execute(conn, "insert into minute_packs (user_id, tenths) values (%s, 500)", (user.id,))
        job = db.one(
            conn,
            """
            insert into jobs (user_id, source, name, settings, status, multiplier, billing)
            values (%s, 'stream', 's', '{}', 'queued', 1, 'plan') returning id
            """,
            (user.id,),
        )
        assert job is not None
        db.execute(
            conn,
            "insert into usage (user_id, period_start, plan_tenths, pack_tenths, status) values (%s, %s, 3950, 0, 'committed')",
            (user.id, quota.period_for(user)[0]),
        )
        quota.reserve(conn, user, job["id"], 100)
        quota.commit(conn, job["id"], 30)
        row = db.one(conn, "select plan_tenths, pack_tenths, status from usage where job_id = %s", (job["id"],))
    assert row == {"plan_tenths": 30, "pack_tenths": 0, "status": "committed"}
