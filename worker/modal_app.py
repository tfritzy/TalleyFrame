import os

import modal

APP_NAME = os.environ.get("MODAL_APP", "tallyframe")
GPU = os.environ.get("MODAL_GPU", "L4")
MAX_CONTAINERS = int(os.environ.get("MODAL_MAX_CONTAINERS", "4"))

WEIGHTS = {
    "yolo11m.pt": "https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11m.pt",
    "yoloe-11l-seg.pt": "https://github.com/ultralytics/assets/releases/download/v8.3.0/yoloe-11l-seg.pt",
    "yolo11m-obb.pt": "https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11m-obb.pt",
    "mobileclip_blt.ts": "https://github.com/ultralytics/assets/releases/download/v8.4.0/mobileclip_blt.ts",
}


def fetch_weights() -> None:
    import urllib.request
    from pathlib import Path

    Path("/weights").mkdir(exist_ok=True)
    for name, url in WEIGHTS.items():
        urllib.request.urlretrieve(url, f"/weights/{name}")


image = (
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
    .add_local_python_source("tallyframe_worker")
)

app = modal.App(APP_NAME, image=image)


@app.function(gpu=GPU, cpu=4.0, memory=8192, timeout=6 * 60 * 60, max_containers=MAX_CONTAINERS, scaledown_window=60, retries=0)
def count(payload: dict) -> dict | None:
    from tallyframe_worker.callback import run_job

    return run_job(payload)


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


@app.function(gpu=GPU, cpu=4.0, memory=8192, timeout=60 * 60)
def accuracy_clip(clip: dict, data: bytes) -> dict:
    from tallyframe_worker.accuracy import run_clip

    return run_clip(clip, data)


@app.local_entrypoint()
def accuracy(clips: str, videos: str, out: str) -> None:
    import json
    from pathlib import Path

    items = [c for c in json.loads(Path(clips).read_text()) if (Path(videos) / f"{c['id']}.mp4").exists()]
    folder = Path(out)
    folder.mkdir(parents=True, exist_ok=True)
    args = [(c, (Path(videos) / f"{c['id']}.mp4").read_bytes()) for c in items]
    for result in accuracy_clip.starmap(args, return_exceptions=True):
        if isinstance(result, BaseException):
            print(f"failed: {result}")
            continue
        for model, data in result["models"].items():
            (folder / f"{result['id']}-{model}.json").write_text(json.dumps(data["tracks"]))
            print(result["id"], model, len(data["tracks"]["tracks"]), "tracks", data["seconds"], "s")
