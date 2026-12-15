import gzip
import json
from uuid import UUID

from conftest import FIXTURES, sign_in, upload_video
from tallyframe import db, jobs
from tallyframe.storage import get_storage


def _store_tracks(job_id: str) -> None:
    case = json.loads((FIXTURES / "counting_cases.json").read_text())[-1]
    data = dict(case["data"], frame_count=30, duration=3.0, width=1280, height=720, version=1)
    key = f"jobs/{job_id}/tracks.json.gz"
    get_storage().put_bytes(key, gzip.compress(json.dumps(data).encode()), "application/gzip")
    with db.transaction() as conn:
        db.execute(
            conn, "update jobs set tracks_key = %s, status = 'succeeded' where id = %s", (key, UUID(job_id))
        )


def test_upload_probe_and_job(client) -> None:
    sign_in(client)
    upload = upload_video(client)
    assert upload["status"] == "ready"
    assert 4.5 < upload["duration_seconds"] < 5.5
    quote = client.post(
        "/v1/quote", json={"upload_id": upload["id"], "settings": {"model": "everyday", "classes": ["car"]}}
    ).json()
    assert quote["billable_minutes"] == 0.1
    assert quote["account"]["enough"] is True
    job = client.post(
        "/v1/jobs", json={"upload_id": upload["id"], "settings": {"model": "everyday", "classes": ["car"]}}
    ).json()["job"]
    assert job["name"] == "Main gate"
    listed = client.get("/v1/jobs").json()["jobs"]
    assert [j["id"] for j in listed] == [job["id"]]


def test_not_a_video_is_rejected(client, tmp_path) -> None:
    sign_in(client)
    bad = tmp_path / "notes.mp4"
    bad.write_bytes(b"hello world" * 100)
    data = bad.read_bytes()
    created = client.post(
        "/v1/uploads", json={"filename": "notes.mp4", "size_bytes": len(data), "content_type": "video/mp4"}
    ).json()
    client.put(created["upload_url"].split("https://tallyframe.test/api", 1)[1], content=data)
    response = client.post(f"/v1/uploads/{created['id']}/complete")
    assert response.status_code == 400
    assert "video" in response.json()["error"]


def test_upload_rejects_non_video_types(client) -> None:
    response = client.post("/v1/uploads", json={"filename": "a.pdf", "size_bytes": 10, "content_type": "application/pdf"})
    assert response.status_code == 400


def test_regions_and_counts(client) -> None:
    sign_in(client)
    upload = upload_video(client)
    job = client.post("/v1/jobs", json={"upload_id": upload["id"], "settings": {"model": "everyday"}}).json()["job"]
    _store_tracks(job["id"])
    regions = [{"id": "l1", "kind": "line", "name": "Gate", "points": [[0.1, 0.5], [0.9, 0.5]]}]
    saved = client.put(f"/v1/jobs/{job['id']}/regions", json={"regions": regions})
    assert saved.status_code == 200
    counts = client.post(f"/v1/jobs/{job['id']}/counts").json()
    gate = counts["totals"]["regions"][0]
    assert (gate["in"], gate["out"]) == (1, 1)
    override = client.post(f"/v1/jobs/{job['id']}/counts", json={"regions": []}).json()
    assert override["totals"]["regions"] == []
    bad = client.put(f"/v1/jobs/{job['id']}/regions", json={"regions": [{"id": "x", "kind": "line", "points": []}]})
    assert bad.status_code == 400


def test_access_key_grants_read_only_view(client) -> None:
    sign_in(client)
    upload = upload_video(client)
    job = client.post("/v1/jobs", json={"upload_id": upload["id"], "settings": {"model": "everyday"}}).json()["job"]
    _store_tracks(job["id"])
    from fastapi.testclient import TestClient

    from tallyframe.app import create_app

    anon = TestClient(create_app(), base_url="https://tallyframe.test")
    assert anon.get(f"/v1/jobs/{job['id']}").status_code == 404
    assert anon.get(f"/v1/jobs/{job['id']}", params={"key": "wrong"}).status_code == 404
    shared = anon.get(f"/v1/jobs/{job['id']}", params={"key": jobs.access_token(job["id"])}).json()["job"]
    assert shared["owner"] is False
    assert "tracks" in shared["urls"]
    assert anon.delete(f"/v1/jobs/{job['id']}").status_code == 401


def test_delete_job(client) -> None:
    sign_in(client)
    upload = upload_video(client)
    job = client.post("/v1/jobs", json={"upload_id": upload["id"], "settings": {"model": "everyday"}}).json()["job"]
    assert client.delete(f"/v1/jobs/{job['id']}").status_code == 409
    _store_tracks(job["id"])
    assert client.delete(f"/v1/jobs/{job['id']}").status_code == 200
    assert client.get(f"/v1/jobs/{job['id']}").status_code == 404


def test_config_is_public(client) -> None:
    data = client.get("/v1/config").json()
    assert [p["id"] for p in data["plans"]] == ["free", "starter", "pro"]
    assert data["pay_per_video"]["minimum_cents"] == 200
    assert {m["id"] for m in data["models"]} == {"everyday", "broad", "describe"}
