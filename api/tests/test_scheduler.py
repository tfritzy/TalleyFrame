from tallyframe import db, scheduler


def test_run_once_runs_maintenance() -> None:
    result = scheduler.run_once()
    assert result is not None
    assert {"expired", "uploads_removed"} <= set(result)


def test_run_once_skips_when_another_instance_holds_the_lock() -> None:
    with db.pool().connection() as conn:
        conn.execute("select pg_advisory_lock(%s)", (scheduler.LOCK_ID,))
        conn.commit()
        try:
            assert scheduler.run_once() is None
        finally:
            conn.execute("select pg_advisory_unlock(%s)", (scheduler.LOCK_ID,))
            conn.commit()
