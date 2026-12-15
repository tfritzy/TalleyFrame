import os
from dataclasses import dataclass, field
from pathlib import Path


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def _env_int(name: str, default: int) -> int:
    raw = _env(name)
    return int(raw) if raw else default


def _env_float(name: str, default: float) -> float:
    raw = _env(name)
    return float(raw) if raw else default


@dataclass(frozen=True)
class Settings:
    app_name: str = field(default_factory=lambda: _env("APP_NAME", "Tallyframe"))
    environment: str = field(default_factory=lambda: _env("ENVIRONMENT", "development"))
    public_base_url: str = field(default_factory=lambda: _env("PUBLIC_BASE_URL", "http://localhost:8000").rstrip("/"))
    data_dir: Path = field(default_factory=lambda: Path(_env("DATA_DIR", "./data")).resolve())
    models_dir: Path = field(default_factory=lambda: Path(_env("MODELS_DIR", "./models")).resolve())
    frontend_dist: Path = field(default_factory=lambda: Path(_env("FRONTEND_DIST", "../frontend/dist")).resolve())
    support_email: str = field(default_factory=lambda: _env("SUPPORT_EMAIL", "support@example.com"))

    email_from: str = field(default_factory=lambda: _env("EMAIL_FROM", ""))
    resend_api_key: str = field(default_factory=lambda: _env("RESEND_API_KEY"))

    stripe_secret_key: str = field(default_factory=lambda: _env("STRIPE_SECRET_KEY"))
    stripe_webhook_secret: str = field(default_factory=lambda: _env("STRIPE_WEBHOOK_SECRET"))
    stripe_price_starter: str = field(default_factory=lambda: _env("STRIPE_PRICE_STARTER"))
    stripe_price_pro: str = field(default_factory=lambda: _env("STRIPE_PRICE_PRO"))
    stripe_price_minutes: str = field(default_factory=lambda: _env("STRIPE_PRICE_MINUTES"))

    database_url_raw: str = field(default_factory=lambda: _env("DATABASE_URL"))

    storage_backend: str = field(default_factory=lambda: _env("STORAGE_BACKEND", "local"))
    s3_endpoint_url: str = field(default_factory=lambda: _env("S3_ENDPOINT_URL"))
    s3_bucket: str = field(default_factory=lambda: _env("S3_BUCKET"))
    s3_access_key_id: str = field(default_factory=lambda: _env("S3_ACCESS_KEY_ID"))
    s3_secret_access_key: str = field(default_factory=lambda: _env("S3_SECRET_ACCESS_KEY"))
    s3_region: str = field(default_factory=lambda: _env("S3_REGION", "auto"))
    local_storage_secret: str = field(default_factory=lambda: _env("LOCAL_STORAGE_SECRET", "dev-only-secret"))

    dispatch_mode: str = field(default_factory=lambda: _env("DISPATCH_MODE", "thread"))
    modal_app_name: str = field(default_factory=lambda: _env("MODAL_APP_NAME", "tallyframe"))

    device: str = field(default_factory=lambda: _env("INFERENCE_DEVICE", "auto"))
    target_fps: float = field(default_factory=lambda: _env_float("TARGET_FPS", 10.0))
    stale_job_seconds: int = field(default_factory=lambda: _env_int("STALE_JOB_SECONDS", 180))
    max_job_attempts: int = field(default_factory=lambda: _env_int("MAX_JOB_ATTEMPTS", 2))
    proxy_secret: str = field(default_factory=lambda: _env("PROXY_SECRET"))
    allow_private_stream_hosts: bool = field(default_factory=lambda: _env("ALLOW_PRIVATE_STREAM_HOSTS") == "1")

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def secure_cookies(self) -> bool:
        return self.public_base_url.startswith("https://")

    @property
    def database_url(self) -> str:
        return self.database_url_raw or f"sqlite:///{self.data_dir / 'app.db'}"

    @property
    def storage_dir(self) -> Path:
        return self.data_dir / "storage"

    @property
    def work_dir(self) -> Path:
        return self.data_dir / "work"

    @property
    def billing_enabled(self) -> bool:
        return bool(self.stripe_secret_key and self.stripe_webhook_secret and self.stripe_price_starter and self.stripe_price_pro)

    @property
    def email_enabled(self) -> bool:
        return bool(self.resend_api_key and self.email_from)

    def ensure_dirs(self) -> None:
        for path in (self.data_dir, self.storage_dir, self.work_dir):
            path.mkdir(parents=True, exist_ok=True)


_settings: Settings | None = None


def get_settings() -> Settings:
    global _settings
    if _settings is None:
        _settings = Settings()
        _settings.ensure_dirs()
    return _settings


def reset_settings() -> None:
    global _settings
    _settings = None
