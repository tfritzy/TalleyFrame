import type { Direction, Point, Region, TrackData, TrackRecord } from "../api/types";

export const DEBOUNCE_SECONDS = 0.5;

export type EventKind = "appear" | "cross" | "zone";

export interface CountEvent {
  time: number;
  trackId: number;
  label: string;
  kind: EventKind;
  regionId: string | null;
  direction: Direction | null;
}

type Sample = [number, number, number];
type Transition = [number, Direction];

const cross = (ax: number, ay: number, bx: number, by: number, px: number, py: number): number =>
  (bx - ax) * (py - ay) - (by - ay) * (px - ax);

const sign = (v: number): number => (Math.abs(v) < 1e-9 ? 0 : v > 0 ? 1 : -1);

export const pointInPolygon = (x: number, y: number, polygon: Point[]): boolean => {
  let inside = false;
  const n = polygon.length;
  let j = n - 1;
  for (let i = 0; i < n; i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;
    if (yi > y !== yj > y) {
      const xCross = ((xj - xi) * (y - yi)) / (yj - yi) + xi;
      if (x < xCross) inside = !inside;
    }
    j = i;
  }
  return inside;
};

const collapse = (transitions: Transition[]): Transition[] => {
  const stack: Transition[] = [];
  for (const [t, d] of transitions) {
    const top = stack[stack.length - 1];
    if (top && top[1] !== d && t - top[0] < DEBOUNCE_SECONDS) {
      stack.pop();
      continue;
    }
    stack.push([t, d]);
  }
  return stack;
};

export const lineTransitions = (samples: Sample[], line: Point[]): Transition[] => {
  const [[ax, ay], [bx, by]] = line as [Point, Point];
  const out: Transition[] = [];
  let last: [number, number, number, number] | null = null;
  for (const [t, x, y] of samples) {
    const c = cross(ax, ay, bx, by, x, y);
    const s = sign(c);
    if (s === 0) continue;
    if (last) {
      const [lt, lx, ly, lc] = last;
      if (sign(lc) !== s) {
        const d1 = sign(cross(lx, ly, x, y, ax, ay));
        const d2 = sign(cross(lx, ly, x, y, bx, by));
        if (d1 !== d2 || d1 === 0) {
          const frac = Math.abs(lc) / (Math.abs(lc) + Math.abs(c));
          out.push([lt + frac * (t - lt), s > 0 ? "in" : "out"]);
        }
      }
    }
    last = [t, x, y, c];
  }
  return out;
};

export const zoneTransitions = (samples: Sample[], polygon: Point[]): Transition[] => {
  const out: Transition[] = [];
  let state: boolean | null = null;
  for (const [t, x, y] of samples) {
    const inside = pointInPolygon(x, y, polygon);
    if (state === null) {
      if (inside) out.push([t, "in"]);
    } else if (inside !== state) {
      out.push([t, inside ? "in" : "out"]);
    }
    state = inside;
  }
  return out;
};

export const firstEvents = (transitions: Transition[]): Transition[] => {
  const result: Transition[] = [];
  const seen = new Set<Direction>();
  for (const [t, d] of collapse(transitions)) {
    if (!seen.has(d)) {
      seen.add(d);
      result.push([t, d]);
    }
  }
  return result;
};

export const trackSamples = (track: TrackRecord, fps: number, scale: number): Sample[] => {
  const samples: Sample[] = new Array(track.frames.length);
  for (let i = 0; i < track.frames.length; i++) {
    const b = i * 4;
    const x1 = track.boxes[b]!;
    const y1 = track.boxes[b + 1]!;
    const x2 = track.boxes[b + 2]!;
    const y2 = track.boxes[b + 3]!;
    samples[i] = [track.frames[i]! / fps, (x1 + x2) / 2 / scale, (y1 + y2) / 2 / scale];
  }
  return samples;
};

const roundTime = (t: number): number => Math.round(t * 1e6) / 1e6;

export const computeEvents = (data: Pick<TrackData, "fps" | "box_scale" | "labels" | "tracks">, regions: Region[]): CountEvent[] => {
  const scale = data.box_scale || 10000;
  const events: CountEvent[] = [];
  for (const track of data.tracks) {
    const samples = trackSamples(track, data.fps, scale);
    if (samples.length === 0) continue;
    const label = data.labels[track.label] ?? "object";
    events.push({ time: samples[0]![0], trackId: track.id, label, kind: "appear", regionId: null, direction: null });
    for (const region of regions) {
      const transitions =
        region.kind === "line" ? lineTransitions(samples, region.points) : zoneTransitions(samples, region.points);
      for (const [t, d] of firstEvents(transitions)) {
        events.push({
          time: t,
          trackId: track.id,
          label,
          kind: region.kind === "line" ? "cross" : "zone",
          regionId: region.id,
          direction: d,
        });
      }
    }
  }
  events.sort((a, b) => roundTime(a.time) - roundTime(b.time) || a.trackId - b.trackId);
  return events;
};

export interface RegionTotals {
  in: number;
  out: number;
  byLabel: Map<string, { in: number; out: number }>;
}

export interface Totals {
  objects: Map<string, number>;
  regions: Map<string, RegionTotals>;
}

export const totalsAt = (events: CountEvent[], regions: Region[], time = Infinity): Totals => {
  const objects = new Map<string, number>();
  const perRegion = new Map<string, RegionTotals>();
  for (const r of regions) perRegion.set(r.id, { in: 0, out: 0, byLabel: new Map() });
  for (const e of events) {
    if (e.time > time + 1e-6) break;
    if (e.kind === "appear") {
      objects.set(e.label, (objects.get(e.label) ?? 0) + 1);
    } else if (e.regionId && e.direction) {
      const bucket = perRegion.get(e.regionId);
      if (!bucket) continue;
      bucket[e.direction] += 1;
      const byLabel = bucket.byLabel.get(e.label) ?? { in: 0, out: 0 };
      byLabel[e.direction] += 1;
      bucket.byLabel.set(e.label, byLabel);
    }
  }
  return { objects, regions: perRegion };
};

export const sortedCounts = (counts: Map<string, number>): [string, number][] =>
  [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
