import logging
import threading
from concurrent.futures import ThreadPoolExecutor

from .config import get_settings
from .db import iso, now, transaction

log = logging.getLogger("tallyframe.dispatch")

_executor: ThreadPoolExecutor | None = None
_executor_lock = threading.Lock()
_local_cache = None


def _run_locally(job_id: str) -> None:
    global _local_cache
    from .counting import ModelCache
    from .pipeline import run_job

    if _local_cache is None:
        _local_cache = ModelCache(get_settings().device)
    run_job(job_id, _local_cache)


def dispatch(job_id: str) -> None:
    settings = get_settings()
    with transaction() as conn:
        conn.execute("UPDATE jobs SET dispatched_at = ? WHERE id = ?", (iso(now()), job_id))
    if settings.dispatch_mode == "modal":
        import modal

        counter = modal.Cls.from_name(settings.modal_app_name, "Counter")
        counter().run.spawn(job_id)
    elif settings.dispatch_mode == "thread":
        global _executor
        with _executor_lock:
            if _executor is None:
                _executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="counter")
        _executor.submit(_run_locally, job_id)
    else:
        log.info("Job %s queued for manual processing", job_id)
