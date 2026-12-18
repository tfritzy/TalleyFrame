import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LINE_COLOR } from "@/components/region-colors";
import { buttonClass, cardClass } from "@/components/ui";
import { accuracy, byCategory, byObject, objectName, offBy, overall, percent, type GroupRow } from "@/lib/core/benchmark";
import { loadBenchmark, type BenchmarkClip } from "@/lib/server/benchmark";
import { storage } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Accuracy",
  description: "Tallyframe's counts compared with counts made by hand, video by video, on real security camera and street footage.",
};

const formatDay = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

const videoLength = (seconds: number): string =>
  seconds < 90 ? `${Math.round(seconds)} seconds` : `${Math.round(seconds / 60)} minutes`;

const Meter = ({ value }: { value: number }) => (
  <span className="flex items-center justify-end gap-2">
    <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-gray-100 sm:block" aria-hidden="true">
      <span className={`block h-full rounded-full ${value >= 0.9 ? "bg-gray-800" : "bg-amber-500"}`} style={{ width: `${value * 100}%` }} />
    </span>
    <span className="tabular w-11 text-right font-semibold text-gray-900">{percent(value)}</span>
  </span>
);

const GroupTable = ({ title, rows, first }: { title: string; rows: GroupRow[]; first: string }) => (
  <section className="mt-12" aria-label={title}>
    <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
    <div className={`${cardClass} mt-4 overflow-x-auto`}>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-gray-200 bg-paper text-gray-600">
          <tr>
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 sm:px-4 font-medium">
              {first}
            </th>
            <th scope="col" className="whitespace-nowrap hidden px-3 py-2.5 sm:px-4 text-right font-medium sm:table-cell">
              Videos
            </th>
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 sm:px-4 text-right font-medium">
              Hand count
            </th>
            <th scope="col" className="whitespace-nowrap hidden px-3 py-2.5 sm:px-4 text-right font-medium sm:table-cell">
              Tallyframe
            </th>
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 sm:px-4 text-right font-medium">
              Off by
            </th>
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 sm:px-4 text-right font-medium">
              Accuracy
            </th>
          </tr>
        </thead>
        <tbody className="tabular divide-y divide-gray-100">
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" className="px-3 py-3 sm:px-4 font-medium text-gray-900">
                {r.label}
                {r.fewVideos && <span className="block text-xs sm:ml-2 sm:inline font-normal text-gray-500">few videos so far</span>}
              </th>
              <td className="hidden px-3 py-3 sm:px-4 text-right text-gray-700 sm:table-cell">{r.videos}</td>
              <td className="px-3 py-3 sm:px-4 text-right text-gray-700">{r.truth}</td>
              <td className="hidden px-3 py-3 sm:px-4 text-right text-gray-700 sm:table-cell">{r.counted}</td>
              <td className="px-3 py-3 sm:px-4 text-right text-gray-700">{r.off}</td>
              <td className="px-3 py-3 sm:px-4">
                <Meter value={r.accuracy} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </section>
);

