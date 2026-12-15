from dataclasses import dataclass

from .db import connection, current_period
from .plans import Plan, get_plan


@dataclass(frozen=True)
class User:
    id: str
    email: str
    plan_id: str
    stripe_customer_id: str | None
    subscription_status: str | None
    current_period_end: str | None
    bonus_seconds: float

    @property
    def plan(self) -> Plan:
        return get_plan(self.plan_id)


def user_from_row(row) -> User:
    return User(
        id=row["id"],
        email=row["email"],
        plan_id=row["plan"],
        stripe_customer_id=row["stripe_customer_id"],
        subscription_status=row["subscription_status"],
        current_period_end=row["current_period_end"],
        bonus_seconds=float(row["bonus_seconds"] or 0),
    )


def get_user(user_id: str) -> User | None:
    with connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return user_from_row(row) if row else None


def usage_seconds(conn, user_id: str) -> float:
    row = conn.execute(
        "SELECT seconds FROM usage WHERE user_id = ? AND period = ?", (user_id, current_period())
    ).fetchone()
    return float(row["seconds"]) if row else 0.0


def reserved_seconds(conn, user_id: str) -> float:
    row = conn.execute(
        "SELECT COALESCE(SUM(estimated_seconds), 0) AS s FROM jobs WHERE user_id = ? AND status IN ('queued', 'running') "
        "AND billing = 'plan'",
        (user_id,),
    ).fetchone()
    return float(row["s"])


def active_jobs(conn, user_id: str) -> int:
    row = conn.execute(
        "SELECT COUNT(*) AS n FROM jobs WHERE user_id = ? AND status IN ('queued', 'running') AND billing = 'plan'",
        (user_id,),
    ).fetchone()
    return int(row["n"])


def remaining_seconds(conn, user) -> float:
    limit = user.plan.monthly_minutes * 60
    used = usage_seconds(conn, user.id)
    return max(0.0, limit - used) + user.bonus_seconds - reserved_seconds(conn, user.id)


def add_usage(conn, user_id: str, seconds: float) -> None:
    if seconds <= 0:
        return
    row = conn.execute("SELECT plan, bonus_seconds FROM users WHERE id = ?", (user_id,)).fetchone()
    if row is not None:
        limit = get_plan(row["plan"]).monthly_minutes * 60
        before = usage_seconds(conn, user_id)
        overflow = max(0.0, before + seconds - limit) - max(0.0, before - limit)
        if overflow > 0 and row["bonus_seconds"]:
            conn.execute(
                "UPDATE users SET bonus_seconds = ? WHERE id = ?",
                (max(0.0, float(row["bonus_seconds"]) - overflow), user_id),
            )
    conn.execute(
        "INSERT INTO usage (user_id, period, seconds) VALUES (?, ?, ?) "
        "ON CONFLICT(user_id, period) DO UPDATE SET seconds = usage.seconds + excluded.seconds",
        (user_id, current_period(), seconds),
    )


def account_summary(user: User) -> dict:
    plan = user.plan
    with connection() as conn:
        used = usage_seconds(conn, user.id)
        reserved = reserved_seconds(conn, user.id)
    return {
        "id": user.id,
        "email": user.email,
        "plan": plan.public(),
        "subscription_status": user.subscription_status,
        "current_period_end": user.current_period_end,
        "has_billing_account": bool(user.stripe_customer_id),
        "usage": {
            "period": current_period(),
            "used_seconds": round(used, 1),
            "reserved_seconds": round(reserved, 1),
            "limit_seconds": plan.monthly_minutes * 60,
            "extra_seconds": round(user.bonus_seconds, 1),
        },
    }
