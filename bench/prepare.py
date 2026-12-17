from __future__ import annotations

import json
import subprocess
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw

USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
COLORS = ["#e11d48", "#2563eb", "#16a34a", "#d97706"]


def download(clip: dict, dest: Path) -> None:
    url = clip.get("file") or f"https://www.pexels.com/download/video/{clip['pexels']}/"
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=300) as response, open(dest, "wb") as out:
        while chunk := response.read(8 * 1024 * 1024):
            out.write(chunk)


def trim(raw: Path, dest: Path, clip: dict) -> None:
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-ss", str(clip["start"]), "-i", str(raw), "-t", str(clip["end"] - clip["start"]),
         "-vf", "scale='min(1280,iw)':-2", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", str(dest)],
        check=True,
    )


def sheet(video: Path, dest: Path, clip: dict, every: float) -> None:
    frames = dest.parent / f"{clip['id']}-frames"
    frames.mkdir(exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(video), "-vf", f"fps=1/{every},scale=400:-2", str(frames / "%03d.jpg")], check=True)
    images = sorted(frames.glob("*.jpg"))
    if not images:
        return
    w, h = Image.open(images[0]).size
    cols = 4
    rows = (len(images) + cols - 1) // cols
    out = Image.new("RGB", (cols * w, rows * h), "white")
    for i, path in enumerate(images):
        im = Image.open(path).convert("RGB")
        d = ImageDraw.Draw(im)
        for n, line in enumerate(clip.get("lines", [])):
            d.line([(line["a"]["x"] * w, line["a"]["y"] * h), (line["b"]["x"] * w, line["b"]["y"] * h)], fill=COLORS[n % len(COLORS)], width=2)
        d.rectangle([0, 0, 58, 18], fill="black")
        d.text((4, 3), f"{i * every:.1f}s", fill="white")
        out.paste(im, ((i % cols) * w, (i // cols) * h))
    out.save(dest, quality=80)


def main() -> None:
    clips = json.loads(Path(sys.argv[1]).read_text())
    work = Path(sys.argv[2])
    only = set(sys.argv[3].split(",")) if len(sys.argv) > 3 and sys.argv[3] else None
    (work / "raw").mkdir(parents=True, exist_ok=True)
    (work / "videos").mkdir(exist_ok=True)
    (work / "sheets").mkdir(exist_ok=True)
    for clip in clips:
        if only and clip["id"] not in only:
            continue
        raw = work / "raw" / f"{clip['id']}.mp4"
        video = work / "videos" / f"{clip['id']}.mp4"
        try:
            if not raw.exists():
                download(clip, raw)
            trim(raw, video, clip)
            sheet(video, work / "sheets" / f"{clip['id']}.jpg", clip, clip.get("sheetEvery", 1.5))
            print("ok", clip["id"])
        except Exception as error:
            print("failed", clip["id"], error)


if __name__ == "__main__":
    main()
