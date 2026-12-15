import logging
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles

from . import auth, billing, jobs, local_storage, single
from .config import get_settings
from .db import connection
from .plans import DETAIL_LEVELS, MINUTE_PACK, PLANS, SINGLE_VIDEO

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=f"{settings.app_name} API", docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        if settings.secure_cookies:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        if request.url.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, error: RequestValidationError):
        first = error.errors()[0] if error.errors() else {}
        field = ".".join(str(part) for part in first.get("loc", [])[1:])
        message = first.get("msg", "Invalid request")
        return JSONResponse(status_code=422, content={"detail": f"{field}: {message}" if field else message})

    app.include_router(auth.router)
    app.include_router(auth.keys_router)
    app.include_router(jobs.router)
    app.include_router(billing.router)
    app.include_router(single.router)
    if settings.storage_backend == "local":
        app.include_router(local_storage.router)

    @app.get("/api/config")
    def public_config() -> dict:
        return {
            "app_name": settings.app_name,
            "support_email": settings.support_email,
            "billing_enabled": settings.billing_enabled,
            "minute_packs_enabled": settings.billing_enabled and bool(settings.stripe_price_minutes),
            "minute_pack": MINUTE_PACK,
            "detail_levels": DETAIL_LEVELS,
            "single_video": {**SINGLE_VIDEO, "enabled": bool(settings.stripe_secret_key and settings.stripe_webhook_secret)},
            "plans": [plan.public() for plan in PLANS.values()],
        }

    @app.get("/api/health")
    def health() -> dict:
        with connection() as conn:
            queued = conn.execute("SELECT COUNT(*) AS n FROM jobs WHERE status = 'queued'").fetchone()["n"]
            running = conn.execute("SELECT COUNT(*) AS n FROM jobs WHERE status = 'running'").fetchone()["n"]
        return {"ok": True, "queued": queued, "running": running}

    dist = settings.frontend_dist
    index = dist / "index.html"
    if (dist / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            return JSONResponse(status_code=404, content={"detail": "Not found."})
        candidate = (dist / path).resolve()
        if path and candidate.is_file() and dist.resolve() in candidate.parents:
            return FileResponse(candidate)
        if index.exists():
            return FileResponse(index, headers={"Cache-Control": "no-cache"})
        return PlainTextResponse("Frontend not built. Run `npm run build` in frontend/.", status_code=404)

    return app


app = create_app()
