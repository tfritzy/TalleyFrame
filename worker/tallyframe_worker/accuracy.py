from __future__ import annotations

import tempfile
import time
from pathlib import Path

from .pipeline import detect, use_local_weights

MODELS = ["everyday", "open"]


def run_clip(clip: dict, data: bytes) -> dict:
    use_local_weights()
    with tempfile.TemporaryDirectory(prefix="acc-") as work:
        video = Path(work) / "clip.mp4"
        video.write_bytes(data)
        out: dict = {"id": clip["id"], "models": {}}
        for model in clip.get("models", MODELS):
            started = time.monotonic()
            tracks = detect(video, model, clip["classes"], clip.get("detail", "standard"), 0, None, lambda *a: None)
            out["models"][model] = {"tracks": tracks, "seconds": round(time.monotonic() - started, 1)}
        return out
