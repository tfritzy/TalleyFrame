import hmac
import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import Depends, FastAPI, Header, Request, Response
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse

from . import auth, billing, db, jobs, quota
from .auth import AuthError, User
from .config import get_settings, validate_settings
from .models import MODELS, catalog
from .plans import public_config
from .ratelimit import RateLimited, hit
from .scheduler import Scheduler
from .security import normalize_email, verify_signature
from .storage import LocalStorage, get_storage

log = logging.getLogger("tallyframe.api")

SESSION_COOKIE = "tf_session"
CSRF_HEADER = "x-requested-with"
PROXY_HEADER = "x-proxy-secret"
API_RATE_PER_MINUTE = 120


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


def create_app() -> FastAPI:
    settings = get_settings()
    problems = validate_settings(settings)
    if problems:
        log.error("Configuration problems: %s", "; ".join(problems))
    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        scheduler = None if settings.is_test or not settings.run_maintenance else Scheduler()
        if scheduler:
            scheduler.start()
        try:
            yield
        finally:
            if scheduler:
                scheduler.stop()

    app = FastAPI(title="Tallyframe API", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)

    @app.exception_handler(ApiError)
    def _api_error(_: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse({"error": str(exc)}, status_code=exc.status)

    @app.exception_handler(jobs.JobError)
    def _job_error(_: Request, exc: jobs.JobError) -> JSONResponse:
        return JSONResponse({"error": str(exc)}, status_code=exc.status)

    @app.exception_handler(AuthError)
    def _auth_error(_: Request, exc: AuthError) -> JSONResponse:
        return JSONResponse({"error": str(exc)}, status_code=400)

    @app.exception_handler(billing.BillingError)
    def _billing_error(_: Request, exc: billing.BillingError) -> JSONResponse:
        return JSONResponse({"error": str(exc)}, status_code=400)

    @app.exception_handler(RateLimited)
    def _rate_limited(_: Request, __: RateLimited) -> JSONResponse:
        return JSONResponse({"error": "Too many requests. Slow down and try again shortly."}, status_code=429)

    @app.middleware("http")
    async def _proxy_only(request: Request, call_next: Any) -> Response:
        if settings.proxy_secret and request.url.path != "/v1/health":
            given = request.headers.get(PROXY_HEADER, "")
            if not hmac.compare_digest(given.encode(), settings.proxy_secret.encode()):
                return JSONResponse({"error": "Not found."}, status_code=404)
        return await call_next(request)

    @app.middleware("http")
    async def _headers(request: Request, call_next: Any) -> Response:
        response = await call_next(request)
        response.headers.setdefault("Cache-Control", "no-store")
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    register_routes(app)
    return app


def client_ip(request: Request) -> str:
    for header in ("cf-connecting-ip", "x-forwarded-for"):
        value = request.headers.get(header)
        if value:
            return value.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def optional_user(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> User | None:
    if authorization and authorization.lower().startswith("bearer "):
        key = authorization[7:].strip()
        user = auth.user_for_api_key(key)
        if user is None:
            raise ApiError("Invalid API key.", 401)
        hit(f"api:{user.id}", API_RATE_PER_MINUTE, 60)
        return user
    session = request.cookies.get(SESSION_COOKIE)
    if not session:
        return None
    user = auth.user_for_session(session)
    if user is not None and request.method not in ("GET", "HEAD", "OPTIONS"):
        if request.headers.get(CSRF_HEADER) != "tallyframe":
            raise ApiError("Missing request header.", 403)
    return user


OptionalUser = Annotated[User | None, Depends(optional_user)]


def required_user(user: OptionalUser) -> User:
    if user is None:
        raise ApiError("Sign in to continue.", 401)
    return user


RequiredUser = Annotated[User, Depends(required_user)]


def access_key(
    key: str | None = None,
    x_access_key: Annotated[str | None, Header()] = None,
) -> str | None:
    return x_access_key or key


AccessKey = Annotated[str | None, Depends(access_key)]


async def json_body(request: Request) -> dict:
    try:
        data = await request.json()
    except Exception as exc:
        raise ApiError("Send a JSON body.") from exc
    if not isinstance(data, dict):
        raise ApiError("Send a JSON object.")
    return data


Body = Annotated[dict, Depends(json_body)]


async def optional_json_body(request: Request) -> dict:
    raw = await request.body()
    if not raw.strip():
        return {}
    return await json_body(request)


OptionalBody = Annotated[dict, Depends(optional_json_body)]


def user_view(user: User) -> dict:
    return {"id": str(user.id), "email": user.email, "plan": user.plan}


def register_routes(app: FastAPI) -> None:
    settings = get_settings()

    @app.get("/v1/health")
    def health() -> dict:
        return {"ok": True}

    @app.get("/v1/config")
    def config() -> dict:
        data = public_config()
        data["models"] = [{"id": m.id, "name": m.name, "summary": m.summary} for m in MODELS.values()]
        data["billing_enabled"] = settings.stripe_enabled or settings.is_dev
        return data

    @app.get("/v1/catalog/{model}")
    def get_catalog(model: str, response: Response) -> dict:
        names = catalog(model)
        if not names:
            raise ApiError("Unknown catalog.", 404)
        response.headers["Cache-Control"] = "public, max-age=86400"
        return {"model": model, "labels": sorted(names, key=str.lower)}

    @app.post("/v1/auth/login")
    def login(request: Request, body: Body) -> dict:
        hit(f"login-ip:{client_ip(request)}", 20, 3600)
        auth.request_login(str(body.get("email") or ""), body.get("next"))
        return {"ok": True}

    @app.post("/v1/auth/verify")
    def verify(body: Body, response: Response) -> dict:
        session, next_path, user = auth.verify_login(str(body.get("token") or ""))
        response.set_cookie(
            SESSION_COOKIE,
            session,
            max_age=auth.SESSION_DAYS * 86400,
            httponly=True,
            secure=not settings.is_dev,
            samesite="lax",
            path="/",
        )
        return {"next": next_path, "user": user_view(user)}

    @app.post("/v1/auth/logout")
    def logout(request: Request, response: Response) -> dict:
        session = request.cookies.get(SESSION_COOKIE)
        if session:
            auth.end_session(session)
        response.delete_cookie(SESSION_COOKIE, path="/")
        return {"ok": True}

    @app.get("/v1/me")
    def me(user: OptionalUser) -> dict:
        return {"user": user_view(user) if user else None}

    @app.get("/v1/account")
    def account(user: RequiredUser) -> dict:
        plan = quota.plan_for(user)
        with db.transaction() as conn:
            bal = quota.balance(conn, user)
        return {
            "user": user_view(user),
            "plan": plan.id,
            "subscription_status": user.subscription_status,
            "renews_at": user.period_end.isoformat() if user.period_end else None,
            "has_billing": bool(user.stripe_customer_id),
            "balance": bal.to_json(),
        }

    @app.delete("/v1/account")
    def delete_account(user: RequiredUser, response: Response) -> dict:
        billing.cancel_subscription(user)
        storage = get_storage()
        with db.transaction() as conn:
            rows = db.all_rows(conn, "select id from jobs where user_id = %s", (user.id,))
            uploads = db.all_rows(conn, "select id from uploads where user_id = %s", (user.id,))
        for row in rows:
            storage.delete_prefix(f"jobs/{row['id']}/")
        for row in uploads:
            storage.delete_prefix(f"uploads/{row['id']}/")
        auth.delete_user(user)
        response.delete_cookie(SESSION_COOKIE, path="/")
        return {"ok": True}

    @app.get("/v1/api-keys")
    def list_keys(user: RequiredUser) -> dict:
        return {"keys": [_key_view(r) for r in auth.list_api_keys(user)]}

    @app.post("/v1/api-keys")
    def create_key(user: RequiredUser, body: Body) -> dict:
        key, row = auth.create_api_key(user, str(body.get("name") or ""))
        return {"key": key, "api_key": _key_view(row)}

    @app.delete("/v1/api-keys/{key_id}")
    def revoke_key(user: RequiredUser, key_id: UUID) -> dict:
        if not auth.revoke_api_key(user, key_id):
            raise ApiError("Key not found.", 404)
        return {"ok": True}

    @app.post("/v1/billing/subscribe")
    def subscribe(user: RequiredUser, body: Body) -> dict:
        return {"url": billing.subscribe_url(user, str(body.get("plan") or ""))}

    @app.post("/v1/billing/portal")
    def portal(user: RequiredUser) -> dict:
        return {"url": billing.portal_url(user)}

    @app.post("/v1/billing/minutes")
    def buy_minutes(user: RequiredUser, body: Body) -> dict:
        return {"url": billing.pack_checkout_url(user, str(body.get("pack_id") or ""))}

    @app.post("/v1/stripe/webhook")
    async def stripe_webhook(request: Request) -> dict:
        payload = await request.body()
        try:
            event = billing.parse_event(payload, request.headers.get("stripe-signature", ""))
        except Exception as exc:
            raise ApiError("Invalid webhook.", 400) from exc
        billing.handle_event(event, jobs.mark_paid)
        return {"received": True}

    @app.post("/v1/uploads")
    def create_upload(request: Request, user: OptionalUser, body: Body) -> dict:
        hit(f"upload:{user.id if user else client_ip(request)}", 60, 3600)
        return jobs.create_upload(
            user,
            str(body.get("filename") or "video.mp4"),
            int(body.get("size_bytes") or 0),
            str(body.get("content_type") or ""),
        )

    @app.post("/v1/uploads/{upload_id}/complete")
    def complete_upload(upload_id: UUID, user: OptionalUser) -> dict:
        return jobs.complete_upload(upload_id, user)

    @app.post("/v1/quote")
    def get_quote(user: OptionalUser, body: Body) -> dict:
        q, _, _ = jobs.build_quote(body, user)
        return jobs.quote_view(q, user)

    @app.post("/v1/jobs")
    def create_job(user: RequiredUser, body: Body) -> dict:
        return {"job": jobs.job_view(jobs.create_job(user, body))}

    @app.post("/v1/checkout/video")
    def checkout_video(request: Request, user: OptionalUser, body: Body) -> dict:
        hit(f"checkout:{client_ip(request)}", 30, 3600)
        email = normalize_email(str(body.get("email") or ""))
        if email is None:
            raise ApiError("Enter the email address where we should send your results.")
        return jobs.create_paid_job(body, email)

    @app.get("/v1/jobs")
    def list_jobs(user: RequiredUser, limit: int = 50, before: datetime | None = None) -> dict:
        rows = jobs.list_jobs(user, limit, before)
        return {"jobs": [_list_view(r) for r in rows]}

    @app.get("/v1/jobs/{job_id}")
    def get_job(job_id: str, user: OptionalUser, key: AccessKey) -> dict:
        row = jobs.get_job(job_id, user, key)
        data = jobs.job_view(row)
        data["owner"] = user is not None and row["user_id"] == user.id
        return {"job": data}

    @app.put("/v1/jobs/{job_id}/regions")
    def put_regions(job_id: str, user: OptionalUser, key: AccessKey, body: Body) -> dict:
        row = jobs.get_job(job_id, user, key)
        return {"regions": jobs.update_regions(row, body.get("regions"))}

    @app.post("/v1/jobs/{job_id}/counts")
    def job_counts(job_id: str, user: OptionalUser, key: AccessKey, body: OptionalBody) -> dict:
        row = jobs.get_job(job_id, user, key)
        return jobs.counts(row, body.get("regions"))

    @app.delete("/v1/jobs/{job_id}")
    def delete_job(job_id: str, user: RequiredUser) -> dict:
        row = jobs.get_job(job_id, user, None)
        if row["user_id"] != user.id:
            raise ApiError("Not found.", 404)
        jobs.delete_job(row)
        return {"ok": True}

    if settings.storage_backend == "local":
        register_local_storage(app)
    if settings.is_dev:

        @app.get("/v1/_dev/checkout/{job_id}")
        def dev_checkout(job_id: UUID) -> RedirectResponse:
            jobs.mark_paid(job_id, None, None, None)
            return RedirectResponse(f"{settings.public_url}/r/{job_id}?paid=1", status_code=303)


def register_local_storage(app: FastAPI) -> None:
    def check(action: str, key: str, exp: str, sig: str) -> None:
        if int(exp) < time.time() or not verify_signature(f"{action}:{key}:{exp}", sig):
            raise ApiError("Link expired.", 403)

    @app.put("/v1/_local/put/{key:path}")
    async def local_put(key: str, exp: str, sig: str, request: Request) -> dict:
        check("put", key, exp, sig)
        storage = get_storage()
        assert isinstance(storage, LocalStorage)
        target = storage.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("wb") as fh:
            async for chunk in request.stream():
                fh.write(chunk)
        return {"ok": True}

    @app.get("/v1/_local/get/{key:path}")
    def local_get(key: str, exp: str, sig: str, filename: str | None = None) -> FileResponse:
        check("get", key, exp, sig)
        storage = get_storage()
        assert isinstance(storage, LocalStorage)
        target = storage.path(key)
        if not target.exists():
            raise ApiError("Not found.", 404)
        media = "video/mp4" if key.endswith(".mp4") else "image/jpeg" if key.endswith(".jpg") else "application/octet-stream"
        headers = {"Cache-Control": "private, max-age=3600"}
        return FileResponse(target, media_type=media, filename=filename, headers=headers)


def _key_view(row: dict) -> dict:
    return {
        "id": str(row["id"]),
        "name": row["name"],
        "prefix": row["prefix"],
        "created_at": row["created_at"].isoformat(),
        "last_used_at": row["last_used_at"].isoformat() if row["last_used_at"] else None,
    }


def _list_view(row: dict) -> dict:
    data = jobs.job_view(row, include_urls=False)
    if row["poster_key"] and row["status"] == "succeeded":
        data["urls"] = {"poster": get_storage().download_url(row["poster_key"])}
    return data
