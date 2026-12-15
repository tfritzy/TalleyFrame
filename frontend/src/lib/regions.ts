import type { Anchor, LineCount, Point, Region, RegionConfig, RegionResult, TrackData, ZoneCount } from "./types";

const anchorPoint = (boxes: number[], index: number, scale: number, anchor: Anchor): Point => {
  const x1 = boxes[index * 4];
  const y1 = boxes[index * 4 + 1];
  const x2 = boxes[index * 4 + 2];
  const y2 = boxes[index * 4 + 3];
  const x = (x1 + x2) / 2 / scale;
  const y = (anchor === "bottom" ? y2 : (y1 + y2) / 2) / scale;
  return [x, y];
};

export const side = (a: Point, b: Point, p: Point): number =>
  (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

export const crosses = (p: Point, q: Point, a: Point, b: Point): boolean => {
  const d1 = side(a, b, p);
  const d2 = side(a, b, q);
  const d3 = side(p, q, a);
  const d4 = side(p, q, b);
  return d1 > 0 !== d2 > 0 && d3 > 0 !== d4 > 0 && d1 !== 0 && d2 !== 0;
};

export const inside = (point: Point, polygon: Point[]): boolean => {
  const [x, y] = point;
  let result = false;
  let j = polygon.length - 1;
  for (let i = 0; i < polygon.length; i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) result = !result;
    j = i;
  }
  return result;
};

const increment = (map: Map<string, number>, key: string, by = 1) => map.set(key, (map.get(key) ?? 0) + by);

const analyzeLine = (tracks: TrackData, region: Region, anchor: Anchor): RegionResult => {
  const [a, b] = region.points;
  const crossedIn = new Map<string, number>();
  const crossedOut = new Map<string, number>();
  for (const track of tracks.tracks) {
    const label = tracks.classes[track.c];
    let previous: Point | null = null;
    for (let index = 0; index < track.f.length; index += 1) {
      const point = anchorPoint(track.b, index, tracks.scale, anchor);
      if (previous && crosses(previous, point, a, b)) {
        increment(side(a, b, point) > 0 ? crossedIn : crossedOut, label);
      }
      previous = point;
    }
  }
  const labels = [...new Set([...crossedIn.keys(), ...crossedOut.keys()])];
  const total = (name: string) => (crossedIn.get(name) ?? 0) + (crossedOut.get(name) ?? 0);
  labels.sort((x, y) => total(y) - total(x));
  const counts: LineCount[] = labels.map((name) => ({ name, in: crossedIn.get(name) ?? 0, out: crossedOut.get(name) ?? 0 }));
  return { id: region.id, name: region.name, type: "line", counts };
};

const analyzeZone = (tracks: TrackData, region: Region, anchor: Anchor): RegionResult => {
  const times = tracks.frame_times;
  const frameGap = times.length > 1 ? times[times.length - 1] / Math.max(1, times.length - 1) : 0;
  const entered = new Map<string, number>();
  const dwell = new Map<string, number[]>();
  const occupancy = new Map<number, Map<string, number>>();
  for (const track of tracks.tracks) {
    const label = tracks.classes[track.c];
    let insideFrames = 0;
    track.f.forEach((frame, index) => {
      if (inside(anchorPoint(track.b, index, tracks.scale, anchor), region.points)) {
        insideFrames += 1;
        const counts = occupancy.get(frame) ?? new Map<string, number>();
        increment(counts, label);
        occupancy.set(frame, counts);
      }
    });
    if (insideFrames > 0) {
      increment(entered, label);
      const list = dwell.get(label) ?? [];
      list.push(insideFrames * frameGap);
      dwell.set(label, list);
    }
  }
  const peak = new Map<string, number>();
  for (const counts of occupancy.values()) {
    for (const [label, count] of counts) peak.set(label, Math.max(peak.get(label) ?? 0, count));
  }
  const labels = [...entered.keys()].sort((x, y) => (entered.get(y) ?? 0) - (entered.get(x) ?? 0));
  const counts: ZoneCount[] = labels.map((name) => {
    const list = dwell.get(name) ?? [];
    const average = list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length);
    return {
      name,
      entered: entered.get(name) ?? 0,
      peak: peak.get(name) ?? 0,
      avg_dwell_seconds: Math.round(average * 100) / 100,
    };
  });
  return { id: region.id, name: region.name, type: "zone", counts };
};

export const analyzeRegions = (tracks: TrackData, config: RegionConfig): RegionResult[] =>
  config.regions
    .filter((region) => (region.type === "line" ? region.points.length === 2 : region.points.length >= 3))
    .map((region) =>
      region.type === "line" ? analyzeLine(tracks, region, config.anchor) : analyzeZone(tracks, region, config.anchor),
    );

