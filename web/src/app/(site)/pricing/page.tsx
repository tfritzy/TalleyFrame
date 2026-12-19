import type { Metadata } from "next";
import Link from "next/link";
import { PlanCards } from "@/components/marketing/plan-cards";
import { FREE_MONTHLY_MINUTES, GUEST_RETENTION_HOURS, HIGH_ACCURACY_MULTIPLIER, chargeFor, formatCents, quote } from "@/lib/core/plans";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Your first hour of video each month is free. After that, Tallyframe costs $2 per hour of video, with no subscription.",
};

const price = (minutes: number, detail: "standard" | "high", free: number) => {
  const c = chargeFor(quote(minutes * 60, detail).billableTenths, free * 10);
  return c.cents === 0 ? "Free" : formatCents(c.cents);
};

const EXAMPLES: { what: string; minutes: number; detail: "standard" | "high" }[] = [
  { what: "A 20-minute clip", minutes: 20, detail: "standard" },
  { what: "A 2-hour morning peak", minutes: 120, detail: "standard" },
  { what: "A full day, 24 hours", minutes: 24 * 60, detail: "standard" },
  { what: "1 hour of small or distant objects", minutes: 60, detail: "high" },
];

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Pricing</h1>
        <p className="mt-3 text-lg text-gray-600">You pay for the hours of video you count, and your first hour each month is free.</p>
      </div>

      <div className="mt-10">
        <PlanCards />
      </div>

      <section className="mx-auto mt-14 max-w-3xl">
        <h2 className="text-xl font-semibold">What things cost</h2>
        <p className="mt-2 text-gray-600">
          You pay for the length of the part of the video you count. Counting small or distant objects looks at every frame at twice the resolution, so it counts as {HIGH_ACCURACY_MULTIPLIER} times the length.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[28rem] text-left text-sm">
            <thead className="border-b border-gray-300 text-gray-600">
              <tr>
                <th className="py-2 pr-4 font-medium">Video</th>
                <th className="py-2 pr-4 font-medium">With your free hour</th>
                <th className="py-2 font-medium">Free hour used up</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {EXAMPLES.map((e) => (
                <tr key={e.what}>
                  <td className="py-2 pr-4">{e.what}</td>
                  <td className="py-2 pr-4 tabular-nums">{price(e.minutes, e.detail, FREE_MONTHLY_MINUTES)}</td>
                  <td className="py-2 tabular-nums">{price(e.minutes, e.detail, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-gray-600">The smallest charge is $1, for counts just over your free time.</p>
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
            <dd className="mt-1 text-gray-700">Your free time comes back and any payment is refunded automatically.</dd>
          </div>
          <div>
            <dt className="font-medium">Changing lines after a count</dt>
            <dd className="mt-1 text-gray-700">Free. Move or add lines and areas on the results page and the counts update right away.</dd>
          </div>
          <div>
            <dt className="font-medium">Your free hour</dt>
            <dd className="mt-1 text-gray-700">It resets on the first of each month and doesn&apos;t roll over.</dd>
          </div>
        </dl>
        <p className="mt-8 text-sm text-gray-600">
          More questions? See the{" "}
          <Link href="/faq" className="link">
            FAQ
          </Link>{" "}
          or email{" "}
          <a href="mailto:support@tallyframe.app" className="link">
            support@tallyframe.app
          </a>
          .
        </p>
      </section>
    </div>
  );
}
