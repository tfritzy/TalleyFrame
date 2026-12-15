import gzip
import json
import logging
import shutil
import tempfile
import threading
import time
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import TypeVar
from uuid import UUID

from .. import db, jobs, quota
from ..auth import get_user
from ..billing import refund_payment
from ..emails import send_job_failed
from ..models import JobSettings, parse_settings
from ..plans import MAX_JOB_ATTEMPTS
from ..pricing import billable_tenths
from ..storage import LocalStorage, get_storage
from . import checkpoint
from .media import MediaError, Probe, capture_segments, concat_segments, normalize, poster, probe

log = logging.getLogger("tallyframe.pipeline")

MAX_ATTEMPTS = MAX_JOB_ATTEMPTS
HEARTBEAT_SECONDS = 5
CHECKPOINT_SECONDS = 60.0
SEGMENT_SECONDS = 60.0
MIN_RECORD_SECONDS = 1.0
T = TypeVar("T")


class Heartbeat:
    def __init__(self, job_id: UUID) -> None:
        self.job_id = job_id
        self.last = 0.0

    def __call__(self, step: str, progress: float, force: bool = False) -> None:
        now = time.monotonic()
        if not force and now - self.last < HEARTBEAT_SECONDS:
            return
        self.last = now
        with db.transaction() as conn:
            db.execute(
                conn,
                "update jobs set step = %s, progress = %s, heartbeat_at = now() where id = %s and status = 'running'",
                (step, round(min(max(progress, 0.0), 1.0), 4), self.job_id),
            )


def _with_heartbeat(beat: Heartbeat, step: str, progress: Callable[[float], float], fn: Callable[[], T]) -> T:
    done = threading.Event()
    started = time.monotonic()

    def pulse() -> None:
        while not done.wait(HEARTBEAT_SECONDS):
            try:
                beat(step, progress(time.monotonic() - started), force=True)
            except Exception:
                log.exception("Heartbeat failed")

    thread = threading.Thread(target=pulse, daemon=True)
    thread.start()
    try:
        return fn()
    finally:
        done.set()
        thread.join(timeout=1)


def _claim(job_id: UUID) -> db.Row | None:
    with db.transaction() as conn:
        return db.one(
            conn,
            """
            update jobs set status = 'running', attempts = attempts + 1, heartbeat_at = now(),
                started_at = coalesce(started_at, now()), message = null
            where id = %s and status in ('queued', 'running')
            returning *
            """,
            (job_id,),
        )


def _update(job_id: UUID, **fields: object) -> None:
    columns = ", ".join(f"{k} = %s" for k in fields)
    values = [db.json_value(v) if isinstance(v, (dict, list)) else v for v in fields.values()]
    with db.transaction() as conn:
        db.execute(conn, f"update jobs set {columns} where id = %s", (*values, job_id))


def _local_source(key: str, workdir: Path) -> str:
    storage = get_storage()
    if isinstance(storage, LocalStorage):
        return str(storage.path(key))
    target = workdir / ("source" + Path(key).suffix)
    storage.get_file(key, target)
    return str(target)


def _prepare(row: db.Row, workdir: Path, beat: Heartbeat) -> tuple[Path, Probe]:
    storage = get_storage()
    job_id = row["id"]
    video = workdir / "video.mp4"
    if row["video_key"]:
        storage.get_file(row["video_key"], video)
        return video, probe(str(video))
    if row["source"] == "stream":
        info = _record_stream(row, video, workdir, beat)
    else:
        with db.transaction() as conn:
            upload = db.one(conn, "select * from uploads where id = %s", (row["upload_id"],))
        if upload is None:
            raise MediaError("The uploaded video is no longer available.")
        source = _local_source(upload["object_key"], workdir)
        source_info = probe(source)
        beat("preparing", 0.0, force=True)
        expected = max(30.0, source_info.duration * 0.5)
        info = _with_heartbeat(
            beat,
            "preparing",
            lambda elapsed: 0.08 * min(1.0, elapsed / expected),
            lambda: normalize(source, video, source_info),
        )
    poster_path = workdir / "poster.jpg"
    poster(video, poster_path, min(1.0, info.duration / 2))
    prefix = f"jobs/{job_id}"
    storage.put_file(f"{prefix}/video.mp4", video, "video/mp4")
    storage.put_file(f"{prefix}/poster.jpg", poster_path, "image/jpeg")
    _update(
        job_id,
        video_key=f"{prefix}/video.mp4",
        poster_key=f"{prefix}/poster.jpg",
        width=info.width,
        height=info.height,
        fps=info.fps,
        duration_seconds=info.duration,
    )
    if row["source"] == "stream":
        try:
            storage.delete_prefix(_stream_prefix(job_id))
        except Exception:
            log.exception("Could not delete stream segments")
    return video, info


