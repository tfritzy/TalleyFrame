from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from uuid import UUID

from . import db
from .emails import send_login_link
from .security import hash_token, new_token, normalize_email

LOGIN_TOKEN_MINUTES = 20
SESSION_DAYS = 30
LOGIN_EMAILS_PER_HOUR = 5
API_KEY_PREFIX = "tf_"
MAX_API_KEYS = 10


@dataclass(frozen=True)
class User:
    id: UUID
    email: str
    plan: str
    stripe_customer_id: str | None
    subscription_status: str | None
    period_start: datetime | None
    period_end: datetime | None

    @staticmethod
    def from_row(row: db.Row) -> "User":
        return User(
            id=row["id"],
            email=row["email"],
            plan=row["plan"],
            stripe_customer_id=row["stripe_customer_id"],
            subscription_status=row["subscription_status"],
            period_start=row["period_start"],
            period_end=row["period_end"],
        )


class AuthError(Exception):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


def safe_next_path(raw: str | None) -> str:
    if not raw or not raw.startswith("/") or raw.startswith("//") or "\\" in raw:
        return "/dashboard"
    return raw[:500]


def request_login(email_raw: str, next_path: str | None = None) -> None:
    email = normalize_email(email_raw)
    if email is None:
        raise AuthError("Enter a valid email address.")
    token = new_token()
    with db.transaction() as conn:
        recent = db.one(
            conn,
            "select count(*) as n from login_tokens where email = %s and created_at > now() - interval '1 hour'",
            (email,),
        )
        if recent and recent["n"] >= LOGIN_EMAILS_PER_HOUR:
            raise AuthError("Too many sign-in emails. Try again in an hour.")
        db.execute(
            conn,
            "insert into login_tokens (token_hash, email, next_path, expires_at) values (%s, %s, %s, %s)",
            (hash_token(token), email, safe_next_path(next_path), _now() + timedelta(minutes=LOGIN_TOKEN_MINUTES)),
        )
    send_login_link(email, token)


def verify_login(token: str) -> tuple[str, str, User]:
    with db.transaction() as conn:
        row = db.one(
            conn,
            "select * from login_tokens where token_hash = %s for update",
            (hash_token(token),),
        )
        if row is None or row["used_at"] is not None or row["expires_at"] < _now():
            raise AuthError("This sign-in link has expired or was already used. Request a new one.")
        db.execute(conn, "update login_tokens set used_at = now() where token_hash = %s", (row["token_hash"],))
        user_row = db.one(
            conn,
            "insert into users (email) values (%s) on conflict (email) do update set email = excluded.email returning *",
            (row["email"],),
        )
        assert user_row is not None
        session = new_token()
        db.execute(
            conn,
            "insert into sessions (token_hash, user_id, expires_at) values (%s, %s, %s)",
            (hash_token(session), user_row["id"], _now() + timedelta(days=SESSION_DAYS)),
        )
        return session, row["next_path"] or "/dashboard", User.from_row(user_row)


def user_for_session(session: str) -> User | None:
    with db.transaction() as conn:
        row = db.one(
            conn,
            "select u.* from sessions s join users u on u.id = s.user_id where s.token_hash = %s and s.expires_at > now()",
            (hash_token(session),),
        )
    return User.from_row(row) if row else None


def end_session(session: str) -> None:
    with db.transaction() as conn:
        db.execute(conn, "delete from sessions where token_hash = %s", (hash_token(session),))


def user_for_api_key(key: str) -> User | None:
    if not key.startswith(API_KEY_PREFIX):
        return None
    with db.transaction() as conn:
        row = db.one(
            conn,
            """
            update api_keys set last_used_at = now()
            where key_hash = %s and revoked_at is null
            returning user_id
            """,
            (hash_token(key),),
        )
        if row is None:
            return None
        user_row = db.one(conn, "select * from users where id = %s", (row["user_id"],))
    return User.from_row(user_row) if user_row else None


def get_user(user_id: UUID) -> User | None:
    with db.transaction() as conn:
        row = db.one(conn, "select * from users where id = %s", (user_id,))
    return User.from_row(row) if row else None


def create_api_key(user: User, name: str) -> tuple[str, db.Row]:
    clean = " ".join(name.split())[:60] or "API key"
    key = API_KEY_PREFIX + new_token(24)
    with db.transaction() as conn:
        count = db.one(
            conn, "select count(*) as n from api_keys where user_id = %s and revoked_at is null", (user.id,)
        )
        if count and count["n"] >= MAX_API_KEYS:
            raise AuthError(f"You can have at most {MAX_API_KEYS} active keys. Revoke one first.")
        row = db.one(
            conn,
            """
            insert into api_keys (user_id, name, prefix, key_hash) values (%s, %s, %s, %s)
            returning id, name, prefix, created_at, last_used_at
            """,
            (user.id, clean, key[:7], hash_token(key)),
        )
    assert row is not None
    return key, row


def list_api_keys(user: User) -> list[db.Row]:
    with db.transaction() as conn:
        return db.all_rows(
            conn,
            """
            select id, name, prefix, created_at, last_used_at from api_keys
            where user_id = %s and revoked_at is null order by created_at
            """,
            (user.id,),
        )


def revoke_api_key(user: User, key_id: UUID) -> bool:
    with db.transaction() as conn:
        return (
            db.execute(
                conn,
                "update api_keys set revoked_at = now() where id = %s and user_id = %s and revoked_at is null",
                (key_id, user.id),
            )
            > 0
        )


def delete_user(user: User) -> None:
    with db.transaction() as conn:
        db.execute(conn, "delete from users where id = %s", (user.id,))
