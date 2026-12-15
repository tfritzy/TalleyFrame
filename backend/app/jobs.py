import csv
import io
import json
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel, Field

from .auth import require_user
from .db import connection, iso, now, transaction
from .dispatch import dispatch
from .media import InvalidMedia, probe_video
from .plans import DETAIL_LEVELS, PLANS, Plan
from .regions import RegionError, analyze, validate_regions
from .registry import MAX_PROMPTS, ModelSpec, all_models, clean_prompts, get_model
from .security import new_id
from .storage import LocalStorage, get_storage
from .urlcheck import UnsafeUrl, check_stream_url
from .users import User, active_jobs, remaining_seconds

router = APIRouter(prefix="/api", tags=["jobs"])

PLAN_RANK = {plan_id: index for index, plan_id in enumerate(PLANS)}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".m4v", ".avi", ".mkv", ".webm", ".mpg", ".mpeg", ".wmv", ".flv", ".3gp", ".ts", ".mts"}
MAX_CLASSES = 100
MAX_BROAD_CLASSES = 50


def plan_allows(plan: Plan, spec: ModelSpec) -> bool:
    return PLAN_RANK.get(plan.id, 0) >= PLAN_RANK.get(spec.min_plan, 0)


def _plan_name(plan_id: str) -> str:
    return PLANS[plan_id].name if plan_id in PLANS else plan_id


def validate_options(
    user: User | None,
    model_id: str,
    classes: list[str],
    prompts: list[str],
    confidence: float,
    annotate: bool,
    detail: str = "standard",
) -> tuple[ModelSpec, dict]:
    spec = get_model(model_id)
    if spec is None:
        raise HTTPException(status_code=404, detail="Unknown model.")
    if user is not None and not plan_allows(user.plan, spec):
        raise HTTPException(status_code=403, detail=f"{spec.name} comes with the {_plan_name(spec.min_plan)} plan.")
    if detail not in DETAIL_LEVELS:
        raise HTTPException(status_code=422, detail="Detail must be standard or high.")
    if not 0.05 <= confidence <= 0.95:
        raise HTTPException(status_code=422, detail="Confidence must be between 0.05 and 0.95.")
    cleaned_classes: list[str] = []
    cleaned_prompts: list[str] = []
    if spec.kind == "prompt":
        cleaned_prompts = clean_prompts(prompts)
        if not cleaned_prompts:
            raise HTTPException(status_code=422, detail="Describe at least one thing to count.")
        if len(prompts) > MAX_PROMPTS:
            raise HTTPException(status_code=422, detail=f"You can describe up to {MAX_PROMPTS} things at once.")
    else:
        known = set(spec.classes)
        cleaned_classes = list(dict.fromkeys(name for name in classes if name))
        unknown = [name for name in cleaned_classes if name not in known]
        if unknown:
            raise HTTPException(status_code=422, detail=f"{spec.name} doesn't know: {', '.join(unknown[:5])}")
        limit = MAX_BROAD_CLASSES if len(spec.classes) > 500 else MAX_CLASSES
        if len(cleaned_classes) > limit:
            raise HTTPException(status_code=422, detail=f"Pick up to {limit} object types.")
        if not cleaned_classes and len(spec.classes) > 500:
            raise HTTPException(status_code=422, detail="Pick at least one object type to count.")
    return spec, {
        "classes": cleaned_classes,
        "prompts": cleaned_prompts,
        "confidence": round(confidence, 3),
        "annotate": annotate,
        "detail": detail,
        "multiplier": round(spec.multiplier_for(cleaned_classes) * DETAIL_LEVELS[detail]["multiplier"], 3),
        "narrowed": spec.is_narrowed(cleaned_classes),
    }


def _check_capacity(conn, user: User, billable_seconds: float) -> None:
    plan = user.plan
    if active_jobs(conn, user.id) >= plan.concurrent_jobs:
        raise HTTPException(
            status_code=429,
            detail=f"Your plan runs {plan.concurrent_jobs} job{'s' if plan.concurrent_jobs > 1 else ''} at a time. Please wait for one to finish.",
        )
    remaining = remaining_seconds(conn, user)
    if billable_seconds > remaining:
        raise HTTPException(
            status_code=402,
            detail=f"This uses {billable_seconds / 60:.1f} minutes and you have {max(0, remaining) / 60:.1f} left this month.",
        )


