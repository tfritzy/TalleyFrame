import os
from pathlib import Path

import modal

API_DIR = Path(__file__).resolve().parent.parent / "api"
SECRET = modal.Secret.from_name("tallyframe")
GPU = os.environ.get("TALLYFRAME_GPU", "L4")

RUNTIME_ENV = {
    "APP_ENV": "production",
    "STORAGE_BACKEND": "r2",
    "WORKER_BACKEND": "modal",
    "WEIGHTS_DIR": "/weights",
    "YOLO_CONFIG_DIR": "/tmp/ultralytics",
}

app = modal.App("tallyframe")

web_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg")
    .pip_install_from_requirements(str(API_DIR / "requirements.txt"))
    .pip_install("modal")
    .env(RUNTIME_ENV)
    .add_local_python_source("tallyframe", copy=False)
)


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
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0")
    .pip_install_from_requirements(str(API_DIR / "requirements-worker.txt"))
    .pip_install("modal")
    .env(RUNTIME_ENV)
    .add_local_python_source("tallyframe", copy=True)
    .run_function(_download_weights)
)


@app.function(image=web_image, secrets=[SECRET], timeout=120, scaledown_window=120)
@modal.concurrent(max_inputs=40)
@modal.asgi_app(label="tallyframe-api")
def web():
    from tallyframe.app import create_app

    return create_app()


@app.function(
    image=worker_image,
    secrets=[SECRET],
    gpu=GPU,
    timeout=8 * 60 * 60,
    retries=modal.Retries(max_retries=2, initial_delay=15.0, backoff_coefficient=2.0),
    scaledown_window=60,
)
def process_job(job_id: str) -> None:
    os.chdir("/weights")
    from tallyframe.pipeline.run import process_job as run

    run(job_id)


@app.function(image=web_image, secrets=[SECRET], schedule=modal.Period(minutes=15), timeout=600)
def maintenance() -> dict:
    from tallyframe.maintenance import run_all

    return run_all()


@app.function(image=web_image, secrets=[SECRET], timeout=300)
def migrate() -> list[str]:
    from tallyframe.db import migrate as run

    return run()
