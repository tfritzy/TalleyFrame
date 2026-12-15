import math
import queue
import subprocess
import threading
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

import cv2
import numpy as np

from .registry import ModelSpec, weights_path

MAX_TRACKS_IN_RESULT = 5000
QUANT = 10000
MAX_TIMELINE_POINTS = 300
MAX_OUTPUT_WIDTH = 1280


class CountingError(Exception):
    pass


class CountingCancelled(Exception):
    pass


@dataclass(frozen=True)
class CountRequest:
    source: str
    is_stream: bool
    spec: ModelSpec
    classes: tuple[str, ...]
    prompts: tuple[str, ...]
    confidence: float
    annotate_path: Path | None
    thumbnail_path: Path | None
    max_seconds: float | None
    image_size: int = 640


@dataclass(frozen=True)
class CountOutput:
    result: dict
    tracks: dict


ProgressCallback = Callable[[float, float], bool]


@dataclass
class TrackState:
    track_id: int
    class_votes: Counter = field(default_factory=Counter)
    hits: int = 0
    first_seen: float = 0.0
    last_seen: float = 0.0
    best_confidence: float = 0.0
    frames: list[int] = field(default_factory=list)
    boxes: list[int] = field(default_factory=list)

    @property
    def label(self) -> str:
        return self.class_votes.most_common(1)[0][0]


def resolve_device(setting: str) -> str:
    if setting != "auto":
        return setting
    try:
        import torch

        if torch.cuda.is_available():
            return "0"
        if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
            return "mps"
    except Exception:
        pass
    return "cpu"


class ModelCache:
    def __init__(self, device: str):
        self.device = resolve_device(device)
        self._models: dict[str, object] = {}
        self._prompt_state: dict[str, tuple[str, ...]] = {}

    def get(self, spec: ModelSpec, prompts: tuple[str, ...]):
        model = self._models.get(spec.id)
        if model is None:
            from ultralytics import YOLO, YOLOE

            loader = YOLOE if Path(spec.weights).name.startswith("yoloe") else YOLO
            model = loader(weights_path(spec))
            self._models[spec.id] = model
        if spec.kind == "prompt" and self._prompt_state.get(spec.id) != prompts:
            names = list(prompts)
            model.set_classes(names, model.get_text_pe(names))
            self._prompt_state[spec.id] = prompts
        model.predictor = None
        return model


class _LatestFrameReader:
    def __init__(self, capture: cv2.VideoCapture):
        self.capture = capture
        self.frames: queue.Queue = queue.Queue(maxsize=1)
        self.stopped = threading.Event()
        self.failed = False
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()

    def _run(self) -> None:
        while not self.stopped.is_set():
            ok, frame = self.capture.read()
            if not ok:
                self.failed = True
                self.stopped.set()
                return
            if self.frames.full():
                try:
                    self.frames.get_nowait()
                except queue.Empty:
                    pass
            self.frames.put(frame)

    def read(self, timeout: float) -> np.ndarray | None:
        try:
            return self.frames.get(timeout=timeout)
        except queue.Empty:
            return None

    def stop(self) -> None:
        self.stopped.set()
        self.thread.join(timeout=5)


def open_capture(source: str, is_stream: bool) -> cv2.VideoCapture:
    params = [cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 20000, cv2.CAP_PROP_READ_TIMEOUT_MSEC, 20000]
    capture = cv2.VideoCapture(source, cv2.CAP_FFMPEG, params)
    if not capture.isOpened():
        raise CountingError("We couldn't open that stream." if is_stream else "We couldn't read that video file.")
    return capture


class _Annotator:
    def __init__(self, path: Path, fps: float, frame_shape: tuple[int, int]):
        height, width = frame_shape
        scale = min(1.0, MAX_OUTPUT_WIDTH / width)
        self.size = (int(width * scale) // 2 * 2, int(height * scale) // 2 * 2)
        self.path = path
        command = [
            "ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
            "-s", f"{self.size[0]}x{self.size[1]}", "-r", f"{max(1.0, fps):.3f}", "-i", "-",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", str(path),
        ]
        try:
            self.process = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.DEVNULL)
        except FileNotFoundError as error:
            raise CountingError("Video encoding isn't available on this server.") from error
        self.broken = False

    def write(self, frame: np.ndarray) -> np.ndarray:
        if (frame.shape[1], frame.shape[0]) != self.size:
            frame = cv2.resize(frame, self.size, interpolation=cv2.INTER_AREA)
        if not self.broken and self.process.stdin is not None:
            try:
                self.process.stdin.write(frame.tobytes())
            except (BrokenPipeError, OSError):
                self.broken = True
        return frame

    def finish(self) -> bool:
        if self.process.stdin is not None:
            try:
                self.process.stdin.close()
            except OSError:
                self.broken = True
        try:
            code = self.process.wait(timeout=600)
        except subprocess.TimeoutExpired:
            self.process.kill()
            code = -1
        ok = code == 0 and not self.broken and self.path.exists()
        if not ok:
            self.path.unlink(missing_ok=True)
        return ok

    def abort(self) -> None:
        if self.process.poll() is None:
            self.process.kill()
        self.process.wait()
        self.path.unlink(missing_ok=True)


