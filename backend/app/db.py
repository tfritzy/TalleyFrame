import re
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

from .config import get_settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    plan TEXT NOT NULL DEFAULT 'free',
    stripe_customer_id TEXT,
    stripe_subscription_id TEXT,
    subscription_status TEXT,
    current_period_end TEXT,
    bonus_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS login_tokens (
    token_hash TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key_hash TEXT NOT NULL UNIQUE,
    prefix TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT,
    revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS uploads (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    guest_token_hash TEXT,
    storage_key TEXT NOT NULL,
    filename TEXT NOT NULL,
    size_bytes BIGINT NOT NULL,
    created_at TEXT NOT NULL,
    used_at TEXT
);
CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    stage TEXT,
    source_type TEXT NOT NULL,
    source_name TEXT NOT NULL,
    source_key TEXT,
    source_url TEXT,
    model_id TEXT NOT NULL,
    options_json TEXT NOT NULL,
    billing TEXT NOT NULL DEFAULT 'plan',
    price_cents INTEGER,
    checkout_id TEXT,
    payment_intent TEXT,
    refunded_at TEXT,
    regions_json TEXT,
    estimated_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
    processed_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
    progress DOUBLE PRECISION NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    cancel_requested INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    result_json TEXT,
    video_key TEXT,
    thumbnail_key TEXT,
    tracks_key TEXT,
    heartbeat_at TEXT,
    dispatched_at TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT,
    expires_at TEXT
);
CREATE INDEX IF NOT EXISTS jobs_user_created ON jobs(user_id, created_at);
CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, created_at);
CREATE TABLE IF NOT EXISTS usage (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    period TEXT NOT NULL,
    seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, period)
);
CREATE TABLE IF NOT EXISTS stripe_events (
    id TEXT PRIMARY KEY,
    received_at TEXT NOT NULL
);
"""

_init_lock = threading.Lock()
_initialized_for: set[str] = set()
_PLACEHOLDER = re.compile(r"\?")


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat()


def parse_iso(value: str) -> datetime:
    return datetime.fromisoformat(value)


def current_period() -> str:
    return now().strftime("%Y-%m")


class Connection:
    def __init__(self, raw: Any, postgres: bool):
        self.raw = raw
        self.postgres = postgres

    def execute(self, sql: str, params: tuple | list = ()):
        if self.postgres:
            sql = _PLACEHOLDER.sub("%s", sql)
        return self.raw.execute(sql, params)

    def executescript(self, script: str) -> None:
        if self.postgres:
            for statement in (part.strip() for part in script.split(";")):
                if statement:
                    self.raw.execute(statement)
        else:
            self.raw.executescript(script)


def _database_url() -> str:
    return get_settings().database_url


def _open() -> Connection:
    url = _database_url()
    if url.startswith(("postgres://", "postgresql://")):
        import psycopg
        from psycopg.rows import dict_row

        raw = psycopg.connect(url, autocommit=True, row_factory=dict_row, connect_timeout=15)
        conn = Connection(raw, postgres=True)
    else:
        raw = sqlite3.connect(url.removeprefix("sqlite:///"), timeout=30, isolation_level=None)
        raw.row_factory = sqlite3.Row
        raw.execute("PRAGMA journal_mode=WAL")
        raw.execute("PRAGMA foreign_keys=ON")
        raw.execute("PRAGMA busy_timeout=30000")
        conn = Connection(raw, postgres=False)
    with _init_lock:
        if url not in _initialized_for:
            conn.executescript(SCHEMA)
            _initialized_for.add(url)
    return conn


@contextmanager
def connection() -> Iterator[Connection]:
    conn = _open()
    try:
        yield conn
    finally:
        conn.raw.close()


@contextmanager
def transaction() -> Iterator[Connection]:
    conn = _open()
    try:
        conn.raw.execute("BEGIN" if conn.postgres else "BEGIN IMMEDIATE")
        yield conn
        conn.raw.execute("COMMIT")
    except BaseException:
        conn.raw.execute("ROLLBACK")
        raise
    finally:
        conn.raw.close()


def reset_init_cache() -> None:
    with _init_lock:
        _initialized_for.clear()
