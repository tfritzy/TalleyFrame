import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CountView } from "@/components/results/count-view";
import { cardClass } from "@/components/ui";
import { objectName, percent, shareMatched } from "@/lib/core/benchmark";
import { benchmarkToken, loadBenchmark } from "@/lib/server/benchmark";

export const dynamic = "force-dynamic";

export const generateMetadata = async ({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> => {
  const { id } = await params;
  const clip = (await loadBenchmark())?.clips.find((c) => c.id === id);
  return { title: clip ? `${clip.title}: accuracy report` : "Accuracy report" };
};

export default async function BenchmarkClipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const results = await loadBenchmark();
  const clip = results?.clips.find((c) => c.id === id);
  if (!clip) notFound();
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <Link href="/benchmark" className="text-sm text-accent hover:underline">
        All test videos
      </Link>
      <div className={`${cardClass} mt-3 p-4`}>
        <p className="text-sm text-gray-600">
          {clip.category} · {Object.keys(clip.objects).map(objectName).join(", ")}
        </p>
        <p className="mt-1 text-gray-900">
          Counted by hand <span className="font-semibold tabular-nums">{clip.truth}</span>
          <span className="mx-2 text-gray-300">|</span>
          Tallyframe <span className="font-semibold tabular-nums">{clip.counted}</span>
          <span className="mx-2 text-gray-300">|</span>
          <span className="tabular-nums">{percent(shareMatched(clip))}</span> counted right
          {clip.missed > 0 && <span className="text-gray-600">, {clip.missed} missed</span>}
          {clip.extra > 0 && <span className="text-gray-600">, {clip.extra} extra</span>}
        </p>
        <p className="mt-1 text-sm text-gray-600">
          Video by{" "}
          {clip.source.url ? (
            <a href={clip.source.url} className="text-accent hover:underline" rel="noopener noreferrer">
              {clip.source.credit || clip.source.name}
            </a>
          ) : (
            clip.source.credit || clip.source.name
          )}{" "}
          on {clip.source.name}.
        </p>
      </div>
      <div className="mt-6">
        <CountView source={{ kind: "shared", token: benchmarkToken(clip.id) }} />
      </div>
    </div>
  );
}
