from __future__ import annotations

import tempfile
import time
from pathlib import Path

from .pipeline import detect, use_local_weights

ARMS = {
    "everyday": ("everyday", "standard", 0.25, "default"),
    "open": ("open", "standard", 0.25, "default"),
    "open-high": ("open", "high", 0.25, "default"),
    "everyday-loose": ("everyday", "standard", 0.25, "loose"),
    "open-loose": ("open", "standard", 0.25, "loose"),
    "everyday-high": ("everyday", "high", 0.25, "default"),
    "everyday-low": ("everyday", "standard", 0.15, "default"),
}


def run_clip(clip: dict, data: bytes) -> dict:
    use_local_weights()
    with tempfile.TemporaryDirectory(prefix="acc-") as work:
        video = Path(work) / "clip.mp4"
        video.write_bytes(data)
        out: dict = {"id": clip["id"], "models": {}}
        for arm in clip.get("models", list(ARMS)):
            model, detail, conf, tracker = ARMS[arm]
            started = time.monotonic()
            tracks = detect(video, model, clip["classes"], detail, 0, None, lambda *a: None, conf, tracker)
            out["models"][arm] = {"tracks": tracks, "seconds": round(time.monotonic() - started, 1)}
        return out
