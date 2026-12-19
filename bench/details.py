import base64
import io
import json
import os
import random
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
from PIL import Image, ImageDraw, ImageFont

MODEL = os.environ.get("JEV_MODEL", "~typesafe/jev-latest")
ENDPOINTS = [
    "https://openrouter.ai/api/v1/decisions",
    "https://openrouter.ai/api/alpha/decisions",
]
VEHICLES = {"car", "truck", "bus", "motorcycle", "vehicle"}
CROPS = 3
CROP_SIZE = 384

VEHICLE_QUESTIONS = {
    "kind": {
        "type": "choice",
        "instructions": "What kind of vehicle is this?",
        "criteria": {
            "sedan": "A passenger car with a separate trunk",
            "hatchback": "A small passenger car with a rear hatch",
            "suv": "A sport utility vehicle or crossover",
            "pickup": "A pickup truck with an open bed",
            "minivan": "A passenger minivan",
            "van": "A cargo or passenger van, taller than a minivan",
            "box_truck": "A box truck, delivery truck or other medium truck",
            "semi": "A tractor-trailer or semi truck",
            "bus": "A bus or coach",
            "motorcycle": "A motorcycle or moped",
            "bicycle": "A bicycle",
            "other_vehicle": "Some other vehicle, such as construction equipment",
            "not_a_vehicle": "The images do not show a vehicle",
        },
    },
    "color": {
        "type": "choice",
        "instructions": "What is the main body color of the vehicle?",
        "criteria": {
            "white": "White",
            "black": "Black",
            "gray": "Gray or silver",
            "red": "Red or maroon",
            "blue": "Blue",
            "green": "Green",
            "brown": "Brown, tan or beige",
            "yellow": "Yellow or gold",
            "orange": "Orange",
            "other": "Another color",
            "unclear": "The color can't be told from these images",
        },
    },
    "trailer": {"type": "noul", "instructions": "Is the vehicle towing a trailer?"},
    "commercial": {
        "type": "noul",
        "instructions": "Is this a work or company vehicle, with business markings, ladders, racks or a fleet livery?",
    },
    "taxi": {"type": "noul", "instructions": "Is this a taxi or rideshare car with a roof sign?"},
    "emergency": {
        "type": "noul",
        "instructions": "Is this a police car, fire truck, ambulance or other emergency vehicle?",
    },
}

PERSON_QUESTIONS = {
    "who": {
        "type": "choice",
        "instructions": "Who is this?",
        "criteria": {
            "adult": "An adult or teenager",
            "child": "A young child",
            "not_a_person": "The images do not show a person",
        },
    },
    "moving_by": {
        "type": "choice",
        "instructions": "How is the person getting around?",
        "criteria": {
            "walking": "Walking or standing",
            "running": "Running or jogging",
            "bicycle": "Riding a bicycle",
            "scooter": "Riding a scooter or skateboard",
            "wheelchair": "Using a wheelchair or mobility scooter",
            "other": "Something else",
        },
    },
    "stroller": {"type": "noul", "instructions": "Is the person pushing a stroller or pram?"},
    "dog": {"type": "noul", "instructions": "Is the person walking a dog?"},
    "vest": {"type": "noul", "instructions": "Is the person wearing a safety vest or work uniform?"},
}


def boxes(track):
    b = track["b"]
    return [(t, b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]) for i, t in enumerate(track["t"])]


def moving(track):
    bx = boxes(track)
    if len(bx) < 8 or bx[-1][0] - bx[0][0] < 1.0:
        return False
    xs = [x + w / 2 for _, x, _, w, _ in bx]
    ys = [y + h / 2 for _, _, y, _, h in bx]
    return max(max(xs) - min(xs), max(ys) - min(ys)) > 0.08


