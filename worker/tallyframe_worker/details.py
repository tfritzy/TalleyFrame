from __future__ import annotations

import base64
import json
import os
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path

import cv2

ENDPOINT = "https://openrouter.ai/api/v1/decisions"
MODEL = os.environ.get("JEV_MODEL", "~typesafe/jev-latest")
CROPS = 3
CROP_SIZE = 384
MAX_OBJECTS = 20_000
WORKERS = 32
CHOICE_CONFIDENCE = 0.6
FLAG_THRESHOLD = 0.7
JUNK_CONFIDENCE = 0.8
VEHICLES = {"car", "truck", "bus", "motorcycle"}
PEOPLE = {"person"}

INTRO = "These images are crops of the same tracked object from a fixed camera, taken at different moments."

VEHICLE = {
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
            "other": "Some other vehicle, such as construction equipment",
            "junk": "The images do not show a vehicle",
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
    "work": {
        "type": "noul",
        "instructions": "Is this a work or company vehicle, with business markings, ladders, racks or a fleet livery?",
    },
    "taxi": {"type": "noul", "instructions": "Is this a taxi or rideshare car with a roof sign?"},
    "emergency": {
        "type": "noul",
        "instructions": "Is this a police car, fire truck, ambulance or other emergency vehicle?",
    },
}

