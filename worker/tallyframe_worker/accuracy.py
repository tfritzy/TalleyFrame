from __future__ import annotations

import time
from pathlib import Path

from .assist import Assist, detect_assisted
from .pipeline import detect, load_model, use_local_weights


def run_arm(clip: dict, arm: dict, video: Path) -> dict:
    if arm["model"].startswith("rfdetr"):
        from .rfdetr_arm import detect_rfdetr

        started = time.monotonic()
        tracks = detect_rfdetr(video, arm["model"], clip["classes"], arm["conf"], arm["fps"])
        tracks["gpuSeconds"] = round(time.monotonic() - started, 1)
        return {"id": clip["id"], "arm": arm["name"], "tracks": tracks}
    use_local_weights()
    if arm["model"] != "open":
        load_model(arm["model"], clip["classes"])
    started = time.monotonic()
    if "assist" in arm:
        tracks = detect_assisted(video, arm, clip["classes"], Assist.from_arm(arm))
        tracks["gpuSeconds"] = round(time.monotonic() - started, 1)
        return {"id": clip["id"], "arm": arm["name"], "tracks": tracks}
    tracks = detect(
        video,
        arm["model"],
        clip["classes"],
        "standard",
        0,
        None,
        lambda *a: None,
        arm["conf"],
        arm["tracker"],
        arm["imgsz"],
        arm["fps"],
    )
    tracks["gpuSeconds"] = round(time.monotonic() - started, 1)
    return {"id": clip["id"], "arm": arm["name"], "tracks": tracks}