def _insert_job(conn, job_id: str, user: User, source_type: str, source_name: str, source_key: str | None,
                source_url: str | None, spec: ModelSpec, options: dict, estimated: float) -> None:
    conn.execute(
        "INSERT INTO jobs (id, user_id, status, stage, source_type, source_name, source_key, source_url, model_id, "
        "options_json, estimated_seconds, created_at) VALUES (?, ?, 'queued', 'queued', ?, ?, ?, ?, ?, ?, ?, ?)",
        (job_id, user.id, source_type, source_name, source_key, source_url, spec.id,
         json.dumps(options), estimated, iso(now())),
    )


@router.get("/models")
def list_models() -> dict:
    return {"models": [spec.public() for spec in all_models().values()]}


@router.get("/models/{model_id}/classes")
def model_classes(model_id: str, q: str = "", limit: int = Query(default=50, ge=1, le=5000)) -> dict:
    spec = get_model(model_id)
    if spec is None:
        raise HTTPException(status_code=404, detail="Unknown model.")
    query = q.strip().lower()
    if query:
        starts = [name for name in spec.classes if name.lower().startswith(query)]
        contains = [name for name in spec.classes if query in name.lower() and not name.lower().startswith(query)]
        matches = starts + contains
    else:
        matches = list(spec.classes)
    return {"total": len(spec.classes), "classes": matches[:limit]}


class UploadRequest(BaseModel):
    filename: str
    size_bytes: int = Field(gt=0)
    content_type: str = "video/mp4"


@router.post("/uploads")
def create_upload(body: UploadRequest, user: User = Depends(require_user)) -> dict:
    plan = user.plan
    filename = Path(body.filename).name[:200] or "video.mp4"
    extension = Path(filename).suffix.lower()
    if extension not in VIDEO_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Please upload a video file such as MP4, MOV, MKV or WebM.")
    if body.size_bytes > plan.max_upload_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"Your plan allows files up to {plan.max_upload_mb} MB.")
    content_type = body.content_type if body.content_type.startswith("video/") else "application/octet-stream"
    upload_id = new_id("upl")
    key = f"uploads/{user.id}/{upload_id}{extension}"
    with transaction() as conn:
        recent = conn.execute(
            "SELECT COUNT(*) AS n FROM uploads WHERE user_id = ? AND used_at IS NULL", (user.id,)
        ).fetchone()["n"]
        if recent >= 20:
            raise HTTPException(status_code=429, detail="You have too many unfinished uploads. Please try again later.")
        conn.execute(
            "INSERT INTO uploads (id, user_id, storage_key, filename, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (upload_id, user.id, key, filename, body.size_bytes, iso(now())),
        )
    signed = get_storage().presign_put(key, content_type)
    return {"upload_id": upload_id, "url": signed["url"], "headers": signed["headers"]}


class JobRequest(BaseModel):
    upload_id: str
    model_id: str = "everyday"
    classes: list[str] = Field(default_factory=list)
    prompts: list[str] = Field(default_factory=list)
    confidence: float = 0.35
    detail: str = "standard"
    annotate: bool = False


def _probe_upload(key: str):
    storage = get_storage()
    if isinstance(storage, LocalStorage):
        return probe_video(storage.path(key))
    return probe_video(storage.presign_get(key, expires=600))


