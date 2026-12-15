import gzip
import json
import subprocess
from datetime import timedelta
from pathlib import Path

import pytest

from app.counting import ModelCache
from app.db import iso, now, transaction
from app.maintenance import cleanup_expired, reclaim_stale
from app.pipeline import run_job
from app.urlcheck import UnsafeUrl, check_stream_url
from tests.conftest import CSRF, FIXTURES, sign_in

STREET = FIXTURES / "street.mp4"
LINE_ACROSS = {"type": "line", "name": "Middle", "points": [[0, 0.5], [1, 0.5]]}
LEFT_ZONE = {"type": "zone", "name": "Left half", "points": [[0, 0], [0.5, 0], [0.5, 1], [0, 1]]}


@pytest.fixture(scope="module")
def cache() -> ModelCache:
    return ModelCache("cpu")


def put_file(client, path: Path):
    response = client.post(
        "/api/uploads", json={"filename": path.name, "size_bytes": path.stat().st_size, "content_type": "video/mp4"},
        headers=CSRF,
    )
    if response.status_code != 200:
        return response, None
    signed = response.json()
    url = signed["url"].removeprefix("http://testserver")
    stored = client.put(url, content=path.read_bytes(), headers=signed["headers"])
    assert stored.status_code == 200, stored.text
    return response, signed["upload_id"]


def submit(client, path: Path = STREET, **options):
    response, upload_id = put_file(client, path)
    if upload_id is None:
        return response
    return client.post("/api/jobs", json={"upload_id": upload_id, **options}, headers=CSRF)


def test_requires_sign_in(client):
    assert client.get("/api/jobs").status_code == 401


def test_models_listed(client):
    models = {m["id"]: m for m in client.get("/api/models").json()["models"]}
    assert models["everyday"]["class_count"] == 80
    assert models["broad"]["class_count"] > 4000
    assert models["describe"]["kind"] == "prompt"
    assert "zebra" in client.get("/api/models/broad/classes", params={"q": "zebra"}).json()["classes"]


def test_full_pipeline_and_regions(client, sent_links, cache):
    sign_in(client, sent_links)
    response = submit(client, classes=["person", "bus"], annotate=True)
    assert response.status_code == 200, response.text
    job = response.json()
    assert job["status"] == "queued"

    assert run_job(job["id"], cache) == "succeeded"
    job = client.get(f"/api/jobs/{job['id']}").json()
    assert job["status"] == "succeeded", job["error"]
    assert job["stage"] == "done"
    counts = {item["name"]: item["total"] for item in job["result"]["classes"]}
    assert counts.get("bus") == 1
    assert counts.get("person", 0) >= 3
    assert set(counts) <= {"person", "bus"}
    assert job["has_video"] and job["has_thumbnail"] and job["has_tracks"] and job["has_source"]

    video = client.get(f"/api/jobs/{job['id']}/video", follow_redirects=False)
    assert video.status_code == 302
    clip = client.get(video.headers["location"].removeprefix("http://testserver"), headers={"Range": "bytes=0-99"})
    assert clip.status_code == 206
    thumb = client.get(f"/api/jobs/{job['id']}/thumbnail")
    assert thumb.headers["content-type"] == "image/jpeg"

    tracks_url = client.get(f"/api/jobs/{job['id']}/tracks").json()["url"].removeprefix("http://testserver")
    raw = client.get(tracks_url)
    assert raw.headers.get("content-encoding") == "gzip"
    tracks = raw.json()
    assert tracks["scale"] == 10000
    assert len(tracks["tracks"]) == job["result"]["total_objects"]
    first = tracks["tracks"][0]
    assert len(first["b"]) == 4 * len(first["f"])

    regions = {"anchor": "center", "regions": [LINE_ACROSS, LEFT_ZONE]}
    saved = client.put(f"/api/jobs/{job['id']}/regions", json=regions, headers=CSRF)
    assert saved.status_code == 200, saved.text
    assert client.get(f"/api/jobs/{job['id']}").json()["regions"]["regions"][0]["name"] == "Middle"
    analysis = client.post(f"/api/jobs/{job['id']}/regions/analyze", json=regions, headers=CSRF).json()
    line, zone = analysis["regions"]
    line_counts = {c["name"]: c for c in line["counts"]}
    assert line_counts["bus"]["in"] + line_counts["bus"]["out"] >= 1
    assert sum(c["entered"] for c in zone["counts"]) >= 1

    bad = client.put(f"/api/jobs/{job['id']}/regions", json={"regions": [{"type": "line", "points": [[0, 0]]}]}, headers=CSRF)
    assert bad.status_code == 422

    summary = client.get(f"/api/jobs/{job['id']}/export/summary.csv").text
    assert summary.splitlines()[0] == "object,unique_count,peak_in_one_frame"
    assert "bus,1" in summary
    assert client.get(f"/api/jobs/{job['id']}/export/timeline.csv").status_code == 200
    assert client.get(f"/api/jobs/{job['id']}/export/tracks.csv").status_code == 200

    me = client.get("/api/auth/me").json()["user"]
    assert me["usage"]["used_seconds"] == pytest.approx(6, abs=0.5)
    assert me["usage"]["reserved_seconds"] == 0

    assert client.delete(f"/api/jobs/{job['id']}", headers=CSRF).status_code == 200
    assert client.get(f"/api/jobs/{job['id']}").status_code == 404


