from __future__ import annotations

import gzip
import json
import math
import os
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

import cv2

WEIGHTS_DIR = Path(os.environ.get("TALLYFRAME_WEIGHTS", "/weights"))
EVERYDAY_WEIGHTS = "yolo11m.pt"

DETAIL = {
    "standard": {"sample_fps": 10.0, "imgsz": 640},
    "high": {"sample_fps": 30.0, "imgsz": 1280},
}

Report = Callable[[str, float], None]

BYTETRACK = {
    "tracker_type": "bytetrack",
    "track_high_thresh": 0.25,
    "track_low_thresh": 0.1,
    "new_track_thresh": 0.25,
    "track_buffer": 30,
    "match_thresh": 0.8,
    "fuse_score": True,
}

TRACKERS = {
    "loose": {**BYTETRACK, "track_buffer": 60, "match_thresh": 0.95},
    "buffer60": {**BYTETRACK, "track_buffer": 60},
}

BENCH_WEIGHTS = {
    "yolo11l": "yolo11l.pt",
    "yolo11x": "yolo11x.pt",
    "yolo26m": "yolo26m.pt",
    "yolo26l": "yolo26l.pt",
    "yolo26x": "yolo26x.pt",
    "rtdetr-l": "rtdetr-l.pt",
    "rtdetr-x": "rtdetr-x.pt",
}


BUILTIN_TRACKERS = {"botsort", "ocsort", "tracktrack", "deepocsort", "fasttrack"}


def tracker_config(name: str) -> str:
    if name in BUILTIN_TRACKERS:
        return f"{name}.yaml"
    if name not in TRACKERS:
        return "bytetrack.yaml"
    path = Path(tempfile.gettempdir()) / f"tallyframe-{name}.yaml"
    if not path.exists():
        path.write_text("".join(f"{k}: {v}\n" for k, v in TRACKERS[name].items()))
    return str(path)


class UserFacingError(Exception):
    pass


@dataclass
class TrackBuilder:
    label: int
    t: list[float] = field(default_factory=list)
    b: list[float] = field(default_factory=list)


def weights_path(name: str) -> str:
    local = WEIGHTS_DIR / name
    return str(local) if local.exists() else name


_models: dict[str, object] = {}


def use_local_weights() -> None:
    if WEIGHTS_DIR.exists():
        from ultralytics import settings

        if settings.get("weights_dir") != str(WEIGHTS_DIR):
            settings.update({"weights_dir": str(WEIGHTS_DIR)})


def load_model(model: str, classes: list[str]):
    from ultralytics import RTDETR, YOLO

    use_local_weights()
    if model not in _models:
        if model == "everyday":
            _models[model] = YOLO(weights_path(EVERYDAY_WEIGHTS))
        elif model in BENCH_WEIGHTS:
            loader = RTDETR if model.startswith("rtdetr") else YOLO
            _models[model] = loader(weights_path(BENCH_WEIGHTS[model]))
        else:
            raise UserFacingError("This model isn't available.")
    m = _models[model]
    names = {v: k for k, v in m.names.items()}
    indices = [names[c] for c in classes if c in names]
    if not indices:
        raise UserFacingError("None of the chosen things can be counted with this model.")
    return m, indices, [m.names[i] for i in indices]


def download(url: str, dest: Path, report: Report | None = None) -> None:
    request = urllib.request.Request(url, headers={"User-Agent": "tallyframe-worker"})
    with urllib.request.urlopen(request, timeout=60) as response, open(dest, "wb") as out:
        total = int(response.headers.get("Content-Length") or 0)
        done = 0
        last = 0.0
        while True:
            chunk = response.read(8 * 1024 * 1024)
            if not chunk:
                break
            out.write(chunk)
            done += len(chunk)
            now = time.monotonic()
            if report and total and now - last > 2:
                report("downloading", done / total)
                last = now


def upload(url: str, path: Path, content_type: str) -> None:
    if url.startswith("file://"):
        target = Path(url[7:])
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)
        return
    data = path.read_bytes()
    request = urllib.request.Request(url, data=data, method="PUT", headers={"Content-Type": content_type})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=300) as response:
                if 200 <= response.status < 300:
                    return
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))


def run_ffmpeg(args: list[str]) -> None:
    result = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip().splitlines()[-1] if result.stderr.strip() else "ffmpeg failed")


def open_video(path: Path | str):
    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise UserFacingError("We couldn't read this video file. Try exporting it as MP4 (H.264) and uploading again.")
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if not math.isfinite(fps) or fps <= 1 or fps > 240:
        fps = 30.0
    frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    return cap, fps, frames


