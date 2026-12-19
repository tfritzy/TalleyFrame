import type { Metadata } from "next";
import Link from "next/link";
import { CountView } from "@/components/results/count-view";
import { buttonClass } from "@/components/ui";

export const metadata: Metadata = { title: "Shared count", robots: { index: false, follow: false } };

export default async function SharedCountPage({ params }: PageProps<"/share/[token]">) {
  const { token } = await params;
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <CountView
        source={{ kind: "shared", token }}
        footer={
          <div className="mt-10 flex flex-col gap-4 rounded-lg border border-gray-200 bg-paper px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-gray-900">This report was made with Tallyframe</p>
              <p className="mt-1 text-sm text-gray-700">
                Upload your own video, draw a line, and get the same report. Your first hour of video each month is free.
              </p>
            </div>
            <Link href="/new" className={buttonClass("primary", "md", "shrink-0")}>
              Count a video
            </Link>
          </div>
        }
      />
    </div>
  );
}
