import type { Metadata } from "next";
import { requirePageUser } from "@/lib/server/page-auth";
import { BillingSettings } from "./billing-settings";

export const metadata: Metadata = { title: "Billing", robots: { index: false } };

export default async function BillingPage({ searchParams }: PageProps<"/app/billing">) {
  await requirePageUser("/app/billing");
  const params = await searchParams;
  return <BillingSettings status={typeof params.status === "string" ? params.status : null} />;
}