def make_preview(source: Path | str, out: Path, start: float, end: float | None, fps: float, height: int = 720, crf: int = 26) -> None:
    args = ["-ss", f"{start:.3f}"]
    if end is not None:
        args += ["-to", f"{end:.3f}"]
    args += [
        "-i",
        str(source),
        "-vf",
        f"scale='if(gt(ih,iw),min({height},iw),-2)':'if(gt(ih,iw),-2,min({height},ih))',format=yuv420p",
        "-r",
        f"{min(fps, 30):.3f}",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        str(crf),
        "-an",
        "-movflags",
        "+faststart",
        str(out),
    ]
    run_ffmpeg(args)


def make_poster(preview: Path, out: Path) -> None:
    run_ffmpeg(["-ss", "0.5", "-i", str(preview), "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", str(out)])


def detect(
    path: Path | str,
    model: str,
    classes: list[str],
    detail: str,
    start: float,
    end: float | None,
    report: Report,
    conf: float = 0.25,
    tracker: str = "default",
    imgsz: int | None = None,
    sample_fps: float | None = None,
) -> dict:
    settings = {**DETAIL.get(detail, DETAIL["standard"])}
    if imgsz:
        settings["imgsz"] = imgsz
    if sample_fps:
        settings["sample_fps"] = sample_fps
    m, indices, labels = load_model(model, classes)
    label_index = {name: i for i, name in enumerate(labels)}
    cap, fps, frame_count = open_video(path)
    stride = max(1, round(fps / settings["sample_fps"]))
    if start > 0:
        cap.set(cv2.CAP_PROP_POS_MSEC, start * 1000)
    total_frames = frame_count - int(start * fps) if frame_count else 0
    if end is not None:
        total_frames = int((end - start) * fps)
    tracks: dict[int, TrackBuilder] = {}
    width = height = 0
    i = 0
    sampled = 0
    light: list[float] = []
    colour: list[float] = []
    last_report = 0.0
    while True:
        if i % stride != 0:
            if not cap.grab():
                break
            i += 1
            continue
        ok, frame = cap.read()
        if not ok:
            break
        t = i / fps
        if end is not None and start + t > end:
            break
        height, width = frame.shape[:2]
        if sampled % 10 == 0:
            hsv = cv2.cvtColor(cv2.resize(frame, (64, 36)), cv2.COLOR_BGR2HSV)
            colour.append(float(hsv[:, :, 1].mean()))
            light.append(float(hsv[:, :, 2].mean()))
        sampled += 1
        results = m.track(
            frame,
            persist=True,
            tracker=tracker_config(tracker),
            imgsz=settings["imgsz"],
            conf=conf,
            classes=indices,
            verbose=False,
        )
        r = results[0]
        if r.boxes is not None and r.boxes.id is not None:
            ids = r.boxes.id.int().tolist()
            cls = r.boxes.cls.int().tolist()
            xyxy = r.boxes.xyxyn.tolist()
            for tid, c, (x1, y1, x2, y2) in zip(ids, cls, xyxy):
                name = r.names[c]
                if name not in label_index:
                    continue
                tb = tracks.get(tid)
                if tb is None:
                    tb = tracks[tid] = TrackBuilder(label=label_index[name])
                tb.t.append(round(t, 3))
                tb.b.extend([round(x1, 4), round(y1, 4), round(x2 - x1, 4), round(y2 - y1, 4)])
        i += 1
        now = time.monotonic()
        if total_frames > 0 and now - last_report > 3:
            report("detecting", min(0.99, i / total_frames))
            last_report = now
    cap.release()
    if hasattr(m, "predictor") and m.predictor is not None:
        m.predictor = None
    duration = i / fps
    if width == 0:
        raise UserFacingError("This video has no frames we could read in the chosen part.")
    return {
        "version": 1,
        "width": width,
        "height": height,
        "duration": round(duration, 3),
        "sampleFps": round(fps / stride, 3),
        "labels": labels,
        "footage": {
            "brightness": round(sum(light) / len(light), 1) if light else None,
            "saturation": round(sum(colour) / len(colour), 1) if colour else None,
        },
        "tracks": [{"id": tid, "label": tb.label, "t": tb.t, "b": tb.b} for tid, tb in tracks.items()],
    }


def describe_in_background(path: Path, tracks: dict, start: float) -> threading.Thread:
    from .details import describe

    def run() -> None:
        try:
            tracks["details"] = describe(path, tracks, start)
        except Exception as error:
            print(f"details failed: {error!r}", flush=True)

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    return thread


