import base64
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import cv2

ENDPOINT = "https://openrouter.ai/api/v1/chat/completions"
SLOW = 4
COLORS = [(0, 230, 255), (255, 0, 255), (255, 255, 0), (0, 128, 255)]
KINDS = ["person", "vehicle", "bicycle", "bus", "motorcycle"]

PROMPT = """You are counting traffic for a benchmark. The video is slowed down {slow} times.
Lines are drawn on the video and labelled with letters: {legend}.
Watch the whole video carefully and list every time an object fully crosses one of the lines.
Count each object once per line it crosses. Don't count objects that only touch a line or turn back.
Object kinds: person (walking or standing people), vehicle (cars, vans, pickups and trucks), bicycle (bicycles with their riders; don't also count the rider as a person), bus, motorcycle (motorcycles and scooters with their riders).
Answer with JSON only, in this shape:
{{"crossings": [{{"line": "A", "time": "0:12.5", "kind": "person"}}], "unsure": "anything hard to count"}}
Times are in the slowed video. List crossings in time order."""


def render(src: Path, out: Path, lines: list[dict]) -> None:
    cap = cv2.VideoCapture(str(src))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    proc = subprocess.Popen(
        [
            "ffmpeg", "-nostdin", "-v", "error", "-y",
            "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", f"{fps / SLOW:.4f}", "-i", "-",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", str(out),
        ],
        stdin=subprocess.PIPE,
    )
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        for i, line in enumerate(lines):
            a = (int(line["a"]["x"] * w), int(line["a"]["y"] * h))
            b = (int(line["b"]["x"] * w), int(line["b"]["y"] * h))
            color = COLORS[i % len(COLORS)]
            cv2.line(frame, a, b, (0, 0, 0), 6)
            cv2.line(frame, a, b, color, 3)
            label = chr(65 + i)
            cv2.putText(frame, label, (a[0] + 6, max(22, a[1] + 22)), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 0), 5)
            cv2.putText(frame, label, (a[0] + 6, max(22, a[1] + 22)), cv2.FONT_HERSHEY_SIMPLEX, 0.9, color, 2)
        proc.stdin.write(frame.tobytes())
    cap.release()
    proc.stdin.close()
    proc.wait()


def ask(key: str, model: str, video: Path, prompt: str) -> dict:
    url = "data:video/mp4;base64," + base64.b64encode(video.read_bytes()).decode()
    body = {
        "model": model,
        "temperature": 0,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "user", "content": [{"type": "text", "text": prompt}, {"type": "video_url", "video_url": {"url": url}}]}
        ],
    }
    data = json.dumps(body).encode()
    last = ""
    for attempt in range(4):
        req = urllib.request.Request(ENDPOINT, data=data, headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=600) as res:
                return json.loads(res.read())
        except urllib.error.HTTPError as e:
            last = f"{e.code} {e.read()[:400]!r}"
            if e.code not in (408, 429, 500, 502, 503, 504):
                break
        except Exception as e:
            last = str(e)
        time.sleep(5 * (attempt + 1))
    return {"error": last}


def seconds(text: str) -> float | None:
    m = re.match(r"^\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*$", str(text))
    if not m:
        return None
    return int(m.group(1) or 0) * 60 + float(m.group(2))


def parse(response: dict, names: list[str]) -> dict:
    if "error" in response:
        return {"error": response["error"]}
    try:
        text = response["choices"][0]["message"]["content"]
        text = text[text.index("{") : text.rindex("}") + 1]
        raw = json.loads(text)
    except (KeyError, IndexError, ValueError, TypeError) as e:
        return {"error": f"unreadable answer: {e}"}
    crossings = []
    for c in raw.get("crossings") or []:
        letter = str(c.get("line", "")).strip().upper()[:1]
        index = ord(letter) - 65 if letter else -1
        kind = str(c.get("kind", "")).strip().lower()
        t = seconds(c.get("time", ""))
        if 0 <= index < len(names) and kind in KINDS and t is not None:
            crossings.append({"line": names[index], "label": kind, "t": round(t / SLOW, 2)})
    totals: dict = {}
    for c in crossings:
        totals.setdefault(c["line"], {}).setdefault(c["label"], 0)
        totals[c["line"]][c["label"]] += 1
    usage = response.get("usage") or {}
    return {"totals": totals, "crossings": crossings, "unsure": raw.get("unsure", ""), "cost": usage.get("cost", 0) or 0}


def main() -> None:
    results_dir, clips_path, out_dir = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    only = {c.strip() for c in sys.argv[4].split(",") if c.strip()}
    models = [m.strip() for m in sys.argv[5].split(",") if m.strip()]
    key = os.environ["OPEN_ROUTER_API_KEY"]
    out_dir.mkdir(parents=True, exist_ok=True)
    clips = [c for c in json.loads(clips_path.read_text()) if (c["id"] in only if only else c.get("shortlist")) and c.get("lines")]
    total_cost = 0.0
    print(f"## Gemini counts\n\nVideo slowed {SLOW}x so the models see more frames.\n")
    header = "| Clip | Line | " + " | ".join(models) + " |"
    rows = [header, "|" + " --- |" * (2 + len(models))]
    for clip in clips:
        src = results_dir / "videos" / f"{clip['id']}.mp4"
        if not src.exists():
            print(f"- {clip['id']}: no video")
            continue
        video = out_dir / f"{clip['id']}-lines.mp4"
        render(src, video, clip["lines"])
        names = [l["name"] for l in clip["lines"]]
        legend = ", ".join(f"{chr(65 + i)} = {n}" for i, n in enumerate(names))
        prompt = PROMPT.format(slow=SLOW, legend=legend)
        answers = {}
        for model in models:
            result = parse(ask(key, model, video, prompt), names)
            answers[model] = result
            total_cost += float(result.get("cost") or 0)
        (out_dir / f"{clip['id']}.json").write_text(json.dumps({"clip": clip["id"], "lines": clip["lines"], "answers": answers}, indent=1))
        for name in names:
            cells = []
            for model in models:
                a = answers[model]
                if "error" in a:
                    cells.append("error")
                else:
                    t = a["totals"].get(name, {})
                    cells.append(", ".join(f"{k} {v}" for k, v in sorted(t.items())) or "0")
            rows.append(f"| {clip['id']} | {name} | " + " | ".join(cells) + " |")
        video.unlink(missing_ok=True)
    print("\n".join(rows))
    print(f"\nTotal cost: ${total_cost:.3f}")
    errors = [(c, m, a["error"]) for c in out_dir.glob("*.json") for m, a in json.loads(c.read_text())["answers"].items() if "error" in a]
    for c, m, e in errors[:5]:
        print(f"- {c.stem} {m}: {e[:300]}")


if __name__ == "__main__":
    main()
