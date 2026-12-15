import type { Point, Region } from "../api/types";
import { boxesAt, labelColor, type TrackIndex } from "./tracks";

export const REGION_COLORS = ["#f59e0b", "#e11d48", "#0d9488", "#9333ea", "#0284c7", "#65a30d"];

export const regionColor = (regions: Region[], id: string): string => {
  const i = regions.findIndex((r) => r.id === id);
  return REGION_COLORS[(i < 0 ? 0 : i) % REGION_COLORS.length]!;
};

export interface OverlayOptions {
  showBoxes: boolean;
  showLabels: boolean;
  selectedTrack: number | null;
  regions: Region[];
  activeRegionId: string | null;
  draft: { kind: "line" | "zone"; points: Point[]; hover: Point | null } | null;
}

const withAlpha = (hex: string, alpha: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

const pill = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, bg: string, scale: number) => {
  ctx.font = `600 ${11 * scale}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  const padX = 4 * scale;
  const h = 16 * scale;
  const w = ctx.measureText(text).width + padX * 2;
  const left = Math.max(0, Math.min(ctx.canvas.width - w, x));
  const top = Math.max(0, Math.min(ctx.canvas.height - h, y));
  ctx.fillStyle = bg;
  ctx.fillRect(left, top, w, h);
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + padX, top + h / 2 + 0.5 * scale);
};

const drawRegion = (
  ctx: CanvasRenderingContext2D,
  region: Region,
  color: string,
  active: boolean,
  w: number,
  h: number,
  scale: number,
) => {
  const pts = region.points.map(([x, y]) => [x * w, y * h] as const);
  if (pts.length < 2) return;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  if (region.kind === "zone") {
    ctx.closePath();
    ctx.fillStyle = withAlpha(color, active ? 0.22 : 0.14);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = (active ? 6 : 5) * scale;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = (active ? 3 : 2.5) * scale;
  ctx.stroke();

  if (region.kind === "line") {
    const [a, b] = pts as [readonly [number, number], readonly [number, number]];
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const arrow = 22 * scale;
    const tipX = mx + nx * arrow;
    const tipY = my + ny * arrow;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(tipX, tipY);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 5 * scale;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5 * scale;
    ctx.stroke();
    const head = 7 * scale;
    ctx.beginPath();
    ctx.moveTo(tipX + nx * head, tipY + ny * head);
    ctx.lineTo(tipX - ny * head * 0.8, tipY + nx * head * 0.8);
    ctx.lineTo(tipX + ny * head * 0.8, tipY - nx * head * 0.8);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 1.5 * scale;
    ctx.stroke();
    pill(ctx, "in", tipX + nx * head * 1.6 - 7 * scale, tipY + ny * head * 1.6 - 8 * scale, color, scale);
  }

  const first = pts[0]!;
  pill(ctx, region.name, first[0] + 6 * scale, first[1] - 22 * scale, color, scale);

  if (active) {
    for (const [x, y] of pts) {
      ctx.beginPath();
      ctx.arc(x, y, 7 * scale, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.lineWidth = 2.5 * scale;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }
};

export const drawOverlay = (
  ctx: CanvasRenderingContext2D,
  index: TrackIndex | null,
  frame: number,
  options: OverlayOptions,
  scale = 1,
): void => {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);

  if (index && options.showBoxes) {
    const boxes = boxesAt(index, frame);
    const anySelected = options.selectedTrack !== null && boxes.some((b) => index.data.tracks[b.trackIndex]!.id === options.selectedTrack);
    for (const box of boxes) {
      const track = index.data.tracks[box.trackIndex]!;
      const color = labelColor(track.label);
      const selected = track.id === options.selectedTrack;
      const x = box.x1 * w;
      const y = box.y1 * h;
      const bw = (box.x2 - box.x1) * w;
      const bh = (box.y2 - box.y1) * h;
      ctx.globalAlpha = anySelected && !selected ? 0.35 : 1;
      if (selected) {
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 5 * scale;
        ctx.strokeRect(x, y, bw, bh);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = (selected ? 3 : 2) * scale;
      ctx.strokeRect(x, y, bw, bh);
      if (options.showLabels || selected) {
        const name = index.data.labels[track.label] ?? "object";
        pill(ctx, `${name} ${track.id}`, x - ctx.lineWidth / 2, y - 16 * scale, color, scale);
      }
    }
    ctx.globalAlpha = 1;
  }

  for (const region of options.regions) {
    drawRegion(ctx, region, regionColor(options.regions, region.id), region.id === options.activeRegionId, w, h, scale);
  }

  const draft = options.draft;
  if (draft && (draft.points.length > 0 || draft.hover)) {
    const pts = [...draft.points, ...(draft.hover ? [draft.hover] : [])].map(([x, y]) => [x * w, y * h] as const);
    ctx.setLineDash([6 * scale, 5 * scale]);
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    if (draft.kind === "zone" && pts.length > 2) ctx.closePath();
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 4 * scale;
    ctx.stroke();
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 2 * scale;
    ctx.stroke();
    ctx.setLineDash([]);
    draft.points.forEach(([px, py], i) => {
      ctx.beginPath();
      ctx.arc(px * w, py * h, (i === 0 && draft.kind === "zone" ? 9 : 6) * scale, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.lineWidth = 2 * scale;
      ctx.strokeStyle = "#111827";
      ctx.stroke();
    });
  }
};

export const hitBox = (index: TrackIndex, frame: number, p: Point): number | null => {
  let best: { id: number; area: number } | null = null;
  for (const box of boxesAt(index, frame)) {
    if (p[0] >= box.x1 && p[0] <= box.x2 && p[1] >= box.y1 && p[1] <= box.y2) {
      const area = (box.x2 - box.x1) * (box.y2 - box.y1);
      if (!best || area < best.area) best = { id: index.data.tracks[box.trackIndex]!.id, area };
    }
  }
  return best?.id ?? null;
};

export const hitVertex = (
  regions: Region[],
  p: Point,
  width: number,
  height: number,
  radius: number,
  preferId: string | null,
): { regionId: string; vertex: number } | null => {
  const ordered = preferId ? [...regions.filter((r) => r.id === preferId), ...regions.filter((r) => r.id !== preferId)] : regions;
  for (const region of ordered) {
    for (let i = 0; i < region.points.length; i++) {
      const [x, y] = region.points[i]!;
      if (Math.hypot((x - p[0]) * width, (y - p[1]) * height) <= radius) return { regionId: region.id, vertex: i };
    }
  }
  return null;
};

const distToSegment = (p: Point, a: Point, b: Point, w: number, h: number): number => {
  const px = p[0] * w;
  const py = p[1] * h;
  const ax = a[0] * w;
  const ay = a[1] * h;
  const bx = b[0] * w;
  const by = b[1] * h;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

export const hitRegionEdge = (regions: Region[], p: Point, width: number, height: number, radius: number): string | null => {
  for (const region of regions) {
    const pts = region.points;
    const n = region.kind === "zone" ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      if (distToSegment(p, pts[i]!, pts[(i + 1) % pts.length]!, width, height) <= radius) return region.id;
    }
  }
  return null;
};