def count(payload: dict, report: Report) -> dict:
    started = time.monotonic()
    work = Path(tempfile.mkdtemp(prefix="tallyframe-"))
    try:
        source = work / "source"
        report("downloading", 0)
        if payload["video_url"].startswith("file://"):
            shutil.copyfile(payload["video_url"][7:], source)
        else:
            download(payload["video_url"], source, report)
        start = float(payload.get("trim_start") or 0)
        end = payload.get("trim_end")
        end = float(end) if end is not None else None
        report("detecting", 0)
        tracks = detect(source, payload["model"], payload["classes"], payload.get("detail", "standard"), start, end, report)
        detect_seconds = time.monotonic() - started
        report("encoding", 0)
        details = describe_in_background(source, tracks, start)
        preview = work / "preview.mp4"
        cap, fps, _ = open_video(source)
        cap.release()
        make_preview(source, preview, start, end, fps)
        details.join()
        poster = work / "poster.jpg"
        make_poster(preview, poster)
        tracks_path = work / "tracks.json.gz"
        with gzip.open(tracks_path, "wt", encoding="utf-8") as f:
            json.dump(tracks, f, separators=(",", ":"))
        report("saving", 0)
        outputs = payload["outputs"]
        upload(outputs["tracks"], tracks_path, "application/gzip")
        upload(outputs["preview"], preview, "video/mp4")
        upload(outputs["poster"], poster, "image/jpeg")
        return {
            "width": tracks["width"],
            "height": tracks["height"],
            "duration": tracks["duration"],
            "objects": len(tracks["tracks"]),
            "details": tracks.get("details"),
            "seconds": round(time.monotonic() - started, 2),
            "detectSeconds": round(detect_seconds, 2),
        }
    finally:
        shutil.rmtree(work, ignore_errors=True)


def preview_frames(payload: dict) -> dict:
    from ultralytics import YOLO

    work = Path(tempfile.mkdtemp(prefix="tallyframe-preview-"))
    try:
        m, indices, labels = load_model(payload["model"], payload["classes"])
        frames = []
        for n, (t, put_url) in enumerate(zip(payload["times"], payload["frame_urls"])):
            image = work / f"frame{n}.jpg"
            source = payload["video_url"]
            if source.startswith("file://"):
                source = source[7:]
            run_ffmpeg(["-ss", f"{t:.3f}", "-i", source, "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "3", str(image)])
            if not image.exists():
                continue
            frame = cv2.imread(str(image))
            h, w = frame.shape[:2]
            r = m.predict(frame, imgsz=960, conf=0.25, classes=indices, verbose=False)[0]
            boxes = []
            if r.boxes is not None:
                for c, s, (x1, y1, x2, y2) in zip(r.boxes.cls.int().tolist(), r.boxes.conf.tolist(), r.boxes.xyxyn.tolist()):
                    boxes.append({"label": r.names[c], "score": round(s, 3), "b": [round(x1, 4), round(y1, 4), round(x2 - x1, 4), round(y2 - y1, 4)]})
            upload(put_url, image, "image/jpeg")
            frames.append({"t": t, "width": w, "height": h, "boxes": boxes})
        if isinstance(m, YOLO) and getattr(m, "predictor", None) is not None:
            m.predictor = None
        result = {"labels": labels, "frames": frames}
        motion = payload.get("motion")
        if motion:
            result["tracks"] = sample_tracks(payload["video_url"], m, indices, labels, motion, work)
        return result
    finally:
        shutil.rmtree(work, ignore_errors=True)


def sample_tracks(video_url: str, m, indices, labels: list[str], motion: dict, work: Path) -> list[dict]:
    source = video_url[7:] if video_url.startswith("file://") else video_url
    clip = work / "motion.mp4"
    fps = float(motion.get("fps") or 10)
    run_ffmpeg(
        [
            "-ss",
            f"{float(motion['start']):.3f}",
            "-i",
            source,
            "-t",
            f"{float(motion['seconds']):.3f}",
            "-vf",
            f"fps={fps:g},scale='min(960,iw)':-2",
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "28",
            str(clip),
        ]
    )
    if not clip.exists():
        return []
    label_index = {name: i for i, name in enumerate(labels)}
    m.predictor = None
    cap = cv2.VideoCapture(str(clip))
    tracks: dict[int, TrackBuilder] = {}
    i = 0
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            r = m.track(frame, persist=True, tracker="bytetrack.yaml", imgsz=640, conf=0.25, classes=indices, verbose=False)[0]
            if r.boxes is not None and r.boxes.id is not None:
                for tid, c, (x1, y1, x2, y2) in zip(r.boxes.id.int().tolist(), r.boxes.cls.int().tolist(), r.boxes.xyxyn.tolist()):
                    name = r.names[c]
                    if name not in label_index:
                        continue
                    tb = tracks.get(tid)
                    if tb is None:
                        tb = tracks[tid] = TrackBuilder(label=label_index[name])
                    tb.t.append(round(float(motion["start"]) + i / fps, 3))
                    tb.b.extend([round(x1, 4), round(y1, 4), round(x2 - x1, 4), round(y2 - y1, 4)])
            i += 1
    finally:
        cap.release()
        m.predictor = None
    return [{"id": tid, "label": tb.label, "t": tb.t, "b": tb.b} for tid, tb in tracks.items()]


def probe_duration(url: str) -> float:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", url],
        capture_output=True,
        text=True,
    )
    try:
        return float(result.stdout.strip())
    except ValueError as error:
        raise UserFacingError("We couldn't read this video file. Try exporting it as MP4 (H.264) and uploading again.") from error


def probe_fps(url: str) -> float:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate", "-of", "default=nw=1:nk=1", url],
        capture_output=True,
        text=True,
    )
    try:
        num, _, den = result.stdout.strip().partition("/")
        fps = float(num) / float(den or 1)
    except (ValueError, ZeroDivisionError):
        return 30.0
    return fps if math.isfinite(fps) and 1 < fps <= 240 else 30.0


