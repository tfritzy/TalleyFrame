from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np

from .pipeline import UserFacingError, load_model, open_video, tracker_config

GROUP = {"car": "vehicle", "truck": "vehicle", "bus": "vehicle", "motorcycle": "vehicle"}


@dataclass
class Assist:
    gate: bool = False
    rescue: bool = False
    tile: int = 0
    stitch: bool = False
    verify: str = ""
    verify_below: float = 0.45

    @classmethod
    def from_arm(cls, arm: dict) -> "Assist":
        a = arm.get("assist") or {}
        return cls(
            gate=bool(a.get("gate")),
            rescue=bool(a.get("rescue")),
            tile=640 if a.get("tile") is True else int(a.get("tile") or 0),
            stitch=bool(a.get("stitch")),
            verify=str(a.get("verify") or ""),
            verify_below=float(a.get("verifyBelow", 0.45)),
        )


class MotionGate:
    def __init__(
        self,
        width: int = 640,
        min_area: float = 0.00005,
        persist: int = 2,
        hold: int = 15,
        keyframe: int = 20,
        warmup: int = 20,
        camera_fraction: float = 0.35,
        camera_frames: int = 10,
    ) -> None:
        self.sub = cv2.createBackgroundSubtractorMOG2(history=300, varThreshold=25, detectShadows=True)
        self.width = width
        self.min_area = min_area
        self.persist = persist
        self.hold = hold
        self.keyframe = keyframe
        self.warmup = warmup
        self.camera_fraction = camera_fraction
        self.camera_frames = camera_frames
        self.kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (2, 2))
        self.count = 0
        self.streak = 0
        self.hold_left = 0
        self.camera_hits = 0
        self.disabled = False
        self.previous: list[tuple[float, float, float, float]] = []

    def step(self, frame: np.ndarray) -> tuple[bool, list[tuple[float, float, float, float]]]:
        h, w = frame.shape[:2]
        scale = self.width / w
        small = cv2.resize(frame, (self.width, max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
        mask = self.sub.apply(small)
        mask = np.where(mask == 255, 255, 0).astype(np.uint8)
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, self.kernel)
        mask = cv2.dilate(mask, self.kernel, iterations=2)
        sh, sw = mask.shape
        fraction = float(np.count_nonzero(mask)) / mask.size
        n, _, stats, _ = cv2.connectedComponentsWithStats(mask)
        blobs = []
        for x, y, bw, bh, area in stats[1:n]:
            if area >= self.min_area * mask.size:
                blobs.append((x / sw, y / sh, (x + bw) / sw, (y + bh) / sh))
        self.count += 1
        if self.count > self.warmup and fraction > self.camera_fraction:
            self.camera_hits += 1
            if self.camera_hits >= self.camera_frames:
                self.disabled = True
        persistent = [b for b in blobs if any(overlap(b, p) > 0 for p in self.previous)]
        self.previous = blobs
        self.streak = self.streak + 1 if blobs else 0
        if self.streak >= self.persist:
            self.hold_left = self.hold
        active = self.disabled or self.count <= self.warmup or self.hold_left > 0 or self.count % self.keyframe == 0
        if self.hold_left > 0:
            self.hold_left -= 1
        return active, persistent


def overlap(a: tuple[float, ...], b: tuple[float, ...]) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    if inter <= 0:
        return 0.0
    area = min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
    return inter / max(area, 1e-9)


def iou(a: np.ndarray, b: np.ndarray) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / max(union, 1e-9)


def crop_box(blob: tuple[float, ...], w: int, h: int, pad: float = 1.0, minimum: int = 160) -> tuple[int, int, int, int]:
    cx = (blob[0] + blob[2]) / 2 * w
    cy = (blob[1] + blob[3]) / 2 * h
    side = max((blob[2] - blob[0]) * w, (blob[3] - blob[1]) * h) * (1 + 2 * pad)
    side = max(side, minimum)
    x1 = int(max(0, cx - side / 2))
    y1 = int(max(0, cy - side / 2))
    x2 = int(min(w, cx + side / 2))
    y2 = int(min(h, cy + side / 2))
    return x1, y1, x2, y2


def rescue(model, frame: np.ndarray, data: np.ndarray, blobs, indices, imgsz: int, conf: float) -> np.ndarray:
    h, w = frame.shape[:2]
    found = []
    for blob in blobs:
        px = np.array([blob[0] * w, blob[1] * h, blob[2] * w, blob[3] * h])
        if any(overlap(tuple(px), tuple(d[:4])) > 0.3 for d in data):
            continue
        x1, y1, x2, y2 = crop_box(blob, w, h)
        if x2 - x1 < 8 or y2 - y1 < 8:
            continue
        r = model.predict(frame[y1:y2, x1:x2], imgsz=imgsz, conf=conf, classes=indices, verbose=False)[0]
        if r.boxes is None or len(r.boxes) == 0:
            continue
        for row in r.boxes.data.cpu().numpy():
            row = row.copy()
            row[[0, 2]] += x1
            row[[1, 3]] += y1
            if overlap(tuple(row[:4]), tuple(px)) <= 0:
                continue
            if any(iou(row[:4], d[:4]) > 0.5 for d in [*data, *found]):
                continue
            found.append(row[:6])
    if not found:
        return data
    return np.concatenate([data, np.array(found, dtype=data.dtype).reshape(-1, 6)]) if len(data) else np.array(found, dtype=np.float32)


@dataclass
class Builder:
    label: int
    t: list[float] = field(default_factory=list)
    b: list[float] = field(default_factory=list)
    best: float = 0.0
    crop: np.ndarray | None = None
    crop_box: tuple[int, int, int, int] | None = None


def make_tracker(name: str):
    from ultralytics.trackers.track import TRACKER_MAP
    from ultralytics.utils import YAML, IterableSimpleNamespace
    from ultralytics.utils.checks import check_yaml

    cfg = IterableSimpleNamespace(**YAML.load(check_yaml(tracker_config(name))))
    return TRACKER_MAP[cfg.tracker_type](args=cfg)


def detect_assisted(path: Path, arm: dict, classes: list[str], assist: Assist) -> dict:
    from ultralytics.engine.results import Boxes

    m, indices, labels = load_model(arm["model"], classes)
    label_index = {name: i for i, name in enumerate(labels)}
    tracker = make_tracker(arm["tracker"])
    cap, fps, _ = open_video(path)
    stride = max(1, round(fps / arm["fps"]))
    gate = MotionGate() if assist.gate or assist.rescue else None
    tracks: dict[int, Builder] = {}
    width = height = 0
    i = 0
    stats = {"sampled": 0, "detected": 0, "rescued": 0, "stitched": 0, "verified": 0, "dropped": 0, "gateOff": False}
    while True:
        if i % stride != 0:
            if not cap.grab():
                break
            i += 1
            continue
        ok, frame = cap.read()
        if not ok:
            break
        t = i / fps
        i += 1
        height, width = frame.shape[:2]
        stats["sampled"] += 1
        active, blobs = gate.step(frame) if gate else (True, [])
        if assist.gate and not active:
            continue
        stats["detected"] += 1
        kwargs = {"tile": assist.tile} if assist.tile else {}
        r = m.predict(frame, imgsz=arm["imgsz"], conf=arm["conf"], classes=indices, verbose=False, **kwargs)[0]
        data = r.boxes.data.cpu().numpy()[:, :6] if r.boxes is not None and len(r.boxes) else np.zeros((0, 6), dtype=np.float32)
        if assist.rescue and blobs and not (gate and gate.disabled):
            before = len(data)
            data = rescue(m, frame, data, blobs, indices, 640, max(arm["conf"], 0.35))
            stats["rescued"] += len(data) - before
        out = tracker.update(Boxes(data.astype(np.float32), (height, width)), frame)
        for row in out:
            x1, y1, x2, y2, tid, score, c = (float(v) for v in row[:7])
            name = m.names[int(c)]
            if name not in label_index:
                continue
            tb = tracks.get(int(tid))
            if tb is None:
                tb = tracks[int(tid)] = Builder(label=label_index[name])
            tb.t.append(round(t, 3))
            tb.b.extend([round(x1 / width, 4), round(y1 / height, 4), round((x2 - x1) / width, 4), round((y2 - y1) / height, 4)])
            if assist.verify and score > tb.best:
                tb.best = score
                if score < assist.verify_below:
                    bx = crop_box((x1 / width, y1 / height, x2 / width, y2 / height), width, height, pad=0.5, minimum=96)
                    crop = frame[bx[1] : bx[3], bx[0] : bx[2]]
                    side = max(crop.shape[:2])
                    tb.crop = cv2.resize(crop, None, fx=640 / side, fy=640 / side) if side > 640 else crop.copy()
                else:
                    tb.crop = None
    cap.release()
    if gate:
        stats["gateOff"] = gate.disabled
    if width == 0:
        raise UserFacingError("This video has no frames we could read in the chosen part.")
    if hasattr(m, "predictor") and m.predictor is not None:
        m.predictor = None
    built = [{"id": tid, "label": tb.label, "t": tb.t, "b": tb.b, "best": round(tb.best, 3)} for tid, tb in tracks.items()]
    if assist.verify:
        keep = []
        for item, tb in zip(built, tracks.values()):
            if tb.best >= assist.verify_below or tb.crop is None:
                keep.append(item)
                continue
            stats["verified"] += 1
            if confirm(assist.verify, tb.crop, labels[tb.label], classes):
                keep.append(item)
            else:
                stats["dropped"] += 1
        built = keep
    if assist.stitch:
        built, merged = stitch(built, labels)
        stats["stitched"] = merged
    return {
        "version": 1,
        "width": width,
        "height": height,
        "duration": round(i / fps, 3),
        "sampleFps": round(fps / stride, 3),
        "labels": labels,
        "tracks": [{k: v for k, v in tr.items() if k != "best"} for tr in built],
        "assist": stats,
    }


def confirm(model_name: str, crop: np.ndarray, label: str, classes: list[str]) -> bool:
    model, indices, names = load_model(model_name, classes)
    group = GROUP.get(label, label)
    for flip in (False, True):
        image = cv2.flip(crop, 1) if flip else crop
        r = model.predict(image, imgsz=640, conf=0.3, classes=indices, verbose=False)[0]
        if r.boxes is None or len(r.boxes) == 0:
            continue
        h, w = image.shape[:2]
        for row in r.boxes.data.cpu().numpy():
            name = model.names[int(row[5])]
            cx = (row[0] + row[2]) / 2 / w
            cy = (row[1] + row[3]) / 2 / h
            if GROUP.get(name, name) == group and 0.2 < cx < 0.8 and 0.2 < cy < 0.8:
                return True
    return False


def stitch(tracks: list[dict], labels: list[str], max_gap: float = 2.0, max_jump: float = 0.75) -> tuple[list[dict], int]:
    def ends(tr: dict) -> tuple[np.ndarray, np.ndarray, float]:
        b = np.array(tr["b"]).reshape(-1, 4)
        centers = b[:, :2] + b[:, 2:] / 2
        size = float(np.mean(np.maximum(b[-min(5, len(b)) :, 2], b[-min(5, len(b)) :, 3])))
        return centers, b, size

    def velocity(tr: dict, centers: np.ndarray, tail: bool) -> np.ndarray:
        n = min(10, len(centers))
        if n < 2:
            return np.zeros(2)
        seg = centers[-n:] if tail else centers[:n]
        times = np.array(tr["t"][-n:] if tail else tr["t"][:n])
        dt = times[-1] - times[0]
        return (seg[-1] - seg[0]) / dt if dt > 0 else np.zeros(2)

    order = sorted(tracks, key=lambda tr: tr["t"][0])
    candidates = []
    for a in order:
        ca, _, sa = ends(a)
        va = velocity(a, ca, True)
        for b in order:
            if b is a:
                continue
            gap = b["t"][0] - a["t"][-1]
            if gap <= 0 or gap > max_gap:
                continue
            if GROUP.get(labels[a["label"]], labels[a["label"]]) != GROUP.get(labels[b["label"]], labels[b["label"]]):
                continue
            cb, bb, sb = ends(b)
            _, ba, _ = ends(a)
            area_a = float(ba[-1, 2] * ba[-1, 3])
            area_b = float(bb[0, 2] * bb[0, 3])
            if min(area_a, area_b) <= 0 or max(area_a, area_b) / min(area_a, area_b) > 2.0:
                continue
            predicted = ca[-1] + va * gap
            size = max(sa, sb, 0.02)
            distance = float(np.linalg.norm(cb[0] - predicted))
            if distance > max_jump * size:
                continue
            vb = velocity(b, cb, False)
            if np.linalg.norm(va) > 0 and np.linalg.norm(vb) > 0 and float(np.dot(va, vb)) < 0:
                continue
            candidates.append((distance / size + gap / max_gap, a["id"], b["id"]))
    candidates.sort()
    by_id = {tr["id"]: tr for tr in tracks}
    outs: dict[int, int] = {}
    ins: dict[int, int] = {}
    for _, a, b in candidates:
        outs[a] = outs.get(a, 0) + 1
        ins[b] = ins.get(b, 0) + 1
    next_of: dict[int, int] = {}
    prev_of: dict[int, int] = {}
    for _, a, b in candidates:
        if outs[a] > 1 or ins[b] > 1:
            continue
        next_of[a] = b
        prev_of[b] = a
    out = []
    for tr in order:
        if tr["id"] in prev_of:
            continue
        merged = {**tr, "t": list(tr["t"]), "b": list(tr["b"])}
        cur = tr["id"]
        while cur in next_of:
            cur = next_of[cur]
            nxt = by_id[cur]
            merged["t"].extend(nxt["t"])
            merged["b"].extend(nxt["b"])
            merged["best"] = max(merged.get("best", 0), nxt.get("best", 0))
        out.append(merged)
    return out, len(next_of)
