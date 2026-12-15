import json
import subprocess
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class ProbeResult:
    duration: float
    width: int
    height: int


class InvalidMedia(Exception):
    pass


def probe_video(path: Path) -> ProbeResult:
    command = [
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,duration:format=duration",
        "-of", "json", str(path),
    ]
    try:
        completed = subprocess.run(command, capture_output=True, text=True, timeout=60, check=False)
    except (subprocess.SubprocessError, FileNotFoundError) as error:
        raise InvalidMedia("We couldn't read that file.") from error
    try:
        data = json.loads(completed.stdout or "{}")
    except json.JSONDecodeError as error:
        raise InvalidMedia("We couldn't read that file.") from error
    streams = data.get("streams") or []
    if completed.returncode != 0 or not streams:
        raise InvalidMedia("That file doesn't look like a video.")
    stream = streams[0]
    duration_raw = stream.get("duration") or (data.get("format") or {}).get("duration")
    try:
        duration = float(duration_raw)
    except (TypeError, ValueError) as error:
        raise InvalidMedia("We couldn't tell how long that video is.") from error
    width = int(stream.get("width") or 0)
    height = int(stream.get("height") or 0)
    if duration <= 0 or width <= 0 or height <= 0:
        raise InvalidMedia("That video looks empty.")
    return ProbeResult(duration=duration, width=width, height=height)
