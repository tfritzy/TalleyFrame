import math
from dataclasses import dataclass

from .models import JobSettings
from .plans import MULTIPLIERS, PAY_PER_VIDEO


@dataclass(frozen=True)
class MultiplierPart:
    label: str
    value: float


@dataclass(frozen=True)
class Quote:
    duration_seconds: float
    multiplier: float
    parts: tuple[MultiplierPart, ...]
    billable_tenths: int
    pay_per_video_cents: int

    @property
    def billable_minutes(self) -> float:
        return self.billable_tenths / 10

    def to_json(self) -> dict:
        return {
            "duration_seconds": self.duration_seconds,
            "multiplier": self.multiplier,
            "parts": [{"label": p.label, "value": p.value} for p in self.parts],
            "billable_minutes": self.billable_minutes,
            "pay_per_video_cents": self.pay_per_video_cents,
        }


def is_broad_narrowed(settings: JobSettings) -> bool:
    return settings.model == "broad" and 0 < len(settings.classes) <= MULTIPLIERS.broad_narrow_max_types


def multiplier_parts(settings: JobSettings) -> tuple[MultiplierPart, ...]:
    if settings.model == "everyday":
        model_part = MultiplierPart("Everyday objects", MULTIPLIERS.everyday)
    elif settings.model == "describe":
        model_part = MultiplierPart("Describe it", MULTIPLIERS.describe)
    elif is_broad_narrowed(settings):
        model_part = MultiplierPart(
            f"Broad catalog, up to {MULTIPLIERS.broad_narrow_max_types} types", MULTIPLIERS.broad_narrowed
        )
    else:
        model_part = MultiplierPart("Broad catalog, all types", MULTIPLIERS.broad_full)
    if settings.detail == "high":
        detail_part = MultiplierPart("High detail", MULTIPLIERS.detail_high)
    else:
        detail_part = MultiplierPart("Standard detail", MULTIPLIERS.detail_standard)
    return (model_part, detail_part)


def total_multiplier(settings: JobSettings) -> float:
    value = 1.0
    for part in multiplier_parts(settings):
        value *= part.value
    return round(value, 4)


def billable_tenths(duration_seconds: float, multiplier: float) -> int:
    if duration_seconds <= 0:
        return 0
    raw = duration_seconds * multiplier / 6
    return max(1, math.ceil(round(raw, 6)))


def pay_per_video_cents(tenths: int) -> int:
    return max(PAY_PER_VIDEO.minimum_cents, math.ceil(tenths * PAY_PER_VIDEO.cents_per_minute / 10))


def quote(duration_seconds: float, settings: JobSettings) -> Quote:
    parts = multiplier_parts(settings)
    multiplier = total_multiplier(settings)
    tenths = billable_tenths(duration_seconds, multiplier)
    return Quote(
        duration_seconds=round(duration_seconds, 3),
        multiplier=multiplier,
        parts=parts,
        billable_tenths=tenths,
        pay_per_video_cents=pay_per_video_cents(tenths),
    )
