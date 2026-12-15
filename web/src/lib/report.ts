import type { Region } from "../api/types";
import type { CountEvent } from "./counting";
import { formatTime } from "./format";

export type SeriesKey = "objects" | "regions" | `region:${string}`;

export interface Bucket {
  start: number;
  end: number;
  total: number;
  byLabel: Map<string, number>;
}

const NICE_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];

export const bucketSize = (duration: number, target = 30): number => {
  const raw = duration / target;
  return NICE_STEPS.find((s) => s >= raw) ?? NICE_STEPS[NICE_STEPS.length - 1]!;
};

export const filterEvents = (events: CountEvent[], series: SeriesKey): CountEvent[] => {
  if (series === "objects") return events.filter((e) => e.kind === "appear");
  if (series === "regions") return events.filter((e) => e.kind !== "appear");
  const id = series.slice("region:".length);
  return events.filter((e) => e.regionId === id);
};

export const buckets = (events: CountEvent[], duration: number, size = bucketSize(duration)): Bucket[] => {
  const count = Math.max(1, Math.ceil(duration / size));
  const result: Bucket[] = Array.from({ length: count }, (_, i) => ({
    start: i * size,
    end: Math.min(duration, (i + 1) * size),
    total: 0,
    byLabel: new Map(),
  }));
  for (const e of events) {
    const i = Math.min(count - 1, Math.max(0, Math.floor(e.time / size)));
    const b = result[i]!;
    b.total += 1;
    b.byLabel.set(e.label, (b.byLabel.get(e.label) ?? 0) + 1);
  }
  return result;
};

export const peaks = (list: Bucket[], limit = 3): Bucket[] =>
  [...list]
    .filter((b) => b.total > 0)
    .sort((a, b) => b.total - a.total || a.start - b.start)
    .slice(0, limit)
    .sort((a, b) => a.start - b.start);

export const peakFrameTime = (events: CountEvent[], bucket: Bucket): number => {
  const inside = events.filter((e) => e.time >= bucket.start && e.time < bucket.end);
  if (inside.length === 0) return (bucket.start + bucket.end) / 2;
  return inside[Math.floor(inside.length / 2)]!.time;
};

export const describeEvent = (event: CountEvent, regions: Region[]): string => {
  if (event.kind === "appear") return "First seen";
  const region = regions.find((r) => r.id === event.regionId);
  const name = region?.name ?? "region";
  if (event.kind === "cross") return `Crossed ${name}, ${event.direction}`;
  return event.direction === "in" ? `Entered ${name}` : `Left ${name}`;
};

const csvCell = (value: string | number): string => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const eventsCsv = (events: CountEvent[], regions: Region[]): string => {
  const header = ["time_seconds", "timecode", "object_id", "type", "event", "line_or_zone", "direction"];
  const rows = events.map((e) => {
    const region = regions.find((r) => r.id === e.regionId);
    const kind = e.kind === "appear" ? "first_seen" : e.kind === "cross" ? "line_crossing" : "zone";
    return [
      e.time.toFixed(3),
      formatTime(e.time, true),
      e.trackId,
      e.label,
      kind,
      region?.name ?? "",
      e.direction ?? "",
    ];
  });
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
};

export const downloadBlob = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const safeFilename = (name: string): string =>
  name.replace(/[^a-z0-9 _-]+/gi, "").trim().replace(/\s+/g, "-").toLowerCase() || "tallyframe";

export interface RegionRow {
  id: string;
  name: string;
  kind: "line" | "zone";
  in: number;
  out: number;
  byLabel: { label: string; in: number; out: number }[];
}

export interface ReportModel {
  objectsTotal: number;
  byType: { label: string; count: number }[];
  regions: RegionRow[];
  duration: number;
}

export const buildReport = (events: CountEvent[], regions: Region[], duration: number): ReportModel => {
  const byType = new Map<string, number>();
  const rows = new Map<string, RegionRow>(
    regions.map((r) => [r.id, { id: r.id, name: r.name, kind: r.kind, in: 0, out: 0, byLabel: [] }]),
  );
  const regionLabels = new Map<string, Map<string, { in: number; out: number }>>();
  for (const e of events) {
    if (e.kind === "appear") {
      byType.set(e.label, (byType.get(e.label) ?? 0) + 1);
      continue;
    }
    if (!e.regionId || !e.direction) continue;
    const row = rows.get(e.regionId);
    if (!row) continue;
    row[e.direction] += 1;
    const labels = regionLabels.get(e.regionId) ?? new Map<string, { in: number; out: number }>();
    const entry = labels.get(e.label) ?? { in: 0, out: 0 };
    entry[e.direction] += 1;
    labels.set(e.label, entry);
    regionLabels.set(e.regionId, labels);
  }
  for (const [id, labels] of regionLabels) {
    const row = rows.get(id);
    if (row)
      row.byLabel = [...labels.entries()]
        .map(([label, v]) => ({ label, ...v }))
        .sort((a, b) => b.in + b.out - (a.in + a.out) || a.label.localeCompare(b.label));
  }
  const types = [...byType.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return {
    objectsTotal: types.reduce((n, t) => n + t.count, 0),
    byType: types,
    regions: regions.map((r) => rows.get(r.id)!),
    duration,
  };
};
