import os

import modal

APP_NAME = os.environ.get("MODAL_APP", "tallyframe")
GPU = os.environ.get("MODAL_GPU", "L4")
MAX_CONTAINERS = int(os.environ.get("MODAL_MAX_CONTAINERS", "4"))

WEIGHTS = {
    "yolo11m.pt": "https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11m.pt",
    "yoloe-11l-seg.pt": "https://github.com/ultralytics/assets/releases/download/v8.3.0/yoloe-11l-seg.pt",
    "mobileclip_blt.ts": "https://github.com/ultralytics/assets/releases/download/v8.4.0/mobileclip_blt.ts",
}


def fetch_weights() -> None:
    import urllib.request
    from pathlib import Path

    Path("/weights").mkdir(exist_ok=True)
    for name, url in WEIGHTS.items():
        urllib.request.urlretrieve(url, f"/weights/{name}")


base_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0", "git")
    .pip_install(
        "torch==2.15.0",
        "torchvision==0.29.2",
        "ultralytics==8.4.244",
        "lap>=0.5.12",
        "git+https://github.com/ultralytics/CLIP.git",
    )
    .env({"TALLYFRAME_WEIGHTS": "/weights", "YOLO_OFFLINE": "1", "YOLO_CONFIG_DIR": "/tmp/ultralytics"})
    .run_function(fetch_weights)
)
image = base_image.add_local_python_source("tallyframe_worker")

app = modal.App(APP_NAME, image=image)


@app.function(gpu=GPU, cpu=4.0, memory=8192, timeout=6 * 60 * 60, max_containers=MAX_CONTAINERS, scaledown_window=60, retries=0)
def count(payload: dict) -> dict | None:
    from tallyframe_worker.callback import run_job

    return run_job(payload)


@app.function(gpu=GPU, cpu=4.0, memory=8192, timeout=3 * 60 * 60, max_containers=MAX_CONTAINERS, scaledown_window=60, retries=1)
def count_part(payload: dict, start: float, end: float) -> dict:
    from tallyframe_worker.pipeline import count_part as run

    return run(payload, start, end)


@app.function(cpu=1.0, memory=4096, timeout=24 * 60 * 60, retries=0)
def count_long(payload: dict) -> dict | None:
    import shutil
    import tempfile
    import time
    from pathlib import Path

    from tallyframe_worker.callback import run_job
    from tallyframe_worker.parts import split
    from tallyframe_worker.pipeline import assemble, probe_duration

    def work(p: dict, report) -> dict:
        started = time.monotonic()
        folder = Path(tempfile.mkdtemp(prefix="tallyframe-long-"))
        try:
            start = float(p.get("trim_start") or 0)
            end = p.get("trim_end")
            end = float(end) if end is not None else probe_duration(p["video_url"])
            pieces = split(start, end)
            report("detecting", 0)
            results = []
            for result in count_part.starmap([(p, a, b) for a, b in pieces], order_outputs=False):
                path = folder / f"part-{len(results):04d}.mp4"
                path.write_bytes(result.pop("preview"))
                result["preview_path"] = str(path)
                results.append(result)
                report("detecting", min(0.99, len(results) / len(pieces)))
            return assemble(p, results, report, started)
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    return run_job(payload, work)


@app.function(gpu=GPU, cpu=2.0, memory=4096, timeout=180, max_containers=MAX_CONTAINERS, scaledown_window=120)
def preview(payload: dict) -> dict:
    from tallyframe_worker.pipeline import preview_frames

    return preview_frames(payload)


@app.function(gpu=GPU, cpu=4.0, memory=8192, timeout=60 * 60)
def bench(url: str, seconds: int = 120) -> dict:
    from tallyframe_worker.bench import run_bench

    return run_bench(url, seconds)


@app.local_entrypoint()
def benchmark(url: str, seconds: int = 120) -> None:
    import json

    print(json.dumps(bench.remote(url, seconds), indent=2))


BENCH_WEIGHTS = {
    name: f"https://github.com/ultralytics/assets/releases/download/{release}/{name}"
    for name, release in [
        ("yolo11l.pt", "v8.3.0"),
        ("yolo11x.pt", "v8.3.0"),
        ("yolo26m.pt", "v8.4.0"),
        ("yolo26l.pt", "v8.4.0"),
        ("yolo26x.pt", "v8.4.0"),
        ("rtdetr-l.pt", "v8.3.0"),
        ("rtdetr-x.pt", "v8.3.0"),
    ]
}


def fetch_bench_weights() -> None:
    import urllib.request

    for name, url in BENCH_WEIGHTS.items():
        urllib.request.urlretrieve(url, f"/weights/{name}")


def fetch_rfdetr_weights() -> None:
    import os
    from pathlib import Path

    Path("/weights/rfdetr").mkdir(parents=True, exist_ok=True)
    os.environ["RF_HOME"] = "/weights/rfdetr"
    from rfdetr import RFDETRLarge, RFDETRMedium

    RFDETRMedium()
    RFDETRLarge()


bench_image = (
    base_image.run_function(fetch_bench_weights)
    .pip_install("rfdetr==1.13.2", "trackers==2.7.1")
    .env({"RF_HOME": "/weights/rfdetr"})
    .run_function(fetch_rfdetr_weights)
    .add_local_python_source("tallyframe_worker")
)
bench_videos = modal.Volume.from_name("tallyframe-bench-videos", create_if_missing=True)
BENCH_CONTAINERS = int(os.environ.get("MODAL_BENCH_CONTAINERS", "8"))


@app.function(
    image=bench_image,
    gpu=GPU,
    cpu=4.0,
    memory=8192,
    timeout=3 * 60 * 60,
    max_containers=BENCH_CONTAINERS,
    scaledown_window=60,
    volumes={"/videos": bench_videos},
)
def accuracy_arm(clip: dict, arm: dict) -> dict:
    from pathlib import Path

    from tallyframe_worker.accuracy import run_arm

    return run_arm(clip, arm, Path("/videos") / f"{clip['id']}.mp4")


@app.local_entrypoint()
def accuracy(clips: str, videos: str, out: str, arms: str, only_arms: str = "") -> None:
    import json
    from pathlib import Path

    grid = json.loads(Path(arms).read_text())
    chosen = {a.strip() for a in only_arms.split(",") if a.strip()}
    by_name = {a["name"]: a for a in grid}
    items = [c for c in json.loads(Path(clips).read_text()) if (Path(videos) / f"{c['id']}.mp4").exists()]
    with bench_videos.batch_upload(force=True) as batch:
        for c in items:
            batch.put_file(str(Path(videos) / f"{c['id']}.mp4"), f"/{c['id']}.mp4")
    jobs = []
    for c in items:
        default = [a["name"] for a in grid] if c.get("truth") or c.get("label") else ["everyday"]
        for name in sorted(chosen) if chosen else c.get("models", default):
            if name in by_name:
                jobs.append((c, by_name[name]))
    folder = Path(out)
    folder.mkdir(parents=True, exist_ok=True)
    print(f"{len(jobs)} runs over {len(items)} clips")
    for result in accuracy_arm.starmap(jobs, return_exceptions=True, order_outputs=False):
        if isinstance(result, BaseException):
            print(f"failed: {result}")
            continue
        (folder / f"{result['id']}-{result['arm']}.json").write_text(json.dumps(result["tracks"]))
        print(result["id"], result["arm"], len(result["tracks"]["tracks"]), "tracks", result["tracks"]["gpuSeconds"], "s")
