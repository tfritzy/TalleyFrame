from dataclasses import dataclass
from typing import Literal

DEBOUNCE_SECONDS = 0.5
MAX_REGIONS = 20
MAX_ZONE_POINTS = 32

Point = tuple[float, float]
Direction = Literal["in", "out"]


class RegionError(ValueError):
    pass


@dataclass(frozen=True)
class Region:
    id: str
    kind: Literal["line", "zone"]
    name: str
    points: tuple[Point, ...]

    def to_json(self) -> dict:
        return {"id": self.id, "kind": self.kind, "name": self.name, "points": [list(p) for p in self.points]}


@dataclass(frozen=True)
class Event:
    time: float
    track_id: int
    label: str
    kind: Literal["appear", "cross", "zone"]
    region_id: str | None
    direction: Direction | None

    def to_json(self) -> dict:
        return {
            "time": round(self.time, 3),
            "track_id": self.track_id,
            "label": self.label,
            "kind": self.kind,
            "region_id": self.region_id,
            "direction": self.direction,
        }


def parse_regions(raw: object) -> list[Region]:
    if not isinstance(raw, list):
        raise RegionError("Regions must be a list.")
    if len(raw) > MAX_REGIONS:
        raise RegionError(f"Use at most {MAX_REGIONS} lines and zones.")
    regions: list[Region] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, dict):
            raise RegionError("Each region must be an object.")
        rid = str(item.get("id") or "")[:40]
        kind = item.get("kind")
        name = " ".join(str(item.get("name") or "").split())[:40]
        points_raw = item.get("points")
        if not rid or rid in seen:
            raise RegionError("Each region needs a unique id.")
        if kind not in ("line", "zone"):
            raise RegionError("Region kind must be line or zone.")
        if not isinstance(points_raw, list):
            raise RegionError("Region points must be a list.")
        points: list[Point] = []
        for p in points_raw:
            if not isinstance(p, (list, tuple)) or len(p) != 2:
                raise RegionError("Each point must be [x, y].")
            x, y = float(p[0]), float(p[1])
            if not (0 <= x <= 1 and 0 <= y <= 1):
                raise RegionError("Points must be between 0 and 1.")
            points.append((x, y))
        if kind == "line" and len(points) != 2:
            raise RegionError("A line needs exactly 2 points.")
        if kind == "zone" and not (3 <= len(points) <= MAX_ZONE_POINTS):
            raise RegionError(f"A zone needs 3 to {MAX_ZONE_POINTS} points.")
        seen.add(rid)
        regions.append(Region(id=rid, kind=kind, name=name or ("Line" if kind == "line" else "Zone"), points=tuple(points)))
    return regions


def _cross(ax: float, ay: float, bx: float, by: float, px: float, py: float) -> float:
    return (bx - ax) * (py - ay) - (by - ay) * (px - ax)


def _sign(v: float, eps: float = 1e-9) -> int:
    return 0 if abs(v) < eps else (1 if v > 0 else -1)


def point_in_polygon(x: float, y: float, polygon: tuple[Point, ...]) -> bool:
    inside = False
    n = len(polygon)
    j = n - 1
    for i in range(n):
        xi, yi = polygon[i]
        xj, yj = polygon[j]
        if (yi > y) != (yj > y):
            x_cross = (xj - xi) * (y - yi) / (yj - yi) + xi
            if x < x_cross:
                inside = not inside
        j = i
    return inside


def _collapse(transitions: list[tuple[float, Direction]]) -> list[tuple[float, Direction]]:
    stack: list[tuple[float, Direction]] = []
    for t, d in transitions:
        if stack and stack[-1][1] != d and t - stack[-1][0] < DEBOUNCE_SECONDS:
            stack.pop()
            continue
        stack.append((t, d))
    return stack


