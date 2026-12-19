export const FREE_MONTHLY_MINUTES = 60;
export const CENTS_PER_HOUR = 200;
export const MIN_CHARGE_CENTS = 100;
export const MAX_COUNT_SECONDS = 24 * 60 * 60;
export const RETENTION_DAYS = 30;
export const HIGH_ACCURACY_MULTIPLIER = 3;
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024 * 1024;
export const GUEST_MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
export const GUEST_RETENTION_HOURS = 24;
export const PREVIEW_FRAMES = 3;

export type Detail = "standard" | "high";

export interface Quote {
  durationSeconds: number;
  multiplier: number;
  billableTenths: number;
  billableMinutes: number;
}

export interface Charge {
  freeTenths: number;
  paidTenths: number;
  cents: number;
  leftoverTenths: number;
}

export const multiplierFor = (detail: Detail): number => (detail === "high" ? HIGH_ACCURACY_MULTIPLIER : 1);

export const quote = (durationSeconds: number, detail: Detail): Quote => {
  const multiplier = multiplierFor(detail);
  const seconds = Math.max(1, Math.round(durationSeconds));
  const billableTenths = Math.max(1, Math.ceil((seconds / 60) * multiplier * 10 - 1e-9));
  return { durationSeconds, multiplier, billableTenths, billableMinutes: billableTenths / 10 };
};

export const centsFor = (paidTenths: number): number =>
  paidTenths <= 0 ? 0 : Math.max(MIN_CHARGE_CENTS, Math.ceil(((paidTenths / 10) * CENTS_PER_HOUR) / 60 - 1e-9));

export const tenthsBought = (cents: number): number => Math.floor((cents * 60 * 10) / CENTS_PER_HOUR + 1e-9);

export const leftoverFor = (cents: number, paidTenths: number): number => (cents > 0 ? Math.max(0, tenthsBought(cents) - paidTenths) : 0);

export const chargeFor = (billableTenths: number, freeTenthsLeft: number): Charge => {
  const freeTenths = Math.max(0, Math.min(freeTenthsLeft, billableTenths));
  const paidTenths = billableTenths - freeTenths;
  const cents = centsFor(paidTenths);
  return { freeTenths, paidTenths, cents, leftoverTenths: leftoverFor(cents, paidTenths) };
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