const Thumb = ({ clip, poster }: { clip: BenchmarkClip; poster: string }) => (
  <span className="relative block w-full shrink-0 overflow-hidden rounded-md bg-gray-200 sm:w-44" style={{ aspectRatio: `${clip.width} / ${clip.height}` }}>
    <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
    <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
      {clip.lines.map((l) => (
        <g key={l.name}>
          <line x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke="#16181d" strokeWidth={6} vectorEffect="non-scaling-stroke" strokeLinecap="round" opacity={0.8} />
          <line x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke={LINE_COLOR} strokeWidth={3.5} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  </span>
);

const ClipRow = ({ clip, poster }: { clip: BenchmarkClip; poster: string }) => {
  const off = offBy(clip);
  const value = accuracy(clip);
  return (
    <li>
      <Link href={`/benchmark/${clip.id}`} className="group flex flex-col gap-4 p-4 hover:bg-paper sm:flex-row sm:items-center">
        <Thumb clip={clip} poster={poster} />
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-gray-900 group-hover:underline">{clip.title}</span>
          <span className="mt-0.5 block text-sm text-gray-600">
            {videoLength(clip.duration)} · {Object.keys(clip.objects).map(objectName).join(", ")}
          </span>
          <span className="tabular mt-3 grid max-w-sm grid-cols-3 gap-2 text-sm">
            <span>
              <span className="block text-gray-500">Hand count</span>
              <span className="text-base font-semibold text-gray-900">{clip.truth}</span>
            </span>
            <span>
              <span className="block text-gray-500">Tallyframe</span>
              <span className="text-base font-semibold text-gray-900">{clip.counted}</span>
            </span>
            <span>
              <span className="block text-gray-500">Off by</span>
              <span className="text-base font-semibold text-gray-900">
                {off}
                {off > 0 && <span className="ml-1 text-sm font-normal text-gray-500">{clip.counted > clip.truth ? "extra" : "missed"}</span>}
              </span>
            </span>
          </span>
        </span>
        <span className="flex items-center justify-between gap-3 sm:w-32 sm:flex-col sm:items-end">
          <span className={`tabular rounded-full px-2.5 py-1 text-sm font-semibold ${value >= 0.9 ? "bg-gray-100 text-gray-900" : "bg-amber-100 text-amber-900"}`}>
            {percent(value)} accurate
          </span>
          <span className="text-sm text-gray-600 group-hover:text-gray-900">See the report →</span>
        </span>
      </Link>
    </li>
  );
};

export default async function BenchmarkPage() {
  const results = await loadBenchmark();
  if (!results || results.clips.length === 0) notFound();
  const clips = [...results.clips];
  const all = overall(clips);
  const categories = byCategory(clips).sort((a, b) => b.accuracy - a.accuracy);
  const s = storage();
  const posters = new Map(await Promise.all(clips.map(async (c) => [c.id, await s.getUrl(`benchmark/${c.id}/poster.jpg`, 6 * 3600)] as const)));
  const sources = [
    ...clips
      .reduce((m, c) => {
        const label = c.source.credit || c.source.name;
        const prev = m.get(label);
        if (!prev || (!prev.url && c.source.url)) m.set(label, { label, url: c.source.url ? new URL(c.source.url).origin : "", license: c.source.license });
        return m;
      }, new Map<string, { label: string; url: string; license: string }>())
      .values(),
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:py-16">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">How accurate is Tallyframe?</h1>
      <p className="mt-3 max-w-2xl text-lg text-gray-700">
        A person counted every crossing in these videos by hand. Then Tallyframe counted the same videos, set up the way you would set it up. Here is every
        result, including the ones that went badly.
      </p>

      <dl className="mt-8 grid grid-cols-3 gap-3">
        <div className={`${cardClass} p-3 sm:p-5`}>
          <dt className="text-xs text-gray-600 sm:text-sm">Accuracy</dt>
          <dd className="tabular mt-1 text-2xl font-semibold sm:text-4xl">{percent(all.accuracy)}</dd>
        </div>
        <div className={`${cardClass} p-3 sm:p-5`}>
          <dt className="text-xs text-gray-600 sm:text-sm">Hand-counted crossings</dt>
          <dd className="tabular mt-1 text-2xl font-semibold sm:text-4xl">{all.truth.toLocaleString("en-US")}</dd>
        </div>
        <div className={`${cardClass} p-3 sm:p-5`}>
          <dt className="text-xs text-gray-600 sm:text-sm">Test videos</dt>
          <dd className="tabular mt-1 text-2xl font-semibold sm:text-4xl">{all.videos}</dd>
        </div>
      </dl>
      <p className="mt-3 text-sm text-gray-600">
        Accuracy is how close Tallyframe&apos;s count came to the hand count. If a person counted 40 and Tallyframe counted 36, it was off by 4, so 90% accurate.
        Missed and extra counts both count against it.
      </p>

      <GroupTable title="By type of footage" rows={categories} first="Footage" />
      <GroupTable title="By what was counted" rows={byObject(clips).sort((a, b) => b.truth - a.truth)} first="Counting" />

      <section className="mt-12" aria-labelledby="struggles">
        <h2 id="struggles" className="text-xl font-semibold tracking-tight">
          Where it struggles
        </h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {[
            ["People on low-resolution thermal cameras", "On a small black-and-white night camera, Tallyframe missed nearly every walker. Cars on the same kind of camera counted well."],
            ["People in groups", "When several people cross close together, a few can be missed or counted twice."],
            ["Cameras that move", "The line stays put on the screen, so a camera that pans, shakes or is handheld gives wrong counts."],
            ["Straight-down drone footage", "Cars and people seen from directly above are usually missed, so this footage isn't supported."],
          ].map(([title, text]) => (
            <li key={title} className={`${cardClass} p-4`}>
              <p className="font-medium text-gray-900">{title}</p>
              <p className="mt-1 text-sm text-gray-700">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12" aria-labelledby="every-video">
        <h2 id="every-video" className="text-xl font-semibold tracking-tight">
          Every test video
        </h2>
        <p className="mt-1 text-gray-700">Each one opens the full report, so you can play the video and check every count and every miss.</p>
        {categories.map((g) => (
          <div key={g.key} className="mt-6">
            <h3 className="text-sm font-medium text-gray-600">
              {g.label} · {percent(g.accuracy)} accurate
            </h3>
            <ul className={`${cardClass} mt-2 divide-y divide-gray-100 overflow-hidden`}>
              {clips
                .filter((c) => c.category === g.label)
                .sort((a, b) => b.truth - a.truth)
                .map((c) => (
                  <ClipRow key={c.id} clip={c} poster={posters.get(c.id) ?? ""} />
                ))}
            </ul>
          </div>
        ))}
      </section>

      <section className="mt-12 grid gap-8 border-t border-gray-200 pt-10 text-sm text-gray-700 md:grid-cols-2">
        <div>
          <h2 className="text-base font-semibold text-gray-900">How we test</h2>
          <p className="mt-2">
            A person watched each video and counted every crossing of the line by hand. Tallyframe then counted the same video with the same settings it uses
            for yours. Last updated {formatDay(results.updated)}.
          </p>
        </div>
        <div>
          <h2 className="text-base font-semibold text-gray-900">Video sources</h2>
          <ul className="mt-2 space-y-1">
            {sources.map((src) => (
              <li key={src.label}>
                {src.url ? (
                  <a href={src.url} className="link" rel="noopener noreferrer">
                    {src.label}
                  </a>
                ) : (
                  src.label
                )}
                {src.license && !src.label.includes(src.license) && <span className="text-gray-500">, {src.license}</span>}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="mt-12 flex flex-col items-start gap-4 rounded-xl bg-ink p-6 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-lg font-semibold">Try it on your own video</p>
          <p className="mt-1 text-gray-300">Your first minute is free, and you see what we find before you pay.</p>
        </div>
        <Link href="/new" className={buttonClass("secondary", "lg", "border-0")}>
          Count a video
        </Link>
      </div>
    </div>
  );
}
