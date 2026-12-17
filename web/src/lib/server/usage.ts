import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db, type Tx } from "@/lib/db";
import { customer, job } from "@/lib/db/schema";
import { planFor, type Plan } from "@/lib/core/plans";
import { env } from "@/lib/env";

export type CustomerRow = typeof customer.$inferSelect;

const ACTIVE = new Set(["active", "trialing", "past_due"]);

export const ensureCustomer = async (userId: string, tx: Tx | typeof db = db): Promise<CustomerRow> => {
  await tx.insert(customer).values({ userId }).onConflictDoNothing();
  const [row] = await tx.select().from(customer).where(eq(customer.userId, userId)).limit(1);
  return row;
};

export const lockCustomer = async (userId: string, tx: Tx): Promise<CustomerRow> => {
  await tx.insert(customer).values({ userId }).onConflictDoNothing();
  const [row] = await tx.select().from(customer).where(eq(customer.userId, userId)).for("update").limit(1);
  return row;
};

const compPlan = (userId: string): string | undefined =>
  env()
    .COMP_PLANS.split(",")
    .map((entry) => entry.trim().split(":"))
    .find(([id]) => id === userId)?.[1];

export const effectivePlan = (row: CustomerRow): Plan => {
  const comp = compPlan(row.userId);
  if (comp) return planFor(comp);
  return row.plan !== "free" && row.subscriptionStatus && ACTIVE.has(row.subscriptionStatus) ? planFor(row.plan) : planFor("free");
};

export const monthStart = (now = new Date()): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
export const nextMonthStart = (now = new Date()): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

export const periodFor = (row: CustomerRow, now = new Date()): { start: Date; end: Date } => {
  const plan = effectivePlan(row);
  if (plan.id !== "free" && row.periodStart && row.periodEnd && row.periodEnd > now) {
    if (row.billingInterval === "year") {
      const start = new Date(row.periodStart);
      while (true) {
        const next = new Date(start);
        next.setUTCMonth(next.getUTCMonth() + 1);
        if (next > now) return { start, end: next };
        start.setTime(next.getTime());
      }
    }
    return { start: row.periodStart, end: row.periodEnd };
  }
  return { start: monthStart(now), end: nextMonthStart(now) };
};

export interface Allowance {
  plan: Plan;
  periodStart: Date;
  periodEnd: Date;
  includedTenths: number;
  usedTenths: number;
  remainingTenths: number;
  extraTenths: number;
  activeJobs: number;
}

export const allowanceFor = async (row: CustomerRow, tx: Tx | typeof db = db): Promise<Allowance> => {
  const plan = effectivePlan(row);
  const { start, end } = periodFor(row);
  const [used] = await tx
    .select({ tenths: sql<number>`coalesce(sum(${job.planTenths}), 0)::int` })
    .from(job)
    .where(and(eq(job.userId, row.userId), gte(job.startedAt, start)));
  const [active] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(job)
    .where(and(eq(job.userId, row.userId), inArray(job.status, ["queued", "running"])));
  const includedTenths = plan.monthlyMinutes * 10;
  const usedTenths = Number(used?.tenths ?? 0);
  return {
    plan,
    periodStart: start,
    periodEnd: end,
    includedTenths,
    usedTenths,
    remainingTenths: Math.max(0, includedTenths - usedTenths),
    extraTenths: row.extraTenths,
    activeJobs: Number(active?.n ?? 0),
  };
};

export const getAllowance = async (userId: string): Promise<Allowance> => allowanceFor(await ensureCustomer(userId));
