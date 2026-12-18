import type { Metadata } from "next";
import Link from "next/link";
import { CountView } from "@/components/results/count-view";
import { buttonClass } from "@/components/ui";
import { DEMO } from "@/lib/content/demo";
import { benchmarkToken, loadBenchmark } from "@/lib/server/benchmark";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Example report: vehicles at a driveway",
  description: "A real Tallyframe report from 20 minutes of security camera video: every vehicle that crossed the line, by direction, type and time, with the video to check each one.",
};

export default async function DemoPage() {
  const results = await loadBenchmark();
  const clip = results?.clips.find((c) => c.id === DEMO.id);
  return (
    <>
      <div className="border-b border-gray-200 bg-paper">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-gray-900">Example report</p>
            <p className="mt-1 text-sm text-gray-700">
              This is a real count of 20 minutes of security camera video, exactly as a customer would see it.
              {clip ? ` A person also counted this video by hand and got ${clip.truth}. Tallyframe counted ${clip.counted}.` : ""} Play the video or tap any count to check it.
            </p>
          </div>
          <Link href="/new" className={buttonClass("primary", "md", "shrink-0")}>
            Count your own video
          </Link>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
        {clip ? (
          <CountView source={{ kind: "shared", token: benchmarkToken(DEMO.id) }} />
        ) : (
          <p className="py-16 text-center text-gray-600">The example report is loading. Try again in a minute.</p>
        )}
        <p className="mt-8 text-sm text-gray-600">
          Video from the{" "}
          <a href="https://mevadata.org/" className="link" rel="noopener noreferrer">
            MEVA dataset
          </a>{" "}
          by Kitware Inc. and IARPA, used under CC BY 4.0.
        </p>
      </div>
    </>
  );
}
