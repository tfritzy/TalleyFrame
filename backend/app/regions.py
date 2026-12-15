from collections import Counter, defaultdict

MAX_REGIONS = 12
MAX_POLYGON_POINTS = 32


class RegionError(ValueError):
    pass


def validate_regions(raw: object) -> dict:
    if not isinstance(raw, dict):
        raise RegionError("Regions must be an object.")
    anchor = raw.get("anchor", "bottom")
    if anchor not in ("bottom", "center"):
        raise RegionError("Anchor must be bottom or center.")
    items = raw.get("regions", [])
    if not isinstance(items, list) or len(items) > MAX_REGIONS:
        raise RegionError(f"Use up to {MAX_REGIONS} lines and zones.")
    cleaned = []
    for index, item in enumerate(items):
        if not isinstance(item, dict) or item.get("type") not in ("line", "zone"):
            raise RegionError("Each region must be a line or a zone.")
        points = item.get("points")
        if not isinstance(points, list):
            raise RegionError("Each region needs points.")
        pairs = []
        for point in points:
            if not (isinstance(point, list) and len(point) == 2 and all(isinstance(v, (int, float)) for v in point)):
                raise RegionError("Points must be [x, y] pairs.")
            x, y = float(point[0]), float(point[1])
            if not (0 <= x <= 1 and 0 <= y <= 1):
                raise RegionError("Points must be between 0 and 1.")
            pairs.append([round(x, 4), round(y, 4)])
        if item["type"] == "line" and len(pairs) != 2:
            raise RegionError("A line needs exactly 2 points.")
        if item["type"] == "zone" and not 3 <= len(pairs) <= MAX_POLYGON_POINTS:
            raise RegionError(f"A zone needs 3 to {MAX_POLYGON_POINTS} points.")
        name = " ".join(str(item.get("name") or "").split())[:40] or f"{'Line' if item['type'] == 'line' else 'Zone'} {index + 1}"
        cleaned.append({"id": str(item.get("id") or f"r{index + 1}")[:20], "name": name, "type": item["type"], "points": pairs})
    return {"anchor": anchor, "regions": cleaned}


def _anchor(box: list[int], scale: int, anchor: str) -> tuple[float, float]:
    x1, y1, x2, y2 = box
    x = (x1 + x2) / 2 / scale
    y = (y2 if anchor == "bottom" else (y1 + y2) / 2) / scale
    return x, y


def _side(a, b, p) -> float:
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])


def _crosses(p, q, a, b) -> bool:
    d1, d2 = _side(a, b, p), _side(a, b, q)
    d3, d4 = _side(p, q, a), _side(p, q, b)
    return (d1 > 0) != (d2 > 0) and (d3 > 0) != (d4 > 0) and d1 != 0 and d2 != 0


def _inside(point, polygon) -> bool:
    x, y = point
    inside = False
    j = len(polygon) - 1
    for i in range(len(polygon)):
        xi, yi = polygon[i]
        xj, yj = polygon[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def analyze(tracks: dict, config: dict) -> list[dict]:
    scale = tracks["scale"]
    classes = tracks["classes"]
    times = tracks["frame_times"]
    anchor = config["anchor"]
    frame_gap = (times[-1] / max(1, len(times) - 1)) if len(times) > 1 else 0.1
    output = []
    for region in config["regions"]:
        points = region["points"]
        if region["type"] == "line":
            a, b = points
            crossed_in: Counter = Counter()
            crossed_out: Counter = Counter()
            for track in tracks["tracks"]:
                label = classes[track["c"]]
                boxes = track["b"]
                previous = None
                for index in range(len(track["f"])):
                    point = _anchor(boxes[index * 4:index * 4 + 4], scale, anchor)
                    if previous is not None and _crosses(previous, point, a, b):
                        if _side(a, b, point) > 0:
                            crossed_in[label] += 1
                        else:
                            crossed_out[label] += 1
                    previous = point
            labels = sorted(set(crossed_in) | set(crossed_out), key=lambda n: -(crossed_in[n] + crossed_out[n]))
            output.append({
                "id": region["id"], "name": region["name"], "type": "line",
                "counts": [{"name": n, "in": crossed_in[n], "out": crossed_out[n]} for n in labels],
            })
        else:
            entered: Counter = Counter()
            dwell: dict[str, list[float]] = defaultdict(list)
            occupancy: dict[int, Counter] = defaultdict(Counter)
            for track in tracks["tracks"]:
                label = classes[track["c"]]
                boxes = track["b"]
                inside_frames = 0
                for index, frame in enumerate(track["f"]):
                    if _inside(_anchor(boxes[index * 4:index * 4 + 4], scale, anchor), points):
                        inside_frames += 1
                        occupancy[frame][label] += 1
                if inside_frames:
                    entered[label] += 1
                    dwell[label].append(inside_frames * frame_gap)
            peak: Counter = Counter()
            for counts in occupancy.values():
                for label, count in counts.items():
                    peak[label] = max(peak[label], count)
            output.append({
                "id": region["id"], "name": region["name"], "type": "zone",
                "counts": [
                    {"name": n, "entered": entered[n], "peak": peak[n],
                     "avg_dwell_seconds": round(sum(dwell[n]) / len(dwell[n]), 2)}
                    for n in sorted(entered, key=lambda n: -entered[n])
                ],
            })
    return output
