import pytest

from tallyframe.models import SettingsError, parse_settings
from tallyframe.plans import MULTIPLIERS, PAY_PER_VIDEO
from tallyframe.pricing import billable_tenths, pay_per_video_cents, quote


def settings(**kw: object):
    base: dict = {"model": "everyday", "classes": [], "prompts": [], "detail": "standard"}
    base.update(kw)
    return parse_settings(base)


def test_everyday_standard_is_one_times() -> None:
    q = quote(120, settings())
    assert q.multiplier == 1
    assert q.billable_minutes == 2.0


def test_partial_minutes_round_up_to_a_tenth() -> None:
    assert billable_tenths(61, 1) == 11
    assert billable_tenths(60, 1) == 10
    assert billable_tenths(0.5, 1) == 1
    assert billable_tenths(0, 1) == 0


def test_broad_full_catalog_costs_double() -> None:
    q = quote(60, settings(model="broad"))
    assert q.multiplier == MULTIPLIERS.broad_full
    assert q.billable_minutes == 2.0


def test_broad_narrowed_costs_normal_rate() -> None:
    q = quote(60, settings(model="broad", classes=["forklift", "traffic cone"]))
    assert q.multiplier == MULTIPLIERS.broad_narrowed


def test_broad_with_many_types_costs_full_rate() -> None:
    from tallyframe.models import catalog

    many = list(catalog("broad")[: MULTIPLIERS.broad_narrow_max_types + 1])
    q = quote(60, settings(model="broad", classes=many))
    assert q.multiplier == MULTIPLIERS.broad_full


def test_high_detail_multiplies() -> None:
    q = quote(60, settings(detail="high"))
    assert q.multiplier == MULTIPLIERS.detail_high
    q2 = quote(60, settings(model="broad", detail="high"))
    assert q2.multiplier == MULTIPLIERS.broad_full * MULTIPLIERS.detail_high
    assert [p.label for p in q2.parts] == ["Broad catalog, all types", "High detail"]


def test_describe_needs_prompts() -> None:
    with pytest.raises(SettingsError):
        settings(model="describe", prompts=["  "])
    s = settings(model="describe", prompts=["red car", "Red  car", "bus"])
    assert s.prompts == ("red car", "bus")


def test_unknown_class_rejected() -> None:
    with pytest.raises(SettingsError):
        settings(classes=["unicorn"])


def test_class_names_are_canonical() -> None:
    assert settings(classes=["Person", "CAR"]).classes == ("person", "car")


def test_pay_per_video_minimum_and_rate() -> None:
    assert pay_per_video_cents(10) == PAY_PER_VIDEO.minimum_cents
    assert pay_per_video_cents(600) == 600 * PAY_PER_VIDEO.cents_per_minute // 10
    assert pay_per_video_cents(601) == 301
