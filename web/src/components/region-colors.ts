import type { Region } from "@/lib/core/counting";

export const REGION_COLORS = ["#2563eb", "#ea580c", "#059669", "#9333ea", "#dc2626", "#0891b2", "#4f46e5", "#a16207"];

export const LINE_COLOR = "#f5c400";

export const DIRECTION_COLORS = { forward: "#2563eb", backward: "#ea580c" };

export const regionColor = (index: number): string => REGION_COLORS[index % REGION_COLORS.length];

export const lineColors = (regions: Region[], index: number): { line: string; forward: string; backward: string } => {
  if (regions.length === 1 && regions[0].kind === "line") return { line: LINE_COLOR, ...DIRECTION_COLORS };
  const c = regionColor(index);
  return { line: c, forward: c, backward: c };
};
