export const formatTime = (seconds: number, withTenths = false): string => {
  const safe = Math.max(0, seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const whole = Math.floor(s);
  const secPart = withTenths ? `${String(whole).padStart(2, "0")}.${Math.floor((s - whole) * 10)}` : String(whole).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${secPart}` : `${m}:${secPart}`;
};

export const formatDuration = (seconds: number): string => {
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  if (minutes < 60) return rest ? `${minutes} min ${rest} sec` : `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins ? `${hours} hr ${mins} min` : `${hours} hr`;
};

export const formatLimit = (seconds: number): string => {
  if (seconds >= 3600) {
    const hours = seconds / 3600;
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  const minutes = Math.round(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
};

export const formatMoney = (cents: number): string => {
  const dollars = cents / 100;
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
};

export const formatMoneyExact = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

export const formatMinutes = (minutes: number): string => {
  const rounded = Math.round(minutes * 10) / 10;
  return `${rounded.toLocaleString("en-US", { maximumFractionDigits: 1 })} min`;
};

export const formatMultiplier = (value: number): string => `${Number(value.toFixed(2))}×`;

export const formatBytes = (bytes: number): string => {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${Number((bytes / (1024 * 1024)).toFixed(1))} MB`;
  return `${Number((bytes / (1024 * 1024 * 1024)).toFixed(2))} GB`;
};

export const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export const formatDateTime = (iso: string): string =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export const capitalize = (text: string): string => (text ? text[0]!.toUpperCase() + text.slice(1) : text);

export const plural = (count: number, word: string, pluralWord = `${word}s`): string =>
  `${count.toLocaleString("en-US")} ${count === 1 ? word : pluralWord}`;
