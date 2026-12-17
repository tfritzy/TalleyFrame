import type { Metadata } from "next";
import { requirePageUser } from "@/lib/server/page-auth";
import { CountList } from "./count-list";

export const metadata: Metadata = { title: "Your counts", robots: { index: false } };

export default async function CountsPage() {
  await requirePageUser("/app/counts");
  return <CountList />;
}