export interface FrameIndex {
  times: number[];
  byFrame: Map<number, Array<[number, number]>>;
}

export const buildFrameIndex = (tracks: TrackData): FrameIndex => {
  const byFrame = new Map<number, Array<[number, number]>>();
  tracks.tracks.forEach((track, trackIndex) => {
    track.f.forEach((frame, position) => {
      const list = byFrame.get(frame) ?? [];
      list.push([trackIndex, position]);
      byFrame.set(frame, list);
    });
  });
  return { times: tracks.frame_times, byFrame };
};

export const nearestFrame = (times: number[], seconds: number): number => {
  if (times.length === 0) return -1;
  let low = 0;
  let high = times.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle] < seconds) low = middle + 1;
    else high = middle;
  }
  if (low > 0 && Math.abs(times[low - 1] - seconds) < Math.abs(times[low] - seconds)) return low - 1;
  return low;
};

export interface RegionEvent {
  time: number;
  regionId: string;
  regionName: string;
  trackId: number;
  label: string;
  kind: "in" | "out" | "entered";
}

export const regionEvents = (tracks: TrackData, config: RegionConfig): RegionEvent[] => {
  const events: RegionEvent[] = [];
  for (const region of config.regions) {
    if (region.type === "line" && region.points.length === 2) {
      const [a, b] = region.points;
      for (const track of tracks.tracks) {
        let previous: Point | null = null;
        track.f.forEach((frame, index) => {
          const point = anchorPoint(track.b, index, tracks.scale, config.anchor);
          if (previous && crosses(previous, point, a, b)) {
            events.push({
              time: tracks.frame_times[frame], regionId: region.id, regionName: region.name, trackId: track.id,
              label: tracks.classes[track.c], kind: side(a, b, point) > 0 ? "in" : "out",
            });
          }
          previous = point;
        });
      }
    } else if (region.type === "zone" && region.points.length >= 3) {
      for (const track of tracks.tracks) {
        const first = track.f.findIndex((_, index) => inside(anchorPoint(track.b, index, tracks.scale, config.anchor), region.points));
        if (first >= 0) {
          events.push({
            time: tracks.frame_times[track.f[first]], regionId: region.id, regionName: region.name, trackId: track.id,
            label: tracks.classes[track.c], kind: "entered",
          });
        }
      }
    }
  }
  return events.sort((x, y) => x.time - y.time);
};

export interface MomentCounts {
  visible: Array<{ name: string; count: number }>;
  regions: Array<{ id: string; name: string; type: "line" | "zone"; in: number; out: number; inside: number }>;
}

export const countsAt = (tracks: TrackData, index: FrameIndex, config: RegionConfig, events: RegionEvent[], seconds: number): MomentCounts => {
  const frame = nearestFrame(index.times, seconds);
  const present = frame >= 0 ? index.byFrame.get(frame) ?? [] : [];
  const visible = new Map<string, number>();
  for (const [trackIndex] of present) increment(visible, tracks.classes[tracks.tracks[trackIndex].c]);
  const regions = config.regions.map((region) => {
    let inCount = 0;
    let outCount = 0;
    for (const event of events) {
      if (event.time > seconds) break;
      if (event.regionId !== region.id) continue;
      if (event.kind === "in") inCount += 1;
      if (event.kind === "out") outCount += 1;
    }
    let insideNow = 0;
    if (region.type === "zone" && region.points.length >= 3) {
      for (const [trackIndex, position] of present) {
        if (inside(anchorPoint(tracks.tracks[trackIndex].b, position, tracks.scale, config.anchor), region.points)) insideNow += 1;
      }
    }
    return { id: region.id, name: region.name, type: region.type, in: inCount, out: outCount, inside: insideNow };
  });
  return {
    visible: [...visible.entries()].map(([name, count]) => ({ name, count })).sort((x, y) => y.count - x.count),
    regions,
  };
};

export const peakMoments = (index: FrameIndex, count: number): Array<{ time: number; total: number }> => {
  const totals = index.times.map((time, frame) => ({ time, total: index.byFrame.get(frame)?.length ?? 0 }));
  const duration = index.times[index.times.length - 1] ?? 0;
  const gap = Math.max(1, duration / (count * 2));
  const picked: Array<{ time: number; total: number }> = [];
  for (const candidate of [...totals].sort((x, y) => y.total - x.total)) {
    if (candidate.total === 0 || picked.length >= count) break;
    if (picked.every((item) => Math.abs(item.time - candidate.time) >= gap)) picked.push(candidate);
  }
  return picked.sort((x, y) => x.time - y.time);
};