@router.post("/jobs")
def create_job(body: JobRequest, user: User = Depends(require_user)) -> dict:
    spec, options = validate_options(
        user, body.model_id, body.classes, body.prompts, body.confidence, body.annotate, body.detail
    )
    plan = user.plan
    with connection() as conn:
        upload = conn.execute(
            "SELECT * FROM uploads WHERE id = ? AND user_id = ?", (body.upload_id, user.id)
        ).fetchone()
    if upload is None:
        raise HTTPException(status_code=404, detail="Upload not found.")
    if upload["used_at"]:
        raise HTTPException(status_code=409, detail="That upload was already used.")
    size = get_storage().size(upload["storage_key"])
    if size is None:
        raise HTTPException(status_code=409, detail="The upload hasn't finished yet.")
    if size > plan.max_upload_mb * 1024 * 1024:
        get_storage().delete(upload["storage_key"])
        raise HTTPException(status_code=413, detail=f"Your plan allows files up to {plan.max_upload_mb} MB.")
    try:
        probe = _probe_upload(upload["storage_key"])
    except InvalidMedia as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if probe.duration > plan.max_video_minutes * 60 + 1:
        limit = f"{plan.max_video_minutes} minute{'s' if plan.max_video_minutes != 1 else ''}"
        raise HTTPException(
            status_code=413,
            detail=f"Your plan handles videos up to {limit}. This one is {probe.duration / 60:.1f} minutes.",
        )
    job_id = new_id("job")
    options["video_seconds"] = round(probe.duration, 2)
    billable = probe.duration * options["multiplier"]
    with transaction() as conn:
        _check_capacity(conn, user, billable)
        claimed = conn.execute(
            "UPDATE uploads SET used_at = ? WHERE id = ? AND used_at IS NULL", (iso(now()), upload["id"])
        )
        if claimed.rowcount == 0:
            raise HTTPException(status_code=409, detail="That upload was already used.")
        _insert_job(conn, job_id, user, "upload", upload["filename"], upload["storage_key"], None, spec, options,
                    billable)
    dispatch(job_id)
    return job_detail(job_id, user)


class StreamJobRequest(BaseModel):
    url: str
    minutes: float = Field(gt=0)
    name: str | None = None
    model_id: str = "everyday"
    classes: list[str] = Field(default_factory=list)
    prompts: list[str] = Field(default_factory=list)
    confidence: float = 0.35
    detail: str = "standard"
    annotate: bool = False


@router.post("/jobs/stream")
def create_stream_job(body: StreamJobRequest, user: User = Depends(require_user)) -> dict:
    plan = user.plan
    if plan.max_stream_minutes <= 0:
        raise HTTPException(status_code=403, detail="Live streams come with the Starter plan.")
    if body.minutes > plan.max_stream_minutes:
        raise HTTPException(status_code=422, detail=f"Your plan records streams for up to {plan.max_stream_minutes} minutes.")
    spec, options = validate_options(
        user, body.model_id, body.classes, body.prompts, body.confidence, body.annotate, body.detail
    )
    try:
        url = check_stream_url(body.url)
    except UnsafeUrl as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    options["video_seconds"] = round(body.minutes * 60, 2)
    seconds = body.minutes * 60 * options["multiplier"]
    job_id = new_id("job")
    name = " ".join((body.name or "").split())[:120] or url.split("?")[0][:120]
    with transaction() as conn:
        _check_capacity(conn, user, seconds)
        _insert_job(conn, job_id, user, "stream", name, None, url, spec, options, seconds)
    dispatch(job_id)
    return job_detail(job_id, user)


def _job_row(job_id: str, user: User):
    with connection() as conn:
        row = conn.execute("SELECT * FROM jobs WHERE id = ? AND user_id = ?", (job_id, user.id)).fetchone()
        position = None
        if row is not None and row["status"] == "queued":
            position = conn.execute(
                "SELECT COUNT(*) AS n FROM jobs WHERE status = 'queued' AND created_at <= ?", (row["created_at"],)
            ).fetchone()["n"]
    if row is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    return row, position


def job_summary(row, position: int | None = None) -> dict:
    spec = get_model(row["model_id"])
    options = json.loads(row["options_json"])
    result = json.loads(row["result_json"]) if row["result_json"] else None
    return {
        "id": row["id"],
        "status": row["status"],
        "stage": row["stage"],
        "source_type": row["source_type"],
        "source_name": row["source_name"],
        "model_id": row["model_id"],
        "model_name": spec.name if spec else row["model_id"],
        "options": options,
        "progress": round(row["progress"], 4),
        "processed_seconds": round(row["processed_seconds"], 1),
        "estimated_seconds": round(row["estimated_seconds"], 1),
        "queue_position": position,
        "error": row["error"],
        "created_at": row["created_at"],
        "started_at": row["started_at"],
        "finished_at": row["finished_at"],
        "expires_at": row["expires_at"],
        "has_video": bool(row["video_key"]),
        "has_thumbnail": bool(row["thumbnail_key"]),
        "has_tracks": bool(row["tracks_key"]),
        "has_source": bool(row["source_key"]),
        "billing": row["billing"],
        "price_cents": row["price_cents"],
        "refunded": bool(row["refunded_at"]),
        "total_objects": result["total_objects"] if result else None,
        "top_classes": [
            {"name": item["name"], "total": item["total"]} for item in (result["classes"][:3] if result else [])
        ],
    }


