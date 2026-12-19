"use client";

import { useEffect, useState } from "react";
import { CENTS_PER_HOUR, HIGH_ACCURACY_MULTIPLIER, formatCents, formatMinutes } from "@/lib/core/plans";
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

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      api<BillingInfo>("/api/v1/billing").then(
        (b) => {
          if (cancelled) return;
          setBilling(b);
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

  const go = async (key: string, body: unknown, path: string) => {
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

  const pct = billing.includedMinutes > 0 ? Math.min(100, (billing.usedMinutes / billing.includedMinutes) * 100) : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
      {error && <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <section className={`${cardClass} p-5 sm:p-6`}>
        <p className="text-sm text-gray-600">Free this month</p>
        {billing.unlimited ? (
          <p className="mt-1 text-xl font-semibold">Your counts are free</p>
        ) : (
          <>
            <p className="mt-1 text-xl font-semibold">{formatMinutes(billing.remainingMinutes)} left</p>
            <div className="mt-4">
              <div className="flex justify-between text-sm">
                <span className="text-gray-700">
                  {billing.usedMinutes >= billing.includedMinutes
                    ? "All free minutes used"
                    : `${formatMinutes(billing.usedMinutes)} of ${formatMinutes(billing.includedMinutes)} used`}
                </span>
                <span className="text-gray-500">Resets {formatDay(billing.periodEnd)}</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-200">
                <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
              </div>
              {billing.extraMinutes > 0 && <p className="mt-2 text-sm text-gray-700">Plus {formatMinutes(billing.extraMinutes)} of credit, used after your free hour.</p>}
            </div>
          </>
        )}
      </section>

      <section className={`${cardClass} p-5 sm:p-6`}>
        <h2 className="text-base font-semibold">Pricing</h2>
        <dl className="mt-3 divide-y divide-gray-200 text-sm">
          {[
            ["First hour each month", "Free"],
            ["After that", `${formatCents(CENTS_PER_HOUR)} per hour of video`],
            ["Small or distant objects", `${HIGH_ACCURACY_MULTIPLIER}× the length`],
            ["Longest count", "24 hours"],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2">
              <dt className="text-gray-600">{k}</dt>
              <dd className="font-medium text-gray-900">{v}</dd>
            </div>
          ))}
        </dl>
        {billing.hasPayments && (
          <button type="button" className={`${buttonClass("secondary", "sm")} mt-4`} disabled={busy !== null} onClick={() => go("portal", {}, "/api/v1/billing/portal")}>
            {busy === "portal" ? "Opening…" : "Receipts and payment details"}
          </button>
        )}
      </section>
    </div>
  );
};
