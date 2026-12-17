import Link from "next/link";
import { HomeDropzone } from "@/components/home-dropzone";
import { IntervalChart, type ChartBin } from "@/components/interval-chart";
import { buttonClass } from "@/components/ui";
import { FAQS } from "@/lib/content/faq";
import { USE_CASES } from "@/lib/content/use-cases";
import { PAY_PER_VIDEO, PLANS, formatCents } from "@/lib/core/plans";

const SAMPLE: { time: string; north: number; south: number }[] = [
  { time: "7:00", north: 38, south: 21 },
  { time: "7:15", north: 52, south: 24 },
  { time: "7:30", north: 71, south: 29 },
  { time: "7:45", north: 84, south: 33 },
  { time: "8:00", north: 79, south: 36 },
  { time: "8:15", north: 63, south: 31 },
  { time: "8:30", north: 48, south: 27 },
  { time: "8:45", north: 41, south: 25 },
];

const sampleBins: ChartBin[] = SAMPLE.map((s) => ({
  label: s.time,
  total: s.north + s.south,
  parts: [
    { name: "Northbound", value: s.north },
    { name: "Southbound", value: s.south },
  ],
}));

const sampleNorth = SAMPLE.reduce((n, s) => n + s.north, 0);
const sampleSouth = SAMPLE.reduce((n, s) => n + s.south, 0);

const STEPS = [
  {
    title: "Upload a video",
    text: "From a phone, a dashcam, a trail camera or a security camera. MP4 and MOV both work.",
  },
  {
    title: "Show where to count",
    text: "Pick what to count and draw a line across the road or an area like a parking lot. You see a preview before anything runs.",
  },
  {
    title: "Get your counts",
    text: "Totals by type and direction, by 15 minutes or hour, and a playback that shows every count. Download a CSV or a PDF.",
  },
];

