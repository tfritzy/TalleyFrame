"use client";

import Link from "next/link";
import { useState } from "react";
import { PAID_PLANS, PLANS, formatCents, type BillingInterval } from "@/lib/core/plans";
import { buttonClass, cardClass } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

const Check = () => (
  <svg viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 flex-none text-accent" aria-hidden="true">
    <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="m3.5 8.5 3 3 6-7" />
  </svg>
);

const Feature = ({ children }: { children: React.ReactNode }) => (
  <li className="flex gap-2">
    <Check />
    <span>{children}</span>
  </li>
);

export const PlanCards = () => {
  const [interval, setInterval] = useState<BillingInterval>("month");
  const signedIn = Boolean(authClient.useSession().data?.user);
  const free = PLANS.free;
  return (
    <div>
      <div className="flex justify-center">
        <div className="inline-flex rounded-md border border-gray-300 bg-white p-0.5 text-sm" role="group" aria-label="Billing period">
          {(["month", "year"] as const).map((i) => (
            <button
              key={i}
              type="button"
              aria-pressed={interval === i}
              onClick={() => setInterval(i)}
              className={`h-9 rounded px-4 ${interval === i ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}
            >
              {i === "month" ? "Monthly" : "Yearly, 2 months free"}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className={`${cardClass} flex flex-col p-6`}>
          <h3 className="font-semibold">{free.name}</h3>
          <p className="mt-1 text-sm text-gray-600">{free.blurb}</p>
          <p className="mt-4">
            <span className="text-3xl font-semibold">$0</span>
          </p>
          <ul className="mt-4 flex-1 space-y-2 text-sm text-gray-700">
            <Feature>{free.monthlyMinutes} minutes of video a month</Feature>
            <Feature>Videos up to 15 minutes</Feature>
            <Feature>Pay for longer videos one at a time</Feature>
            <Feature>Full results, playback and CSV</Feature>
          </ul>
          <Link href="/new" className={`${buttonClass("secondary", "md")} mt-6 w-full`}>
            Try it free
          </Link>
        </div>
        {PAID_PLANS.map((id) => {
          const p = PLANS[id];
          const price = interval === "year" ? p.yearlyPriceCents : p.priceCents;
          const featured = id === "starter";
          return (
            <div key={id} className={`${cardClass} relative flex flex-col p-6 ${featured ? "border-accent ring-1 ring-accent" : ""}`}>
              {featured && <span className="absolute -top-3 left-6 rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-white">Recommended</span>}
              <h3 className="font-semibold">{p.name}</h3>
              <p className="mt-1 text-sm text-gray-600">{p.blurb}</p>
              <p className="mt-4">
                <span className="text-3xl font-semibold">{formatCents(price)}</span>
                <span className="text-gray-600"> a {interval}</span>
              </p>
              {interval === "year" && <p className="text-sm text-gray-600">{formatCents(Math.round(price / 12))} a month, billed yearly</p>}
              <ul className="mt-4 flex-1 space-y-2 text-sm text-gray-700">
                <Feature>{p.monthlyMinutes.toLocaleString("en-US")} minutes of video a month</Feature>
                <Feature>Videos up to {p.maxVideoSeconds / 3600} hours long</Feature>
                <Feature>{p.concurrentJobs} counts at once</Feature>
                <Feature>Buy extra minutes any time</Feature>
                <Feature>API access</Feature>
              </ul>
              <Link href={signedIn ? "/app/billing" : `/sign-up?next=${encodeURIComponent("/app/billing")}`} className={`${buttonClass(featured ? "primary" : "secondary", "md")} mt-6 w-full`}>
                Choose {p.name}
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
};