def count_part(payload: dict, start: float, end: float) -> dict:
    work = Path(tempfile.mkdtemp(prefix="tallyframe-part-"))
    try:
        url = payload["video_url"]
        detail = payload.get("detail", "standard")
        settings = DETAIL.get(detail, DETAIL["standard"])
        fps = min(probe_fps(url), settings["sample_fps"])
        local = work / "part.mp4"
        run_ffmpeg(
            [
                "-ss", f"{start:.3f}",
                "-to", f"{end:.3f}",
                "-i", url,
                "-vf", f"scale='if(gt(ih,iw),-2,min(1280,iw))':'if(gt(ih,iw),min(1280,ih),-2)',fps={fps:.3f},format=yuv420p",
                "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18",
                "-an",
                str(local),
            ]
        )
        tracks = detect(local, payload["model"], payload["classes"], detail, 0, None, lambda _s, _p: None)
        details = describe_in_background(local, tracks, 0)
        preview = work / "preview.mp4"
        make_preview(local, preview, 0, None, fps, height=540, crf=28)
        details.join()
        return {"start": start, "tracks": tracks, "preview": preview.read_bytes()}
    finally:
        shutil.rmtree(work, ignore_errors=True)


def assemble(payload: dict, parts: list[dict], report: Report, started: float) -> dict:
    from .parts import merge

    work = Path(tempfile.mkdtemp(prefix="tallyframe-join-"))
    try:
        trim_start = float(payload.get("trim_start") or 0)
        tracks = merge(parts, trim_start)
        if tracks["width"] == 0:
            raise UserFacingError("This video has no frames we could read in the chosen part.")
        report("encoding", 0)
        listing = work / "parts.txt"
        lines = []
        for part in sorted(parts, key=lambda p: p["start"]):
            lines.append(f"file '{part['preview_path']}'")
        listing.write_text("\n".join(lines) + "\n")
        preview = work / "preview.mp4"
        run_ffmpeg(["-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", "-movflags", "+faststart", str(preview)])
        poster = work / "poster.jpg"
        make_poster(preview, poster)
        tracks_path = work / "tracks.json.gz"
        with gzip.open(tracks_path, "wt", encoding="utf-8") as f:
            json.dump(tracks, f, separators=(",", ":"))
        report("saving", 0)
        outputs = payload["outputs"]
        upload(outputs["tracks"], tracks_path, "application/gzip")
        upload(outputs["preview"], preview, "video/mp4")
        upload(outputs["poster"], poster, "image/jpeg")
        return {
            "width": tracks["width"],
            "height": tracks["height"],
            "duration": tracks["duration"],
            "objects": len(tracks["tracks"]),
            "details": tracks.get("details"),
            "seconds": round(time.monotonic() - started, 2),
            "detectSeconds": round(time.monotonic() - started, 2),
        }
    finally:
        shutil.rmtree(work, ignore_errors=True)