def _draw_overlay(frame: np.ndarray, totals: Counter) -> None:
    rows = [f"{name}: {count}" for name, count in totals.most_common(6)]
    if not rows:
        return
    box_h = 26 * len(rows) + 12
    overlay = frame.copy()
    cv2.rectangle(overlay, (10, 10), (300, 10 + box_h), (20, 20, 20), -1)
    cv2.addWeighted(overlay, 0.6, frame, 0.4, 0, frame)
    for index, text in enumerate(rows):
        cv2.putText(frame, text, (20, 36 + index * 26), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (255, 255, 255), 2, cv2.LINE_AA)


def _quantize(value: float, size: int) -> int:
    return max(0, min(QUANT, round(value / size * QUANT)))


def count_objects(request: CountRequest, cache: ModelCache, target_fps: float, on_progress: ProgressCallback) -> CountOutput:
    model = cache.get(request.spec, request.prompts)
    names: dict[int, str] = dict(model.names)
    name_to_index = {name: index for index, name in names.items()}
    if request.spec.kind == "prompt":
        class_indices = None
    else:
        missing = [name for name in request.classes if name not in name_to_index]
        if missing:
            raise CountingError(f"Unknown object types: {', '.join(missing[:5])}")
        class_indices = [name_to_index[name] for name in request.classes] or None

    capture = open_capture(request.source, request.is_stream)
    source_fps = capture.get(cv2.CAP_PROP_FPS)
    if not source_fps or math.isnan(source_fps) or source_fps <= 0 or source_fps > 240:
        source_fps = 30.0
    total_frames = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    stride = max(1, round(source_fps / target_fps))
    analyzed_fps = source_fps / stride
    duration_hint = request.max_seconds if request.is_stream else (total_frames / source_fps if total_frames else 0)
    bucket_seconds = max(1, math.ceil((duration_hint or 60) / MAX_TIMELINE_POINTS))

    tracks: dict[int, TrackState] = {}
    frame_times: list[float] = []
    annotator: _Annotator | None = None
    thumbnail_written = False
    reader = _LatestFrameReader(capture) if request.is_stream else None
    started = time.monotonic()
    last_report = 0.0
    frame_index = 0
    timestamp = 0.0
    first_call = True
    width = height = 0

    def report(progress: float, seconds: float) -> None:
        if not on_progress(progress, seconds):
            raise CountingCancelled()

    try:
        while True:
            wait = 0.0
            if reader is not None:
                loop_start = time.monotonic()
                if request.max_seconds is not None and loop_start - started >= request.max_seconds:
                    break
                frame = reader.read(timeout=20)
                if frame is None:
                    if not frame_times:
                        raise CountingError("The stream didn't send any video.")
                    break
                timestamp = time.monotonic() - started
            else:
                ok, frame = capture.read()
                if not ok:
                    break
                timestamp = frame_index / source_fps
                if request.max_seconds is not None and timestamp >= request.max_seconds:
                    break
                for _ in range(stride - 1):
                    if not capture.grab():
                        break
                frame_index += stride

            results = model.track(
                frame,
                persist=not first_call,
                tracker="bytetrack.yaml",
                conf=request.confidence,
                iou=0.5,
                imgsz=request.image_size,
                classes=class_indices,
                device=cache.device,
                verbose=False,
            )
            first_call = False
            result = results[0]
            analyzed_index = len(frame_times)
            frame_times.append(round(timestamp, 3))
            height, width = frame.shape[:2]

            boxes = result.boxes
            if boxes is not None and len(boxes):
                cls_values = boxes.cls.int().tolist()
                conf_values = boxes.conf.tolist()
                xyxy_values = boxes.xyxy.tolist()
                id_values = boxes.id.int().tolist() if boxes.id is not None else [None] * len(cls_values)
                for cls_index, confidence, xyxy, track_id in zip(cls_values, conf_values, xyxy_values, id_values):
                    label = names[cls_index]
                    if track_id is None:
                        continue
                    state = tracks.get(track_id)
                    if state is None:
                        state = TrackState(track_id=track_id, first_seen=timestamp)
                        tracks[track_id] = state
                    state.hits += 1
                    state.last_seen = timestamp
                    state.class_votes[label] += 1
                    state.best_confidence = max(state.best_confidence, confidence)
                    state.frames.append(analyzed_index)
                    state.boxes.extend((
                        _quantize(xyxy[0], width), _quantize(xyxy[1], height),
                        _quantize(xyxy[2], width), _quantize(xyxy[3], height),
                    ))
            if request.annotate_path is not None:
                plotted = result.plot(line_width=2, masks=False, conf=False)
                _draw_overlay(plotted, Counter(state.label for state in tracks.values() if state.hits >= 3))
                if annotator is None:
                    annotator = _Annotator(request.annotate_path, analyzed_fps if reader is None else target_fps, plotted.shape[:2])
                written = annotator.write(plotted)
                if not thumbnail_written and request.thumbnail_path is not None:
                    cv2.imwrite(str(request.thumbnail_path), written, [cv2.IMWRITE_JPEG_QUALITY, 82])
                    thumbnail_written = True
            elif not thumbnail_written and request.thumbnail_path is not None:
                cv2.imwrite(str(request.thumbnail_path), frame, [cv2.IMWRITE_JPEG_QUALITY, 82])
                thumbnail_written = True

            moment = time.monotonic()
            if moment - last_report >= 1.0:
                last_report = moment
                if reader is not None and request.max_seconds:
                    progress = min(0.99, timestamp / request.max_seconds)
                elif total_frames:
                    progress = min(0.99, frame_index / total_frames)
                else:
                    progress = 0.0
                report(progress, timestamp)
            if reader is not None:
                wait = (1.0 / target_fps) - (time.monotonic() - loop_start)
                if wait > 0:
                    time.sleep(wait)
    except BaseException:
        if annotator is not None:
            annotator.abort()
        raise
    finally:
        if reader is not None:
            reader.stop()
        capture.release()

    if not frame_times:
        raise CountingError("The video didn't contain any frames we could read.")

    duration = timestamp + (1.0 / analyzed_fps if reader is None else 0.0)
    annotated_ok = annotator.finish() if annotator is not None else False
    report(0.995, duration)

    min_hits = 3 if len(frame_times) >= 15 else 1
    confirmed = sorted((state for state in tracks.values() if state.hits >= min_hits), key=lambda state: state.first_seen)
    totals: Counter = Counter(state.label for state in confirmed)
    in_view: list[Counter] = [Counter() for _ in frame_times]
    for state in confirmed:
        for analyzed_index in state.frames:
            in_view[analyzed_index][state.label] += 1
    peak_by_bucket: dict[int, Counter] = defaultdict(Counter)
    peak_overall: Counter = Counter()
    for analyzed_index, counts in enumerate(in_view):
        bucket = int(frame_times[analyzed_index] // bucket_seconds)
        for label, count in counts.items():
            peak_by_bucket[bucket][label] = max(peak_by_bucket[bucket][label], count)
            peak_overall[label] = max(peak_overall[label], count)
    labels = sorted(set(totals) | set(peak_overall), key=lambda name: (-totals[name], -peak_overall[name], name))
    bucket_count = max(1, math.ceil(duration / bucket_seconds))
    series: dict[str, dict[str, list[int]]] = {
        label: {"visible": [0] * bucket_count, "arrivals": [0] * bucket_count} for label in labels
    }
    for bucket, counts in peak_by_bucket.items():
        if bucket < bucket_count:
            for label, count in counts.items():
                series[label]["visible"][bucket] = count
    for state in confirmed:
        series[state.label]["arrivals"][min(bucket_count - 1, int(state.first_seen // bucket_seconds))] += 1

    label_index = {label: index for index, label in enumerate(labels)}
    result = {
        "duration_seconds": round(duration, 2),
        "frames_analyzed": len(frame_times),
        "source_fps": round(source_fps, 2),
        "analyzed_fps": round(analyzed_fps if reader is None else len(frame_times) / max(duration, 0.001), 2),
        "width": width,
        "height": height,
        "bucket_seconds": bucket_seconds,
        "total_objects": len(confirmed),
        "classes": [{"name": label, "total": totals[label], "peak": peak_overall[label]} for label in labels],
        "series": series,
        "tracks": [
            {
                "id": state.track_id,
                "class": state.label,
                "first_seen": round(state.first_seen, 2),
                "last_seen": round(state.last_seen, 2),
                "confidence": round(state.best_confidence, 3),
            }
            for state in confirmed[:MAX_TRACKS_IN_RESULT]
        ],
        "tracks_truncated": len(confirmed) > MAX_TRACKS_IN_RESULT,
        "annotated_video": annotated_ok,
    }
    track_data = {
        "version": 1,
        "scale": QUANT,
        "width": width,
        "height": height,
        "classes": labels,
        "frame_times": frame_times,
        "tracks": [
            {"id": state.track_id, "c": label_index[state.label], "f": state.frames, "b": state.boxes}
            for state in confirmed
        ],
    }
    return CountOutput(result=result, tracks=track_data)
