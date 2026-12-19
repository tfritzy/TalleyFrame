import { and, eq, gte, sql } from "drizzle-orm";
import { db, type Tx } from "@/lib/db";
import { customer, job } from "@/lib/db/schema";
import { FREE_MONTHLY_MINUTES } from "@/lib/core/plans";
import { env } from "@/lib/env";

export type CustomerRow = typeof customer.$inferSelect;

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

const compUsers = (): Set<string> =>
  new Set(
    env()
      .COMP_PLANS.split(",")
      .map((entry) => entry.trim().split(":")[0])
      .filter(Boolean),
  );

export const monthStart = (now = new Date()): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
export const nextMonthStart = (now = new Date()): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

export interface Allowance {
  periodStart: Date;
  periodEnd: Date;
  includedTenths: number;
  usedTenths: number;
  remainingTenths: number;
  extraTenths: number;
  unlimited: boolean;
}

export const allowanceFor = async (row: CustomerRow, tx: Tx | typeof db = db): Promise<Allowance> => {
  const start = monthStart();
  const [used] = await tx
    .select({ tenths: sql<number>`coalesce(sum(${job.planTenths}), 0)::int` })
    .from(job)
    .where(and(eq(job.userId, row.userId), gte(job.startedAt, start)));
  const includedTenths = FREE_MONTHLY_MINUTES * 10;
  const usedTenths = Number(used?.tenths ?? 0);
  return {
    periodStart: start,
    periodEnd: nextMonthStart(),
    includedTenths,
    usedTenths,
    remainingTenths: Math.max(0, includedTenths - usedTenths),
    extraTenths: row.extraTenths,
    unlimited: compUsers().has(row.userId),
  };
};

export const getAllowance = async (userId: string): Promise<Allowance> => allowanceFor(await ensureCustomer(userId));
