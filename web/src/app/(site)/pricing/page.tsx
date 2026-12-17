import type { Metadata } from "next";
import Link from "next/link";
import { PlanCards } from "@/components/marketing/plan-cards";
import { buttonClass, cardClass } from "@/components/ui";
import { GUEST_RETENTION_HOURS, HIGH_ACCURACY_MULTIPLIER, MINUTE_PACKS, PAY_PER_VIDEO, formatCents } from "@/lib/core/plans";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Start free with 15 minutes a month. Pay 5¢ a minute for a single video, or choose a plan from $14 a month.",
};

const payPrice = (minutes: number) => formatCents(Math.max(PAY_PER_VIDEO.minimumCents, Math.ceil(minutes * PAY_PER_VIDEO.centsPerMinute)));

const EXAMPLES = [
  { what: "A 10-minute clip", minutes: 10 },
  { what: "A 1-hour traffic count", minutes: 60 },
  { what: "A 2-hour morning peak", minutes: 120 },
  { what: "A 1-hour count of small or distant objects", minutes: 60 * HIGH_ACCURACY_MULTIPLIER },
];

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Pricing</h1>
        <p className="mt-3 text-lg text-gray-600">You pay for the minutes of video you count. Start free, pay for a single video, or pick a plan if you count often.</p>
      </div>

      <div className="mt-10">
        <PlanCards />
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <section className={`${cardClass} p-6`}>
          <h2 className="font-semibold">Pay for one video</h2>
          <p className="mt-1 text-sm text-gray-600">No plan needed. Pay when you start the count.</p>
          <p className="mt-4">
            <span className="text-3xl font-semibold">{PAY_PER_VIDEO.centsPerMinute}¢</span>
            <span className="text-gray-600"> a minute of video</span>
          </p>
          <p className="mt-1 text-sm text-gray-600">
            {formatCents(PAY_PER_VIDEO.minimumCents)} minimum, videos up to 2 hours.
          </p>
          <Link href="/new" className={`${buttonClass("secondary", "md")} mt-5`}>
            Count a video
          </Link>
        </section>
        <section className={`${cardClass} p-6`}>
          <h2 className="font-semibold">Extra minutes for plans</h2>
          <p className="mt-1 text-sm text-gray-600">Top up any time. Bought minutes never expire.</p>
          <ul className="mt-4 divide-y divide-gray-200 text-sm">
            {MINUTE_PACKS.map((p) => (
              <li key={p.id} className="flex justify-between py-2">
                <span>{p.minutes.toLocaleString("en-US")} minutes</span>
                <span className="font-medium">{formatCents(p.priceCents)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="mx-auto mt-14 max-w-3xl">
        <h2 className="text-xl font-semibold">What things cost</h2>
        <p className="mt-2 text-gray-600">
          Minutes are the length of the part of the video you count. Counting small or distant objects looks at every frame at twice the resolution and uses {HIGH_ACCURACY_MULTIPLIER} times the minutes.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[28rem] text-left text-sm">
            <thead className="border-b border-gray-300 text-gray-600">
              <tr>
                <th className="py-2 pr-4 font-medium">Video</th>
                <th className="py-2 pr-4 font-medium">Minutes used</th>
                <th className="py-2 font-medium">Paid on its own</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {EXAMPLES.map((e) => (
                <tr key={e.what}>
                  <td className="py-2 pr-4">{e.what}</td>
                  <td className="py-2 pr-4 tabular-nums">{e.minutes}</td>
                  <td className="py-2 tabular-nums">{payPrice(e.minutes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-gray-600">Starter&apos;s 400 minutes cover about six and a half hours of video a month, or a little over two hours with Small or distant objects turned on.</p>
      </section>

      <section className="mx-auto mt-14 max-w-3xl">
        <h2 className="text-xl font-semibold">Good to know</h2>
        <dl className="mt-4 space-y-5 text-sm">
          <div>
            <dt className="font-medium">How long we keep things</dt>
            <dd className="mt-1 text-gray-700">
              With an account, we keep your video and its playback for 30 days and your counts until you delete them. Videos uploaded without an account are deleted after {GUEST_RETENTION_HOURS} hours.
            </dd>
          </div>
          <div>
            <dt className="font-medium">If a count fails</dt>
            <dd className="mt-1 text-gray-700">Your minutes come back or your payment is refunded automatically.</dd>
          </div>
          <div>
            <dt className="font-medium">Changing lines after a count</dt>
            <dd className="mt-1 text-gray-700">Free. Move or add lines and areas on the results page and the counts update right away.</dd>
          </div>
          <div>
            <dt className="font-medium">Cancelling</dt>
            <dd className="mt-1 text-gray-700">Cancel any time from Billing. Your plan runs to the end of the period you paid for. Plan minutes reset each month and don&apos;t roll over.</dd>
          </div>
        </dl>
        <p className="mt-8 text-sm text-gray-600">
          More questions? See the{" "}
          <Link href="/faq" className="text-accent hover:underline">
            FAQ
          </Link>{" "}
          or email{" "}
          <a href="mailto:support@tallyframe.app" className="text-accent hover:underline">
            support@tallyframe.app
          </a>
          .
        </p>
      </section>
    </div>
  );
}