def test_upload_reuse_and_missing(client, sent_links):
    sign_in(client, sent_links)
    _, upload_id = put_file(client, STREET)
    assert client.post("/api/jobs", json={"upload_id": upload_id}, headers=CSRF).status_code == 200
    assert client.post("/api/jobs", json={"upload_id": upload_id}, headers=CSRF).status_code == 409
    signed = client.post("/api/uploads", json={"filename": "a.mp4", "size_bytes": 10}, headers=CSRF).json()
    assert client.post("/api/jobs", json={"upload_id": signed["upload_id"]}, headers=CSRF).status_code in (409, 429)


def test_storage_links_are_signed(client, sent_links):
    sign_in(client, sent_links)
    signed = client.post("/api/uploads", json={"filename": "a.mp4", "size_bytes": 10}, headers=CSRF).json()
    url = signed["url"].removeprefix("http://testserver")
    tampered = url.replace("uploads/", "uploads/x")
    assert client.put(tampered, content=b"x").status_code == 403


def test_jobs_are_private(client, sent_links):
    sign_in(client, sent_links, "owner@example.com")
    job = submit(client).json()
    client.cookies.clear()
    sign_in(client, sent_links, "other@example.com")
    assert client.get(f"/api/jobs/{job['id']}").status_code == 404
    assert client.get(f"/api/jobs/{job['id']}/source", follow_redirects=False).status_code == 404


def test_rejects_non_video(client, sent_links, tmp_path):
    sign_in(client, sent_links)
    text = tmp_path / "notes.txt"
    text.write_text("hello")
    assert submit(client, text).status_code == 415
    fake = tmp_path / "fake.mp4"
    fake.write_text("not really a video")
    assert submit(client, fake).status_code == 422


def test_free_plan_limits(client, sent_links, tmp_path):
    sign_in(client, sent_links)
    long_video = tmp_path / "long.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=gray:s=64x64:r=1:d=90",
         "-c:v", "libx264", str(long_video)],
        check=True,
    )
    response = submit(client, long_video)
    assert response.status_code == 413
    assert "1 minute" in response.json()["detail"]
    assert submit(client, model_id="broad", classes=["zebra"]).status_code == 403
    assert submit(client, model_id="describe", prompts=["red car"]).status_code == 403
    too_big = client.post("/api/uploads", json={"filename": "a.mp4", "size_bytes": 500 * 1024 * 1024}, headers=CSRF)
    assert too_big.status_code == 413


def test_monthly_quota_and_concurrency(client, sent_links):
    user = sign_in(client, sent_links)
    with transaction() as conn:
        conn.execute("INSERT INTO usage (user_id, period, seconds) VALUES (?, ?, 897)", (user["id"], now().strftime("%Y-%m")))
    assert submit(client).status_code == 402
    with transaction() as conn:
        conn.execute("DELETE FROM usage")
    assert submit(client).status_code == 200
    assert submit(client).status_code == 429


def test_multiplier_and_extra_minutes(client, sent_links, cache):
    user = sign_in(client, sent_links, plan="starter")
    with transaction() as conn:
        conn.execute("INSERT INTO usage (user_id, period, seconds) VALUES (?, ?, ?)", (user["id"], now().strftime("%Y-%m"), 400 * 60 - 5))
    assert submit(client, detail="high").status_code == 402
    with transaction() as conn:
        conn.execute("UPDATE users SET bonus_seconds = 100 WHERE id = ?", (user["id"],))
    job = submit(client, detail="high").json()
    assert job["options"]["multiplier"] == 3
    assert job["estimated_seconds"] == pytest.approx(18, abs=1)
    run_job(job["id"], cache)
    me = client.get("/api/auth/me").json()["user"]
    assert me["usage"]["extra_seconds"] == pytest.approx(100 - (18 - 5), abs=1)


def test_validation_errors(client, sent_links):
    sign_in(client, sent_links, plan="starter")
    assert submit(client, classes=["unicorn"]).status_code == 422
    assert submit(client, model_id="broad").status_code == 422
    assert submit(client, model_id="describe", prompts=[]).status_code == 422
    assert submit(client, confidence=2).status_code == 422
    assert submit(client, detail="ultra").status_code == 422
    assert submit(client, model_id="nope").status_code == 404


def test_cancel_queued_job(client, sent_links):
    sign_in(client, sent_links)
    job = submit(client).json()
    cancelled = client.post(f"/api/jobs/{job['id']}/cancel", headers=CSRF).json()
    assert cancelled["status"] == "cancelled"
    assert client.post(f"/api/jobs/{job['id']}/cancel", headers=CSRF).status_code == 409


