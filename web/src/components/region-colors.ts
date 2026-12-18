import type { Region } from "@/lib/core/counting";

export const REGION_COLORS = ["#1d5fd6", "#d9480f", "#2b8a3e", "#ae3ec9", "#c92a2a", "#0b7285", "#5f3dc4", "#e67700"];

export const DIRECTION_COLORS = { forward: "#2459d6", backward: "#c2255c" };

export const regionColor = (index: number): string => REGION_COLORS[index % REGION_COLORS.length];

export const lineColors = (regions: Region[], index: number): { line: string; forward: string; backward: string } => {
  if (regions.length === 1 && regions[0].kind === "line") return { line: "#111827", ...DIRECTION_COLORS };
  const c = regionColor(index);
  return { line: c, forward: c, backward: c };
};