def _stream_prefix(job_id: UUID) -> str:
    return f"jobs/{job_id}/stream/"


def _record_stream(row: db.Row, video: Path, workdir: Path, beat: Heartbeat) -> Probe:
    storage = get_storage()
    job_id: UUID = row["id"]
    seconds = float(int(row["stream_minutes"] or 1) * 60)
    manifest_key = _stream_prefix(job_id) + "manifest.json"
    segments: list[dict] = []
    if storage.size(manifest_key):
        try:
            segments = list(json.loads(storage.get_bytes(manifest_key))["segments"])
        except Exception:
            log.exception("Ignoring unreadable stream manifest for %s", job_id)
            segments = []
    segdir = workdir / "segments"
    recorded = sum(float(s["duration"]) for s in segments)
    remaining = seconds - recorded
    if segments:
        log.info("Job %s resuming stream recording with %.1f of %.0f seconds saved", job_id, recorded, seconds)

    def on_segment(path: Path, duration: float) -> None:
        key = _stream_prefix(job_id) + path.name
        storage.put_file(key, path, "video/mp4")
        segments.append({"key": key, "name": path.name, "duration": duration})
        storage.put_bytes(manifest_key, json.dumps({"segments": segments}).encode(), "application/json")

    if remaining >= MIN_RECORD_SECONDS:
        beat("recording", 0.5 * recorded / seconds, force=True)
        _with_heartbeat(
            beat,
            "recording",
            lambda elapsed: 0.5 * min(1.0, (recorded + elapsed) / seconds),
            lambda: capture_segments(row["stream_url"], segdir, remaining, len(segments), SEGMENT_SECONDS, on_segment),
        )
    if not segments:
        raise MediaError("We couldn't read the stream. Check that the URL plays and is public.")
    paths: list[Path] = []
    segdir.mkdir(parents=True, exist_ok=True)
    for segment in segments:
        path = segdir / segment["name"]
        if not path.exists():
            storage.get_file(segment["key"], path)
        paths.append(path)
    return concat_segments(paths, video, workdir)


def _track(row: db.Row, settings: JobSettings, video: Path, info: Probe, beat: Heartbeat) -> dict:
    import cv2
    from ultralytics.trackers.basetrack import BaseTrack

    from .detect import Detector
    from .track import TrackBuilder, summarize

    job_id: UUID = row["id"]
    base = 0.5 if row["source"] == "stream" else 0.1
    detector = Detector(settings)
    capture = cv2.VideoCapture(str(video))
    total = int(capture.get(cv2.CAP_PROP_FRAME_COUNT)) or max(1, int(info.duration * info.fps))
    batch_size = 8 if settings.detail == "standard" else 1
    fp = checkpoint.fingerprint(
        video_bytes=video.stat().st_size,
        frames=total,
        settings=row["settings"],
        width=info.width,
        height=info.height,
        batch_size=batch_size,
        labels=detector.labels,
    )
    builder = TrackBuilder(info.width, info.height, info.fps)
    index = 0
    saved = checkpoint.load(job_id, fp)
    if saved is not None:
        skipped = 0
        while skipped < saved.frame and capture.grab():
            skipped += 1
        if skipped == saved.frame:
            builder = saved.builder
            index = saved.frame
            BaseTrack._count = max(BaseTrack._count, saved.next_track_id)
            log.info("Job %s resuming at frame %s of %s", job_id, index, total)
        else:
            capture.release()
            capture = cv2.VideoCapture(str(video))
    frames: list = []
    last_save = time.monotonic()
    beat("counting", base + (0.97 - base) * min(1.0, index / total), force=True)

    def flush() -> None:
        nonlocal index
        for frame, dets in zip(frames, detector.detect(frames)):
            builder.update(index, dets, frame)
            index += 1
        frames.clear()
        beat("counting", base + (0.97 - base) * min(1.0, index / total))

    def maybe_save() -> None:
        nonlocal last_save
        if time.monotonic() - last_save < CHECKPOINT_SECONDS:
            return
        checkpoint.save(job_id, fp, index, builder, BaseTrack._count)
        last_save = time.monotonic()

    while True:
        ok, frame = capture.read()
        if not ok:
            break
        frames.append(frame)
        if len(frames) >= batch_size:
            flush()
            maybe_save()
    if frames:
        flush()
    capture.release()
    if index == 0:
        raise MediaError("We couldn't read any frames from this video.")
    data = builder.build(detector.labels, index, info.duration)
    key = f"jobs/{job_id}/tracks.json.gz"
    payload = gzip.compress(json.dumps(data, separators=(",", ":")).encode(), compresslevel=6)
    get_storage().put_bytes(key, payload, "application/gzip")
    _update(job_id, tracks_key=key, summary=summarize(data))
    checkpoint.clear(job_id)
    return data