export default function HomePage() {
  return (
    <>
      <section className="border-b border-gray-200 bg-gray-50">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-12 lg:grid-cols-2 lg:gap-x-12 lg:gap-y-6">
          <div className="lg:col-start-1 lg:row-start-1">
            <h1 className="text-3xl font-semibold tracking-tight text-gray-900 sm:text-4xl">
              Count cars, people and almost anything else in your videos.
            </h1>
            <p className="mt-4 text-lg text-gray-700">
              Upload a video, draw a line where you want to count, and get totals by direction and time of day. Your first minute is free, with
              no card needed.
            </p>
          </div>
          <figure className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">
            <img
              src="/home-result.webp"
              width={754}
              height={423}
              alt="A parking lot seen from above. A car has a box drawn around it, and a counting line across the lot is labeled Bottom to top 1 and Top to bottom 2."
              className="w-full rounded-lg border border-gray-200 bg-gray-200"
            />
            <figcaption className="mt-2 text-sm text-gray-600">From a real count: 3 cars crossed the line in a 30-second clip, 2 going down and 1 going up.</figcaption>
          </figure>
          <div className="space-y-4 lg:col-start-1 lg:row-start-2">
            <HomeDropzone />
            <ul className="space-y-1.5 text-gray-700">
              <li className="flex gap-2">
                <Check /> Traffic, foot traffic, bikes, wildlife and more
              </li>
              <li className="flex gap-2">
                <Check /> Check any count in a playback with the boxes drawn on
              </li>
              <li className="flex gap-2">
                <Check /> Change your lines later without paying again
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12 sm:py-16" aria-labelledby="sample-heading">
        <div className="grid gap-8 lg:grid-cols-[1fr_1.4fr] lg:items-start">
          <div>
            <h2 id="sample-heading" className="text-2xl font-semibold tracking-tight">
              What you get back
            </h2>
            <p className="mt-3 text-gray-700">
              Every count comes with totals for each line and direction, a chart and table by time of day, the busiest hour, and a list of every
              crossing. Click any crossing to see it in the video.
            </p>
            <Link href="/new" className={`${buttonClass("primary", "lg")} mt-6`}>
              Count a video
            </Link>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-medium">Example: Oak St, weekday morning</p>
              <p className="text-sm text-gray-500">Cars, 15-minute intervals</p>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
              <div className="rounded-md bg-gray-50 p-3">
                <dt className="text-gray-600">Total</dt>
                <dd className="tabular mt-1 text-xl font-semibold">{(sampleNorth + sampleSouth).toLocaleString("en-US")}</dd>
              </div>
              <div className="rounded-md bg-gray-50 p-3">
                <dt className="text-gray-600">Northbound</dt>
                <dd className="tabular mt-1 text-xl font-semibold">{sampleNorth}</dd>
              </div>
              <div className="rounded-md bg-gray-50 p-3">
                <dt className="text-gray-600">Southbound</dt>
                <dd className="tabular mt-1 text-xl font-semibold">{sampleSouth}</dd>
              </div>
            </dl>
            <div className="mt-4">
              <IntervalChart bins={sampleBins} unit="cars" title="Example chart of cars counted every 15 minutes from 7:00 to 9:00 AM" />
            </div>
            <p className="mt-2 text-sm text-gray-600">Busiest hour: 7:30 to 8:30 AM, 426 cars.</p>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-16 border-y border-gray-200 bg-gray-50" aria-labelledby="how-heading">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
          <h2 id="how-heading" className="text-2xl font-semibold tracking-tight">
            How it works
          </h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-lg border border-gray-200 bg-white p-5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">{i + 1}</span>
                <h3 className="mt-3 font-semibold">{s.title}</h3>
                <p className="mt-1.5 text-gray-700">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12 sm:py-16" aria-labelledby="uses-heading">
        <h2 id="uses-heading" className="text-2xl font-semibold tracking-tight">
          What people count
        </h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {USE_CASES.map((u) => (
            <Link key={u.slug} href={`/uses/${u.slug}`} className="group rounded-lg border border-gray-200 p-5 hover:border-gray-300 hover:bg-gray-50">
              <h3 className="font-semibold group-hover:text-accent">{u.short}</h3>
              <p className="mt-1.5 text-sm text-gray-700">{u.targets.join(", ")}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="border-y border-gray-200 bg-gray-50" aria-labelledby="price-heading">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:py-16 md:grid-cols-2 md:items-center">
          <div>
            <h2 id="price-heading" className="text-2xl font-semibold tracking-tight">
              Pay for the video you count
            </h2>
            <p className="mt-3 text-gray-700">
              Try {PLANS.free.monthlyMinutes} minutes free each month. After that, pay {PAY_PER_VIDEO.centsPerMinute}¢ per minute of video with
              no subscription, or choose a plan from {formatCents(PLANS.starter.priceCents)} a month.
            </p>
            <Link href="/pricing" className={`${buttonClass("secondary", "md")} mt-6`}>
              See pricing
            </Link>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-5">
            <p className="text-sm text-gray-600">For example, a 2-hour traffic video</p>
            <p className="mt-1 text-3xl font-semibold">{formatCents(120 * PAY_PER_VIDEO.centsPerMinute)}</p>
            <p className="mt-1 text-sm text-gray-600">
              Pay once, or use 120 of the {PLANS.starter.monthlyMinutes} minutes in a Starter plan.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-12 sm:py-16" aria-labelledby="faq-heading">
        <h2 id="faq-heading" className="text-2xl font-semibold tracking-tight">
          Questions
        </h2>
        <div className="mt-6 divide-y divide-gray-200 border-y border-gray-200">
          {FAQS.slice(0, 5).map((f) => (
            <details key={f.q} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {f.q}
                <span className="text-gray-400 group-open:rotate-45" aria-hidden="true">
                  +
                </span>
              </summary>
              <p className="mt-2 text-gray-700">{f.a}</p>
            </details>
          ))}
        </div>
        <Link href="/faq" className="mt-4 inline-block text-accent hover:underline">
          All questions
        </Link>
      </section>

      <section className="border-t border-gray-200 bg-gray-50">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-4 px-4 py-12 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold">Have a video to count?</h2>
            <p className="mt-1 text-gray-700">Your first minute is free. No card needed.</p>
          </div>
          <Link href="/new" className={buttonClass("primary", "lg")}>
            Count a video
          </Link>
        </div>
      </section>
    </>
  );
}

const Check = () => (
  <svg viewBox="0 0 16 16" className="mt-1 h-4 w-4 shrink-0 text-accent" aria-hidden="true">
    <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
