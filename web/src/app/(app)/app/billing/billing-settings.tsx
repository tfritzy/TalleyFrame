"use client";

import { useEffect, useState } from "react";
import { MINUTE_PACKS, PAID_PLANS, PLANS, formatCents, formatMinutes, type BillingInterval, type PlanId } from "@/lib/core/plans";
import { api, errorMessage } from "@/lib/client/api";
import type { BillingInfo } from "@/lib/client/types";
import { buttonClass, cardClass } from "@/components/ui";

interface Props {
  status: string | null;
  sessionId: string | null;
}

const formatDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export const BillingSettings = ({ status, sessionId }: Props) => {
  const [billing, setBilling] = useState<BillingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [interval, setInterval] = useState<BillingInterval>("month");

  useEffect(() => {
    let cancelled = false;
    let tries = 0;
    const load = () => {
      api<BillingInfo>("/api/v1/billing").then(
        (b) => {
          if (cancelled) return;
          setBilling(b);
          if (status === "subscribed" && b.plan === "free" && tries++ < 10) setTimeout(load, 2000);
        },
        (e: unknown) => {
          if (!cancelled) setError(errorMessage(e));
        },
      );
    };
    if (sessionId) {
      api("/api/v1/checkout/confirm", { method: "POST", json: { sessionId } })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) load();
        });
    } else {
      load();
    }
    return () => {
      cancelled = true;
    };
  }, [status, sessionId]);

  const go = async (key: string, body: unknown, path = "/api/v1/checkout") => {
    setBusy(key);
    setError(null);
    try {
      const { url } = await api<{ url: string }>(path, { method: "POST", json: body });
      window.location.assign(url);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  };

  if (!billing) {
    return <p className="text-gray-600">{error ?? "Loading…"}</p>;
  }

  const plan = PLANS[billing.plan];
  const pct = billing.includedMinutes > 0 ? Math.min(100, (billing.usedMinutes / billing.includedMinutes) * 100) : 0;
  const subscribed = billing.plan !== "free";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
      {status === "subscribed" && subscribed && <p className="rounded-md bg-green-50 px-4 py-3 text-sm text-green-900">You&apos;re on the {plan.name} plan. Thanks!</p>}
      {status === "minutes" && <p className="rounded-md bg-green-50 px-4 py-3 text-sm text-green-900">Your minutes were added. They don&apos;t expire.</p>}
      {error && <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <section className={`${cardClass} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-gray-600">Your plan</p>
            <p className="mt-0.5 text-xl font-semibold">
              {plan.name}
              {subscribed && billing.interval && (
                <span className="ml-2 text-base font-normal text-gray-600">
                  {formatCents(billing.interval === "year" ? plan.yearlyPriceCents : plan.priceCents)} a {billing.interval}
                </span>
              )}
            </p>
            {billing.cancelAtPeriodEnd && <p className="mt-1 text-sm text-amber-800">Ends on {formatDay(billing.periodEnd)}. You won&apos;t be charged again.</p>}
            {billing.status === "past_due" && <p className="mt-1 text-sm text-red-700">Your last payment didn&apos;t go through. Update your card to keep your plan.</p>}
          </div>
          {subscribed && (
            <button type="button" className={buttonClass("secondary", "sm")} disabled={busy !== null} onClick={() => go("portal", {}, "/api/v1/billing/portal")}>
              {busy === "portal" ? "Opening…" : "Manage plan and invoices"}
            </button>
          )}
        </div>
        <div className="mt-5">
          <div className="flex justify-between text-sm">
            <span className="text-gray-700">
              {formatMinutes(billing.usedMinutes)} of {formatMinutes(billing.includedMinutes)} used
            </span>
            <span className="text-gray-500">Resets {formatDay(billing.periodEnd)}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-200">
            <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
          </div>
          {billing.extraMinutes > 0 && (
            <p className="mt-2 text-sm text-gray-700">Plus {formatMinutes(billing.extraMinutes)} you bought, used after your plan&apos;s minutes.</p>
          )}
        </div>
      </section>

      {!subscribed && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Choose a plan</h2>
            <div className="inline-flex rounded-md border border-gray-300 p-0.5 text-sm" role="group" aria-label="Billing period">
              {(["month", "year"] as const).map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={interval === i}
                  onClick={() => setInterval(i)}
                  className={`h-8 rounded px-3 ${interval === i ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}
                >
                  {i === "month" ? "Monthly" : "Yearly, 2 months free"}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {PAID_PLANS.map((id: PlanId) => {
              const p = PLANS[id];
              const price = interval === "year" ? p.yearlyPriceCents : p.priceCents;
              return (
                <div key={id} className={`${cardClass} flex flex-col p-5`}>
                  <p className="font-semibold">{p.name}</p>
                  <p className="mt-2">
                    <span className="text-3xl font-semibold">{formatCents(price)}</span>
                    <span className="text-gray-600"> a {interval}</span>
                  </p>
                  <ul className="mt-3 flex-1 space-y-1 text-sm text-gray-700">
                    <li>{p.monthlyMinutes.toLocaleString("en-US")} minutes of video a month</li>
                    <li>Videos up to {p.maxVideoSeconds / 3600} hours long</li>
                    <li>{p.concurrentJobs} counts at once</li>
                    <li>Buy more minutes any time</li>
                  </ul>
                  <button
                    type="button"
                    className={`${buttonClass(id === "starter" ? "primary" : "secondary", "md")} mt-4 w-full`}
                    disabled={busy !== null}
                    onClick={() => go(id, { kind: "subscription", plan: id, interval })}
                  >
                    {busy === id ? "Opening checkout…" : `Choose ${p.name}`}
                  </button>
                </div>
              );
            })}
          </div>
          <p className="text-sm text-gray-600">You can cancel any time. Unused minutes don&apos;t roll over.</p>
        </section>
      )}

      {plan.canBuyMinutes && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Buy more minutes</h2>
          <p className="text-sm text-gray-600">Bought minutes don&apos;t expire and are used after your plan&apos;s minutes run out.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {MINUTE_PACKS.map((pack) => (
              <button
                key={pack.id}
                type="button"
                className={`${cardClass} p-4 text-left hover:border-gray-300 hover:bg-gray-50 disabled:opacity-50`}
                disabled={busy !== null}
                onClick={() => go(pack.id, { kind: "minutes", pack: pack.id })}
              >
                <p className="font-semibold">{pack.minutes.toLocaleString("en-US")} minutes</p>
                <p className="mt-1 text-gray-700">{busy === pack.id ? "Opening checkout…" : formatCents(pack.priceCents)}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {!subscribed && (
        <p className="text-sm text-gray-600">
          No plan needed for a one-off: when you start a count that&apos;s over your free minutes, you can pay for just that video at 5¢ a minute.
        </p>
      )}
    </div>
  );
};
