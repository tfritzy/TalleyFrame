from __future__ import annotations

import subprocess
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

MEVA = "https://mevadata-public-01.s3.amazonaws.com"
UAV_TAR = f"{MEVA}/uav-drop-01/meva-uav-drop-01.tar"
OAM = "https://oin-hotosm-temp.s3.us-east-1.amazonaws.com"


def fetch(url: str, dest: Path, byte_range: tuple[int, int] | None = None) -> Path:
    if dest.exists():
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    headers = {"User-Agent": "tallyframe-topdown"}
    if byte_range:
        headers["Range"] = f"bytes={byte_range[0]}-{byte_range[0] + byte_range[1] - 1}"
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=120) as r, open(tmp, "wb") as out:
        while True:
            chunk = r.read(16 * 1024 * 1024)
            if not chunk:
                break
            out.write(chunk)
    tmp.rename(dest)
    return dest


def source_path(src: dict, cache: Path) -> Path:
    if src["kind"] == "uav":
        return fetch(UAV_TAR, cache / "uav" / src["name"], (src["offset"], src["size"]))
    if src["kind"] == "cam":
        return fetch(f"{MEVA}/{src['key']}", cache / "cam" / Path(src["key"]).name)
    return fetch(f"{OAM}/{src['key']}", cache / "oam" / Path(src["key"]).name)


def video_frame(path: Path, t: float) -> Image.Image:
    out = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", str(path), "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-"],
        check=True,
        capture_output=True,
    ).stdout
    from io import BytesIO

    return Image.open(BytesIO(out)).convert("RGB")


def ortho_window(path: Path, window: list[int], width: int, height: int) -> Image.Image:
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.windows import Window

    x, y, w, h = window
    with rasterio.open(path) as r:
        a = r.read([1, 2, 3], window=Window(x, y, w, h), out_shape=(3, height, width), resampling=Resampling.average)
    return Image.fromarray(np.moveaxis(a, 0, -1))


def teacher_image(item: dict, sources: dict, cache: Path) -> Image.Image:
    src = sources[item["source"]]
    path = source_path(src, cache)
    if src["kind"] == "oam":
        w, h = item["teacher_size"]
        return ortho_window(path, item["window"], w, h)
    return video_frame(path, item["t"])


def train_views(item: dict, image: Image.Image) -> list[tuple[str, Image.Image, list[float]]]:
    views = []
    for view in item["views"]:
        x, y, w, h = view["crop"]
        W, H = image.size
        crop = image.crop((round(x * W), round(y * H), round((x + w) * W), round((y + h) * H)))
        crop = crop.resize(tuple(view["size"]), Image.BILINEAR)
        if view.get("rotate"):
            crop = crop.rotate(view["rotate"], expand=True)
        views.append((view["id"], crop, [x, y, w, h, view.get("rotate", 0)]))
    return views