def pick_frames(track):
    bx = boxes(track)
    inside = [r for r in bx if r[1] > 0.005 and r[2] > 0.005 and r[1] + r[3] < 0.995 and r[2] + r[4] < 0.995]
    pool = inside if len(inside) >= CROPS else bx
    span = pool[-1][0] - pool[0][0]
    gap = span / (CROPS + 1)
    chosen = []
    for r in sorted(pool, key=lambda r: -(r[3] * r[4])):
        if all(abs(r[0] - c[0]) >= gap for c in chosen):
            chosen.append(r)
        if len(chosen) == CROPS:
            break
    return sorted(chosen)


def crop(frame, box):
    fh, fw = frame.shape[:2]
    _, x, y, w, h = box
    pad = 0.15
    x0 = max(0, int((x - w * pad) * fw))
    y0 = max(0, int((y - h * pad) * fh))
    x1 = min(fw, int((x + w * (1 + pad)) * fw))
    y1 = min(fh, int((y + h * (1 + pad)) * fh))
    img = Image.fromarray(cv2.cvtColor(frame[y0:y1, x0:x1], cv2.COLOR_BGR2RGB))
    scale = CROP_SIZE / max(img.size)
    img = img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS)
    square = Image.new("RGB", (CROP_SIZE, CROP_SIZE), (128, 128, 128))
    square.paste(img, ((CROP_SIZE - img.width) // 2, (CROP_SIZE - img.height) // 2))
    return square


def read_frames(video, times):
    cap = cv2.VideoCapture(str(video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    wanted = sorted({round(t * fps) for t in times})
    got = {}
    idx = 0
    for target in wanted:
        while idx < target:
            if not cap.grab():
                break
            idx += 1
        ok, frame = cap.read()
        idx += 1
        if ok:
            got[target] = frame
    cap.release()
    return {t: got.get(round(t * fps)) for t in times}


def to_data_url(img):

    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


endpoint = [None]


def ask(images, questions, key):
    body = {
        "model": MODEL,
        "state": [
            "These images are crops of the same tracked object from a fixed camera, taken at different moments.",
            *({"type": "image_url", "image_url": {"url": to_data_url(i)}} for i in images),
        ],
        "questions": questions,
    }
    data = json.dumps(body).encode()
    urls = [endpoint[0]] if endpoint[0] else ENDPOINTS
    last = None
    for attempt in range(5):
        for url in urls:
            req = urllib.request.Request(
                url,
                data=data,
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            )
            try:
                with urllib.request.urlopen(req, timeout=120) as res:
                    endpoint[0] = url
                    return json.loads(res.read())
            except urllib.error.HTTPError as e:
                last = f"{e.code} {e.read()[:300]!r}"
                if e.code in (404, 405) and not endpoint[0]:
                    continue
                if e.code in (429, 500, 502, 503, 504):
                    break
                return {"error": last}
            except Exception as e:
                last = str(e)
                break
        time.sleep(2 * (attempt + 1))
    return {"error": last}


def summarize(answers):
    out = {}
    for k, a in (answers or {}).items():
        if a.get("type") == "choice":
            out[k] = {"choice": a.get("choice"), "confidence": round(a.get("confidence", 0), 2)}
        elif a.get("type") == "noul":
            out[k] = round(a.get("noul", 0), 2)
        else:
            out[k] = a.get("type")
    return out


def label_text(kind, summary):
    parts = []
    for k, v in summary.items():
        if isinstance(v, dict):
            parts.append(f"{k}: {v['choice']} ({v['confidence']:.2f})")
        elif isinstance(v, float):
            if v >= 0.5:
                parts.append(f"{k} {v:.2f}")
        else:
            parts.append(f"{k}: {v}")
    return "  ".join(parts)


def sheet(rows, path):
    cell = 200
    text_w = 520
    height = 20 + len(rows) * (cell + 10)
    img = Image.new("RGB", (CROPS * (cell + 6) + text_w, height), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=18)
    y = 10
    for row in rows:
        x = 6
        for c in row["images"]:
            t = c.copy()
            t.thumbnail((cell, cell))
            img.paste(t, (x, y))
            x += cell + 6
        lines = [f"{row['clip']} #{row['track']} ({row['detected']})"]
        lines += label_text(row["kind"], row["answers"]).split("  ")
        for i, line in enumerate(lines):
            draw.text((x + 6, y + 4 + i * 22), line, fill="black", font=font)
        y += cell + 10
    img.save(path, quality=85)


def main():
    results_dir = Path(sys.argv[1])
    out_dir = Path(sys.argv[2])
    clips = [c.strip() for c in sys.argv[3].split(",") if c.strip()]
    per_clip = int(sys.argv[4])
    people = int(sys.argv[5])
    key = os.environ["OPEN_ROUTER_API_KEY"]
    out_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(7)

    jobs = []
    for clip in clips:
        tracks_file = None
        for suffix in ("everyday", "yolo11x-640-all", "yolo11x-640"):
            f = results_dir / "tracks" / f"{clip}-{suffix}.json"
            if f.exists():
                tracks_file = f
                break
        video = results_dir / "videos" / f"{clip}.mp4"
        if not tracks_file or not video.exists():
            print(f"- {clip}: no tracks or video, skipped")
            continue
        data = json.loads(tracks_file.read_text())
        names = data["labels"]
        cands = [t for t in data["tracks"] if moving(t)]
        veh = [t for t in cands if names[t["label"]] in VEHICLES]
        ppl = [t for t in cands if names[t["label"]] == "person"]
        rng.shuffle(veh)
        rng.shuffle(ppl)
        chosen = [("vehicle", t) for t in veh[:per_clip]] + [("person", t) for t in ppl[:people]]
        picks = [(kind, t, pick_frames(t)) for kind, t in chosen]
        frames = read_frames(video, [b[0] for _, _, p in picks for b in p])
        for kind, t, p in picks:
            images = [crop(frames[b[0]], b) for b in p if frames.get(b[0]) is not None]
            if images:
                jobs.append({"clip": clip, "track": t["id"], "kind": kind, "detected": names[t["label"]], "images": images})

    def run(job):
        res = ask(job["images"], VEHICLE_QUESTIONS if job["kind"] == "vehicle" else PERSON_QUESTIONS, key)
        job["raw"] = res
        job["answers"] = summarize(res.get("answers")) if "answers" in res else {"error": res.get("error", "no answers")}
        job["cost"] = (res.get("usage") or {}).get("cost", 0) or 0
        job["tokens"] = (res.get("usage") or {}).get("input_tokens", 0) or 0
        return job

    with ThreadPoolExecutor(6) as pool:
        done = list(pool.map(run, jobs))

    first = next((j["raw"] for j in done), None)
    errors = [j for j in done if "error" in j["answers"]]
    total = sum(j["cost"] for j in done)
    print(f"## Vehicle and people details with {MODEL}\n")
    print(f"Endpoint: {endpoint[0]}\n")
    print(f"- Objects asked: {len(done)} ({sum(j['kind'] == 'vehicle' for j in done)} vehicles), errors: {len(errors)}")
    print(f"- Total cost: ${total:.4f}, per object: ${total / max(1, len(done)):.5f}")
    print(f"- Input tokens per object: {sum(j['tokens'] for j in done) / max(1, len(done)):.0f}")
    if errors:
        print(f"- First error: {errors[0]['answers']['error']}")
    if first:
        print("\n<details><summary>First raw response</summary>\n\n```json")
        print(json.dumps({k: v for k, v in first.items() if k != "id"}, indent=1)[:3000])
        print("```\n</details>\n")

    for kind in ("vehicle", "person"):
        rows = [j for j in done if j["kind"] == kind]
        for n in range(0, len(rows), 12):
            sheet(rows[n : n + 12], out_dir / f"{kind}-{n // 12 + 1}.jpg")
    (out_dir / "details.json").write_text(
        json.dumps(
            [{k: j[k] for k in ("clip", "track", "kind", "detected", "answers", "cost")} for j in done],
            indent=1,
        )
    )


if __name__ == "__main__":
    main()
