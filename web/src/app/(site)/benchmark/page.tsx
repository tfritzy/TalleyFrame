import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cardClass } from "@/components/ui";
import { byCategory, byObject, objectName, overall, percent, shareMatched, type GroupRow } from "@/lib/core/benchmark";
import { formatDuration } from "@/lib/core/plans";
import { loadBenchmark, type BenchmarkClip } from "@/lib/server/benchmark";
import { storage } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Accuracy",
  description: "How Tallyframe's counts compare with counts made by hand, video by video, for people and vehicles on real footage.",
};

const formatDay = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

const GroupTable = ({ title, rows, first }: { title: string; rows: GroupRow[]; first: string }) => (
  <section className="mt-10">
    <h2 className="text-lg font-semibold">{title}</h2>
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <thead className="border-b border-gray-300 text-gray-600">
          <tr>
            <th className="py-2 pr-4 font-medium">{first}</th>
            <th className="py-2 pr-4 text-right font-medium">Videos</th>
            <th className="py-2 pr-4 text-right font-medium">Counted by hand</th>
            <th className="py-2 pr-4 text-right font-medium">Counted right</th>
            <th className="py-2 pr-4 text-right font-medium">Missed</th>
            <th className="py-2 text-right font-medium">Extra</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200 tabular-nums">
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="py-2 pr-4">
                {r.label}
                {r.fewVideos && <span className="ml-2 text-xs text-gray-500">few videos so far</span>}
              </td>
              <td className="py-2 pr-4 text-right">{r.videos}</td>
              <td className="py-2 pr-4 text-right">{r.truth}</td>
              <td className="py-2 pr-4 text-right font-medium">{percent(r.share)}</td>
              <td className="py-2 pr-4 text-right">{r.missed}</td>
              <td className="py-2 text-right">{r.extra}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </section>
);

