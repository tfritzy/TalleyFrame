import Link from "next/link";
import { BrandMark } from "@/components/brand/brand-logo";
import { HeroFrame } from "@/components/brand/hero-frame";
import { MarketingHeader } from "@/components/brand/marketing-header";
import { PAY_PER_VIDEO, PLANS, formatCents } from "@/lib/core/plans";

const USES = [
  { title: "Shops", text: "How many people came in on Saturday, hour by hour." },
  { title: "Traffic studies", text: "Cars each way in 15-minute counts, ready for the report." },
  { title: "Events", text: "How many people came through each gate, and when." },
  { title: "Parking", text: "Cars in and out of the lot across the day." },
];

const QUESTIONS = [
  {
    q: "Is my video private?",
    a: "Yes. Only you can see your video and results unless you turn on a share link. We don't use your video to train models, and the video is deleted after 30 days.",
  },
  { q: "How long does it take?", a: "Usually about 10 minutes for an hour of video. You can close the page and we'll email you when it's done." },
  { q: "Which files work?", a: "MP4, MOV and most other common formats from phones, dashcams and security cameras, up to 8 GB and 2 hours long." },
];

export default function LandingPreview() {
  return (
    <>
      <MarketingHeader />
      <main className="flex-1">
        <section className="mx-auto grid max-w-6xl gap-8 px-4 pb-14 pt-10 sm:pt-16 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:gap-12">
          <div>
            <h1 className="text-[2.5rem] font-semibold leading-[1.08] tracking-tight text-gray-900 sm:text-6xl">Count what crosses the line.</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-gray-700">
              Upload a video from any camera and draw a line. Tallyframe counts the cars, people and bikes that cross it, each way, and shows you every one so you can check.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/new" className="flex h-12 items-center rounded-md bg-accent px-5 text-base font-semibold hover:bg-accent-dark">
                Count a video
              </Link>
              <Link href="/preview/report" className="flex h-12 items-center rounded-md border border-gray-300 bg-white px-5 text-base font-medium text-gray-900 hover:bg-gray-50">
                See a sample report
              </Link>
            </div>
            <p className="mt-4 text-sm text-gray-600">Your first minute is free. No card needed.</p>
          </div>
          <HeroFrame />
        </section>

        <section className="border-y border-gray-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
            <h2 className="text-3xl font-semibold tracking-tight">Three steps, a few minutes</h2>
            <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
              <li>
                <StepShot>
                  <div className="flex h-full flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 text-center">
                    <svg viewBox="0 0 24 24" className="h-8 w-8 text-gray-500" aria-hidden="true">
                      <path d="M12 16V5m0 0-4 4m4-4 4 4M5 19h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <p className="text-sm font-medium text-gray-800">store-entrance-saturday.mp4</p>
                    <div className="h-1.5 w-40 overflow-hidden rounded-full bg-gray-200">
                      <div className="h-full w-3/4 rounded-full bg-accent" />
                    </div>
                  </div>
                </StepShot>
                <StepText n={1} title="Upload your video" text="From a phone, a dashcam or a security camera. Long videos are fine." />
              </li>
              <li>
                <StepShot>
                  <div className="relative h-full overflow-hidden rounded-lg">
                    <img src="/hero-placeholder.jpg" alt="" className="h-full w-full object-cover" />
                    <svg viewBox="0 0 1600 900" className="absolute inset-0 h-full w-full" aria-hidden="true">
                      <line x1="1095" y1="560" x2="1095" y2="830" stroke="#1a1a17" strokeWidth="16" strokeLinecap="round" opacity="0.85" />
                      <line x1="1095" y1="560" x2="1095" y2="830" stroke="#f2a900" strokeWidth="10" strokeLinecap="round" />
                      <circle cx="1095" cy="560" r="26" fill="#fff" stroke="#1a1a17" strokeWidth="7" />
                      <circle cx="1095" cy="830" r="26" fill="#fff" stroke="#1a1a17" strokeWidth="7" />
                    </svg>
                  </div>
                </StepShot>
                <StepText n={2} title="Draw a line" text="Drag a line across the doorway, path or road. Pick what to count." />
              </li>
              <li>
                <StepShot>
                  <div className="flex h-full flex-col justify-between rounded-lg border border-gray-200 bg-white p-4">
                    <div>
                      <p className="tabular text-4xl font-semibold leading-none">84</p>
                      <p className="mt-1 text-sm text-gray-600">crossed the line</p>
                    </div>
                    <div className="space-y-2 text-sm">
                      <MiniBar label="Cars" value={62} share={0.74} />
                      <MiniBar label="People" value={22} share={0.26} />
                    </div>
                    <div className="flex h-10 items-end gap-[3px]">
                      {[3, 5, 4, 8, 12, 9, 6, 7, 11, 14, 10, 6, 5, 4, 7, 9, 6, 3].map((v, i) => (
                        <span key={i} className={`flex-1 rounded-sm ${i === 9 ? "bg-accent" : "bg-gray-400"}`} style={{ height: `${(v / 14) * 100}%` }} />
                      ))}
                    </div>
                  </div>
                </StepShot>
                <StepText n={3} title="Get your report" text="Totals each way, a timeline, and every count with a picture to check. Download a CSV or share a link." />
              </li>
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <h2 className="text-3xl font-semibold tracking-tight">Who uses it</h2>
          <div className="mt-8 grid gap-px overflow-hidden rounded-xl border border-gray-200 bg-gray-200 sm:grid-cols-2 lg:grid-cols-4">
            {USES.map((u) => (
              <div key={u.title} className="bg-white p-6">
                <h3 className="font-semibold text-gray-900">{u.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-gray-700">{u.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-y border-gray-200 bg-white">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:py-20 lg:grid-cols-[1fr_1.4fr] lg:items-center">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight">Tested against hand counts</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-gray-700">
                We count real videos by hand, then run Tallyframe on them the same way it runs on yours. The results, including where it does badly, are public.
              </p>
              <Link href="/accuracy" className="mt-5 inline-block font-medium text-accent underline underline-offset-4">
                See every test video
              </Link>
            </div>
            <dl className="grid grid-cols-3 gap-4">
              {[
                ["—%", "of crossings counted right"],
                ["—", "crossings counted by hand"],
                ["—", "test videos"],
              ].map(([v, l]) => (
                <div key={l} className="rounded-xl border border-gray-200 p-4 sm:p-5">
                  <dt className="order-2 mt-1 text-sm text-gray-600">{l}</dt>
                  <dd className="tabular text-3xl font-semibold sm:text-4xl">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <div className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">Pay for the minutes you count</h2>
              <p className="mt-2 text-[15px] text-gray-700">
                {PLANS.free.monthlyMinutes} minutes free each month, then {PAY_PER_VIDEO.centsPerMinute}¢ a minute with no subscription, or plans from{" "}
                {formatCents(PLANS.starter.priceCents)} a month.
              </p>
            </div>
            <Link href="/pricing" className="flex h-11 shrink-0 items-center justify-center rounded-md border border-gray-300 px-5 font-medium hover:bg-gray-50">
              See pricing
            </Link>
          </div>

          <h2 className="mt-16 text-3xl font-semibold tracking-tight">Questions</h2>
          <div className="mt-6 divide-y divide-gray-200 border-y border-gray-200">
            {QUESTIONS.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-medium">
                  {f.q}
                  <span className="text-xl text-gray-400 group-open:rotate-45" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-gray-700">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="bg-gray-900 text-white">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-14 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Have a video to count?</h2>
              <p className="mt-2 text-gray-300">Your first minute is free. No card needed.</p>
            </div>
            <Link href="/new" className="flex h-12 items-center rounded-md bg-accent px-5 text-base font-semibold text-gray-900 hover:bg-accent-dark">
              Count a video
            </Link>
          </div>
        </section>
      </main>
      <footer className="border-t border-gray-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-8 text-sm text-gray-600">
          <BrandMark className="h-5 w-5" />
          <Link href="/preview/report">Sample report</Link>
          <Link href="/accuracy">Accuracy</Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </div>
      </footer>
    </>
  );
}

const StepShot = ({ children }: { children: React.ReactNode }) => (
  <div className="aspect-[4/3] rounded-xl border border-gray-200 bg-gray-50 p-3">{children}</div>
);

const StepText = ({ n, title, text }: { n: number; title: string; text: string }) => (
  <div className="mt-4">
    <p className="text-sm font-semibold text-gray-500">Step {n}</p>
    <h3 className="mt-1 text-lg font-semibold">{title}</h3>
    <p className="mt-1 text-[15px] leading-relaxed text-gray-700">{text}</p>
  </div>
);

const MiniBar = ({ label, value, share }: { label: string; value: number; share: number }) => (
  <div>
    <div className="flex justify-between">
      <span className="text-gray-700">{label}</span>
      <span className="tabular font-semibold">{value}</span>
    </div>
    <div className="mt-1 h-1.5 rounded-full bg-gray-100">
      <div className="h-full rounded-full bg-gray-700" style={{ width: `${share * 100}%` }} />
    </div>
  </div>
);
