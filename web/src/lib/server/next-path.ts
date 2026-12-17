export const safeNext = (value: string | string[] | undefined, fallback = "/app/counts"): string => {
  const raw = typeof value === "string" ? value : "";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  return raw;
};
