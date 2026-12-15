from datetime import datetime, timezone

from . import db


class RateLimited(Exception):
    pass


def hit(bucket: str, limit: int, window_seconds: int) -> None:
    now = datetime.now(timezone.utc)
    window = int(now.timestamp()) // window_seconds * window_seconds
    key = f"{bucket}:{window}"
    with db.transaction() as conn:
        row = db.one(
            conn,
            """
            insert into rate_limits (bucket, window_start, hits) values (%s, to_timestamp(%s), 1)
            on conflict (bucket) do update set hits = rate_limits.hits + 1
            returning hits
            """,
            (key, window),
        )
    if row and row["hits"] > limit:
        raise RateLimited()
