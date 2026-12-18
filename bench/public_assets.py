import gzip
import json
import shutil
import subprocess
import sys
from pathlib import Path


def main() -> None:
    clips_path, tracks_dir, videos_dir, out_dir, arm = sys.argv[1:6]
    clips = json.loads(Path(clips_path).read_text())
    out = Path(out_dir)
    keep = set()
    for clip in clips:
        if not clip.get("public") or not clip.get("truth"):
            continue
        keep.add(clip["id"])
        tracks = Path(tracks_dir) / f"{clip['id']}-{arm}.json"
        video = Path(videos_dir) / f"{clip['id']}.mp4"
        if not tracks.exists() or not video.exists():
            print(f"skipped {clip['id']}: missing tracks or video")
            continue
        target = out / clip["id"]
        target.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(video, target / "preview.mp4")
        with tracks.open("rb") as src, gzip.open(target / "tracks.json.gz", "wb", compresslevel=9) as dst:
            shutil.copyfileobj(src, dst)
        at = str(min(5.0, (clip["end"] - clip["start"]) / 3))
        subprocess.run(
            ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", at, "-i", str(video), "-frames:v", "1", "-q:v", "3", str(target / "poster.jpg")],
            check=True,
        )
    if out.exists():
        for child in out.iterdir():
            if child.is_dir() and child.name not in keep:
                shutil.rmtree(child)
    print(f"{len(keep)} public clips")


main()
