import logging
import threading
from concurrent.futures import ThreadPoolExecutor
from uuid import UUID

from .config import get_settings

log = logging.getLogger("tallyframe.worker")

_executor: ThreadPoolExecutor | None = None
_lock = threading.Lock()


def _local_executor() -> ThreadPoolExecutor:
    global _executor
    with _lock:
        if _executor is None:
            _executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="job")
        return _executor


def _run_local(job_id: UUID) -> None:
    from .pipeline.run import MAX_ATTEMPTS, process_job

    for _ in range(MAX_ATTEMPTS):
        try:
            process_job(job_id)
            return
        except Exception:
            log.exception("Job %s attempt failed", job_id)


def enqueue(job_id: UUID) -> None:
    settings = get_settings()
    backend = settings.worker_backend
    if backend == "local":
        _local_executor().submit(_run_local, job_id)
    elif backend == "modal":
        import modal

        modal.Function.from_name(settings.modal_app, "process_job").spawn(str(job_id))
    elif backend == "none":
        return
    else:
        raise RuntimeError(f"Unknown worker backend {backend}")
