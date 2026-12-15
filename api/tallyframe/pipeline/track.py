from collections import defaultdict
from dataclasses import dataclass, field
from types import SimpleNamespace

import numpy as np

from .detect import Dets

QUANT = 10000
TRACKS_FORMAT_VERSION = 1
MIN_TRACK_SECONDS = 0.5
MIN_TRACK_SCORE = 0.4


def make_tracker(fps: float):
    from ultralytics.trackers.byte_tracker import BYTETracker

    args = SimpleNamespace(
        tracker_type="bytetrack",
        track_high_thresh=0.3,
        track_low_thresh=0.1,
        new_track_thresh=0.35,
        track_buffer=max(30, int(round(fps * 1.5))),
        match_thresh=0.8,
        fuse_score=True,
    )
    return BYTETracker(args)


@dataclass
class TrackAccumulator:
    frames: list[int] = field(default_factory=list)
    boxes: list[int] = field(default_factory=list)
    votes: dict[int, float] = field(default_factory=lambda: defaultdict(float))
    score_sum: float = 0.0


class TrackBuilder:
    def __init__(self, width: int, height: int, fps: float) -> None:
        self.width = width
        self.height = height
        self.fps = fps
        self.tracker = make_tracker(fps)
        self.tracks: dict[int, TrackAccumulator] = defaultdict(TrackAccumulator)

    def update(self, frame_index: int, dets: Dets, image: np.ndarray | None = None) -> None:
        output = self.tracker.update(dets, image)
        for row in output:
            x1, y1, x2, y2, track_id, score, cls = (float(v) for v in row[:7])
            acc = self.tracks[int(track_id)]
            acc.frames.append(frame_index)
            acc.boxes.extend(
                [
                    _q(x1 / self.width),
                    _q(y1 / self.height),
                    _q(x2 / self.width),
                    _q(y2 / self.height),
                ]
            )
            acc.votes[int(cls)] += score
            acc.score_sum += score

    def build(self, labels: list[str], frame_count: int, duration: float) -> dict:
        min_frames = max(4, int(round(self.fps * MIN_TRACK_SECONDS)))
        used_labels: dict[int, int] = {}
        out_labels: list[str] = []
        tracks: list[dict] = []
        next_id = 1
        for _, acc in sorted(self.tracks.items(), key=lambda kv: kv[1].frames[0] if kv[1].frames else 0):
            if len(acc.frames) < min_frames or acc.score_sum / len(acc.frames) < MIN_TRACK_SCORE:
                continue
            cls = max(acc.votes.items(), key=lambda kv: kv[1])[0]
            if cls not in used_labels:
                used_labels[cls] = len(out_labels)
                out_labels.append(labels[cls] if 0 <= cls < len(labels) else f"class {cls}")
            tracks.append(
                {
                    "id": next_id,
                    "label": used_labels[cls],
                    "score": round(acc.score_sum / len(acc.frames), 3),
                    "frames": acc.frames,
                    "boxes": acc.boxes,
                }
            )
            next_id += 1
        return {
            "version": TRACKS_FORMAT_VERSION,
            "fps": self.fps,
            "frame_count": frame_count,
            "duration": duration,
            "width": self.width,
            "height": self.height,
            "box_scale": QUANT,
            "labels": out_labels,
            "tracks": tracks,
        }


def _q(value: float) -> int:
    return int(round(min(1.0, max(0.0, value)) * QUANT))


def summarize(data: dict) -> dict:
    counts: dict[str, int] = defaultdict(int)
    for track in data["tracks"]:
        counts[data["labels"][track["label"]]] += 1
    ordered = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return {
        "objects": len(data["tracks"]),
        "by_label": [{"label": k, "count": v} for k, v in ordered],
    }