PERSON = {
    "kind": {
        "type": "choice",
        "instructions": "Who is this?",
        "criteria": {
            "adult": "An adult or teenager",
            "child": "A young child",
            "junk": "The images do not show a person",
        },
    },
    "moving": {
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


def questions_for(label: str) -> dict | None:
    if label in VEHICLES:
        return VEHICLE
    if label in PEOPLE:
        return PERSON
    return None


def boxes(track: dict) -> list[tuple[float, float, float, float, float]]:
    b = track["b"]
    return [(t, b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]) for i, t in enumerate(track["t"])]


def worth_asking(track: dict) -> bool:
    t = track["t"]
    return len(t) >= 5 and t[-1] - t[0] >= 0.8


def pick_frames(track: dict) -> list[tuple[float, float, float, float, float]]:
    bx = boxes(track)
    inside = [r for r in bx if r[1] > 0.005 and r[2] > 0.005 and r[1] + r[3] < 0.995 and r[2] + r[4] < 0.995]
    pool = inside if len(inside) >= CROPS else bx
    gap = (pool[-1][0] - pool[0][0]) / (CROPS + 1)
    chosen: list[tuple[float, float, float, float, float]] = []
    for r in sorted(pool, key=lambda r: -(r[3] * r[4])):
        if all(abs(r[0] - c[0]) >= gap for c in chosen):
            chosen.append(r)
        if len(chosen) == CROPS:
            break
    return sorted(chosen)


def crop(frame, box) -> str:
    fh, fw = frame.shape[:2]
    _, x, y, w, h = box
    pad = 0.15
    x0 = max(0, int((x - w * pad) * fw))
    y0 = max(0, int((y - h * pad) * fh))
    x1 = min(fw, max(x0 + 1, int((x + w * (1 + pad)) * fw)))
    y1 = min(fh, max(y0 + 1, int((y + h * (1 + pad)) * fh)))
    part = frame[y0:y1, x0:x1]
    ph, pw = part.shape[:2]
    scale = CROP_SIZE / max(ph, pw)
    nw, nh = max(1, round(pw * scale)), max(1, round(ph * scale))
    part = cv2.resize(part, (nw, nh), interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    square = cv2.copyMakeBorder(
        part,
        (CROP_SIZE - nh) // 2,
        CROP_SIZE - nh - (CROP_SIZE - nh) // 2,
        (CROP_SIZE - nw) // 2,
        CROP_SIZE - nw - (CROP_SIZE - nw) // 2,
        cv2.BORDER_CONSTANT,
        value=(128, 128, 128),
    )
    ok, buf = cv2.imencode(".jpg", square, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()


def ask(key: str, images: list[str], questions: dict) -> dict | None:
    body = json.dumps(
        {
            "model": MODEL,
            "state": [INTRO, *({"type": "image_url", "image_url": {"url": url}} for url in images)],
            "questions": questions,
        }
    ).encode()
    for attempt in range(4):
        request = urllib.request.Request(
            ENDPOINT, data=body, headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as error:
            if error.code not in (408, 429, 500, 502, 503, 504):
                return None
        except (urllib.error.URLError, TimeoutError, OSError, ValueError):
            pass
        time.sleep(1.5 * (attempt + 1))
    return None


def summarize(response: dict | None) -> dict | None:
    if not response or not isinstance(response.get("answers"), dict):
        return None
    out: dict = {}
    for name, answer in response["answers"].items():
        if not isinstance(answer, dict):
            continue
        if answer.get("type") == "choice":
            choice = answer.get("choice")
            confidence = float(answer.get("confidence") or 0)
            if choice == "junk":
                if confidence >= JUNK_CONFIDENCE:
                    return {"junk": True}
                continue
            if choice and choice not in ("unclear", "other") and confidence >= CHOICE_CONFIDENCE:
                out[name] = choice
        elif answer.get("type") == "noul" and float(answer.get("noul") or 0) >= FLAG_THRESHOLD:
            out[name] = True
    return out


def describe(path: Path | str, tracks: dict, start: float = 0.0, key: str | None = None) -> dict:
    key = key if key is not None else os.environ.get("OPEN_ROUTER_API_KEY", "")
    stats = {"asked": 0, "answered": 0, "cost": 0.0}
    if not key:
        return stats
    labels = tracks["labels"]
    chosen = []
    for track in tracks["tracks"]:
        questions = questions_for(labels[track["label"]])
        if questions is not None and worth_asking(track):
            chosen.append((track, questions))
    chosen.sort(key=lambda pair: -len(pair[0]["t"]))
    chosen = chosen[:MAX_OBJECTS]
    if not chosen:
        return stats

    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if start > 0:
        cap.set(cv2.CAP_PROP_POS_MSEC, start * 1000)
    wanted: dict[int, list[tuple[int, tuple]]] = {}
    pending: dict[int, dict] = {}
    for n, (track, questions) in enumerate(chosen):
        picks = pick_frames(track)
        pending[n] = {"track": track, "questions": questions, "need": len(picks), "images": []}
        for box in picks:
            wanted.setdefault(round(box[0] * fps), []).append((n, box))

    lock = threading.Lock()
    slots = threading.BoundedSemaphore(WORKERS * 4)
    failures = [0]

    def run(entry: dict) -> None:
        try:
            if failures[0] >= 25 and stats["answered"] == 0:
                return
            response = ask(key, entry["images"], entry["questions"])
        finally:
            entry["images"] = None
            slots.release()
        result = summarize(response)
        with lock:
            stats["asked"] += 1
            if result is None:
                failures[0] += 1
                return
            stats["answered"] += 1
            stats["cost"] += float(((response or {}).get("usage") or {}).get("cost") or 0)
            if result:
                entry["track"]["d"] = result

    futures: list[Future] = []
    with ThreadPoolExecutor(WORKERS) as pool:
        index = 0
        for target in sorted(wanted):
            while index < target:
                if not cap.grab():
                    break
                index += 1
            ok, frame = cap.read()
            index += 1
            if not ok:
                break
            for n, box in wanted[target]:
                entry = pending.get(n)
                if entry is None:
                    continue
                entry["images"].append(crop(frame, box))
                if len(entry["images"]) >= entry["need"]:
                    slots.acquire()
                    futures.append(pool.submit(run, pending.pop(n)))
        for entry in pending.values():
            if entry["images"]:
                slots.acquire()
                futures.append(pool.submit(run, entry))
        for future in futures:
            future.result()
    cap.release()
    stats["cost"] = round(stats["cost"], 5)
    return stats