def test_describe_model_counts_prompts(client, sent_links, cache):
    sign_in(client, sent_links, plan="starter")
    job = submit(client, model_id="describe", prompts=["bus", "person"]).json()
    assert run_job(job["id"], cache) == "succeeded"
    job = client.get(f"/api/jobs/{job['id']}").json()
    counts = {item["name"]: item["total"] for item in job["result"]["classes"]}
    assert counts.get("bus") == 1
    assert not job["has_video"]
    me = client.get("/api/auth/me").json()["user"]
    assert me["usage"]["used_seconds"] == pytest.approx(6 * job["options"]["multiplier"], abs=1)


def test_streams_need_paid_plan_and_public_host(client, sent_links):
    sign_in(client, sent_links)
    body = {"url": "rtsp://example.com/live", "minutes": 1}
    assert client.post("/api/jobs/stream", json=body, headers=CSRF).status_code == 403
    client.cookies.clear()
    sign_in(client, sent_links, "paid@example.com", plan="starter")
    private = client.post("/api/jobs/stream", json={"url": "rtsp://127.0.0.1/live", "minutes": 1}, headers=CSRF)
    assert private.status_code == 422
    too_long = client.post("/api/jobs/stream", json={"url": "rtsp://example.com/live", "minutes": 90}, headers=CSRF)
    assert too_long.status_code == 422


def test_url_checker():
    for bad in ("file:///etc/passwd", "http://localhost/x", "rtsp://10.0.0.5/cam", "http://169.254.169.254/latest", "ftp://x.com/a"):
        with pytest.raises(UnsafeUrl):
            check_stream_url(bad)


def test_stale_running_job_is_requeued(client, sent_links):
    sign_in(client, sent_links)
    job = submit(client).json()
    old = iso(now() - timedelta(hours=1))
    with transaction() as conn:
        conn.execute("UPDATE jobs SET status = 'running', attempts = 1, heartbeat_at = ? WHERE id = ?", (old, job["id"]))
    assert job["id"] in reclaim_stale()
    assert client.get(f"/api/jobs/{job['id']}").json()["status"] == "queued"
    with transaction() as conn:
        conn.execute("UPDATE jobs SET status = 'running', attempts = 2, heartbeat_at = ? WHERE id = ?", (old, job["id"]))
    reclaim_stale()
    assert client.get(f"/api/jobs/{job['id']}").json()["status"] == "failed"


def test_lost_dispatch_is_retried(client, sent_links):
    sign_in(client, sent_links)
    job = submit(client).json()
    with transaction() as conn:
        conn.execute("UPDATE jobs SET dispatched_at = ? WHERE id = ?", (iso(now() - timedelta(hours=1)), job["id"]))
    assert job["id"] in reclaim_stale()


def test_expired_media_removed(client, sent_links, cache):
    sign_in(client, sent_links)
    job = submit(client).json()
    run_job(job["id"], cache)
    with transaction() as conn:
        conn.execute("UPDATE jobs SET expires_at = ? WHERE id = ?", (iso(now() - timedelta(days=1)), job["id"]))
    assert cleanup_expired() == 1
    detail = client.get(f"/api/jobs/{job['id']}").json()
    assert detail["status"] == "succeeded"
    assert not detail["has_source"] and not detail["has_tracks"]
    assert detail["result"] is not None


def test_region_analysis_matches_known_tracks():
    from app.regions import analyze, validate_regions

    tracks = {
        "scale": 10000, "classes": ["car"], "frame_times": [0, 0.1, 0.2, 0.3],
        "tracks": [
            {"id": 1, "c": 0, "f": [0, 1, 2, 3], "b": [4000, 1000, 5000, 2000, 4000, 3000, 5000, 4000,
                                                     4000, 6000, 5000, 7000, 4000, 8000, 5000, 9000]},
        ],
    }
    config = validate_regions({"anchor": "bottom", "regions": [
        {"type": "line", "points": [[0, 0.5], [1, 0.5]]},
        {"type": "zone", "points": [[0, 0.6], [1, 0.6], [1, 1], [0, 1]]},
    ]})
    line, zone = analyze(tracks, config)
    assert line["counts"] == [{"name": "car", "in": 0, "out": 1}] or line["counts"] == [{"name": "car", "in": 1, "out": 0}]
    assert zone["counts"][0]["entered"] == 1
    assert zone["counts"][0]["peak"] == 1


def test_broad_catalog_narrowed_runs_at_normal_rate(client, sent_links, cache):
    sign_in(client, sent_links, plan="starter")
    job = submit(client, model_id="broad", classes=["person", "bus"]).json()
    assert job["options"]["narrowed"] is True
    assert job["options"]["multiplier"] == 1
    assert run_job(job["id"], cache) == "succeeded"
    job = client.get(f"/api/jobs/{job['id']}").json()
    counts = {item["name"]: item["total"] for item in job["result"]["classes"]}
    assert counts.get("bus") == 1
    many = [name for name in client.get("/api/models/broad/classes?limit=30").json()["classes"]][:21]
    wide = submit(client, model_id="broad", classes=many).json()
    assert wide["options"]["narrowed"] is False
    assert wide["options"]["multiplier"] == 2
