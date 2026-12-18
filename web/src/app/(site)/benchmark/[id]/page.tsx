import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CountView } from "@/components/results/count-view";
import { accuracy, objectName, offBy, percent } from "@/lib/core/benchmark";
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
  const off = offBy(clip);
  const value = accuracy(clip);
  const credit = clip.source.credit || clip.source.name;
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <Link href="/benchmark" className="link text-sm text-gray-600">
        ← Accuracy
      </Link>
      <div className="mt-3 rounded-xl bg-paper p-4 sm:p-5">
        <p className="text-sm font-medium text-gray-600">
          Test video · {clip.category} · {Object.keys(clip.objects).map(objectName).join(", ")}
        </p>
        <dl className="tabular mt-3 grid max-w-xl grid-cols-4 gap-3">
          <div>
            <dt className="text-sm text-gray-600">Reference count</dt>
            <dd className="text-2xl font-semibold">{clip.truth}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-600">Tallyframe</dt>
            <dd className="text-2xl font-semibold">{clip.counted}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-600">Off by</dt>
            <dd className="text-2xl font-semibold">{off}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-600">Accuracy</dt>
            <dd className={`text-2xl font-semibold ${value >= 0.9 ? "" : "text-amber-700"}`}>{percent(value)}</dd>
          </div>
        </dl>
        {(clip.missed > 0 || clip.extra > 0) && (
          <p className="mt-3 text-sm text-gray-700">
            {[clip.missed > 0 && `${clip.missed} missed`, clip.extra > 0 && `${clip.extra} counted that shouldn't have been`].filter(Boolean).join(" and ")}. Play the
            video below to see each one.
          </p>
        )}
        <p className="mt-2 text-sm text-gray-600">
          Video from{" "}
          {clip.source.url ? (
            <a href={clip.source.url} className="link" rel="noopener noreferrer">
              {credit}
            </a>
          ) : (
            credit
          )}
          {clip.source.license && !credit.includes(clip.source.license) ? `, ${clip.source.license}` : ""}.
        </p>
      </div>
      <div className="mt-6">
        <CountView source={{ kind: "shared", token: benchmarkToken(clip.id) }} />
      </div>
    </div>
  );
}