def line_transitions(samples: list[tuple[float, float, float]], line: tuple[Point, ...]) -> list[tuple[float, Direction]]:
    (ax, ay), (bx, by) = line
    out: list[tuple[float, Direction]] = []
    last: tuple[float, float, float, float] | None = None
    for t, x, y in samples:
        c = _cross(ax, ay, bx, by, x, y)
        s = _sign(c)
        if s == 0:
            continue
        if last is not None:
            lt, lx, ly, lc = last
            if _sign(lc) != s:
                d1 = _sign(_cross(lx, ly, x, y, ax, ay))
                d2 = _sign(_cross(lx, ly, x, y, bx, by))
                if d1 != d2 or d1 == 0:
                    frac = abs(lc) / (abs(lc) + abs(c))
                    out.append((lt + frac * (t - lt), "in" if s > 0 else "out"))
        last = (t, x, y, c)
    return out


def zone_transitions(samples: list[tuple[float, float, float]], polygon: tuple[Point, ...]) -> list[tuple[float, Direction]]:
    out: list[tuple[float, Direction]] = []
    state: bool | None = None
    for t, x, y in samples:
        inside = point_in_polygon(x, y, polygon)
        if state is None:
            if inside:
                out.append((t, "in"))
        elif inside != state:
            out.append((t, "in" if inside else "out"))
        state = inside
    return out


def first_events(transitions: list[tuple[float, Direction]]) -> list[tuple[float, Direction]]:
    result: list[tuple[float, Direction]] = []
    seen: set[str] = set()
    for t, d in _collapse(transitions):
        if d not in seen:
            seen.add(d)
            result.append((t, d))
    return result


def track_samples(track: dict, fps: float, scale: int) -> list[tuple[float, float, float]]:
    frames = track["frames"]
    boxes = track["boxes"]
    samples: list[tuple[float, float, float]] = []
    for i, frame in enumerate(frames):
        x1, y1, x2, y2 = boxes[i * 4 : i * 4 + 4]
        samples.append((frame / fps, (x1 + x2) / 2 / scale, (y1 + y2) / 2 / scale))
    return samples


def compute_events(data: dict, regions: list[Region]) -> list[Event]:
    fps = float(data["fps"])
    scale = int(data.get("box_scale", 10000))
    labels: list[str] = data["labels"]
    events: list[Event] = []
    for track in data["tracks"]:
        samples = track_samples(track, fps, scale)
        if not samples:
            continue
        label = labels[track["label"]]
        events.append(Event(samples[0][0], track["id"], label, "appear", None, None))
        for region in regions:
            if region.kind == "line":
                transitions = line_transitions(samples, region.points)
                kind: Literal["cross", "zone"] = "cross"
            else:
                transitions = zone_transitions(samples, region.points)
                kind = "zone"
            for t, d in first_events(transitions):
                events.append(Event(t, track["id"], label, kind, region.id, d))
    events.sort(key=lambda e: (round(e.time, 6), e.track_id))
    return events


def totals(data: dict, regions: list[Region], events: list[Event]) -> dict:
    by_label: dict[str, int] = {}
    per_region: dict[str, dict[str, dict[str, int]]] = {r.id: {} for r in regions}
    for e in events:
        if e.kind == "appear":
            by_label[e.label] = by_label.get(e.label, 0) + 1
        elif e.region_id is not None and e.direction is not None:
            bucket = per_region[e.region_id].setdefault(e.label, {"in": 0, "out": 0})
            bucket[e.direction] += 1
    return {
        "objects": [{"label": k, "count": v} for k, v in sorted(by_label.items(), key=lambda kv: (-kv[1], kv[0]))],
        "regions": [
            {
                "id": r.id,
                "name": r.name,
                "kind": r.kind,
                "in": sum(v["in"] for v in per_region[r.id].values()),
                "out": sum(v["out"] for v in per_region[r.id].values()),
                "by_label": [
                    {"label": label, "in": v["in"], "out": v["out"]}
                    for label, v in sorted(per_region[r.id].items())
                ],
            }
            for r in regions
        ],
    }
