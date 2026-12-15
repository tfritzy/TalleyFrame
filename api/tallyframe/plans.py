from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class Plan:
    id: str
    name: str
    price_cents: int
    monthly_minutes: int
    max_video_seconds: int
    streams: bool
    max_stream_minutes: int
    concurrent_jobs: int
    retention_days: int
    extra_minutes: bool


@dataclass(frozen=True)
class MinutePack:
    id: str
    minutes: int
    price_cents: int


@dataclass(frozen=True)
class PayPerVideo:
    cents_per_minute: int
    minimum_cents: int
    max_video_seconds: int
    retention_days: int


@dataclass(frozen=True)
class Multipliers:
    everyday: float
    describe: float
    broad_narrowed: float
    broad_full: float
    broad_narrow_max_types: int
    detail_standard: float
    detail_high: float


PLANS: dict[str, Plan] = {
    "free": Plan(
        id="free",
        name="Free",
        price_cents=0,
        monthly_minutes=15,
        max_video_seconds=60,
        streams=False,
        max_stream_minutes=0,
        concurrent_jobs=1,
        retention_days=7,
        extra_minutes=False,
    ),
    "starter": Plan(
        id="starter",
        name="Starter",
        price_cents=1400,
        monthly_minutes=400,
        max_video_seconds=2 * 60 * 60,
        streams=True,
        max_stream_minutes=120,
        concurrent_jobs=3,
        retention_days=30,
        extra_minutes=True,
    ),
    "pro": Plan(
        id="pro",
        name="Pro",
        price_cents=4900,
        monthly_minutes=1500,
        max_video_seconds=4 * 60 * 60,
        streams=True,
        max_stream_minutes=480,
        concurrent_jobs=10,
        retention_days=90,
        extra_minutes=True,
    ),
}

EXTRA_MINUTE_CENTS = 3

MINUTE_PACKS: dict[str, MinutePack] = {
    "pack_100": MinutePack(id="pack_100", minutes=100, price_cents=100 * EXTRA_MINUTE_CENTS),
    "pack_500": MinutePack(id="pack_500", minutes=500, price_cents=500 * EXTRA_MINUTE_CENTS),
    "pack_2000": MinutePack(id="pack_2000", minutes=2000, price_cents=2000 * EXTRA_MINUTE_CENTS),
}

PAY_PER_VIDEO = PayPerVideo(
    cents_per_minute=5,
    minimum_cents=200,
    max_video_seconds=2 * 60 * 60,
    retention_days=30,
)

MULTIPLIERS = Multipliers(
    everyday=1.0,
    describe=1.0,
    broad_narrowed=1.0,
    broad_full=2.0,
    broad_narrow_max_types=20,
    detail_standard=1.0,
    detail_high=3.0,
)

MAX_UPLOAD_BYTES = 4 * 1024 * 1024 * 1024
UNPAID_UPLOAD_HOURS = 24
STUCK_JOB_MINUTES = 30
MAX_JOB_ATTEMPTS = 3


def public_config() -> dict:
    return {
        "plans": [asdict(p) for p in PLANS.values()],
        "extra_minute_cents": EXTRA_MINUTE_CENTS,
        "minute_packs": [asdict(p) for p in MINUTE_PACKS.values()],
        "pay_per_video": asdict(PAY_PER_VIDEO),
        "multipliers": asdict(MULTIPLIERS),
        "max_upload_bytes": MAX_UPLOAD_BYTES,
    }
