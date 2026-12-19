from __future__ import annotations

import math

PART_SECONDS = 20 * 60
ID_STRIDE = 10_000_000


def split(start: float, end: float, length: float = PART_SECONDS) -> list[tuple[float, float]]:
    span = end - start
    if span <= 0:
        return []
    count = max(1, math.ceil(span / length - 1e-9))
    size = span / count
    return [(round(start + i * size, 3), round(end if i == count - 1 else start + (i + 1) * size, 3)) for i in range(count)]


def merge(parts: list[dict], trim_start: float) -> dict:
    ordered = sorted(parts, key=lambda p: p["start"])
    first = ordered[0]["tracks"]
    labels: list[str] = list(first["labels"])
    tracks: list[dict] = []
    light_total = 0.0
    light_weight = 0.0
    colour_total = 0.0
    colour_weight = 0.0
    duration = 0.0
    details = {"asked": 0, "answered": 0, "cost": 0.0}
    for index, part in enumerate(ordered):
        data = part["tracks"]
        for k in details:
            details[k] += (data.get("details") or {}).get(k, 0)
        offset = part["start"] - trim_start
        remap = []
        for name in data["labels"]:
            if name not in labels:
                labels.append(name)
            remap.append(labels.index(name))
        for track in data["tracks"]:
            merged = {
                "id": index * ID_STRIDE + int(track["id"]),
                "label": remap[track["label"]],
                "t": [round(t + offset, 3) for t in track["t"]],
                "b": track["b"],
            }
            if "d" in track:
                merged["d"] = track["d"]
            tracks.append(merged)
        weight = float(data.get("duration") or 0)
        duration = max(duration, offset + weight)
        footage = data.get("footage") or {}
        if footage.get("brightness") is not None:
            light_total += footage["brightness"] * weight
            light_weight += weight
        if footage.get("saturation") is not None:
            colour_total += footage["saturation"] * weight
            colour_weight += weight
    return {
        "version": 1,
        "width": first["width"],
        "height": first["height"],
        "duration": round(duration, 3),
        "sampleFps": first["sampleFps"],
        "labels": labels,
        "footage": {
            "brightness": round(light_total / light_weight, 1) if light_weight else None,
            "saturation": round(colour_total / colour_weight, 1) if colour_weight else None,
        },
        "tracks": tracks,
        "details": {**details, "cost": round(details["cost"], 5)},
    }
