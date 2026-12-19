from __future__ import annotations

import json
import time
import traceback
import urllib.request

from .pipeline import UserFacingError, count


def post(url: str, token: str, body: dict) -> None:
    data = json.dumps(body).encode()
    request = urllib.request.Request(
        url, data=data, method="POST", headers={"Content-Type": "application/json", "X-Job-Token": token}
    )
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                if response.status < 500:
                    return
        except Exception:
            pass
        time.sleep(min(30, 2**attempt))


def friendly(error: Exception) -> str:
    if isinstance(error, UserFacingError):
        return str(error)
    text = str(error).lower()
    if "out of memory" in text:
        return "The video was too large to process at this accuracy. Try Standard accuracy or a shorter part."
    if "http error 403" in text or "http error 404" in text:
        return "We couldn't download the uploaded video. Please upload it again."
    return "Something went wrong while counting. Your free time and any payment were returned. Try again, and if it fails again reply to the email and we'll look into it."


def reporter(payload: dict):
    url = payload["callback_url"]
    token = payload["token"]
    last = {"at": 0.0}

    def report(step: str, progress: float) -> None:
        now = time.monotonic()
        if now - last["at"] < 4 and progress not in (0, 1):
            return
        last["at"] = now
        post(url, token, {"event": "progress", "step": step, "progress": round(progress, 4)})

    return report


def run_job(payload: dict, work=None) -> dict | None:
    url = payload["callback_url"]
    token = payload["token"]
    report = reporter(payload)
    try:
        result = work(payload, report) if work else count(payload, report)
    except Exception as error:
        traceback.print_exc()
        post(url, token, {"event": "failed", "error": friendly(error), "detail": str(error)[:500]})
        return None
    post(url, token, {"event": "done", **result})
    return result
