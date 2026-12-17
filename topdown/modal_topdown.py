import json
import os
from pathlib import Path

import modal

GPU = os.environ.get("TOPDOWN_GPU", "L4")
ASSETS = "https://github.com/ultralytics/assets/releases/download"
STOCK = {
    "yolo11m.pt": f"{ASSETS}/v8.3.0/yolo11m.pt",
    "yoloe-11l-seg.pt": f"{ASSETS}/v8.3.0/yoloe-11l-seg.pt",
    "mobileclip_blt.ts": f"{ASSETS}/v8.4.0/mobileclip_blt.ts",
}
FT_DIR = "/data/ft"
L4_PER_SECOND = 0.000206
OWL = "google/owlv2-base-patch16-ensemble"


def fetch_models() -> None:
    import urllib.request

    from transformers import Owlv2ForObjectDetection, Owlv2Processor

    Path("/models").mkdir(exist_ok=True)
    Path("/weights").mkdir(exist_ok=True)
    for name, url in STOCK.items():
        urllib.request.urlretrieve(url, f"/weights/{name}")
    Path("/models/yolo11m.pt").symlink_to("/weights/yolo11m.pt")
    Owlv2Processor.from_pretrained(OWL, cache_dir="/models/hf")
    Owlv2ForObjectDetection.from_pretrained(OWL, cache_dir="/models/hf")


image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0", "git")
    .pip_install("torch==2.15.0", "torchvision==0.29.2", "ultralytics==8.4.244", "transformers==4.57.3", "rasterio", "pillow", "numpy", "scipy", "lap>=0.5.12", "git+https://github.com/ultralytics/CLIP.git")
    .env({"YOLO_OFFLINE": "1"})
    .env({"YOLO_CONFIG_DIR": "/tmp/ultralytics", "HF_HUB_OFFLINE": "0"})
    .run_function(fetch_models)
    .add_local_file(Path(__file__).parent / "frames.py", "/root/frames.py")
    .add_local_file(Path(__file__).parent / "teacher.py", "/root/teacher.py")
    .add_local_dir(Path(__file__).parent.parent / "worker" / "tallyframe_worker", "/root/tallyframe_worker")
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


def entry_name(view_name: str) -> str:
    return view_name.split("--")[0]


def held_for_val(item_id: str) -> bool:
    import zlib

    return zlib.crc32(item_id.encode()) % 12 == 0


@app.function(gpu=GPU, cpu=8.0, memory=32768, timeout=4 * 60 * 60, volumes={"/data": volume})
def train_model(labels: dict[str, list[list[float]]], epochs: int, imgsz: int, batch: int) -> dict:
    import shutil
    import time

    from ultralytics import YOLO

    root = Path("/tmp/ds")
    used = {"train": 0, "val": 0}
    for name, rows in labels.items():
        src = Path("/data/views/train") / name
        if not src.exists():
            continue
        split = "val" if held_for_val(entry_name(name)) else "train"
        (root / "images" / split).mkdir(parents=True, exist_ok=True)
        (root / "labels" / split).mkdir(parents=True, exist_ok=True)
        (root / "images" / split / name).symlink_to(src)
        text = "\n".join(f"{int(r[0])} {r[1]:.6f} {r[2]:.6f} {r[3]:.6f} {r[4]:.6f}" for r in rows)
        (root / "labels" / split / name).with_suffix(".txt").write_text(text + ("\n" if text else ""))
        used[split] += 1
    model = YOLO("/weights/yolo11m.pt")
    names = model.names
    (root / "data.yaml").write_text(
        f"path: {root}\ntrain: images/train\nval: images/val\nnames:\n" + "".join(f"  {k}: {v}\n" for k, v in names.items())
    )
    started = time.monotonic()
    model.train(
        data=str(root / "data.yaml"),
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        optimizer="SGD",
        lr0=0.002,
        lrf=0.1,
        momentum=0.9,
        warmup_epochs=1,
        close_mosaic=5,
        degrees=0.0,
        flipud=0.0,
        fliplr=0.5,
        mosaic=1.0,
        scale=0.5,
        workers=7,
        project="/data/runs",
        name="ft",
        exist_ok=True,
        plots=False,
        patience=100,
        seed=0,
        verbose=False,
    )
    seconds = time.monotonic() - started
    Path(FT_DIR).mkdir(parents=True, exist_ok=True)
    best = Path("/data/runs/ft/weights/best.pt")
    shutil.copy(best, Path(FT_DIR) / "yolo11m.pt")
    results = (Path("/data/runs/ft/results.csv").read_text() if Path("/data/runs/ft/results.csv").exists() else "")
    volume.commit()
    return {"images": used, "epochs": epochs, "imgsz": imgsz, "seconds": round(seconds), "cost": round(seconds * L4_PER_SECOND, 2), "results_csv": results}


@app.local_entrypoint()
def train(manifest: str, out: str, only: str = "", epochs: int = 30, imgsz: int = 1280, batch: int = 8) -> None:
    labels = json.loads(Path(out, "labels.json").read_text())
    result = train_model.remote(labels, epochs, imgsz, batch)
    Path(out, "results.csv").write_text(result.pop("results_csv"))
    Path(out, "train.json").write_text(json.dumps(result, indent=1))
    print(json.dumps(result, indent=1))


