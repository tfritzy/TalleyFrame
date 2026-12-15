import os
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

_tmp = tempfile.mkdtemp(prefix="tallyframe-tests-")
os.environ.update(
    {
        "ENVIRONMENT": "test",
        "DATA_DIR": _tmp,
        "DATABASE_URL": os.environ.get("TEST_DATABASE_URL", ""),
        "MODELS_DIR": str(BACKEND / "models"),
        "WEIGHTS_EVERYDAY": os.environ.get("TEST_WEIGHTS_EVERYDAY", "yolo11n.pt"),
        "PUBLIC_BASE_URL": "http://testserver",
        "STRIPE_SECRET_KEY": "sk_test_dummy",
        "STRIPE_WEBHOOK_SECRET": "whsec_test_dummy",
        "STRIPE_PRICE_STARTER": "price_starter_test",
        "STRIPE_PRICE_PRO": "price_pro_test",
        "STRIPE_PRICE_MINUTES": "price_minutes_test",
        "TARGET_FPS": "5",
        "DISPATCH_MODE": "manual",
        "STORAGE_BACKEND": "local",
        "FRONTEND_DIST": str(Path(_tmp) / "no-dist"),
    }
)

from fastapi.testclient import TestClient  # noqa: E402

from app import auth as auth_module  # noqa: E402
from app.db import connection, transaction  # noqa: E402
from app.main import app  # noqa: E402
from app.ratelimit import limiter  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"
CSRF = {"X-Requested-With": "tallyframe"}


@pytest.fixture(autouse=True)
def clean_database():
    limiter.reset()
    with transaction() as conn:
        for table in ("jobs", "uploads", "api_keys", "sessions", "login_tokens", "usage", "stripe_events", "users"):
            conn.execute(f"DELETE FROM {table}")
    yield


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def sent_links(monkeypatch) -> list[str]:
    links: list[str] = []
    monkeypatch.setattr(auth_module, "send_login_email", lambda _to, link: links.append(link))
    return links


def sign_in(client: TestClient, links: list[str], email: str = "user@example.com", plan: str | None = None) -> dict:
    response = client.post("/api/auth/request-link", json={"email": email})
    assert response.status_code == 200, response.text
    token = links[-1].split("token=")[1].split("&")[0]
    response = client.post("/api/auth/verify", json={"token": token})
    assert response.status_code == 200, response.text
    user = response.json()
    if plan:
        with transaction() as conn:
            conn.execute("UPDATE users SET plan = ?, subscription_status = 'active' WHERE id = ?", (plan, user["id"]))
    return user


def user_row(user_id: str):
    with connection() as conn:
        return conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
