export const REGION_COLORS = ["#1d5fd6", "#d9480f", "#2b8a3e", "#ae3ec9", "#c92a2a", "#0b7285", "#5f3dc4", "#e67700"];

export const regionColor = (index: number): string => REGION_COLORS[index % REGION_COLORS.length];
