import json
import time
from pathlib import Path

import modal

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"

app = modal.App("tallyframe-benchmark")

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0")
    .pip_install_from_requirements(str(BACKEND / "requirements.txt"))
    .env({"DATA_DIR": "/tmp/tallyframe", "MODELS_DIR": "/models", "YOLO_CONFIG_DIR": "/tmp/ultralytics"})
    .add_local_dir(str(BACKEND / "app"), "/root/app", copy=True)
    .run_commands("cd /root && python -m app.registry download")
    .add_local_file(str(BACKEND / "tests" / "fixtures" / "street.mp4"), "/root/street.mp4", copy=True)
    .run_commands(
        "ffmpeg -y -loglevel error -stream_loop 9 -i /root/street.mp4 -t 60 "
        "-vf scale=1920:1080,fps=30 -c:v libx264 -preset veryfast /root/sample_1080p.mp4"
    )
    .workdir("/models")
)

PRICES_PER_SECOND = {"T4": 0.000150, "L4": 0.000206, "A10": 0.000275}
CPU_CORE_PER_SECOND = 0.0000131
MEMORY_GIB_PER_SECOND = 0.00000222
CASES = [
    ("everyday", "standard", (), ()),
    ("everyday", "high", (), ()),
    ("broad", "standard", ("person", "car", "bus", "bicycle", "dog"), ()),
    ("describe", "standard", (), ("person", "bus", "red car")),
]


def _benchmark(video_bytes: bytes | None) -> dict:
    import sys
    import subprocess

    sys.path.insert(0, "/root")
    started = time.time()
    from app.counting import CountRequest, ModelCache, count_objects
    from app.plans import DETAIL_LEVELS
    from app.registry import get_model

    source = "/root/sample_1080p.mp4"
    if video_bytes:
        source = "/tmp/input_video"
        Path(source).write_bytes(video_bytes)
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", source],
        capture_output=True, text=True, check=True,
    )
    duration = float(probe.stdout.strip())
    cache = ModelCache("auto")
    rows = []
    for model_id, detail, classes, prompts in CASES:
        spec = get_model(model_id)
        load_start = time.time()
        cache.get(spec, prompts)
        load = time.time() - load_start
        for annotate in (False, True):
            run_start = time.time()
            output = count_objects(
                CountRequest(source, False, spec, classes, prompts, 0.35,
                             Path("/tmp/annotated.mp4") if annotate else None, None, None,
                             DETAIL_LEVELS[detail]["image_size"]),
                cache, 10.0, lambda _p, _s: True,
            )
            elapsed = time.time() - run_start
            rows.append({
                "model": model_id, "detail": detail, "annotated_video": annotate,
                "seconds": round(elapsed, 2), "load_seconds": round(load, 2),
                "seconds_per_video_minute": round(elapsed / duration * 60, 2),
                "objects": output.result["total_objects"],
            })
    return {"video_seconds": duration, "container_setup_seconds": round(time.time() - started, 2), "rows": rows}


@app.function(image=image, gpu="T4", cpu=4, memory=8192, timeout=3600)
def bench_t4(video_bytes: bytes | None = None) -> dict:
    return _benchmark(video_bytes)


@app.function(image=image, gpu="L4", cpu=4, memory=8192, timeout=3600)
def bench_l4(video_bytes: bytes | None = None) -> dict:
    return _benchmark(video_bytes)


@app.local_entrypoint()
def main(video: str = "") -> None:
    payload = Path(video).read_bytes() if video else None
    for gpu, function in (("T4", bench_t4), ("L4", bench_l4)):
        called = time.time()
        report = function.remote(payload)
        wall = time.time() - called
        busy = sum(row["seconds"] for row in report["rows"])
        print(f"\n=== {gpu}: call took {wall:.1f}s, of which counting {busy:.1f}s (rest is cold start and model loading)")
        rate = PRICES_PER_SECOND[gpu] + 4 * CPU_CORE_PER_SECOND + 8 * MEMORY_GIB_PER_SECOND
        for row in report["rows"]:
            cost = row["seconds_per_video_minute"] * rate
            print(
                f"{row['model']:9} {row['detail']:8} annotated={str(row['annotated_video']):5} "
                f"{row['seconds_per_video_minute']:6.1f} GPU-s per video minute  ~${cost:.4f} per video minute"
            )
        print(json.dumps(report))
