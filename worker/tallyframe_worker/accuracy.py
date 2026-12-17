from __future__ import annotations

import tempfile
import time
from pathlib import Path

from .pipeline import UserFacingError, detect, use_local_weights

ARMS = {
    "everyday": ("everyday", "standard", 0.25),
    "open": ("open", "standard", 0.25),
    "open-high": ("open", "high", 0.25),
    "open-high-low": ("open", "high", 0.1),
    "aerial": ("aerial", "standard", 0.25),
    "aerial-high": ("aerial", "high", 0.25),
}


def run_clip(clip: dict, data: bytes) -> dict:
    use_local_weights()
    with tempfile.TemporaryDirectory(prefix="acc-") as work:
        video = Path(work) / "clip.mp4"
        video.write_bytes(data)
        out: dict = {"id": clip["id"], "models": {}}
        for arm in clip.get("models", list(ARMS)):
            model, detail, conf = ARMS[arm]
            started = time.monotonic()
            try:
                tracks = detect(video, model, clip["classes"], detail, 0, None, lambda *a: None, conf)
            except UserFacingError:
                continue
            out["models"][arm] = {"tracks": tracks, "seconds": round(time.monotonic() - started, 1)}
        return out
