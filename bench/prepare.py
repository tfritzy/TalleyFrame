from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw

from still import camera_motion

USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
COLORS = ["#e11d48", "#2563eb", "#16a34a", "#d97706"]


def sources(clip: dict) -> list[str]:
    if "mixkit" in clip:
        n = clip["mixkit"]
        return [f"https://assets.mixkit.co/videos/{n}/{n}-{size}.mp4" for size in (1080, 720, 360)]
    if "file" in clip:
        return [clip["file"]]
    return [f"https://www.pexels.com/download/video/{clip['pexels']}/"]


def download(clip: dict, dest: Path) -> None:
    error: Exception | None = None
    for url in sources(clip):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=300) as response, open(dest, "wb") as out:
                while chunk := response.read(8 * 1024 * 1024):
                    out.write(chunk)
            return
        except Exception as e:
            dest.unlink(missing_ok=True)
            error = e
    raise RuntimeError(f"download failed: {error}")


VIDEO_EXT = re.compile(r"\.(avi|mpe?g|mp4|wmv|mov|m4v)$", re.I)


def fetch(urls: list[str], dest: Path) -> None:
    error: Exception | None = None
    for url in urls:
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=600) as response, open(dest, "wb") as out:
                shutil.copyfileobj(response, out, 16 * 1024 * 1024)
            return
        except Exception as e:
            dest.unlink(missing_ok=True)
            error = e
    raise RuntimeError(f"download failed: {error}")


def camera_of(name: str) -> int | None:
    found = re.search(r"cam(?:era)?[ _-]*0?(\d+)", name, re.I) or re.search(r"(?:^|[^a-z0-9])c0?(\d)(?:[^0-9]|$)", name, re.I)
    return int(found.group(1)) if found else None


def zip_video(clip: dict, dest: Path) -> None:
    archive = dest.parent / f"{clip['zipName']}.zip"
    if not archive.exists():
        fetch(clip["zip"], archive)
    names = subprocess.run(["unzip", "-Z1", str(archive)], check=True, capture_output=True, text=True).stdout.splitlines()
    videos = [n for n in names if VIDEO_EXT.search(n) and not re.search(r"process", n, re.I)]
    print(f"{clip['id']}: {len(names)} files in archive, {len(videos)} raw videos")
    for n in videos:
        print("  ", n)
    chosen = sorted(n for n in videos if camera_of(n) == clip["camera"])
    if not chosen and not any(camera_of(n) is not None for n in videos):
        chosen = sorted(videos)[:2]
    if not chosen:
        raise RuntimeError(f"no raw video for camera {clip['camera']}")
    parts = dest.parent / f"{clip['id']}-parts"
    parts.mkdir(exist_ok=True)
    sources = []
    for name in chosen:
        subprocess.run(["unzip", "-o", "-j", "-q", str(archive), name, "-d", str(parts)], check=True)
        sources.append(parts / Path(name).name)
        print("   using", name)
    join(sources, parts, dest)


def parts_video(clip: dict, dest: Path) -> None:
    parts = dest.parent / f"{clip['id']}-parts"
    parts.mkdir(exist_ok=True)
    sources = []
    for i, url in enumerate(clip["parts"]):
        source = parts / f"src{i:02d}{Path(url).suffix}"
        fetch([url], source)
        sources.append(source)
        print("   using", Path(url).name)
    join(sources, parts, dest)


def join(sources: list[Path], parts: Path, dest: Path) -> None:
    listing = []
    for i, source in enumerate(sources):
        part = parts / f"{i:02d}.mp4"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(source), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", str(part)], check=True)
        source.unlink()
        listing.append(f"file '{part.name}'")
    (parts / "list.txt").write_text("\n".join(listing) + "\n")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(parts / "list.txt"), "-c", "copy", str(dest)], check=True)
    shutil.rmtree(parts)


def trim(raw: Path, dest: Path, clip: dict) -> None:
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-ss", str(clip["start"]), "-i", str(raw), "-t", str(clip["end"] - clip["start"]),
         "-vf", "scale='min(1280,iw)':-2", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", str(clip.get("crf", 20)), str(dest)],
        check=True,
    )


FONT = Path("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf")


def security_copy(video: Path, dest: Path) -> None:
    stamp = f",drawtext=fontfile={FONT}:text='CAM 02  2026-12-17 %{{pts\\:hms}}':x=10:y=10:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.5" if FONT.exists() else ""
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(video), "-an", "-vf", f"fps=8,scale='min(640,iw)':-2,format=gray{stamp},format=yuv420p",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "36", str(dest)],
        check=True,
    )


def expand(clips: list[dict]) -> list[dict]:
    out = []
    for clip in clips:
        out.append(clip)
        if clip.get("security"):
            out.append({**clip, "id": f"{clip['id']}--cctv", "scene": f"{clip['scene']}, security copy", "base": clip["id"]})
    return out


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
    motion: dict[str, dict] = {}
    counted = only is not None and "counted" in only
    shortlist = only is not None and "shortlist" in only
    chosen = [
        c
        for c in clips
        if not only or c["id"] in only or (counted and c.get("truth") and c.get("lines")) or (shortlist and c.get("shortlist"))
    ]
    uses: dict[str, int] = {}
    for clip in chosen:
        key = clip.get("rawId", clip["id"])
        uses[key] = uses.get(key, 0) + 1
    for clip in chosen:
        raw = work / "raw" / f"{clip.get('rawId', clip['id'])}.mp4"
        video = work / "videos" / f"{clip['id']}.mp4"
        try:
            if not raw.exists():
                if "zip" in clip:
                    zip_video(clip, raw)
                elif "parts" in clip:
                    parts_video(clip, raw)
                else:
                    download(clip, raw)
            trim(raw, video, clip)
            key = clip.get("rawId", clip["id"])
            uses[key] -= 1
            if uses[key] == 0:
                raw.unlink()
            sheet(video, work / "sheets" / f"{clip['id']}.jpg", clip, clip.get("sheetEvery", 1.0))
            check = {"still": True, "shift": None, "scale": None, "reason": "checked by hand"} if clip.get("vetted") else camera_motion(video, clip.get("motionEvery", 0.5))
            motion[clip["id"]] = check
            if not check["still"]:
                video.unlink()
                print("skipped", clip["id"], check["reason"], check)
                continue
            print("ok", clip["id"], check)
            if clip.get("security"):
                security_copy(video, work / "videos" / f"{clip['id']}--cctv.mp4")
        except Exception as error:
            print("failed", clip["id"], error)
    (work / "motion.json").write_text(json.dumps(motion, indent=2))
    for archive in (work / "raw").glob("*.zip"):
        archive.unlink()
    (work / "clips.json").write_text(json.dumps(expand(clips), indent=2))


if __name__ == "__main__":
    main()
