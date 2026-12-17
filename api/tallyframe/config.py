import os
from dataclasses import dataclass
from functools import lru_cache


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


@dataclass(frozen=True)
class Settings:
    env: str
    public_url: str
    database_url: str
    secret_key: str
    storage_backend: str
    local_storage_dir: str
    r2_account_id: str
    r2_access_key_id: str
    r2_secret_access_key: str
    r2_bucket: str
    stripe_secret_key: str
    stripe_webhook_secret: str
    stripe_price_starter: str
    stripe_price_pro: str
    resend_api_key: str
    email_from: str
    worker_backend: str
    modal_app: str
    weights_dir: str
    weights_everyday: str
    weights_broad: str
    weights_open: str
    device: str
    run_maintenance: bool
    proxy_secret: str

    @property
    def is_dev(self) -> bool:
        return self.env == "development"

    @property
    def is_test(self) -> bool:
        return self.env == "test"

    @property
    def stripe_enabled(self) -> bool:
        return bool(self.stripe_secret_key)


@lru_cache
def get_settings() -> Settings:
    return Settings(
        env=_env("APP_ENV", "production"),
        public_url=_env("PUBLIC_URL", "http://localhost:5173").rstrip("/"),
        database_url=_env("DATABASE_URL", "postgresql://postgres@localhost/tallyframe?host=/tmp"),
        secret_key=_env("SECRET_KEY", ""),
        storage_backend=_env("STORAGE_BACKEND", "r2"),
        local_storage_dir=_env("LOCAL_STORAGE_DIR", "./.data/storage"),
        r2_account_id=_env("R2_ACCOUNT_ID"),
        r2_access_key_id=_env("R2_ACCESS_KEY_ID"),
        r2_secret_access_key=_env("R2_SECRET_ACCESS_KEY"),
        r2_bucket=_env("R2_BUCKET", "tallyframe"),
        stripe_secret_key=_env("STRIPE_SECRET_KEY"),
        stripe_webhook_secret=_env("STRIPE_WEBHOOK_SECRET"),
        stripe_price_starter=_env("STRIPE_PRICE_STARTER"),
        stripe_price_pro=_env("STRIPE_PRICE_PRO"),
        resend_api_key=_env("RESEND_API_KEY"),
        email_from=_env("EMAIL_FROM", "Tallyframe <hello@tallyframe.com>"),
        worker_backend=_env("WORKER_BACKEND", "modal"),
        modal_app=_env("MODAL_APP", "tallyframe"),
        weights_dir=_env("WEIGHTS_DIR", "./.data/weights"),
        weights_everyday=_env("WEIGHTS_EVERYDAY", "yolo11m.pt"),
        weights_broad=_env("WEIGHTS_BROAD", "yoloe-11l-seg-pf.pt"),
        weights_open=_env("WEIGHTS_OPEN", "yoloe-11l-seg.pt"),
        device=_env("DEVICE", ""),
        run_maintenance=_env("RUN_MAINTENANCE", "true").lower() in ("1", "true", "yes"),
        proxy_secret=_env("PROXY_SECRET"),
    )


def validate_settings(settings: Settings) -> list[str]:
    problems: list[str] = []
    if not settings.secret_key and not (settings.is_dev or settings.is_test):
        problems.append("SECRET_KEY is not set")
    if settings.storage_backend == "r2" and not settings.r2_access_key_id:
        problems.append("R2 credentials are not set")
    return problems
