import type { Metadata } from "next";
import { CountView } from "@/components/results/count-view";

export const metadata: Metadata = { title: "Shared count", robots: { index: false, follow: false } };

export default async function SharedCountPage({ params }: PageProps<"/share/[token]">) {
  const { token } = await params;
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <CountView source={{ kind: "shared", token }} />
    </div>
  );
}
