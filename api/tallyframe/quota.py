from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import UUID

from . import db
from .auth import User
from .plans import PLANS, Plan


class QuotaError(Exception):
    pass


@dataclass(frozen=True)
class Balance:
    period_start: datetime
    period_end: datetime | None
    plan_tenths: int
    plan_used_tenths: int
    pack_tenths: int
    pack_used_tenths: int
    packs_usable: bool

    @property
    def plan_left(self) -> int:
        return max(0, self.plan_tenths - self.plan_used_tenths)

    @property
    def pack_left(self) -> int:
        return max(0, self.pack_tenths - self.pack_used_tenths)

    @property
    def available(self) -> int:
        return self.plan_left + (self.pack_left if self.packs_usable else 0)

    def to_json(self) -> dict:
        return {
            "period_start": self.period_start.isoformat(),
            "period_end": self.period_end.isoformat() if self.period_end else None,
            "plan_minutes": self.plan_tenths / 10,
            "plan_used_minutes": self.plan_used_tenths / 10,
            "pack_minutes_left": self.pack_left / 10,
            "packs_usable": self.packs_usable,
            "available_minutes": self.available / 10,
        }


def plan_for(user: User) -> Plan:
    return PLANS.get(user.plan, PLANS["free"])


def _month_bounds(now: datetime) -> tuple[datetime, datetime]:
    start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    end = start.replace(year=start.year + 1, month=1) if start.month == 12 else start.replace(month=start.month + 1)
    return start, end


def period_for(user: User, now: datetime | None = None) -> tuple[datetime, datetime | None]:
    now = now or datetime.now(timezone.utc)
    if user.plan != "free" and user.period_start is not None:
        return user.period_start, user.period_end
    return _month_bounds(now)


def balance(conn: db.Conn, user: User, now: datetime | None = None) -> Balance:
    plan = plan_for(user)
    start, end = period_for(user, now)
    used = db.one(
        conn,
        """
        select coalesce(sum(plan_tenths), 0) as n from usage
        where user_id = %s and period_start = %s and status in ('reserved', 'committed')
        """,
        (user.id, start),
    )
    packs = db.one(conn, "select coalesce(sum(tenths), 0) as n from minute_packs where user_id = %s", (user.id,))
    pack_used = db.one(
        conn,
        "select coalesce(sum(pack_tenths), 0) as n from usage where user_id = %s and status in ('reserved', 'committed')",
        (user.id,),
    )
    return Balance(
        period_start=start,
        period_end=end,
        plan_tenths=plan.monthly_minutes * 10,
        plan_used_tenths=int(used["n"]) if used else 0,
        pack_tenths=int(packs["n"]) if packs else 0,
        pack_used_tenths=int(pack_used["n"]) if pack_used else 0,
        packs_usable=plan.extra_minutes,
    )


def reserve(conn: db.Conn, user: User, job_id: UUID, tenths: int) -> None:
    db.one(conn, "select id from users where id = %s for update", (user.id,))
    bal = balance(conn, user)
    if tenths > bal.available:
        left = bal.available / 10
        if plan_for(user).extra_minutes:
            raise QuotaError(f"This needs {tenths / 10:g} minutes and you have {left:g} left. Buy extra minutes to continue.")
        raise QuotaError(f"This needs {tenths / 10:g} minutes and you have {left:g} left this month. Upgrade to keep going.")
    from_plan = min(tenths, bal.plan_left)
    db.execute(
        conn,
        """
        insert into usage (user_id, job_id, period_start, plan_tenths, pack_tenths, status)
        values (%s, %s, %s, %s, %s, 'reserved')
        """,
        (user.id, job_id, bal.period_start, from_plan, tenths - from_plan),
    )


def commit(conn: db.Conn, job_id: UUID, actual_tenths: int | None = None) -> None:
    row = db.one(conn, "select * from usage where job_id = %s for update", (job_id,))
    if row is None or row["status"] != "reserved":
        return
    plan_part, pack_part = row["plan_tenths"], row["pack_tenths"]
    if actual_tenths is not None and actual_tenths < plan_part + pack_part:
        excess = plan_part + pack_part - actual_tenths
        cut = min(pack_part, excess)
        pack_part -= cut
        plan_part -= excess - cut
    db.execute(
        conn,
        "update usage set status = 'committed', plan_tenths = %s, pack_tenths = %s where job_id = %s",
        (plan_part, pack_part, job_id),
    )


def release(conn: db.Conn, job_id: UUID) -> None:
    db.execute(conn, "update usage set status = 'released' where job_id = %s and status = 'reserved'", (job_id,))
