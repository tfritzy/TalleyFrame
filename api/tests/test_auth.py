from datetime import datetime, timedelta, timezone

from conftest import sign_in
from tallyframe import db
from tallyframe.emails import OUTBOX


def test_magic_link_signs_in(client) -> None:
    user = sign_in(client, "Pat@Example.com")
    assert user["email"] == "pat@example.com"
    me = client.get("/v1/me").json()
    assert me["user"]["email"] == "pat@example.com"


def test_link_works_once(client) -> None:
    client.post("/v1/auth/login", json={"email": "a@example.com"})
    token = OUTBOX[-1]["text"].split("token=")[1].split()[0]
    assert client.post("/v1/auth/verify", json={"token": token}).status_code == 200
    again = client.post("/v1/auth/verify", json={"token": token})
    assert again.status_code == 400


def test_expired_link_rejected(client) -> None:
    client.post("/v1/auth/login", json={"email": "a@example.com"})
    token = OUTBOX[-1]["text"].split("token=")[1].split()[0]
    with db.transaction() as conn:
        db.execute(conn, "update login_tokens set expires_at = %s", (datetime.now(timezone.utc) - timedelta(minutes=1),))
    assert client.post("/v1/auth/verify", json={"token": token}).status_code == 400


def test_invalid_email_rejected(client) -> None:
    response = client.post("/v1/auth/login", json={"email": "not-an-email"})
    assert response.status_code == 400
    assert not OUTBOX


def test_login_emails_are_limited(client) -> None:
    for _ in range(5):
        assert client.post("/v1/auth/login", json={"email": "a@example.com"}).status_code == 200
    assert client.post("/v1/auth/login", json={"email": "a@example.com"}).status_code == 400


def test_next_path_is_kept_and_sanitised(client) -> None:
    client.post("/v1/auth/login", json={"email": "a@example.com", "next": "//evil.example"})
    token = OUTBOX[-1]["text"].split("token=")[1].split()[0]
    assert client.post("/v1/auth/verify", json={"token": token}).json()["next"] == "/dashboard"
    client.post("/v1/auth/login", json={"email": "a@example.com", "next": "/account"})
    token = OUTBOX[-1]["text"].split("token=")[1].split()[0]
    assert client.post("/v1/auth/verify", json={"token": token}).json()["next"] == "/account"


def test_cookie_requests_need_csrf_header(client) -> None:
    sign_in(client)
    del client.headers["X-Requested-With"]
    assert client.post("/v1/api-keys", json={"name": "x"}).status_code == 403


def test_logout(client) -> None:
    sign_in(client)
    client.post("/v1/auth/logout")
    assert client.get("/v1/me").json()["user"] is None


def test_api_keys(client) -> None:
    sign_in(client)
    created = client.post("/v1/api-keys", json={"name": "Server"}).json()
    key = created["key"]
    assert key.startswith("tf_")
    listed = client.get("/v1/api-keys").json()["keys"]
    assert [k["name"] for k in listed] == ["Server"]
    assert "key" not in listed[0]

    from fastapi.testclient import TestClient

    from tallyframe.app import create_app

    api = TestClient(create_app(), base_url="https://tallyframe.test")
    me = api.get("/v1/account", headers={"Authorization": f"Bearer {key}"})
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "sam@example.com"
    no_csrf = api.post("/v1/api-keys", json={"name": "x"}, headers={"Authorization": f"Bearer {key}"})
    assert no_csrf.status_code == 200

    client.delete(f"/v1/api-keys/{created['api_key']['id']}")
    assert api.get("/v1/account", headers={"Authorization": f"Bearer {key}"}).status_code == 401


def test_bad_api_key(client) -> None:
    response = client.get("/v1/account", headers={"Authorization": "Bearer tf_nope"})
    assert response.status_code == 401


def test_account_requires_sign_in(client) -> None:
    assert client.get("/v1/account").status_code == 401
