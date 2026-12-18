import argparse
import csv
import html
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw

FRAMES = 6
THUMB = (320, 180)


def part_at(row: dict, t: float) -> tuple[str, float]:
    sources = row["source"].split("|")
    if len(sources) == 1:
        return sources[0], t
    length = float(row.get("part_s") or 300)
    i = min(int(t // length), len(sources) - 1)
    return sources[i], t - i * length


def grab(src: str, t: float, videos: Path) -> Image.Image | None:
    if not src.startswith("http"):
        local = videos / f"{src}.mp4"
        if not local.exists():
            return None
        src = str(local)
    p = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{t:.2f}", "-i", src, "-frames:v", "1", "-vf", f"scale={THUMB[0]}:{THUMB[1]}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True,
        stdin=subprocess.DEVNULL,
    )
    if len(p.stdout) != THUMB[0] * THUMB[1] * 3:
        return None
    return Image.frombytes("RGB", THUMB, p.stdout)


def strip(row: dict, videos: Path) -> Image.Image:
    start, end = float(row["start_s"]), float(row["end_s"])
    line = [float(v) for v in row["line"].split()] if row.get("line") else None
    out = Image.new("RGB", (THUMB[0] * FRAMES, THUMB[1]), (40, 40, 40))
    for i in range(FRAMES):
        t = start + (end - start) * (i + 0.5) / FRAMES
        src, local_t = part_at(row, t)
        key = row["id"] if not src.startswith("http") else src
        im = grab(key if not src.startswith("http") else src, local_t if src.startswith("http") else t - start, videos)
        if im is None:
            continue
        d = ImageDraw.Draw(im)
        if line:
            x1, y1, x2, y2 = line
            d.line([(x1 * THUMB[0], y1 * THUMB[1]), (x2 * THUMB[0], y2 * THUMB[1])], fill=(255, 220, 0), width=2)
        m, s = divmod(int(t - start), 60)
        d.rectangle([0, 0, 44, 14], fill=(0, 0, 0))
        d.text((3, 2), f"{m}:{s:02d}", fill=(255, 255, 255))
        out.paste(im, (i * THUMB[0], 0))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("catalog")
    ap.add_argument("out")
    ap.add_argument("--videos", default=".")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    out = Path(a.out)
    (out / "strips").mkdir(parents=True, exist_ok=True)
    rows = list(csv.DictReader(open(a.catalog, newline="")))
    if a.only:
        rows = [r for r in rows if r["footage_type"] in a.only.split(",")]
    for r in rows:
        strip(r, Path(a.videos)).save(out / "strips" / f"{r['id']}.jpg", quality=82)
    keys = ["footage_type", "role", "camera", "date", "start_s", "end_s", "resolution", "fps", "truth", "crossings_per_min", "agree", "license", "notes"]
    parts = []
    current = None
    for r in sorted(rows, key=lambda r: (r["footage_type"], r["id"])):
        if r["footage_type"] != current:
            current = r["footage_type"]
            parts.append(f"<h2>{html.escape(current)}</h2>")
        meta = " · ".join(f"<b>{k}</b> {html.escape(r.get(k, ''))}" for k in keys if r.get(k))
        parts.append(f'<section><h3>{html.escape(r["id"])}</h3><img src="strips/{html.escape(r["id"])}.jpg" alt="Six frames from {html.escape(r["id"])}"><p>{meta}</p></section>')
    (out / "index.html").write_text(
        "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Test set contact sheet</title>"
        "<style>body{font:14px system-ui,sans-serif;margin:16px;color:#222}img{width:100%;max-width:1920px;display:block}section{margin:0 0 24px}p{margin:6px 0}h3{margin:0 0 6px;font-size:15px}</style></head><body>"
        "<h1>Test set contact sheet</h1><p>Six frames spread across each clip. The yellow line is where crossings are counted.</p>"
        + "".join(parts)
        + "</body></html>\n"
    )


if __name__ == "__main__":
    main()
