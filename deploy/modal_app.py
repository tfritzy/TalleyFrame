import os
from pathlib import Path

import modal

API_DIR = Path(__file__).resolve().parent.parent / "api"
APP_NAME = os.environ.get("MODAL_APP") or "tallyframe"
SECRET = modal.Secret.from_name(APP_NAME)
GPU = os.environ.get("TALLYFRAME_GPU", "L4")
MAX_CONTAINERS = None if APP_NAME == "tallyframe" else 1

RUNTIME_ENV = {
    "APP_ENV": "production",
    "STORAGE_BACKEND": "r2",
    "WORKER_BACKEND": "modal",
    "WEIGHTS_DIR": "/weights",
    "YOLO_CONFIG_DIR": "/tmp/ultralytics",
}

app = modal.App(APP_NAME)


def _requirements(name: str) -> list[str]:
    if not modal.is_local():
        return []
    packages: list[str] = []
    for line in (API_DIR / name).read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("-r "):
            packages.extend(_requirements(line[3:].strip()))
        else:
            packages.append(line)
    return packages


def _download_weights() -> None:
    os.makedirs("/weights", exist_ok=True)
    os.chdir("/weights")
    from ultralytics import YOLO, YOLOE

    from tallyframe.config import get_settings

    settings = get_settings()
    YOLO(settings.weights_everyday)
    YOLOE(settings.weights_broad)
    model = YOLOE(settings.weights_open)
    model.set_classes(["person", "car"])


worker_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("git", "ffmpeg", "libgl1", "libglib2.0-0")
    .pip_install(*_requirements("requirements-worker.txt"))
    .env({**RUNTIME_ENV, "MODAL_APP": APP_NAME})
    .add_local_python_source("tallyframe", copy=True)
    .run_function(_download_weights)
)


@app.function(
    image=worker_image,
    secrets=[SECRET],
    gpu=GPU,
    max_containers=MAX_CONTAINERS,
    timeout=8 * 60 * 60,
    retries=modal.Retries(max_retries=2, initial_delay=15.0, backoff_coefficient=2.0),
    scaledown_window=60,
)
def process_job(job_id: str) -> None:
    os.chdir("/weights")
    from tallyframe.pipeline.run import process_job as run

    run(job_id)
