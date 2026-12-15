import logging
import threading

from . import db
from .maintenance import run_all

log = logging.getLogger("tallyframe.scheduler")

INTERVAL_SECONDS = 15 * 60
LOCK_ID = 515151


def run_once() -> dict[str, int] | None:
    with db.pool().connection() as conn:
        got = conn.execute("select pg_try_advisory_lock(%s) as locked", (LOCK_ID,)).fetchone()
        conn.commit()
        if not got or not got["locked"]:
            return None
        try:
            return run_all()
        finally:
            conn.execute("select pg_advisory_unlock(%s)", (LOCK_ID,))


class Scheduler:
    def __init__(self, interval: float = INTERVAL_SECONDS) -> None:
        self.interval = interval
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        if self._thread:
            return
        self._thread = threading.Thread(target=self._loop, name="maintenance", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=5)
            self._thread = None

    def _loop(self) -> None:
        while not self._stop.wait(self.interval):
            try:
                result = run_once()
                if result is not None:
                    log.info("Maintenance: %s", result)
            except Exception:
                log.exception("Maintenance run failed")
