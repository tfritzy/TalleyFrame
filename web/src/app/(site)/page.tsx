import Link from "next/link";
import { HomeDropzone } from "@/components/home-dropzone";
import { IntervalChart, type ChartBin } from "@/components/interval-chart";
import { DemoFrame } from "@/components/marketing/demo-frame";
import { DIRECTION_COLORS } from "@/components/region-colors";
import { DirectionRows, LineFrame } from "@/components/results/direction-summary";
import { buttonClass, cardClass } from "@/components/ui";
import { byCategory, overall, percent } from "@/lib/core/benchmark";
import { directionWords } from "@/components/direction-arrow";
import { DEMO } from "@/lib/content/demo";
import { FAQS } from "@/lib/content/faq";
import { USE_CASES } from "@/lib/content/use-cases";
import { PAY_PER_VIDEO, PLANS, formatCents } from "@/lib/core/plans";
import { loadBenchmark } from "@/lib/server/benchmark";

export const dynamic = "force-dynamic";

const demoBins: ChartBin[] = Array.from({ length: 10 }, (_, i) => {
  const inBin = DEMO.events.filter(([t]) => Math.min(9, Math.floor(t / 120)) === i);
  const down = inBin.filter(([, d]) => d === "f").length;
  const up = inBin.length - down;
  return {
    label: `${i * 2}:00`,
    total: inBin.length,
    parts: [
      { name: directionWords(DEMO.heading.forward), value: down, color: DIRECTION_COLORS.forward },
      { name: directionWords(DEMO.heading.backward), value: up, color: DIRECTION_COLORS.backward },
    ],
  };
});

const HOME_FAQ_QUESTIONS = [
  "What can Tallyframe count?",
  "How accurate are the counts?",
  "Do I need an account?",
  "Is my video private?",
  "Which video files work?",
  "What happens if a count fails?",
];

const HOME_FAQS = HOME_FAQ_QUESTIONS.flatMap((q) => FAQS.filter((f) => f.q === q));

const STEPS = [
  {
    title: "Upload your video",
    text: "Security cameras, phones, dashcams and traffic cameras all work, as long as the camera holds still. MP4, MOV and most other files.",
  },
  {
    title: "Draw a line",
    text: "Put a line across the road, doorway or path, and pick what to count. We show what we find in a few seconds of your video before you pay anything.",
  },
  {
    title: "Get your report",
    text: "Totals by direction, type and time, with every count marked in the video so you can check it. Download a CSV or a PDF to share.",
  },
];

