import json
import os
from pathlib import Path

import modal

GPU = os.environ.get("TOPDOWN_GPU", "L4")
YOLO_URL = "https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11m.pt"
OWL = "google/owlv2-base-patch16-ensemble"


def fetch_models() -> None:
    import urllib.request

    from transformers import Owlv2ForObjectDetection, Owlv2Processor

    Path("/models").mkdir(exist_ok=True)
    urllib.request.urlretrieve(YOLO_URL, "/models/yolo11m.pt")
    Owlv2Processor.from_pretrained(OWL, cache_dir="/models/hf")
    Owlv2ForObjectDetection.from_pretrained(OWL, cache_dir="/models/hf")


image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0")
    .pip_install("torch==2.15.0", "torchvision==0.29.2", "ultralytics==8.4.244", "transformers==4.57.3", "rasterio", "pillow", "numpy", "scipy")
    .env({"YOLO_OFFLINE": "1"})
    .env({"YOLO_CONFIG_DIR": "/tmp/ultralytics", "HF_HUB_OFFLINE": "0"})
    .run_function(fetch_models)
    .add_local_file(Path(__file__).parent / "frames.py", "/root/frames.py")
    .add_local_file(Path(__file__).parent / "teacher.py", "/root/teacher.py")
)

app = modal.App("tallyframe-topdown", image=image)
volume = modal.Volume.from_name("tallyframe-topdown", create_if_missing=True)


@app.function(gpu=GPU, cpu=4.0, memory=16384, timeout=3 * 60 * 60, max_containers=6, volumes={"/data": volume})
def label_source(source_id: str, source: dict, items: list[dict]) -> list[dict]:
    import tempfile

    from frames import teacher_image, train_views
    from teacher import Teacher

    t = Teacher()
    out = []
    with tempfile.TemporaryDirectory() as cache:
        for item in items:
            try:
                img = teacher_image(item, {source_id: source}, Path(cache))
            except Exception as e:
                out.append({"id": item["id"], "error": str(e)[:300]})
                continue
            try:
                boxes = t.label(img, item["kind"])
            except Exception as e:
                out.append({"id": item["id"], "error": f"label: {e}"[:300]})
                continue
            folder = Path("/data/views") / item["split"]
            folder.mkdir(parents=True, exist_ok=True)
            for vid, view, _ in train_views(item, img):
                view.save(folder / f"{item['id']}--{vid}.jpg", quality=92)
            out.append({"id": item["id"], "size": list(img.size), "boxes": boxes})
            print(item["id"], len(boxes), flush=True)
    volume.commit()
    return out


@app.local_entrypoint()
def label(manifest: str, out: str, only: str = "") -> None:
    data = json.loads(Path(manifest).read_text())
    groups: dict[str, list[dict]] = {}
    for item in data["items"]:
        if only and not any(item["id"].startswith(p) for p in only.split(",")):
            continue
        groups.setdefault(item["source"], []).append(item)
    args = [(sid, data["sources"][sid], items) for sid, items in groups.items()]
    results = []
    for r in label_source.starmap(args, return_exceptions=True):
        if isinstance(r, BaseException):
            print(f"failed: {r}")
            continue
        results.extend(r)
    Path(out, "labels-raw.json").write_text(json.dumps(results, separators=(",", ":")))
    errors = [r for r in results if "error" in r]
    print(f"{len(results)} items labeled, {len(errors)} errors")
    for e in errors[:20]:
        print(e)