def _finish(row: db.Row) -> None:
    job_id = row["id"]
    user = get_user(row["user_id"]) if row["user_id"] else None
    days = jobs.retention_days(row, user.plan if user else None)
    with db.transaction() as conn:
        fresh = db.one(conn, "select * from jobs where id = %s for update", (job_id,))
        assert fresh is not None
        actual = None
        if row["source"] == "stream" and fresh["duration_seconds"]:
            actual = billable_tenths(float(fresh["duration_seconds"]), float(fresh["multiplier"]))
            db.execute(conn, "update jobs set billable_tenths = %s where id = %s", (actual, job_id))
        quota.commit(conn, job_id, actual)
        db.execute(
            conn,
            """
            update jobs set status = 'succeeded', step = 'done', progress = 1, finished_at = now(),
                expires_at = %s, message = null
            where id = %s
            """,
            (datetime.now(timezone.utc) + timedelta(days=days), job_id),
        )
        upload = db.one(conn, "select * from uploads where id = %s", (row["upload_id"],)) if row["upload_id"] else None
    if upload is not None:
        try:
            get_storage().delete_prefix(f"uploads/{upload['id']}/")
        except Exception:
            log.exception("Could not delete source upload")
    try:
        jobs.notify_ready(fresh)
    except Exception:
        log.exception("Could not send results email")


def fail_job(job_id: UUID, message: str) -> None:
    with db.transaction() as conn:
        row = db.one(
            conn,
            """
            update jobs set status = 'failed', message = %s, finished_at = now()
            where id = %s and status in ('queued', 'running') returning *
            """,
            (message, job_id),
        )
        if row is None:
            return
        quota.release(conn, job_id)
    checkpoint.clear(job_id)
    refunded = False
    if row["billing"] == "payment" and row["stripe_payment_intent"] and row["refunded_at"] is None:
        refunded = refund_payment(row["stripe_payment_intent"])
        if refunded:
            _update(job_id, refunded_at=datetime.now(timezone.utc))
    email = row["email"]
    if not email and row["user_id"]:
        user = get_user(row["user_id"])
        email = user.email if user else None
    if email:
        try:
            send_job_failed(email, row["name"], refunded)
        except Exception:
            log.exception("Could not send failure email")


def process_job(job_id: UUID | str) -> None:
    job_id = UUID(str(job_id))
    row = _claim(job_id)
    if row is None:
        return
    beat = Heartbeat(job_id)
    workdir = Path(tempfile.mkdtemp(prefix="tallyframe-"))
    try:
        settings = parse_settings(row["settings"])
        video, info = _prepare(row, workdir, beat)
        if not row["tracks_key"]:
            _track(row, settings, video, info, beat)
        _finish(row)
    except MediaError as exc:
        fail_job(job_id, str(exc))
    except Exception:
        log.exception("Job %s failed on attempt %s", job_id, row["attempts"])
        if row["attempts"] >= MAX_ATTEMPTS:
            fail_job(job_id, "Something went wrong while processing this video.")
        else:
            _update(job_id, status="queued", message="Retrying after an error.")
            raise
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