export default async function HomePage() {
  const bench = await loadBenchmark().catch(() => null);
  const clips = bench?.clips ?? [];
  const all = clips.length ? overall(clips) : null;
  const groups = clips.length ? byCategory(clips).sort((a, b) => b.accuracy - a.accuracy) : [];

  return (
    <>
      <section className="border-b border-gray-200">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-10 sm:py-16 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
          <div>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight text-gray-900 sm:text-5xl">Count the cars and people in your video</h1>
            <p className="mt-5 text-lg text-gray-700">
              Upload footage from a security camera, phone or traffic camera and draw a line. Tallyframe counts the vehicles and people that cross it, by direction,
              type and time of day.
            </p>
            <div className="mt-7 grid gap-3 sm:flex">
              <Link href="/new" className={buttonClass("primary", "lg")}>
                Count a video
              </Link>
              <Link href="/demo" className={buttonClass("secondary", "lg")}>
                See an example report
              </Link>
            </div>
            <p className="mt-4 text-sm text-gray-600">Count {PLANS.free.monthlyMinutes} minutes of video free every month. No card needed.</p>
          </div>
          <DemoFrame />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:py-20" aria-labelledby="report-heading">
        <div className="max-w-2xl">
          <h2 id="report-heading" className="text-3xl font-semibold tracking-tight">
            A report you can check
          </h2>
          <p className="mt-3 text-lg text-gray-700">
            Every number comes with the video and a box around each thing counted. Tap any count to watch it cross. These figures are from the example report.
          </p>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div className={`${cardClass} p-5`}>
            <p className="text-sm font-medium text-gray-600">Total</p>
            <p className="tabular mt-2 text-6xl font-semibold leading-none tracking-tight">{DEMO.total}</p>
            <p className="mt-2 text-gray-700">Vehicles crossed the line</p>
            <ul className="mt-5 space-y-2.5 border-t border-gray-100 pt-4">
              {DEMO.types.map((t) => (
                <li key={t.label}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="text-gray-700">{t.label}</span>
                    <span className="tabular font-semibold">{t.value}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                    <div className="h-full rounded-full bg-gray-800" style={{ width: `${(t.value / DEMO.total) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className={`${cardClass} p-5`}>
            <p className="text-sm font-medium text-gray-600">By direction</p>
            <div className="mt-3">
              <LineFrame image={DEMO.image} aspect={DEMO.aspect} line={DEMO.line} forward={DEMO.forward} backward={DEMO.backward} heading={DEMO.heading} at={0.86} />
            </div>
            <div className="mt-4">
              <DirectionRows aspect={DEMO.aspect} line={DEMO.line} forward={DEMO.forward} backward={DEMO.backward} heading={DEMO.heading} />
            </div>
          </div>
          <div className={`${cardClass} p-5 md:col-span-2 lg:col-span-1`}>
            <p className="text-sm font-medium text-gray-600">Over time</p>
            <p className="mt-1 text-sm text-gray-600">Vehicles every 2 minutes</p>
            <div className="mt-3">
              <IntervalChart bins={demoBins} unit="vehicles" height={200} title="Chart of vehicles counted every 2 minutes in the example video" />
            </div>
          </div>
        </div>
        <Link href="/demo" className={`${buttonClass("secondary", "md")} mt-6`}>
          Open the full example report
        </Link>
      </section>

      <section id="how-it-works" className="scroll-mt-16 border-y border-gray-200 bg-paper" aria-labelledby="how-heading">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <h2 id="how-heading" className="text-3xl font-semibold tracking-tight">
            How it works
          </h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="tabular flex h-9 w-9 items-center justify-center rounded-full bg-ink text-sm font-semibold text-white">{i + 1}</span>
                <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
                <p className="mt-1.5 text-gray-700">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {all && (
        <section className="mx-auto max-w-6xl px-4 py-14 sm:py-20" aria-labelledby="accuracy-heading">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:items-start">
            <div>
              <h2 id="accuracy-heading" className="text-3xl font-semibold tracking-tight">
                How accurate it is
              </h2>
              <p className="mt-3 text-lg text-gray-700">
                We checked Tallyframe against {all.videos} test videos with {all.truth} crossings between them. Here is how close it came, including where it falls
                short.
              </p>
              <Link href="/benchmark" className={`${buttonClass("secondary", "md")} mt-6`}>
                See every test video
              </Link>
            </div>
            <ul className={`${cardClass} divide-y divide-gray-100`}>
              {groups.map((g) => (
                <li key={g.key} className="flex items-center gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-gray-900">{g.label}</p>
                    <p className="text-sm text-gray-600">
                      {g.videos} {g.videos === 1 ? "video" : "videos"}, {g.truth} crossings
                    </p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
                      <div className={`h-full rounded-full ${g.accuracy >= 0.9 ? "bg-gray-800" : "bg-amber-500"}`} style={{ width: `${g.accuracy * 100}%` }} />
                    </div>
                  </div>
                  <p className="tabular w-16 text-right text-2xl font-semibold">{percent(g.accuracy)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="border-y border-gray-200 bg-paper" aria-labelledby="uses-heading">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <h2 id="uses-heading" className="text-3xl font-semibold tracking-tight">
            What you can count
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {USE_CASES.map((u) => (
              <Link key={u.slug} href={`/uses/${u.slug}`} className={`${cardClass} group p-5 hover:border-gray-400`}>
                <h3 className="font-semibold group-hover:underline">{u.short}</h3>
                <p className="mt-1.5 text-sm text-gray-700">{u.targets.join(", ")}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:py-20 md:grid-cols-2 md:items-center" aria-labelledby="price-heading">
        <div>
          <h2 id="price-heading" className="text-3xl font-semibold tracking-tight">
            Pay for the video you count
          </h2>
          <p className="mt-3 text-lg text-gray-700">
            Free accounts get {PLANS.free.monthlyMinutes} minutes of video a month. After that, pay {PAY_PER_VIDEO.centsPerMinute}¢ a minute with no subscription, or
            pick a plan from {formatCents(PLANS.starter.priceCents)} a month.
          </p>
          <Link href="/pricing" className={`${buttonClass("secondary", "md")} mt-6`}>
            See pricing
          </Link>
        </div>
        <div className={`${cardClass} p-6`}>
          <p className="text-sm text-gray-600">A 2-hour traffic video</p>
          <p className="tabular mt-1 text-4xl font-semibold">{formatCents(120 * PAY_PER_VIDEO.centsPerMinute)}</p>
          <p className="mt-2 text-sm text-gray-600">Paid once, or 120 of the {PLANS.starter.monthlyMinutes} minutes in a Starter plan.</p>
        </div>
      </section>

      <section className="border-t border-gray-200" aria-labelledby="faq-heading">
        <div className="mx-auto max-w-3xl px-4 py-14 sm:py-20">
          <h2 id="faq-heading" className="text-3xl font-semibold tracking-tight">
            Questions
          </h2>
          <div className="mt-6 divide-y divide-gray-200 border-y border-gray-200">
            {HOME_FAQS.map((f) => (
              <details key={f.q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <span className="text-xl leading-none text-gray-400 transition-transform group-open:rotate-45" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="mt-2 text-gray-700">{f.a}</p>
              </details>
            ))}
          </div>
          <Link href="/faq" className="link mt-4 inline-block text-gray-900">
            All questions
          </Link>
        </div>
      </section>

      <section className="bg-ink text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:py-16 md:grid-cols-2 md:items-center">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Have a video to count?</h2>
            <p className="mt-3 text-lg text-gray-300">Drop it here to start. You see what Tallyframe finds before anything is counted.</p>
          </div>
          <div className="rounded-xl bg-white p-2 text-gray-900">
            <HomeDropzone />
          </div>
        </div>
      </section>
    </>
  );
}
