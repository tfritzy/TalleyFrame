from __future__ import annotations

import shutil
import subprocess
import tempfile
import time
from pathlib import Path

from .pipeline import count, download, use_local_weights

CASES = [
    ("everyday", ["car", "truck", "bus", "person"], "standard"),
    ("everyday", ["car", "truck", "bus", "person"], "high"),
    ("open", ["car", "person"], "standard"),
    ("open", ["car", "person"], "high"),
]


def _prepare(source: Path, out: Path, seconds: int) -> None:
    subprocess.run(
        [
            "ffmpeg", "-v", "error", "-y", "-stream_loop", "-1", "-i", str(source), "-t", str(seconds),
            "-vf", "scale=1920:1080,fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-an", str(out),
        ],
        check=True,
    )


def _run(work: Path, video: Path, model: str, classes: list[str], detail: str, end: float | None) -> dict:
    out = work / f"out-{model}-{detail}"
    payload = {
        "video_url": f"file://{video}",
        "model": model,
        "classes": classes,
        "detail": detail,
        "trim_start": 0,
        "trim_end": end,
        "outputs": {
            "tracks": f"file://{out}/tracks.json.gz",
            "preview": f"file://{out}/preview.mp4",
            "poster": f"file://{out}/poster.jpg",
        },
    }
    started = time.monotonic()
    result = count(payload, lambda step, progress: None)
    result["wall"] = round(time.monotonic() - started, 2)
    return result


def run_bench(url: str, seconds: int) -> dict:
    use_local_weights()
    work = Path(tempfile.mkdtemp(prefix="bench-"))
    try:
        source = work / "source.mp4"
        download(url, source)
        video = work / "video.mp4"
        _prepare(source, video, seconds)
        warm = {}
        for model, classes, _ in CASES:
            if model not in warm:
                warm[model] = _run(work, video, model, classes, "standard", 3.0)["wall"]
        rows = []
        for model, classes, detail in CASES:
            r = _run(work, video, model, classes, detail, None)
            minutes = r["duration"] / 60
            rows.append(
                {
                    "model": model,
                    "detail": detail,
                    "video_seconds": r["duration"],
                    "wall_seconds": r["wall"],
                    "detect_seconds": r["detectSeconds"],
                    "objects": r["objects"],
                    "container_seconds_per_video_minute": round(r["wall"] / minutes, 2),
                }
            )
        return {"input": "1920x1080 at 30 fps", "seconds": seconds, "warmup_seconds": warm, "results": rows}
    finally:
        shutil.rmtree(work, ignore_errors=True)
