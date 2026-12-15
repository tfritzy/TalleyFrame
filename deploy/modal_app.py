from pathlib import Path

import modal

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
APP_NAME = "tallyframe"
GPU = "L4"

app = modal.App(APP_NAME)
secret = modal.Secret.from_name("tallyframe")

web_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg")
    .pip_install_from_requirements(str(BACKEND / "requirements-web.txt"))
    .env({"DATA_DIR": "/tmp/tallyframe", "DISPATCH_MODE": "modal", "STORAGE_BACKEND": "s3", "MODAL_APP_NAME": APP_NAME})
    .add_local_dir(str(BACKEND / "app"), "/root/app")
)

gpu_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0")
    .pip_install_from_requirements(str(BACKEND / "requirements.txt"))
    .env({
        "DATA_DIR": "/tmp/tallyframe",
        "MODELS_DIR": "/models",
        "DISPATCH_MODE": "modal",
        "STORAGE_BACKEND": "s3",
        "MODAL_APP_NAME": APP_NAME,
        "YOLO_CONFIG_DIR": "/tmp/ultralytics",
    })
    .add_local_dir(str(BACKEND / "app"), "/root/app", copy=True)
    .run_commands("cd /root && python -m app.registry download")
    .workdir("/models")
)


@app.cls(image=gpu_image, gpu=GPU, secrets=[secret], timeout=6 * 3600, scaledown_window=60, max_containers=10)
class Counter:
    @modal.enter()
    def load(self) -> None:
        import sys

        sys.path.insert(0, "/root")
        from app.counting import ModelCache
        from app.registry import all_models

        self.cache = ModelCache("auto")
        for spec in all_models().values():
            if spec.kind == "fixed" and spec.id == "everyday":
                self.cache.get(spec, ())

    @modal.method()
    def run(self, job_id: str) -> str:
        from app.pipeline import run_job

        return run_job(job_id, self.cache)


@app.function(image=web_image, secrets=[secret], scaledown_window=300, timeout=120)
@modal.concurrent(max_inputs=50)
@modal.asgi_app(label=APP_NAME)
def web():
    from app.main import app as fastapi_app

    return fastapi_app


@app.function(image=web_image, secrets=[secret], schedule=modal.Period(minutes=10), timeout=600)
def maintenance() -> None:
    from app.maintenance import run_maintenance

    print(run_maintenance())
