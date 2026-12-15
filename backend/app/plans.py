import math
import os
from dataclasses import dataclass, asdict


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    return int(raw) if raw else default


@dataclass(frozen=True)
class Plan:
    id: str
    name: str
    price_usd_month: int
    monthly_minutes: int
    max_video_minutes: int
    max_upload_mb: int
    max_stream_minutes: int
    concurrent_jobs: int
    custom_prompts: bool
    retention_days: int
    highlights: tuple[str, ...]

    def public(self) -> dict:
        data = asdict(self)
        data["highlights"] = list(self.highlights)
        return data


PLANS: dict[str, Plan] = {
    "free": Plan(
        id="free",
        name="Free test run",
        price_usd_month=0,
        monthly_minutes=_env_int("FREE_MINUTES", 15),
        max_video_minutes=_env_int("FREE_MAX_VIDEO_MINUTES", 1),
        max_upload_mb=200,
        max_stream_minutes=0,
        concurrent_jobs=1,
        custom_prompts=False,
        retention_days=3,
        highlights=(
            "Try it on clips up to 1 minute",
            f"{_env_int('FREE_MINUTES', 15)} minutes of video each month",
            "80 everyday object types",
            "Lines, zones, CSV export and API access",
        ),
    ),
    "starter": Plan(
        id="starter",
        name="Starter",
        price_usd_month=_env_int("STARTER_PRICE_USD", 14),
        monthly_minutes=_env_int("STARTER_MINUTES", 400),
        max_video_minutes=30,
        max_upload_mb=2048,
        max_stream_minutes=30,
        concurrent_jobs=2,
        custom_prompts=True,
        retention_days=14,
        highlights=(
            f"{_env_int('STARTER_MINUTES', 400):,} minutes of video each month",
            "Videos up to 30 minutes",
            "4,500+ object types, or describe your own",
            "Live streams up to 30 minutes",
            "Extra minutes at 3 cents each",
        ),
    ),
    "pro": Plan(
        id="pro",
        name="Pro",
        price_usd_month=_env_int("PRO_PRICE_USD", 49),
        monthly_minutes=_env_int("PRO_MINUTES", 1500),
        max_video_minutes=120,
        max_upload_mb=5120,
        max_stream_minutes=240,
        concurrent_jobs=4,
        custom_prompts=True,
        retention_days=30,
        highlights=(
            f"{_env_int('PRO_MINUTES', 1500):,} minutes of video each month",
            "Videos up to 2 hours",
            "4,500+ object types, or describe your own",
            "Live streams up to 4 hours",
            "Priority processing",
            "Extra minutes at 3 cents each",
        ),
    ),
}

PAID_PLANS = ("starter", "pro")

MINUTE_PACK = {
    "minutes": int(os.environ.get("MINUTE_PACK_MINUTES", "500")),
    "price_usd": float(os.environ.get("MINUTE_PACK_PRICE_USD", "15")),
}

SINGLE_VIDEO = {
    "cents_per_minute": _env_int("SINGLE_VIDEO_CENTS_PER_MINUTE", 5),
    "minimum_cents": _env_int("SINGLE_VIDEO_MINIMUM_CENTS", 200),
    "max_video_minutes": _env_int("SINGLE_VIDEO_MAX_MINUTES", 120),
    "max_upload_mb": _env_int("SINGLE_VIDEO_MAX_UPLOAD_MB", 5120),
    "retention_days": _env_int("SINGLE_VIDEO_RETENTION_DAYS", 14),
}


def single_video_price_cents(billable_seconds: float) -> int:
    cents = math.ceil(billable_seconds / 60 * SINGLE_VIDEO["cents_per_minute"] - 1e-9)
    return max(SINGLE_VIDEO["minimum_cents"], cents)


DETAIL_LEVELS = {
    "standard": {"label": "Standard", "image_size": 640, "multiplier": 1.0},
    "high": {"label": "High", "image_size": 1280, "multiplier": float(os.environ.get("HIGH_DETAIL_MULTIPLIER", "3"))},
}


def get_plan(plan_id: str | None) -> Plan:
    return PLANS.get(plan_id or "free", PLANS["free"])
