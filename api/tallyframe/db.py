from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from threading import Lock
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from .config import get_settings

MIGRATIONS_DIR = Path(__file__).parent / "migrations"

Row = dict[str, Any]
Conn = psycopg.Connection[Row]

_pool: ConnectionPool[Conn] | None = None
_pool_lock = Lock()


def _make_pool(url: str) -> ConnectionPool[Conn]:
    return ConnectionPool(
        url,
        min_size=0,
        max_size=10,
        kwargs={"row_factory": dict_row, "autocommit": False},
        open=True,
        check=ConnectionPool.check_connection,
    )


def pool() -> ConnectionPool[Conn]:
    global _pool
    with _pool_lock:
        if _pool is None:
            _pool = _make_pool(get_settings().database_url)
        return _pool


def reset_pool() -> None:
    global _pool
    with _pool_lock:
        if _pool is not None:
            _pool.close()
        _pool = None


@contextmanager
def transaction() -> Iterator[Conn]:
    with pool().connection() as conn:
        with conn.transaction():
            yield conn


def one(conn: Conn, sql: str, params: tuple | dict = ()) -> Row | None:
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchone()


def all_rows(conn: Conn, sql: str, params: tuple | dict = ()) -> list[Row]:
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def execute(conn: Conn, sql: str, params: tuple | dict = ()) -> int:
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.rowcount


def json_value(value: Any) -> Jsonb:
    return Jsonb(value)


def migrate(url: str | None = None) -> list[str]:
    applied: list[str] = []
    with psycopg.connect(url or get_settings().database_url, autocommit=True) as conn:
        conn.execute(
            "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())"
        )
        conn.execute("select pg_advisory_lock(424242)")
        try:
            done = {r[0] for r in conn.execute("select name from schema_migrations").fetchall()}
            for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
                if path.name in done:
                    continue
                with conn.transaction():
                    conn.execute(path.read_text())
                    conn.execute("insert into schema_migrations (name) values (%s)", (path.name,))
                applied.append(path.name)
        finally:
            conn.execute("select pg_advisory_unlock(424242)")
    return applied
