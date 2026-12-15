import json
import math
import subprocess
from dataclasses import dataclass
from pathlib import Path

MAX_SHORT_SIDE = 1080
MAX_LONG_SIDE = 1920
MAX_FPS = 30.0


class MediaError(Exception):
    pass


@dataclass(frozen=True)
class Probe:
    duration: float
    width: int
    height: int
    fps: float


def _ratio(raw: str) -> float:
    if "/" in raw:
        num, den = raw.split("/", 1)
        try:
            return float(num) / float(den) if float(den) else 0.0
        except ValueError:
            return 0.0
    try:
        return float(raw)
    except ValueError:
        return 0.0


def probe(source: str, timeout: int = 60) -> Probe:
    try:
        out = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height,avg_frame_rate,r_frame_rate,duration:stream_tags=rotate:stream_side_data=rotation:format=duration",
                "-of",
                "json",
                source,
            ],
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise MediaError("Reading the video took too long.") from exc
    if out.returncode != 0:
        raise MediaError("This file isn't a video we can read.")
    data = json.loads(out.stdout or "{}")
    streams = data.get("streams") or []
    if not streams:
        raise MediaError("This file has no video track.")
    stream = streams[0]
    width = int(stream.get("width") or 0)
    height = int(stream.get("height") or 0)
    rotation = 0
    for side in stream.get("side_data_list") or []:
        if "rotation" in side:
            rotation = int(abs(float(side["rotation"])))
    tag_rotate = (stream.get("tags") or {}).get("rotate")
    if tag_rotate:
        rotation = int(abs(float(tag_rotate)))
    if rotation % 180 == 90:
        width, height = height, width
    fps = _ratio(stream.get("avg_frame_rate") or "") or _ratio(stream.get("r_frame_rate") or "")
    duration = float(stream.get("duration") or (data.get("format") or {}).get("duration") or 0)
    if width <= 0 or height <= 0 or duration <= 0:
        raise MediaError("This video looks empty or damaged.")
    return Probe(duration=duration, width=width, height=height, fps=fps or MAX_FPS)


def target_size(width: int, height: int) -> tuple[int, int]:
    scale = min(1.0, MAX_SHORT_SIDE / min(width, height), MAX_LONG_SIDE / max(width, height))
    w = max(2, int(math.floor(width * scale / 2) * 2))
    h = max(2, int(math.floor(height * scale / 2) * 2))
    return w, h


def target_fps(fps: float) -> float:
    return min(fps, MAX_FPS) if fps > 0 else MAX_FPS


def _filters(info: Probe) -> str:
    w, h = target_size(info.width, info.height)
    parts = [f"scale={w}:{h}:flags=bicubic"]
    if info.fps > MAX_FPS + 0.01:
        parts.append(f"fps={MAX_FPS:g}")
    parts.append("format=yuv420p")
    return ",".join(parts)


def normalize(source: str, dest: Path, info: Probe, timeout: int = 6 * 60 * 60) -> Probe:
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-i",
        source,
        "-map",
        "0:v:0",
        "-vf",
        _filters(info),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-g",
        "30",
        "-an",
        "-movflags",
        "+faststart",
        str(dest),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)
    if result.returncode != 0:
        raise MediaError("We couldn't convert this video.")
    return probe(str(dest))


def capture_stream(url: str, dest: Path, seconds: int, timeout_margin: int = 300) -> Probe:
    filters = f"scale='min({MAX_LONG_SIDE},iw)':'min({MAX_SHORT_SIDE},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps={MAX_FPS:g},format=yuv420p"
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-rw_timeout",
        "15000000",
        "-i",
        url,
        "-t",
        str(seconds),
        "-map",
        "0:v:0",
        "-vf",
        filters,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-g",
        "30",
        "-an",
        "-movflags",
        "+faststart",
        str(dest),
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=seconds + timeout_margin, check=False)
    except subprocess.TimeoutExpired as exc:
        raise MediaError("The stream stopped responding.") from exc
    if not dest.exists() or dest.stat().st_size == 0:
        raise MediaError("We couldn't read the stream. Check that the URL plays and is public.")
    if result.returncode != 0 and dest.stat().st_size < 10_000:
        raise MediaError("The stream ended before we could record it.")
    return probe(str(dest))


def poster(video: Path, dest: Path, at_seconds: float) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-ss",
            f"{max(0.0, at_seconds):.2f}",
            "-i",
            str(video),
            "-frames:v",
            "1",
            "-vf",
            "scale=640:-2",
            "-q:v",
            "4",
            str(dest),
        ],
        capture_output=True,
        timeout=120,
        check=True,
    )
