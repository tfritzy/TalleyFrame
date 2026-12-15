import os
from pathlib import Path
from uuid import UUID

import pytest

from conftest import sign_in, upload_video
from tallyframe import db, jobs
from tallyframe.pipeline.detect import Dets, merge_detections, tiles_for
from tallyframe.pipeline.media import target_fps, target_size
from tallyframe.pipeline.run import process_job

WEIGHTS = Path(os.environ.get("WEIGHTS_DIR", "./.data/weights"))


def test_target_size_caps_at_1080p() -> None:
    assert target_size(3840, 2160) == (1920, 1080)
    assert target_size(1080, 1920) == (1080, 1920)
    assert target_size(2160, 3840) == (1080, 1920)
    assert target_size(640, 360) == (640, 360)
    assert target_size(721, 405) == (720, 404)


def test_target_fps_caps_at_30() -> None:
    assert target_fps(59.94) == 30
    assert target_fps(25) == 25


def test_tiles_cover_frame() -> None:
    tiles = tiles_for(1920, 1080)
    assert all(x2 - x1 <= 640 and y2 - y1 <= 640 for x1, y1, x2, y2 in tiles)
    assert max(t[2] for t in tiles) == 1920
    assert max(t[3] for t in tiles) == 1080
    assert tiles_for(500, 400) == [(0, 0, 500, 400)]


def test_merge_removes_tile_duplicates() -> None:
    import numpy as np

    dets = Dets(
        np.array([[100, 100, 200, 200], [102, 101, 201, 199], [110, 110, 150, 190], [400, 400, 420, 420]], np.float32),
        np.array([0.9, 0.8, 0.7, 0.6], np.float32),
        np.array([2, 2, 2, 2], np.float32),
    )
    merged = merge_detections(dets)
    assert len(merged) == 2


@pytest.mark.skipif(not (WEIGHTS / "yolo11n.pt").exists(), reason="model weights not downloaded")
def test_process_job_end_to_end(client, monkeypatch) -> None:
    monkeypatch.setenv("WEIGHTS_EVERYDAY", "yolo11n.pt")
    from tallyframe.config import get_settings

    get_settings.cache_clear()
    try:
        sign_in(client)
        upload = upload_video(client)
        job = client.post(
            "/v1/jobs",
            json={"upload_id": upload["id"], "settings": {"model": "everyday", "classes": ["person", "car", "bicycle"]}},
        ).json()["job"]
        process_job(job["id"])
        with db.transaction() as conn:
            row = db.one(conn, "select * from jobs where id = %s", (UUID(job["id"]),))
        assert row is not None
        assert row["status"] == "succeeded", row["message"]
        data = jobs.load_tracks(row)
        assert data["fps"] > 0 and data["frame_count"] > 0
        assert set(data["labels"]) <= {"person", "car", "bicycle"}
        account = client.get("/v1/account").json()
        assert account["balance"]["plan_used_minutes"] == 0.1
    finally:
        get_settings.cache_clear()