const ClipRow = ({ clip, poster }: { clip: BenchmarkClip; poster: string }) => (
  <li className={`${cardClass} flex flex-col gap-4 p-3 sm:flex-row sm:items-center`}>
    <Link href={`/benchmark/${clip.id}`} className="relative block w-full shrink-0 overflow-hidden rounded bg-gray-100 sm:w-56" style={{ aspectRatio: `${clip.width} / ${clip.height}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
        {clip.lines.map((l) => (
          <g key={l.name}>
            <line x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke="white" strokeWidth={7} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
            <line x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke="#2563eb" strokeWidth={4} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
          </g>
        ))}
      </svg>
    </Link>
    <div className="min-w-0 flex-1">
      <p className="font-medium text-gray-900">{clip.title}</p>
      <p className="mt-0.5 text-sm text-gray-600">
        {clip.category} · {formatDuration(clip.duration)} · {Object.keys(clip.objects).map(objectName).join(", ")}
      </p>
      <p className="mt-2 text-sm text-gray-800">
        Counted by hand <span className="font-semibold tabular-nums">{clip.truth}</span>
        <span className="mx-2 text-gray-300">|</span>
        Tallyframe <span className="font-semibold tabular-nums">{clip.counted}</span>
        <span className="mx-2 text-gray-300">|</span>
        <span className="tabular-nums">{percent(shareMatched(clip))}</span> counted right
      </p>
      {(clip.missed > 0 || clip.extra > 0) && (
        <p className="mt-0.5 text-sm text-gray-600">
          {[clip.missed > 0 ? `${clip.missed} missed` : "", clip.extra > 0 ? `${clip.extra} extra` : ""].filter(Boolean).join(", ")}
        </p>
      )}
    </div>
    <Link href={`/benchmark/${clip.id}`} className="text-sm font-medium text-accent hover:underline sm:self-center">
      See the report
    </Link>
  </li>
);

export default async function BenchmarkPage() {
  const results = await loadBenchmark();
  if (!results || results.clips.length === 0) notFound();
  const clips = [...results.clips].sort((a, b) => a.category.localeCompare(b.category) || b.truth - a.truth);
  const all = overall(clips);
  const s = storage();
  const posters = await Promise.all(clips.map((c) => s.getUrl(`benchmark/${c.id}/poster.jpg`, 6 * 3600)));
  const sources = [...new Map(clips.map((c) => [c.source.url, c.source])).values()];
  const strong = byCategory(clips).filter((g) => !g.fewVideos && g.share >= 0.9);
  const weak = byCategory(clips).filter((g) => g.share < 0.8);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:py-16">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">How accurate is Tallyframe?</h1>
      <p className="mt-3 text-lg text-gray-600">
        A person counted every crossing in these videos by hand. Here is how Tallyframe&apos;s counts compare, video by video.
      </p>

      <div className="mt-8 grid grid-cols-3 gap-3">
        <div className={`${cardClass} p-4`}>
          <p className="text-3xl font-semibold tabular-nums">{percent(all.share)}</p>
          <p className="mt-1 text-sm text-gray-600">of crossings counted right</p>
        </div>
        <div className={`${cardClass} p-4`}>
          <p className="text-3xl font-semibold tabular-nums">{all.truth.toLocaleString("en-US")}</p>
          <p className="mt-1 text-sm text-gray-600">crossings counted by hand</p>
        </div>
        <div className={`${cardClass} p-4`}>
          <p className="text-3xl font-semibold tabular-nums">{all.videos}</p>
          <p className="mt-1 text-sm text-gray-600">videos</p>
        </div>
      </div>
      <p className="mt-3 text-sm text-gray-600">
        Counted right means Tallyframe counted a crossing that a person also counted. Missed crossings and extra counts are shown
        separately, so one can&apos;t hide the other.
      </p>

      {(strong.length > 0 || weak.length > 0) && (
        <section className="mt-10 grid gap-4 sm:grid-cols-2">
          {strong.length > 0 && (
            <div className={`${cardClass} p-4`}>
              <h2 className="font-semibold">Works best on</h2>
              <ul className="mt-2 space-y-1 text-sm text-gray-700">
                {strong.map((g) => (
                  <li key={g.key}>
                    {g.label}: {percent(g.share)} counted right
                  </li>
                ))}
              </ul>
            </div>
          )}
          {weak.length > 0 && (
            <div className={`${cardClass} p-4`}>
              <h2 className="font-semibold">Less reliable on</h2>
              <ul className="mt-2 space-y-1 text-sm text-gray-700">
                {weak.map((g) => (
                  <li key={g.key}>
                    {g.label}: {percent(g.share)} counted right
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <GroupTable title="By type of footage" rows={byCategory(clips)} first="Footage" />
      <GroupTable title="By what was counted" rows={byObject(clips)} first="Object" />

      <section className="mt-12">
        <h2 className="text-lg font-semibold">Every video</h2>
        <p className="mt-1 text-sm text-gray-600">Each report has the full playback, so you can see every count and every miss for yourself.</p>
        <ul className="mt-4 space-y-3">
          {clips.map((c, i) => (
            <ClipRow key={c.id} clip={c} poster={posters[i]} />
          ))}
        </ul>
      </section>

      <section className="mt-12 text-sm text-gray-700">
        <h2 className="text-lg font-semibold text-gray-900">How we test</h2>
        <p className="mt-2">
          A person watched each video and counted every crossing of the line by hand before Tallyframe ran. None of these videos
          were used to build or tune Tallyframe. Tallyframe ran the same way it runs on your videos. Last updated{" "}
          {formatDay(results.updated)}.
        </p>
        <h3 className="mt-6 font-semibold text-gray-900">Sources</h3>
        <ul className="mt-2 space-y-1">
          {sources.map((src) => (
            <li key={src.url}>
              {src.url ? (
                <a href={src.url} className="text-accent hover:underline" rel="noopener noreferrer">
                  {src.credit || src.name}
                </a>
              ) : (
                src.credit || src.name
              )}
              <span className="text-gray-500">
                {" "}
                · {src.name}, {src.license}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
