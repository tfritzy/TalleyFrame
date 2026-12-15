import json
import os
import subprocess
from pathlib import Path
from uuid import UUID, uuid4

import pytest

from conftest import FIXTURES, sign_in, upload_video
from tallyframe import db, jobs
from tallyframe.counting import compute_events, parse_regions, totals
from tallyframe.pipeline import checkpoint, run
from tallyframe.pipeline.media import probe
from tallyframe.storage import LocalStorage, get_storage

WEIGHTS = Path(os.environ.get("WEIGHTS_DIR", "./.data/weights"))
REGIONS = parse_regions(
    [
        {"id": "road", "kind": "line", "name": "Road", "points": [[1.0, 0.55], [0.0, 0.55]]},
        {"id": "lot", "kind": "zone", "name": "Lot", "points": [[0.0, 0.6], [0.4, 0.6], [0.4, 1.0], [0.0, 1.0]]},
    ]
)


def _job_row(job_id: str) -> db.Row:
    with db.transaction() as conn:
        row = db.one(conn, "select * from jobs where id = %s", (UUID(job_id),))
    assert row is not None
    return row


def _start(client) -> str:
    upload = upload_video(client)
    response = client.post(
        "/v1/jobs",
        json={"upload_id": upload["id"], "settings": {"model": "everyday", "classes": ["person", "car", "bicycle"]}},
    )
    return response.json()["job"]["id"]


def test_checkpoint_round_trip_and_rejections() -> None:
    job_id = uuid4()
    checkpoint.save(job_id, "fp-a", 16, {"tracks": [1, 2]}, 7)
    saved = checkpoint.load(job_id, "fp-a")
    assert saved is not None
    assert (saved.frame, saved.builder, saved.next_track_id) == (16, {"tracks": [1, 2]}, 7)
    assert checkpoint.load(job_id, "fp-b") is None

    storage = get_storage()
    assert isinstance(storage, LocalStorage)
    path = storage.path(checkpoint.prefix(job_id) + "state.bin")
    blob = bytearray(path.read_bytes())
    blob[-1] ^= 0xFF
    path.write_bytes(bytes(blob))
    assert checkpoint.load(job_id, "fp-a") is None

    checkpoint.clear(job_id)
    assert checkpoint.load(job_id, "fp-a") is None


@pytest.mark.skipif(not (WEIGHTS / "yolo11n.pt").exists(), reason="model weights not downloaded")
def test_failed_count_resumes_and_matches_uninterrupted_run(client, monkeypatch) -> None:
    from tallyframe.config import get_settings
    from tallyframe.pipeline.detect import Detector

    monkeypatch.setenv("WEIGHTS_EVERYDAY", "yolo11n.pt")
    monkeypatch.setattr(run, "CHECKPOINT_SECONDS", 0.0)
    get_settings.cache_clear()
    try:
        sign_in(client)
        reference_id = _start(client)
        run.process_job(reference_id)
        reference = _job_row(reference_id)
        assert reference["status"] == "succeeded", reference["message"]
        resumed_id = _start(client)

        original = Detector.detect
        calls = {"frames": 0, "fail_at": 32}

        def flaky(self, frames):
            if calls["fail_at"] and calls["frames"] >= calls["fail_at"]:
                raise RuntimeError("GPU worker lost")
            calls["frames"] += len(frames)
            return original(self, frames)

        monkeypatch.setattr(Detector, "detect", flaky)
        saves: list[int] = []
        loads: list[int] = []
        original_save = checkpoint.save
        original_load = checkpoint.load

        def spy_save(job_id, fp, frame, builder, next_track_id):
            saves.append(frame)
            original_save(job_id, fp, frame, builder, next_track_id)

        def spy_load(job_id, fp):
            saved = original_load(job_id, fp)
            loads.append(saved.frame if saved else -1)
            return saved

        monkeypatch.setattr(checkpoint, "save", spy_save)
        monkeypatch.setattr(checkpoint, "load", spy_load)
        with pytest.raises(RuntimeError):
            run.process_job(resumed_id)
        interrupted = _job_row(resumed_id)
        assert interrupted["status"] == "queued"
        assert interrupted["tracks_key"] is None
        assert saves and saves[-1] == 32
        assert get_storage().size(checkpoint.prefix(UUID(resumed_id)) + "state.bin")

        calls.update(frames=0, fail_at=0)
        run.process_job(resumed_id)
        resumed = _job_row(resumed_id)
        assert resumed["status"] == "succeeded", resumed["message"]
        assert resumed["attempts"] == 2
        assert loads == [-1, 32]
        assert calls["frames"] == 60 - 32

        expected = jobs.load_tracks(reference)
        actual = jobs.load_tracks(resumed)
        assert actual == expected
        assert expected["tracks"], "the fixture clip should contain tracked objects"
        assert totals(actual, REGIONS, compute_events(actual, REGIONS)) == totals(
            expected, REGIONS, compute_events(expected, REGIONS)
        )
        assert resumed["summary"] == reference["summary"]
        assert not get_storage().size(checkpoint.prefix(UUID(resumed_id)) + "state.bin")

        account = client.get("/v1/account").json()
        assert account["balance"]["plan_used_minutes"] == 0.2
    finally:
        get_settings.cache_clear()


