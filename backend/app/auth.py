import hmac
import re
from datetime import timedelta
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from .config import get_settings
from .db import connection, iso, now, parse_iso, transaction
from .email_sender import EmailNotConfigured, send_login_email
from .ratelimit import limiter
from .security import hash_token, new_id, new_token
from .users import User, account_summary, user_from_row

SESSION_COOKIE = "tf_session"
CSRF_HEADER = "x-requested-with"
API_KEY_PREFIX = "tfk_"
SESSION_DAYS = 30
LOGIN_TOKEN_MINUTES = 20
EMAIL_PATTERN = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$")
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LinkRequest(BaseModel):
    email: str
    next: str | None = None


class VerifyRequest(BaseModel):
    token: str


def client_ip(request: Request) -> str:
    secret = get_settings().proxy_secret
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded and (not secret or hmac.compare_digest(request.headers.get("x-proxy-secret", ""), secret)):
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _user_for_api_key(key: str) -> User | None:
    with transaction() as conn:
        row = conn.execute(
            "SELECT users.* FROM api_keys JOIN users ON users.id = api_keys.user_id "
            "WHERE api_keys.key_hash = ? AND api_keys.revoked_at IS NULL",
            (hash_token(key),),
        ).fetchone()
        if row is None:
            return None
        conn.execute("UPDATE api_keys SET last_used_at = ? WHERE key_hash = ?", (iso(now()), hash_token(key)))
    return user_from_row(row)


def _user_for_session(token: str) -> User | None:
    with connection() as conn:
        row = conn.execute(
            "SELECT users.*, sessions.expires_at AS session_expires FROM sessions "
            "JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ?",
            (hash_token(token),),
        ).fetchone()
    if row is None or parse_iso(row["session_expires"]) < now():
        return None
    return user_from_row(row)


def optional_user(request: Request) -> User | None:
    authorization = request.headers.get("authorization", "")
    if authorization.lower().startswith("bearer "):
        key = authorization[7:].strip()
        user = _user_for_api_key(key) if key.startswith(API_KEY_PREFIX) else None
        if user is None:
            raise HTTPException(status_code=401, detail="That API key isn't valid.")
        return user
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    user = _user_for_session(token)
    if user is not None and request.method not in SAFE_METHODS and request.headers.get(CSRF_HEADER) != "tallyframe":
        raise HTTPException(status_code=403, detail="Missing request header.")
    return user


def require_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise HTTPException(status_code=401, detail="Please sign in.")
    return user


def _safe_next(value: str | None) -> str:
    if value and value.startswith("/") and not value.startswith("//") and len(value) < 200:
        return value
    return "/app"


def normalize_email(raw: str) -> str:
    email = raw.strip().lower()
    if len(email) > 254 or not EMAIL_PATTERN.match(email):
        raise HTTPException(status_code=422, detail="Please enter a valid email address.")
    return email


def create_login_link(email: str, next_path: str | None, lifetime: timedelta) -> str:
    token = new_token()
    with transaction() as conn:
        conn.execute("DELETE FROM login_tokens WHERE expires_at < ?", (iso(now()),))
        conn.execute(
            "INSERT INTO login_tokens (token_hash, email, expires_at) VALUES (?, ?, ?)",
            (hash_token(token), email, iso(now() + lifetime)),
        )
    return f"{get_settings().public_base_url}/auth/verify?token={token}&next={quote(_safe_next(next_path))}"


def find_or_create_user(conn, email: str):
    row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if row is None:
        user_id = new_id("usr")
        conn.execute(
            "INSERT INTO users (id, email, plan, created_at) VALUES (?, ?, 'free', ?) ON CONFLICT (email) DO NOTHING",
            (user_id, email, iso(now())),
        )
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    return row


@router.post("/request-link")
def request_link(body: LinkRequest, request: Request) -> dict:
    email = normalize_email(body.email)
    if not limiter.allow(f"link-ip:{client_ip(request)}", 20, 3600) or not limiter.allow(f"link-email:{email}", 5, 3600):
        raise HTTPException(status_code=429, detail="Too many sign-in emails. Please wait a bit and try again.")
    link = create_login_link(email, body.next, timedelta(minutes=LOGIN_TOKEN_MINUTES))
    try:
        send_login_email(email, link)
    except EmailNotConfigured:
        raise HTTPException(status_code=503, detail="Sign-in email isn't set up yet.")
    except Exception:
        raise HTTPException(status_code=502, detail="We couldn't send the email. Please try again.")
    return {"ok": True}


@router.post("/verify")
def verify(body: VerifyRequest, request: Request, response: Response) -> dict:
    if not limiter.allow(f"verify-ip:{client_ip(request)}", 30, 600):
        raise HTTPException(status_code=429, detail="Too many attempts. Please wait a bit.")
    token_hash = hash_token(body.token.strip())
    session_token = new_token()
    with transaction() as conn:
        row = conn.execute("SELECT * FROM login_tokens WHERE token_hash = ?", (token_hash,)).fetchone()
        if row is None or row["used_at"] is not None or parse_iso(row["expires_at"]) < now():
            raise HTTPException(status_code=400, detail="This sign-in link has expired or was already used.")
        conn.execute("UPDATE login_tokens SET used_at = ? WHERE token_hash = ?", (iso(now()), token_hash))
        user_row = find_or_create_user(conn, row["email"])
        conn.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
            (hash_token(session_token), user_row["id"], iso(now() + timedelta(days=SESSION_DAYS)), iso(now())),
        )
    response.set_cookie(
        SESSION_COOKIE,
        session_token,
        max_age=SESSION_DAYS * 86400,
        httponly=True,
        secure=get_settings().secure_cookies,
        samesite="lax",
        path="/",
    )
    return account_summary(user_from_row(user_row))


@router.post("/logout")
def logout(request: Request, response: Response) -> dict:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        with transaction() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(token),))
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User | None = Depends(optional_user)) -> dict:
    return {"user": account_summary(user) if user else None}


keys_router = APIRouter(prefix="/api/keys", tags=["api keys"])


class KeyCreate(BaseModel):
    name: str


@keys_router.get("")
def list_keys(user: User = Depends(require_user)) -> dict:
    with connection() as conn:
        rows = conn.execute(
            "SELECT id, prefix, name, created_at, last_used_at FROM api_keys "
            "WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC",
            (user.id,),
        ).fetchall()
    return {"keys": [dict(row) for row in rows]}


@keys_router.post("")
def create_key(body: KeyCreate, user: User = Depends(require_user)) -> dict:
    name = " ".join(body.name.split())[:60] or "API key"
    key = new_token(API_KEY_PREFIX, 30)
    key_id = new_id("key")
    with transaction() as conn:
        count = conn.execute(
            "SELECT COUNT(*) AS n FROM api_keys WHERE user_id = ? AND revoked_at IS NULL", (user.id,)
        ).fetchone()["n"]
        if count >= 10:
            raise HTTPException(status_code=400, detail="You can have up to 10 keys. Revoke one first.")
        conn.execute(
            "INSERT INTO api_keys (id, user_id, key_hash, prefix, name, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (key_id, user.id, hash_token(key), key[:10], name, iso(now())),
        )
    return {"id": key_id, "key": key, "name": name}


@keys_router.delete("/{key_id}")
def revoke_key(key_id: str, user: User = Depends(require_user)) -> dict:
    with transaction() as conn:
        result = conn.execute(
            "UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
            (iso(now()), key_id, user.id),
        )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Key not found.")
    return {"ok": True}
