import json

import pytest

from conftest import FIXTURES
from tallyframe import counting

CASES = json.loads((FIXTURES / "counting_cases.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_shared_cases(case: dict) -> None:
    regions = counting.parse_regions(case["regions"])
    events = counting.compute_events(case["data"], regions)
    got = [{k: v for k, v in e.to_json().items() if k != "label"} for e in events]
    assert got == case["expected"]


def test_totals_group_by_label_and_region() -> None:
    case = next(c for c in CASES if c["name"] == "several objects and regions")
    regions = counting.parse_regions(case["regions"])
    events = counting.compute_events(case["data"], regions)
    result = counting.totals(case["data"], regions, events)
    assert result["objects"] == [{"label": "car", "count": 2}, {"label": "truck", "count": 1}]
    gate = next(r for r in result["regions"] if r["id"] == "l1")
    assert (gate["in"], gate["out"]) == (1, 1)
    lot = next(r for r in result["regions"] if r["id"] == "z1")
    assert (lot["in"], lot["out"]) == (2, 1)


def test_point_in_polygon_concave() -> None:
    shape = ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.5, 0.4), (0.0, 1.0))
    assert counting.point_in_polygon(0.2, 0.2, shape)
    assert not counting.point_in_polygon(0.5, 0.8, shape)


@pytest.mark.parametrize(
    "regions, message",
    [
        ([{"id": "a", "kind": "line", "points": [[0, 0]]}], "exactly 2"),
        ([{"id": "a", "kind": "zone", "points": [[0, 0], [1, 1]]}], "3 to"),
        ([{"id": "a", "kind": "line", "points": [[0, 0], [2, 1]]}], "between 0 and 1"),
        ([{"id": "a", "kind": "circle", "points": []}], "line or zone"),
        (
            [
                {"id": "a", "kind": "line", "points": [[0, 0], [1, 1]]},
                {"id": "a", "kind": "line", "points": [[0, 0], [1, 1]]},
            ],
            "unique",
        ),
    ],
)
def test_parse_regions_rejects_bad_input(regions: list, message: str) -> None:
    with pytest.raises(counting.RegionError, match=message):
        counting.parse_regions(regions)


def test_parse_regions_defaults_name() -> None:
    [region] = counting.parse_regions([{"id": "a", "kind": "zone", "points": [[0, 0], [1, 0], [1, 1]]}])
    assert region.name == "Zone"