def job_detail(job_id: str, user: User) -> dict:
    row, position = _job_row(job_id, user)
    data = job_summary(row, position)
    data["result"] = json.loads(row["result_json"]) if row["result_json"] else None
    data["regions"] = json.loads(row["regions_json"]) if row["regions_json"] else {"anchor": "bottom", "regions": []}
    return data


@router.get("/jobs")
def list_jobs(limit: int = Query(default=50, ge=1, le=200), user: User = Depends(require_user)) -> dict:
    with connection() as conn:
        rows = conn.execute(
            "SELECT * FROM jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?", (user.id, limit)
        ).fetchall()
    return {"jobs": [job_summary(row) for row in rows]}


@router.get("/jobs/{job_id}")
def get_job(job_id: str, user: User = Depends(require_user)) -> dict:
    return job_detail(job_id, user)


@router.post("/jobs/{job_id}/cancel")
def cancel_job(job_id: str, user: User = Depends(require_user)) -> dict:
    with transaction() as conn:
        row = conn.execute("SELECT status FROM jobs WHERE id = ? AND user_id = ?", (job_id, user.id)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Job not found.")
        if row["status"] in ("queued", "awaiting_payment"):
            conn.execute(
                "UPDATE jobs SET status = 'cancelled', stage = 'cancelled', finished_at = ?, estimated_seconds = 0, "
                "expires_at = ? WHERE id = ?",
                (iso(now()), iso(now()), job_id),
            )
        elif row["status"] == "running":
            conn.execute("UPDATE jobs SET cancel_requested = 1 WHERE id = ?", (job_id,))
        else:
            raise HTTPException(status_code=409, detail="This job has already finished.")
    return job_detail(job_id, user)


def remove_job_files(row) -> None:
    storage = get_storage()
    for column in ("source_key", "video_key", "thumbnail_key", "tracks_key"):
        value = row[column]
        if value:
            try:
                storage.delete(value)
            except Exception:
                pass


@router.delete("/jobs/{job_id}")
def delete_job(job_id: str, user: User = Depends(require_user)) -> dict:
    with transaction() as conn:
        row = conn.execute("SELECT * FROM jobs WHERE id = ? AND user_id = ?", (job_id, user.id)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Job not found.")
        if row["status"] in ("queued", "running"):
            raise HTTPException(status_code=409, detail="Cancel the job before deleting it.")
        conn.execute("DELETE FROM jobs WHERE id = ?", (job_id,))
    remove_job_files(row)
    return {"ok": True}


def _owned_key(job_id: str, user: User, column: str) -> str:
    row, _ = _job_row(job_id, user)
    if not row[column]:
        raise HTTPException(status_code=404, detail="File not available.")
    return row[column]


@router.get("/jobs/{job_id}/video")
def job_video(job_id: str, download: bool = False, user: User = Depends(require_user)) -> RedirectResponse:
    key = _owned_key(job_id, user, "video_key")
    url = get_storage().presign_get(key, download_name=f"{job_id}.mp4" if download else None)
    return RedirectResponse(url, status_code=302)


@router.get("/jobs/{job_id}/source")
def job_source(job_id: str, user: User = Depends(require_user)) -> RedirectResponse:
    return RedirectResponse(get_storage().presign_get(_owned_key(job_id, user, "source_key")), status_code=302)


@router.get("/jobs/{job_id}/thumbnail")
def job_thumbnail(job_id: str, user: User = Depends(require_user)) -> RedirectResponse:
    return RedirectResponse(get_storage().presign_get(_owned_key(job_id, user, "thumbnail_key")), status_code=302)


@router.get("/jobs/{job_id}/tracks")
def job_tracks(job_id: str, user: User = Depends(require_user)) -> dict:
    return {"url": get_storage().presign_get(_owned_key(job_id, user, "tracks_key"))}


def _load_tracks(key: str) -> dict:
    import gzip
    import tempfile

    storage = get_storage()
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "tracks.json.gz"
        storage.download(key, path)
        return json.loads(gzip.decompress(path.read_bytes()))


class RegionsBody(BaseModel):
    anchor: str = "bottom"
    regions: list[dict] = Field(default_factory=list)


@router.put("/jobs/{job_id}/regions")
def save_regions(job_id: str, body: RegionsBody, user: User = Depends(require_user)) -> dict:
    try:
        config = validate_regions(body.model_dump())
    except RegionError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    _job_row(job_id, user)
    with transaction() as conn:
        conn.execute("UPDATE jobs SET regions_json = ? WHERE id = ? AND user_id = ?", (json.dumps(config), job_id, user.id))
    return config


@router.post("/jobs/{job_id}/regions/analyze")
def analyze_regions(job_id: str, body: RegionsBody | None = None, user: User = Depends(require_user)) -> dict:
    row, _ = _job_row(job_id, user)
    if not row["tracks_key"]:
        raise HTTPException(status_code=409, detail="Track data isn't available for this job.")
    raw = body.model_dump() if body is not None and body.regions else (
        json.loads(row["regions_json"]) if row["regions_json"] else {"anchor": "bottom", "regions": []}
    )
    try:
        config = validate_regions(raw)
    except RegionError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"anchor": config["anchor"], "regions": analyze(_load_tracks(row["tracks_key"]), config)}


def _result(job_id: str, user: User) -> dict:
    row, _ = _job_row(job_id, user)
    if not row["result_json"]:
        raise HTTPException(status_code=404, detail="Results aren't ready yet.")
    return json.loads(row["result_json"])


def _csv_response(rows: list[list], filename: str) -> Response:
    buffer = io.StringIO()
    csv.writer(buffer).writerows(rows)
    return Response(
        buffer.getvalue(), media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/jobs/{job_id}/export/summary.csv")
def export_summary(job_id: str, user: User = Depends(require_user)) -> Response:
    result = _result(job_id, user)
    rows: list[list] = [["object", "unique_count", "peak_in_one_frame"]]
    rows += [[c["name"], c["total"], c["peak"]] for c in result["classes"]]
    return _csv_response(rows, f"{job_id}-summary.csv")


@router.get("/jobs/{job_id}/export/tracks.csv")
def export_tracks(job_id: str, user: User = Depends(require_user)) -> Response:
    result = _result(job_id, user)
    rows: list[list] = [["track_id", "object", "first_seen_s", "last_seen_s", "confidence"]]
    rows += [[t["id"], t["class"], t["first_seen"], t["last_seen"], t["confidence"]] for t in result["tracks"]]
    return _csv_response(rows, f"{job_id}-tracks.csv")


@router.get("/jobs/{job_id}/export/timeline.csv")
def export_timeline(job_id: str, user: User = Depends(require_user)) -> Response:
    result = _result(job_id, user)
    labels = [c["name"] for c in result["classes"]]
    header = ["start_s"]
    for label in labels:
        header += [f"{label}_visible", f"{label}_new"]
    rows: list[list] = [header]
    buckets = len(next(iter(result["series"].values()))["visible"]) if result["series"] else 0
    for index in range(buckets):
        row: list = [index * result["bucket_seconds"]]
        for label in labels:
            series = result["series"][label]
            row += [series["visible"][index], series["arrivals"][index]]
        rows.append(row)
    return _csv_response(rows, f"{job_id}-timeline.csv")


@router.get("/jobs/{job_id}/export/result.json")
def export_json(job_id: str, user: User = Depends(require_user)) -> Response:
    result = _result(job_id, user)
    return Response(
        json.dumps(result, indent=2), media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{job_id}.json"'},
    )

