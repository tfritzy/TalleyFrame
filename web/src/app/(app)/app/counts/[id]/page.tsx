import type { Metadata } from "next";
import { CountView } from "@/components/results/count-view";
import { requirePageUser } from "@/lib/server/page-auth";

export const metadata: Metadata = { title: "Count", robots: { index: false } };

export default async function CountPage({ params, searchParams }: PageProps<"/app/counts/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  await requirePageUser(`/app/counts/${id}`);
  return (
    <CountView
      source={{ kind: "own", id }}
      paid={query.paid === "1"}
      sessionId={typeof query.session_id === "string" ? query.session_id : null}
    />
  );
}