def _long_clip(tmp_path: Path) -> Path:
    listing = tmp_path / "list.txt"
    listing.write_text("".join(f"file '{(FIXTURES / 'clip.mp4').resolve()}'\n" for _ in range(3)))
    out = tmp_path / "long.mp4"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(out)],
        check=True,
    )
    return out


def test_stream_recording_keeps_saved_segments_after_a_failure(tmp_path, monkeypatch) -> None:
    source = _long_clip(tmp_path)
    monkeypatch.setattr(run, "SEGMENT_SECONDS", 2.0)
    job_id = uuid4()
    row = {"id": job_id, "stream_minutes": 1, "stream_url": str(source)}
    beat = run.Heartbeat(job_id)

    storage = get_storage()
    assert isinstance(storage, LocalStorage)
    original_put = LocalStorage.put_file
    uploads = {"count": 0}

    def flaky_put(self, key, path, content_type):
        if "/stream/seg_" in key:
            uploads["count"] += 1
            if uploads["count"] > 2:
                raise RuntimeError("worker lost")
        return original_put(self, key, path, content_type)

    monkeypatch.setattr(LocalStorage, "put_file", flaky_put)
    first = tmp_path / "first"
    first.mkdir()
    with pytest.raises(RuntimeError):
        run._record_stream(row, first / "video.mp4", first, beat)

    manifest_key = run._stream_prefix(job_id) + "manifest.json"
    saved = json.loads(storage.get_bytes(manifest_key))["segments"]
    assert [s["name"] for s in saved] == ["seg_0000.mp4", "seg_0001.mp4"]
    kept = {s["key"]: storage.get_bytes(s["key"]) for s in saved}
    recorded = sum(s["duration"] for s in saved)
    assert 3.5 <= recorded <= 4.5

    monkeypatch.setattr(LocalStorage, "put_file", original_put)
    second = tmp_path / "second"
    second.mkdir()
    info = run._record_stream(row, second / "video.mp4", second, beat)

    segments = json.loads(storage.get_bytes(manifest_key))["segments"]
    assert [s["name"] for s in segments[:2]] == ["seg_0000.mp4", "seg_0001.mp4"]
    assert segments[2]["name"] == "seg_0002.mp4"
    assert all(storage.get_bytes(key) == data for key, data in kept.items())
    total = sum(s["duration"] for s in segments)
    assert abs(info.duration - total) < 0.5
    assert abs(info.duration - (recorded + probe(str(source)).duration)) < 1.0
