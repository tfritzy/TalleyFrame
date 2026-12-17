import type { Metadata } from "next";
import { requirePageUser } from "@/lib/server/page-auth";
import { ContinueCount } from "./continue-count";

export const metadata: Metadata = { title: "Starting your count", robots: { index: false } };

export default async function ContinuePage({ searchParams }: PageProps<"/continue">) {
  const query = await searchParams;
  const billing = query.billing === "pay" ? "pay" : "plan";
  await requirePageUser(`/continue?billing=${billing}`);
  return <ContinueCount billing={billing} />;
}
