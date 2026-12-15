import json
import logging
import sys

from .db import migrate, reset_pool
from .scheduler import run_once


def main() -> int:
    logging.basicConfig(level=logging.INFO)
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command == "migrate":
        applied = migrate()
        print(f"Applied {len(applied)} migration(s): {', '.join(applied) or 'none'}")
        return 0
    if command == "maintenance":
        try:
            print(json.dumps(run_once()))
        finally:
            reset_pool()
        return 0
    print("Usage: python -m tallyframe [migrate|maintenance]", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
