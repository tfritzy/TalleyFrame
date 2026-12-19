"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { directionNames } from "@/lib/core/counting";
import { formatMinutes } from "@/lib/core/plans";
import { capitalize, plural } from "@/lib/core/text";
import { api, errorMessage } from "@/lib/client/api";
import type { BillingInfo, CountInfo, CountStatus } from "@/lib/client/types";
import { buttonClass } from "@/components/ui";

const STATUS: Record<CountStatus, { label: string; tone: string }> = {
  draft: { label: "Not started", tone: "bg-gray-100 text-gray-700" },
  awaiting_payment: { label: "Waiting for payment", tone: "bg-amber-50 text-amber-800" },
  queued: { label: "Waiting to start", tone: "bg-blue-50 text-blue-800" },
  running: { label: "Counting", tone: "bg-blue-50 text-blue-800" },
  done: { label: "Done", tone: "bg-green-50 text-green-800" },
  failed: { label: "Didn't finish", tone: "bg-red-50 text-red-800" },
  canceled: { label: "Canceled", tone: "bg-gray-100 text-gray-700" },
};

const totalsLine = (c: CountInfo): string => {
  if (c.status !== "done") return c.targets.map((t) => capitalize(plural(t))).join(", ");
  if (c.locked) return "Confirm your email to see results";
  const regions = c.summary?.regions ?? [];
  if (regions.length === 1 && regions[0].kind === "line") {
    const r = regions[0];
    const line = c.regions.find((x) => x.id === r.id);
    if (line?.kind === "line" && r.total > 0) {
      const names = directionNames(line, c.width && c.height ? c.width / c.height : undefined, r.heading);
      return `${r.name}: ${r.total.toLocaleString("en-US")} (${r.forward.toLocaleString("en-US")} ${names.forward}, ${r.backward.toLocaleString("en-US")} ${names.backward})`;
    }
  }
  if (regions.length > 0) {
    const parts = regions.slice(0, 3).map((r) => `${r.name}: ${r.total.toLocaleString("en-US")}`);
    return regions.length > 3 ? `${parts.join(", ")} and ${regions.length - 3} more` : parts.join(", ");
  }
  const totals = Object.entries(c.summary?.totals ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([l, n]) => `${n.toLocaleString("en-US")} ${n === 1 ? l : plural(l)}`);
  return totals.length ? totals.join(", ") : "Nothing counted";
};

export const CountList = () => {
  const [counts, setCounts] = useState<CountInfo[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [billing, setBilling] = useState<BillingInfo | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<{ counts: CountInfo[]; nextCursor: string | null }>("/api/v1/counts").then(
      (res) => {
        if (cancelled) return;
        setCounts(res.counts);
        setCursor(res.nextCursor);
      },
      (e: unknown) => {
        if (!cancelled) setError(errorMessage(e));
      },
    );
    api<BillingInfo>("/api/v1/billing").then(
      (b) => {
        if (!cancelled) setBilling(b);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const more = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const res = await api<{ counts: CountInfo[]; nextCursor: string | null }>(`/api/v1/counts?cursor=${encodeURIComponent(cursor)}`);
      setCounts((c) => [...(c ?? []), ...res.counts]);
      setCursor(res.nextCursor);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const used = billing ? billing.usedMinutes : 0;
  const included = billing ? billing.includedMinutes : 0;
  const pct = included > 0 ? Math.min(100, (used / included) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Your counts</h1>
        {billing && (
          <div className="w-full max-w-xs text-sm sm:w-72">
            <div className="flex justify-between text-gray-700">
              <span>
                {billing.unlimited ? "Free counting" : `${formatMinutes(billing.remainingMinutes)} free this month`}
              </span>
              <Link href="/app/billing" className="link">
                Billing
              </Link>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200" role="meter" aria-valuenow={used} aria-valuemin={0} aria-valuemax={included} aria-label="Minutes used">
              <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {used >= included ? "All free minutes used" : `${formatMinutes(used)} of ${formatMinutes(included)} used`}
              {billing.extraMinutes > 0 ? `, plus ${formatMinutes(billing.extraMinutes)} of credit` : ""}. Resets{" "}
              {new Date(billing.periodEnd).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.
            </p>
          </div>
        )}
      </div>

      {billing && !billing.emailVerified && (
        <p className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Confirm your email address to see results and start more counts. Check your inbox for the link.
        </p>
      )}

      {error && <p className="text-red-700">{error}</p>}
      {!counts && !error && <p className="text-gray-600">Loading…</p>}
      {counts && counts.length === 0 && (
        <div className="rounded-lg border border-dashed border-gray-300 px-6 py-14 text-center">
          <p className="font-medium">No counts yet</p>
          <p className="mt-1 text-gray-600">Upload a video to count cars, people and more.</p>
          <Link href="/new" className={`${buttonClass("primary", "lg")} mt-5`}>
            Count a video
          </Link>
        </div>
      )}
      {counts && counts.length > 0 && (
        <ul className="divide-y divide-gray-200 overflow-hidden rounded-lg border border-gray-200">
          {counts.map((c) => (
            <li key={c.id}>
              <Link href={c.status === "draft" ? `/new?draft=${c.id}` : `/app/counts/${c.id}`} className="flex items-center gap-3 px-3 py-3 hover:bg-gray-50 sm:gap-4 sm:px-4">
                <div className="aspect-video w-20 shrink-0 overflow-hidden rounded bg-gray-100 sm:w-28">
                  {c.posterUrl && <img src={c.posterUrl} alt="" className="h-full w-full object-cover" loading="lazy" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-gray-900">{c.name}</p>
                  <p className="truncate text-sm text-gray-600">{totalsLine(c)}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {new Date(c.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}
                  </p>
                </div>
                {c.status !== "done" && (
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium sm:px-2.5 sm:py-1 ${STATUS[c.status].tone}`}>{STATUS[c.status].label}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <button type="button" className={buttonClass("secondary")} onClick={more} disabled={loadingMore}>
          {loadingMore ? "Loading…" : "Show older counts"}
        </button>
      )}
    </div>
  );
};
