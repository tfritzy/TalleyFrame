import gzip
import json
from pathlib import Path

from tallyframe_worker.pipeline import count, preview_frames

CLIP = Path(__file__).parent / "fixtures" / "clip.mp4"


def test_count_writes_tracks_preview_and_poster(tmp_path):
    outputs = {name: f"file://{tmp_path / name}" for name in ("tracks.json.gz", "preview.mp4", "poster.jpg")}
    steps = []
    result = count(
        {
            "video_url": f"file://{CLIP}",
            "model": "everyday",
            "classes": ["person", "car", "bicycle"],
            "detail": "standard",
            "trim_start": 1,
            "trim_end": 4,
            "outputs": {"tracks": outputs["tracks.json.gz"], "preview": outputs["preview.mp4"], "poster": outputs["poster.jpg"]},
        },
        lambda step, progress: steps.append(step),
    )
    with gzip.open(tmp_path / "tracks.json.gz", "rt") as f:
        tracks = json.load(f)
    assert tracks["labels"] == ["person", "car", "bicycle"]
    assert 2.5 < tracks["duration"] <= 3.1
    assert result["objects"] == len(tracks["tracks"]) > 0
    for track in tracks["tracks"]:
        assert len(track["b"]) == 4 * len(track["t"])
        assert all(0 <= t <= 3.1 for t in track["t"])
    assert (tmp_path / "preview.mp4").stat().st_size > 10_000
    assert (tmp_path / "poster.jpg").stat().st_size > 1_000
    assert "detecting" in steps and "encoding" in steps


def test_preview_frames_finds_objects(tmp_path):
    out = preview_frames(
        {
            "video_url": f"file://{CLIP}",
            "model": "everyday",
            "classes": ["person", "car"],
            "times": [0.5, 2.5],
            "frame_urls": [f"file://{tmp_path / 'a.jpg'}", f"file://{tmp_path / 'b.jpg'}"],
        }
    )
    assert len(out["frames"]) == 2
    assert sum(len(f["boxes"]) for f in out["frames"]) > 0
    assert (tmp_path / "a.jpg").exists()


def test_preview_frames_samples_short_tracks(tmp_path):
    out = preview_frames(
        {
            "video_url": f"file://{CLIP}",
            "model": "everyday",
            "classes": ["person", "car"],
            "times": [0.5],
            "frame_urls": [f"file://{tmp_path / 'a.jpg'}"],
            "motion": {"start": 0, "seconds": 3, "fps": 10},
        }
    )
    assert any(len(t["t"]) >= 3 for t in out["tracks"])
    assert all(len(t["b"]) == 4 * len(t["t"]) for t in out["tracks"])
