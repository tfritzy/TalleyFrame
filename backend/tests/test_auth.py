from tests.conftest import CSRF, sign_in


def test_magic_link_sign_in_and_logout(client, sent_links):
    assert client.get("/api/auth/me").json() == {"user": None}
    user = sign_in(client, sent_links, "Person@Example.com")
    assert user["email"] == "person@example.com"
    assert user["plan"]["id"] == "free"
    me = client.get("/api/auth/me").json()["user"]
    assert me["id"] == user["id"]
    assert client.post("/api/auth/logout", headers=CSRF).status_code == 200
    assert client.get("/api/auth/me").json() == {"user": None}


def test_link_works_once(client, sent_links):
    client.post("/api/auth/request-link", json={"email": "a@example.com"})
    token = sent_links[-1].split("token=")[1].split("&")[0]
    assert client.post("/api/auth/verify", json={"token": token}).status_code == 200
    assert client.post("/api/auth/verify", json={"token": token}).status_code == 400


def test_same_email_gets_same_account(client, sent_links):
    first = sign_in(client, sent_links, "same@example.com")
    second = sign_in(client, sent_links, "same@example.com")
    assert first["id"] == second["id"]


def test_rejects_bad_email(client, sent_links):
    assert client.post("/api/auth/request-link", json={"email": "nope"}).status_code == 422


def test_rate_limits_link_requests(client, sent_links):
    codes = [client.post("/api/auth/request-link", json={"email": "spam@example.com"}).status_code for _ in range(7)]
    assert codes[:5] == [200] * 5
    assert codes[-1] == 429


def test_cookie_requests_need_csrf_header(client, sent_links):
    sign_in(client, sent_links)
    assert client.post("/api/keys", json={"name": "x"}).status_code == 403


def test_next_path_cannot_leave_site(client, sent_links):
    client.post("/api/auth/request-link", json={"email": "n@example.com", "next": "//evil.example"})
    assert "next=/app" in sent_links[-1]


def test_api_keys_on_free_plan(client, sent_links):
    sign_in(client, sent_links)
    assert client.post("/api/keys", json={"name": "ci"}, headers=CSRF).status_code == 200


def test_api_key_flow(client, sent_links):
    sign_in(client, sent_links)
    created = client.post("/api/keys", json={"name": "ci"}, headers=CSRF).json()
    assert created["key"].startswith("tfk_")
    client.cookies.clear()
    headers = {"Authorization": f"Bearer {created['key']}"}
    assert client.get("/api/jobs", headers=headers).status_code == 200
    assert client.get("/api/jobs", headers={"Authorization": "Bearer tfk_wrong"}).status_code == 401
    sign_in(client, sent_links)
    assert client.delete(f"/api/keys/{created['id']}", headers=CSRF).status_code == 200
    client.cookies.clear()
    assert client.get("/api/jobs", headers=headers).status_code == 401
