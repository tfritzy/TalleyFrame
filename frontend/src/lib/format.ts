export const minutes = (seconds: number): string => {
  const value = seconds / 60;
  if (value >= 100) return Math.round(value).toLocaleString();
  return value.toFixed(value < 10 ? 1 : 0).replace(/\.0$/, "");
};

export const duration = (seconds: number): string => {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};

export const dollars = (cents: number): string => `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;

export const dateTime = (iso: string | null): string => {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

export const multiplierLabel = (value: number): string => `${Number.isInteger(value) ? value : value.toFixed(1)}x`;
