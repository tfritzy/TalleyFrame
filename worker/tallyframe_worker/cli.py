from __future__ import annotations

import json
import sys

from .callback import run_job
from .pipeline import preview_frames


def main() -> None:
    command = sys.argv[1]
    payload = json.load(sys.stdin)
    if command == "count":
        run_job(payload)
    elif command == "preview":
        json.dump(preview_frames(payload), sys.stdout)
    else:
        raise SystemExit(f"unknown command {command}")


if __name__ == "__main__":
    main()
