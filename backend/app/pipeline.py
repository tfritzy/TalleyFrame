import json
import logging
import shutil
import traceback
from datetime import timedelta
from pathlib import Path

from .config import get_settings
from .counting import CountingCancelled, CountingError, CountRequest, ModelCache, count_objects
from .db import iso, now, transaction
from .plans import DETAIL_LEVELS, SINGLE_VIDEO, get_plan
from .registry import get_model
from .storage import get_storage
from .users import add_usage

log = logging.getLogger("tallyframe.pipeline")

STAGES = ("queued", "downloading", "counting", "saving", "done")


def output_keys(job_id: str) -> dict[str, str]:
    return {
        "video": f"outputs/{job_id}/annotated.mp4",
        "thumbnail": f"outputs/{job_id}/thumbnail.jpg",
        "tracks": f"outputs/{job_id}/tracks.json.gz",
    }


def _set_stage(job_id: str, stage: str) -> None:
    with transaction() as conn:
        conn.execute("UPDATE jobs SET stage = ?, heartbeat_at = ? WHERE id = ?", (stage, iso(now()), job_id))


def _claim(job_id: str):
    with transaction() as conn:
        moment = iso(now())
        result = conn.execute(
            "UPDATE jobs SET status = 'running', stage = 'downloading', attempts = attempts + 1, started_at = ?, "
            "heartbeat_at = ?, progress = 0, error = NULL WHERE id = ? AND status = 'queued'",
            (moment, moment, job_id),
        )
        if result.rowcount == 0:
            return None
        return conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()


def _progress_callback(job_id: str):
    def callback(progress: float, seconds: float) -> bool:
        with transaction() as conn:
            conn.execute(
                "UPDATE jobs SET progress = ?, processed_seconds = ?, heartbeat_at = ? WHERE id = ?",
                (progress, seconds, iso(now()), job_id),
            )
            row = conn.execute("SELECT cancel_requested FROM jobs WHERE id = ?", (job_id,)).fetchone()
        return not (row and row["cancel_requested"])
    return callback


def run_job(job_id: str, cache: ModelCache) -> str:
    job = _claim(job_id)
    if job is None:
        log.info("Job %s is not queued, skipping", job_id)
        return "skipped"
    settings = get_settings()
    storage = get_storage()
    work = settings.work_dir / job_id
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)
    keys = output_keys(job_id)
    options = json.loads(job["options_json"])
    is_stream = job["source_type"] == "stream"
    video_path = work / "annotated.mp4"
    thumbnail_path = work / "thumbnail.jpg"
    try:
        spec = get_model(job["model_id"])
        if spec is None:
            raise CountingError("That model is no longer available.")
        if is_stream:
            source = job["source_url"]
        else:
            source_path = work / ("source" + Path(job["source_key"]).suffix)
            try:
                storage.download(job["source_key"], source_path)
            except Exception as error:
                raise CountingError("We couldn't find the uploaded video.") from error
            source = str(source_path)
        _set_stage(job_id, "counting")
        classes = tuple(options.get("classes") or ())
        runtime_spec, prompts = spec.runtime(classes, tuple(options.get("prompts") or ()))
        output = count_objects(
            CountRequest(
                source=source,
                is_stream=is_stream,
                spec=runtime_spec,
                classes=classes,
                prompts=prompts,
                confidence=float(options.get("confidence", 0.35)),
                annotate_path=video_path if options.get("annotate", True) else None,
                thumbnail_path=thumbnail_path,
                max_seconds=float(options.get("video_seconds", 0)) if is_stream else None,
                image_size=DETAIL_LEVELS.get(options.get("detail", "standard"), DETAIL_LEVELS["standard"])["image_size"],
            ),
            cache,
            settings.target_fps,
            _progress_callback(job_id),
        )
        _set_stage(job_id, "saving")
        storage.put_json_gz(keys["tracks"], output.tracks, work / "tracks.json.gz")
        stored_video = None
        if output.result["annotated_video"] and video_path.exists():
            storage.upload(video_path, keys["video"], "video/mp4")
            stored_video = keys["video"]
        stored_thumbnail = None
        if thumbnail_path.exists():
            storage.upload(thumbnail_path, keys["thumbnail"], "image/jpeg")
            stored_thumbnail = keys["thumbnail"]
        _finish(job, "succeeded", output.result, None, charge=True,
                stored={"video_key": stored_video, "thumbnail_key": stored_thumbnail, "tracks_key": keys["tracks"]})
        return "succeeded"
    except CountingCancelled:
        _finish(job, "cancelled", None, "Cancelled.", charge=True)
        return "cancelled"
    except CountingError as error:
        _finish(job, "failed", None, str(error), charge=False)
        return "failed"
    except Exception:
        log.error("Job %s crashed:\n%s", job_id, traceback.format_exc())
        _finish(job, "failed", None, "Something went wrong while counting. You weren't charged for it.", charge=False)
        return "failed"
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _finish(job, status: str, result: dict | None, error: str | None, charge: bool, stored: dict | None = None) -> None:
    job_id = job["id"]
    stored = stored or {}
    with transaction() as conn:
        current = conn.execute("SELECT processed_seconds, user_id, progress FROM jobs WHERE id = ?", (job_id,)).fetchone()
        if current is None:
            return
        user = conn.execute("SELECT plan FROM users WHERE id = ?", (current["user_id"],)).fetchone()
        plan = get_plan(user["plan"] if user else None)
        processed = result["duration_seconds"] if result else current["processed_seconds"]
        multiplier = float(json.loads(job["options_json"]).get("multiplier", 1.0))
        single = job["billing"] == "single"
        retention_days = max(plan.retention_days, SINGLE_VIDEO["retention_days"]) if single else plan.retention_days
        if charge and not single:
            add_usage(conn, current["user_id"], processed * multiplier)
        conn.execute(
            "UPDATE jobs SET status = ?, stage = ?, result_json = ?, error = ?, progress = ?, processed_seconds = ?, "
            "finished_at = ?, expires_at = ?, video_key = ?, thumbnail_key = ?, tracks_key = ?, "
            "estimated_seconds = 0, heartbeat_at = ? WHERE id = ?",
            (
                status,
                "done" if status == "succeeded" else status,
                json.dumps(result) if result else None,
                error,
                1.0 if status == "succeeded" else current["progress"],
                processed,
                iso(now()),
                iso(now() + timedelta(days=retention_days)),
                stored.get("video_key"),
                stored.get("thumbnail_key"),
                stored.get("tracks_key"),
                iso(now()),
                job_id,
            ),
        )
    log.info("Job %s %s", job_id, status)
    if job["billing"] == "single":
        from .single import after_single_job

        after_single_job(job_id, status)
