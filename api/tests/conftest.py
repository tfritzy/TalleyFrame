import os
import shutil
import tempfile
from collections.abc import Iterator
from pathlib import Path

import pytest

STORAGE_DIR = tempfile.mkdtemp(prefix="tallyframe-test-")
os.environ.setdefault("APP_ENV", "test")
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "postgresql://postgres@/tallyframe_test?host=/tmp")
os.environ["STORAGE_BACKEND"] = "local"
os.environ["LOCAL_STORAGE_DIR"] = STORAGE_DIR
os.environ["WORKER_BACKEND"] = "none"
os.environ["SECRET_KEY"] = "test-secret"
os.environ["PUBLIC_URL"] = "https://tallyframe.test"
os.environ["STRIPE_SECRET_KEY"] = ""
os.environ["STRIPE_PRICE_STARTER"] = "price_starter"
os.environ["STRIPE_PRICE_PRO"] = "price_pro"
os.environ["RESEND_API_KEY"] = ""

from fastapi.testclient import TestClient  # noqa: E402

from tallyframe import db  # noqa: E402
from tallyframe.app import create_app  # noqa: E402
from tallyframe.emails import OUTBOX  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"
TABLES = [
    "rate_limits",
    "stripe_events",
    "minute_packs",
    "usage",
    "jobs",
    "uploads",
    "api_keys",
    "sessions",
    "login_tokens",
    "users",
]


@pytest.fixture(scope="session", autouse=True)
def _schema() -> Iterator[None]:
    import psycopg

    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as conn:
        conn.execute("drop schema public cascade")
        conn.execute("create schema public")
    db.migrate()
    yield
    db.reset_pool()
    shutil.rmtree(STORAGE_DIR, ignore_errors=True)


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    with db.transaction() as conn:
        db.execute(conn, f"truncate {', '.join(TABLES)} cascade")
    OUTBOX.clear()
    yield


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(), base_url="https://tallyframe.test")


def sign_in(client: TestClient, email: str = "sam@example.com") -> dict:
    response = client.post("/v1/auth/login", json={"email": email})
    assert response.status_code == 200
    token = OUTBOX[-1]["text"].split("token=")[1].split()[0]
    response = client.post("/v1/auth/verify", json={"token": token})
    assert response.status_code == 200
    client.headers["X-Requested-With"] = "tallyframe"
    return response.json()["user"]


def set_plan(email: str, plan: str) -> None:
    with db.transaction() as conn:
        db.execute(conn, "update users set plan = %s where email = %s", (plan, email))


def upload_video(client: TestClient, path: Path | None = None) -> dict:
    source = path or FIXTURES / "clip.mp4"
    data = source.read_bytes()
    created = client.post(
        "/v1/uploads", json={"filename": "Main gate.mp4", "size_bytes": len(data), "content_type": "video/mp4"}
    )
    assert created.status_code == 200, created.text
    body = created.json()
    put_path = body["upload_url"].split("https://tallyframe.test/api", 1)[1]
    put = client.put(put_path, content=data)
    assert put.status_code == 200, put.text
    done = client.post(f"/v1/uploads/{body['id']}/complete")
    assert done.status_code == 200, done.text
    return done.json()


def fake_upload(duration: float, user_email: str | None = None) -> str:
    with db.transaction() as conn:
        user = db.one(conn, "select id from users where email = %s", (user_email,)) if user_email else None
        row = db.one(
            conn,
            """
            insert into uploads (user_id, object_key, filename, size_bytes, content_type, status,
                duration_seconds, width, height, fps)
            values (%s, 'uploads/x/source.mp4', 'clip.mp4', 1000, 'video/mp4', 'ready', %s, 1280, 720, 30)
            returning id
            """,
            (user["id"] if user else None, duration),
        )
    assert row is not None
    return str(row["id"])
