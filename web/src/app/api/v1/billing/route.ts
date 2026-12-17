import { NextResponse } from "next/server";
import { handle } from "@/lib/server/errors";
import { requireUser } from "@/lib/server/actor";
import { ensureCustomer, allowanceFor } from "@/lib/server/usage";

export const GET = handle(async () => {
  const actor = await requireUser();
  const row = await ensureCustomer(actor.userId);
  const a = await allowanceFor(row);
  return NextResponse.json({
    plan: a.plan.id,
    interval: row.billingInterval,
    status: row.subscriptionStatus,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    periodStart: a.periodStart.toISOString(),
    periodEnd: a.periodEnd.toISOString(),
    includedMinutes: a.includedTenths / 10,
    usedMinutes: a.usedTenths / 10,
    remainingMinutes: a.remainingTenths / 10,
    extraMinutes: a.extraTenths / 10,
    activeCounts: a.activeJobs,
    emailVerified: actor.emailVerified,
  });
});
