export type PlanId = "free" | "starter" | "pro";

export interface Plan {
  id: PlanId;
  name: string;
  priceCents: number;
  yearlyPriceCents: number;
  monthlyMinutes: number;
  maxVideoSeconds: number;
  maxStreamMinutes: number;
  concurrentJobs: number;
  retentionDays: number;
  canBuyMinutes: boolean;
  blurb: string;
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    priceCents: 0,
    yearlyPriceCents: 0,
    monthlyMinutes: 15,
    maxVideoSeconds: 15 * 60,
    maxStreamMinutes: 0,
    concurrentJobs: 1,
    retentionDays: 30,
    canBuyMinutes: false,
    blurb: "Try it on your own footage.",
  },
  starter: {
    id: "starter",
    name: "Starter",
    priceCents: 1400,
    yearlyPriceCents: 14000,
    monthlyMinutes: 400,
    maxVideoSeconds: 2 * 60 * 60,
    maxStreamMinutes: 120,
    concurrentJobs: 3,
    retentionDays: 30,
    canBuyMinutes: true,
    blurb: "For regular counts and small studies.",
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceCents: 4900,
    yearlyPriceCents: 49000,
    monthlyMinutes: 1500,
    maxVideoSeconds: 4 * 60 * 60,
    maxStreamMinutes: 480,
    concurrentJobs: 10,
    retentionDays: 30,
    canBuyMinutes: true,
    blurb: "For teams that count every week.",
  },
};

export const PAID_PLANS: PlanId[] = ["starter", "pro"];

export interface MinutePack {
  id: string;
  minutes: number;
  priceCents: number;
}

export const MINUTE_PACKS: MinutePack[] = [
  { id: "pack_100", minutes: 100, priceCents: 300 },
  { id: "pack_500", minutes: 500, priceCents: 1500 },
  { id: "pack_2000", minutes: 2000, priceCents: 6000 },
];

export const PAY_PER_VIDEO = {
  centsPerMinute: 5,
  minimumCents: 200,
  maxVideoSeconds: 2 * 60 * 60,
  retentionDays: 30,
};

export const HIGH_ACCURACY_MULTIPLIER = 3;
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024 * 1024;
export const GUEST_MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
export const GUEST_RETENTION_HOURS = 24;
export const PREVIEW_FRAMES = 3;

export type BillingInterval = "month" | "year";

export type Detail = "standard" | "high";

export interface Quote {
  durationSeconds: number;
  multiplier: number;
  billableTenths: number;
  billableMinutes: number;
  payPerVideoCents: number;
}

export const isPlanId = (value: string): value is PlanId => value in PLANS;

export const planFor = (id: string | null | undefined): Plan => (id && isPlanId(id) ? PLANS[id] : PLANS.free);

export const multiplierFor = (detail: Detail): number => (detail === "high" ? HIGH_ACCURACY_MULTIPLIER : 1);

export const quote = (durationSeconds: number, detail: Detail): Quote => {
  const multiplier = multiplierFor(detail);
  const seconds = Math.max(1, Math.round(durationSeconds));
  const billableTenths = Math.max(1, Math.ceil((seconds / 60) * multiplier * 10 - 1e-9));
  const payPerVideoCents = Math.max(
    PAY_PER_VIDEO.minimumCents,
    Math.ceil((billableTenths / 10) * PAY_PER_VIDEO.centsPerMinute),
  );
  return {
    durationSeconds,
    multiplier,
    billableTenths,
    billableMinutes: billableTenths / 10,
    payPerVideoCents,
  };
};

export const formatCents = (cents: number): string =>
  cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;

export const formatMinutes = (minutes: number): string => {
  const rounded = Math.round(minutes * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text} ${rounded === 1 ? "minute" : "minutes"}`;
};

export const formatDuration = (seconds: number): string => {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
};

export const formatLength = (seconds: number): string => {
  if (seconds >= 3600) {
    const h = seconds / 3600;
    return `${Number.isInteger(h) ? h : h.toFixed(1)} ${h === 1 ? "hour" : "hours"}`;
  }
  const m = seconds / 60;
  return `${Number.isInteger(m) ? m : m.toFixed(1)} ${m === 1 ? "minute" : "minutes"}`;
};