ARMS = {
    "stock-640": ("/weights/yolo11m.pt", 640),
    "stock-1280": ("/weights/yolo11m.pt", 1280),
    "open-640": ("/weights/yoloe-11l-seg.pt", 640),
    "open-1280": ("/weights/yoloe-11l-seg.pt", 1280),
    "tuned-640": (f"{FT_DIR}/yolo11m.pt", 640),
    "tuned-1280": (f"{FT_DIR}/yolo11m.pt", 1280),
}
OPEN_CLASSES = ["car", "truck", "bus", "person", "motorcycle", "bicycle"]


@app.function(gpu=GPU, cpu=4.0, memory=16384, timeout=60 * 60, volumes={"/data": volume})
def predict_views(arm: str, names: list[str]) -> dict:
    import time

    from PIL import Image
    from ultralytics import YOLO, YOLOE

    os.environ["YOLO_OFFLINE"] = "1"
    path, imgsz = ARMS[arm]
    if "yoloe" in path:
        from ultralytics import settings

        settings.update({"weights_dir": "/weights"})
        model = YOLOE(path)
        model.set_classes(OPEN_CLASSES, model.get_text_pe(OPEN_CLASSES))
        labels = OPEN_CLASSES
    else:
        model = YOLO(path)
        labels = model.names
    out = {}
    timed = 0.0
    for i, name in enumerate(names):
        img = Image.open(Path("/data/views/test") / name).convert("RGB")
        started = time.monotonic()
        r = model.predict(img, imgsz=imgsz, conf=0.05, verbose=False)[0]
        if i >= 3:
            timed += time.monotonic() - started
        w, h = img.size
        out[name] = [
            [labels[int(c)], round(float(b[0]) / w, 5), round(float(b[1]) / h, 5), round(float(b[2]) / w, 5), round(float(b[3]) / h, 5), round(float(s), 3)]
            for b, s, c in zip(r.boxes.xyxy.tolist(), r.boxes.conf.tolist(), r.boxes.cls.tolist())
        ]
    return {"arm": arm, "preds": out, "seconds_per_frame": round(timed / max(1, len(names) - 3), 4)}


@app.function(gpu=GPU, cpu=4.0, memory=8192, timeout=60 * 60, secrets=[modal.Secret.from_dict({"TALLYFRAME_WEIGHTS": "/weights"})])
def count_stock(clip: dict, data: bytes) -> dict:
    from tallyframe_worker.accuracy import run_clip

    return run_clip(clip, data)


@app.function(gpu=GPU, cpu=4.0, memory=8192, timeout=60 * 60, volumes={"/data": volume}, secrets=[modal.Secret.from_dict({"TALLYFRAME_WEIGHTS": FT_DIR})])
def count_tuned(clip: dict, data: bytes) -> dict:
    from tallyframe_worker.accuracy import run_clip

    return run_clip(clip, data)


@app.local_entrypoint()
def evaluate(manifest: str, out: str, only: str = "") -> None:
    data = json.loads(Path(manifest).read_text())
    names = [f"{i['id']}--full.jpg" for i in data["items"] if i["split"] == "test"]
    arms = [a for a in ARMS if not only or a in only.split(",")]
    folder = Path(out)
    for r in predict_views.starmap([(a, names) for a in arms], return_exceptions=True):
        if isinstance(r, BaseException):
            print(f"failed: {r}")
            continue
        (folder / f"preds-{r['arm']}.json").write_text(json.dumps(r, separators=(",", ":")))
        print(r["arm"], len(r["preds"]), "frames", r["seconds_per_frame"], "s/frame")
    count_dir = folder.parent / "count"
    clips = json.loads((count_dir / "clips.json").read_text()) if (count_dir / "clips.json").exists() else []
    jobs = []
    for clip in clips:
        video = count_dir / "videos" / f"{clip['id']}.mp4"
        if not video.exists():
            continue
        jobs.append(("stock", count_stock.spawn({**clip, "models": ["everyday", "everyday-high", "open-high"]}, video.read_bytes())))
        jobs.append(("tuned", count_tuned.spawn({**clip, "models": ["everyday", "everyday-high"]}, video.read_bytes())))
    seconds: dict[str, dict[str, float]] = {}
    for weights, job in jobs:
        try:
            result = job.get()
        except Exception as e:
            print(f"count failed ({weights}): {e}")
            continue
        tracks = count_dir / f"tracks-{weights}"
        tracks.mkdir(exist_ok=True)
        for arm, d in result["models"].items():
            (tracks / f"{result['id']}-{arm}.json").write_text(json.dumps(d["tracks"]))
            seconds.setdefault(f"{weights}-{arm}", {})[result["id"]] = d["seconds"]
            print(weights, result["id"], arm, len(d["tracks"]["tracks"]), "tracks", d["seconds"], "s")
    (folder / "count-seconds.json").write_text(json.dumps(seconds, indent=1))
