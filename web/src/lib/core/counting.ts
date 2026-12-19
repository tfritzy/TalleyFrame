import { cleanTracks } from "./clean-tracks";
import { tagWord, tagsOf, wordFor } from "./details";
import { capitalize, countOf, plural } from "./text";

export interface Point {
  x: number;
  y: number;
}

export interface LineRegion {
  id: string;
  name: string;
  kind: "line";
  a: Point;
  b: Point;
  forwardName?: string;
  backwardName?: string;
}

export interface AreaRegion {
  id: string;
  name: string;
  kind: "area";
  points: Point[];
}

export type Region = LineRegion | AreaRegion;

export type TrackDetails = Record<string, string | boolean>;

export interface Track {
  id: number;
  label: number;
  t: number[];
  b: number[];
  d?: TrackDetails;
}

export interface Tracks {
  version: 1;
  width: number;
  height: number;
  duration: number;
  sampleFps: number;
  labels: string[];
  footage?: { brightness: number | null; saturation: number | null };
  tracks: Track[];
}

export type EventKind = "seen" | "forward" | "backward" | "entered" | "left";

export interface CountEvent {
  t: number;
  trackId: number;
  label: string;
  regionId: string | null;
  kind: EventKind;
  heading?: number;
  details?: TrackDetails;
}

export interface DirectionCounts {
  forward: number;
  backward: number;
}

export interface LineResult {
  id: string;
  name: string;
  kind: "line";
  total: number;
  forward: number;
  backward: number;
  byLabel: Record<string, DirectionCounts>;
  heading: Headings;
}

export interface AreaResult {
  id: string;
  name: string;
  kind: "area";
  total: number;
  entered: number;
  byLabel: Record<string, number>;
  peak: number;
  peakAt: number;
  averageDwellSeconds: number;
}

export type RegionResult = LineResult | AreaResult;

export interface CountResults {
  totals: Record<string, number>;
  total: number;
  regions: RegionResult[];
  events: CountEvent[];
}

export const MIN_TRACK_POINTS = 3;
const LINE_DEAD_ZONE = 0.004;
const MIN_SECONDS_BETWEEN_CROSSINGS = 0.5;
const MAX_REGIONS = 20;
const MAX_AREA_POINTS = 32;
const MAX_NAME = 40;

const GLYPHS = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];

export const directionAngle = (line: LineRegion, direction: "forward" | "backward", aspect = 16 / 9): number => {
  const dx = (line.b.x - line.a.x) * aspect;
  const dy = line.b.y - line.a.y;
  const sign = direction === "forward" ? 1 : -1;
  const deg = (Math.atan2(sign * dx, sign * -dy) * 180) / Math.PI;
  return (deg + 360) % 360;
};

export const directionGlyph = (line: LineRegion, direction: "forward" | "backward", aspect = 16 / 9): string =>
  GLYPHS[Math.round(directionAngle(line, direction, aspect) / 45) % 8];

export const headingGlyph = (angle: number): string => GLYPHS[((Math.round(angle / 45) % 8) + 8) % 8];

export type Headings = { forward: number | null; backward: number | null };

export const directionNames = (line: LineRegion, aspect = 16 / 9, heading?: Headings | null): { forward: string; backward: string } => {
  const name = (direction: "forward" | "backward") => {
    const custom = (direction === "forward" ? line.forwardName : line.backwardName)?.trim();
    const angle = heading?.[direction];
    const glyph = angle === null || angle === undefined ? directionGlyph(line, direction, aspect) : headingGlyph(angle);
    return custom ? `${glyph} ${custom}` : glyph;
  };
  return { forward: name("forward"), backward: name("backward") };
};

const HEADING_WINDOW = 0.6;
const MAX_HEADING_SPREAD = 80;
const MAX_AVERAGE_SPREAD = 60;

const wrap = (deg: number): number => ((deg % 360) + 540) % 360 - 180;

const toward = (normal: number, angle: number, spread: number): number => {
  const diff = Math.max(-spread, Math.min(spread, wrap(angle - normal)));
  return (normal + diff + 360) % 360;
};

export const averageHeading = (
  line: LineRegion,
  direction: "forward" | "backward",
  headings: readonly number[],
  aspect = 16 / 9,
): number | null => {
  if (headings.length === 0) return null;
  let x = 0;
  let y = 0;
  for (const h of headings) {
    x += Math.cos((h * Math.PI) / 180);
    y += Math.sin((h * Math.PI) / 180);
  }
  if (Math.hypot(x, y) < 1e-6) return null;
  return toward(directionAngle(line, direction, aspect), (Math.atan2(y, x) * 180) / Math.PI, MAX_AVERAGE_SPREAD);
};

export const travelAngle = (
  line: LineRegion,
  direction: "forward" | "backward",
  aspect = 16 / 9,
  result?: Pick<LineResult, "heading"> | null,
): number => result?.heading?.[direction] ?? directionAngle(line, direction, aspect);

export const center = (track: Track, i: number): Point => ({
  x: track.b[i * 4] + track.b[i * 4 + 2] / 2,
  y: track.b[i * 4 + 1] + track.b[i * 4 + 3] / 2,
});

const cross = (a: Point, b: Point, p: Point): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

const length = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);

const signedDistance = (line: LineRegion, p: Point): number => {
  const len = length(line.a, line.b);
  return len === 0 ? 0 : cross(line.a, line.b, p) / len;
};

const segmentParam = (line: LineRegion, p: Point, q: Point): number | null => {
  const r = { x: line.b.x - line.a.x, y: line.b.y - line.a.y };
  const s = { x: q.x - p.x, y: q.y - p.y };
  const denom = r.x * s.y - r.y * s.x;
  if (Math.abs(denom) < 1e-12) return null;
  const u = ((p.x - line.a.x) * s.y - (p.y - line.a.y) * s.x) / denom;
  const v = ((p.x - line.a.x) * r.y - (p.y - line.a.y) * r.x) / denom;
  if (u < -0.02 || u > 1.02 || v < -1e-9 || v > 1 + 1e-9) return null;
  return v;
};

export const pointInPolygon = (p: Point, polygon: Point[]): boolean => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

const headingAt = (track: Track, i: number, t: number, line: LineRegion, direction: "forward" | "backward", aspect: number): number => {
  const n = track.t.length;
  let from = Math.max(0, i - 1);
  while (from > 0 && track.t[from - 1] >= t - HEADING_WINDOW) from--;
  let to = i;
  while (to < n - 1 && track.t[to + 1] <= t + HEADING_WINDOW) to++;
  const p = center(track, from);
  const q = center(track, to);
  const normal = directionAngle(line, direction, aspect);
  const dx = (q.x - p.x) * aspect;
  const dy = q.y - p.y;
  if (Math.hypot(dx, dy) < 1e-9) return normal;
  return toward(normal, (Math.atan2(dy, dx) * 180) / Math.PI, MAX_HEADING_SPREAD);
};

export const lineCrossings = (
  line: LineRegion,
  track: Track,
  aspect = 16 / 9,
): { t: number; direction: "forward" | "backward"; heading: number }[] => {
  const out: { t: number; direction: "forward" | "backward"; heading: number }[] = [];
  let lastSide = 0;
  let lastPoint: Point | null = null;
  let lastTime = 0;
  let lastCounted = -Infinity;
  const n = track.t.length;
  for (let i = 0; i < n; i++) {
    const p = center(track, i);
    const d = signedDistance(line, p);
    const side = d > LINE_DEAD_ZONE ? 1 : d < -LINE_DEAD_ZONE ? -1 : 0;
    if (side === 0) continue;
    if (lastSide !== 0 && side !== lastSide && lastPoint) {
      const v = segmentParam(line, lastPoint, p);
      if (v !== null) {
        const t = lastTime + (track.t[i] - lastTime) * v;
        if (t - lastCounted >= MIN_SECONDS_BETWEEN_CROSSINGS) {
          const direction = side > 0 ? "forward" : "backward";
          out.push({ t, direction, heading: headingAt(track, i, t, line, direction, aspect) });
          lastCounted = t;
        }
      }
    }
    lastSide = side;
    lastPoint = p;
    lastTime = track.t[i];
  }
  return out;
};

interface AreaVisit {
  enter: number;
  exit: number;
  enteredFromOutside: boolean;
}

export const areaVisits = (area: AreaRegion, track: Track): AreaVisit[] => {
  const visits: AreaVisit[] = [];
  let current: AreaVisit | null = null;
  let insideRun = 0;
  let outsideRun = 0;
  let seenOutside = false;
  let pendingEnter = 0;
  const n = track.t.length;
  for (let i = 0; i < n; i++) {
    const inside = pointInPolygon(center(track, i), area.points);
    if (inside) {
      outsideRun = 0;
      if (insideRun === 0) pendingEnter = track.t[i];
      insideRun++;
      if (!current && insideRun >= 2) {
        current = { enter: pendingEnter, exit: track.t[i], enteredFromOutside: seenOutside };
        visits.push(current);
      }
      if (current) current.exit = track.t[i];
    } else {
      insideRun = 0;
      outsideRun++;
      if (outsideRun >= 2) {
        seenOutside = true;
        current = null;
      } else if (!current) {
        seenOutside = true;
      }
    }
  }
  return visits;
};

const usable = (track: Track): boolean => track.t.length >= MIN_TRACK_POINTS && !track.d?.junk;

const MIN_MOVEMENT = 0.05;
const EDGE = 0.03;
const SNAP_RADIANS = (8 * Math.PI) / 180;

const movement = (track: Track): { dx: number; dy: number } => {
  const first = center(track, 0);
  const last = center(track, track.t.length - 1);
  return { dx: last.x - first.x, dy: last.y - first.y };
};

export const movingTracks = (tracks: Track[]): Track[] =>
  tracks.filter((track) => {
    if (!usable(track)) return false;
    const { dx, dy } = movement(track);
    return Math.hypot(dx, dy) >= MIN_MOVEMENT;
  });

export const crossingCount = (line: LineRegion, tracks: Track[]): number =>
  tracks.filter(usable).reduce((n, track) => n + lineCrossings(line, track).length, 0);

const snapAngle = (angle: number): number => {
  const quarter = Math.PI / 2;
  const nearest = Math.round(angle / quarter) * quarter;
  return Math.abs(angle - nearest) <= SNAP_RADIANS ? nearest : angle;
};

const clipToFrame = (p: Point, ux: number, uy: number): { a: Point; b: Point } | null => {
  let lo = -Infinity;
  let hi = Infinity;
  for (const [pos, d] of [
    [p.x, ux],
    [p.y, uy],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (pos < EDGE || pos > 1 - EDGE) return null;
      continue;
    }
    const s1 = (EDGE - pos) / d;
    const s2 = (1 - EDGE - pos) / d;
    lo = Math.max(lo, Math.min(s1, s2));
    hi = Math.min(hi, Math.max(s1, s2));
  }
  if (hi - lo < 0.2) return null;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return {
    a: { x: round(p.x + lo * ux), y: round(p.y + lo * uy) },
    b: { x: round(p.x + hi * ux), y: round(p.y + hi * uy) },
  };
};

export const suggestLine = (tracks: Track[]): { a: Point; b: Point; crossings: number } | null => {
  const moving = movingTracks(tracks);
  if (moving.length === 0) return null;
  let sx = 0;
  let sy = 0;
  for (const track of moving) {
    const { dx, dy } = movement(track);
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    sx += len * Math.cos(2 * angle);
    sy += len * Math.sin(2 * angle);
  }
  const motion = Math.atan2(sy, sx) / 2;
  const across = snapAngle(motion + Math.PI / 2);
  const ux = Math.cos(across);
  const uy = Math.sin(across);
  const mx = -uy;
  const my = ux;
  const candidates: Point[] = [];
  for (let k = -6; k <= 6; k++) candidates.push({ x: 0.5 + mx * k * 0.05, y: 0.5 + my * k * 0.05 });
  const step = Math.max(1, Math.floor(moving.length / 40));
  for (let i = 0; i < moving.length; i += step) candidates.push(center(moving[i], Math.floor(moving[i].t.length / 2)));
  let best: { a: Point; b: Point; crossings: number; distance: number } | null = null;
  for (const p of candidates) {
    const seg = clipToFrame(p, ux, uy);
    if (!seg) continue;
    const line: LineRegion = { id: "", name: "", kind: "line", ...seg };
    const crossings = crossingCount(line, tracks);
    const mid = { x: (seg.a.x + seg.b.x) / 2, y: (seg.a.y + seg.b.y) / 2 };
    const distance = Math.hypot(mid.x - 0.5, mid.y - 0.5);
    if (!best || crossings > best.crossings || (crossings === best.crossings && distance < best.distance - 1e-9)) {
      best = { ...seg, crossings, distance };
    }
  }
  return best && { a: best.a, b: best.b, crossings: best.crossings };
};

export const crossingKey = (e: Pick<CountEvent, "regionId" | "trackId" | "kind" | "t">): string =>
  `${e.regionId ?? ""}:${e.trackId}:${e.kind}:${e.t.toFixed(2)}`;

export const computeCounts = (input: Tracks, regions: Region[], removed: readonly string[] = []): CountResults => {
  const tracks = cleanTracks(input);
  const skip = new Set(removed);
  const events: CountEvent[] = [];
  const totals: Record<string, number> = {};
  for (const label of tracks.labels) totals[label] = 0;
  const live = tracks.tracks.filter(usable);
  const aspect = tracks.width > 0 && tracks.height > 0 ? tracks.width / tracks.height : 16 / 9;
  for (const track of live) {
    const label = tracks.labels[track.label] ?? "object";
    totals[label] = (totals[label] ?? 0) + 1;
    events.push({ t: track.t[0], trackId: track.id, label, regionId: null, kind: "seen", details: track.d });
  }
  const results: RegionResult[] = [];
  for (const region of regions) {
    if (region.kind === "line") {
      const byLabel: Record<string, DirectionCounts> = {};
      let forward = 0;
      let backward = 0;
      const headings: { forward: number[]; backward: number[] } = { forward: [], backward: [] };
      for (const track of live) {
        const label = tracks.labels[track.label] ?? "object";
        for (const c of lineCrossings(region, track, aspect)) {
          if (skip.has(crossingKey({ regionId: region.id, trackId: track.id, kind: c.direction, t: c.t }))) continue;
          byLabel[label] ??= { forward: 0, backward: 0 };
          byLabel[label][c.direction]++;
          if (c.direction === "forward") forward++;
          else backward++;
          headings[c.direction].push(c.heading);
          events.push({ t: c.t, trackId: track.id, label, regionId: region.id, kind: c.direction, heading: Math.round(c.heading), details: track.d });
        }
      }
      results.push({
        id: region.id,
        name: region.name,
        kind: "line",
        total: forward + backward,
        forward,
        backward,
        byLabel,
        heading: {
          forward: averageHeading(region, "forward", headings.forward, aspect),
          backward: averageHeading(region, "backward", headings.backward, aspect),
        },
      });
    } else {
      const byLabel: Record<string, number> = {};
      const changes: { t: number; delta: number }[] = [];
      let total = 0;
      let entered = 0;
      let dwell = 0;
      let visitsCount = 0;
      for (const track of live) {
        const label = tracks.labels[track.label] ?? "object";
        const visits = areaVisits(region, track);
        if (visits.length === 0) continue;
        total++;
        byLabel[label] = (byLabel[label] ?? 0) + 1;
        for (const v of visits) {
          visitsCount++;
          dwell += v.exit - v.enter;
          changes.push({ t: v.enter, delta: 1 }, { t: v.exit, delta: -1 });
          if (v.enteredFromOutside) {
            entered++;
            events.push({ t: v.enter, trackId: track.id, label, regionId: region.id, kind: "entered", details: track.d });
          }
        }
      }
      changes.sort((a, b) => a.t - b.t || b.delta - a.delta);
      let occupancy = 0;
      let peak = 0;
      let peakAt = 0;
      for (const c of changes) {
        occupancy += c.delta;
        if (occupancy > peak) {
          peak = occupancy;
          peakAt = c.t;
        }
      }
      results.push({
        id: region.id,
        name: region.name,
        kind: "area",
        total,
        entered,
        byLabel,
        peak,
        peakAt,
        averageDwellSeconds: visitsCount ? dwell / visitsCount : 0,
      });
    }
  }
  events.sort((a, b) => a.t - b.t || a.trackId - b.trackId);
  const total = Object.values(totals).reduce((s, v) => s + v, 0);
  return { totals, total, regions: results, events };
};

export interface Bin {
  start: number;
  count: number;
}

export const binEvents = (events: CountEvent[], duration: number, binSeconds: number): Bin[] => {
  const n = Math.max(1, Math.ceil(duration / binSeconds));
  const bins: Bin[] = Array.from({ length: n }, (_, i) => ({ start: i * binSeconds, count: 0 }));
  for (const e of events) {
    const i = Math.min(n - 1, Math.max(0, Math.floor(e.t / binSeconds)));
    bins[i].count++;
  }
  return bins;
};

export const pickBinSeconds = (duration: number): number => {
  const options = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  for (const s of options) if (duration / s <= 60) return s;
  return 3600;
};

const clamp01 = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number.NaN;
  if (!Number.isFinite(n)) throw new Error("Points must be numbers between 0 and 1.");
  return Math.min(1, Math.max(0, n));
};

const parsePoint = (raw: unknown): Point => {
  if (!raw || typeof raw !== "object") throw new Error("Each point needs x and y.");
  const p = raw as Record<string, unknown>;
  return { x: clamp01(p.x), y: clamp01(p.y) };
};

export const parseRegions = (raw: unknown): Region[] => {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new Error("Regions must be a list.");
  if (raw.length > MAX_REGIONS) throw new Error(`You can add up to ${MAX_REGIONS} lines and areas.`);
  const ids = new Set<string>();
  return raw.map((item, index) => {
    if (!item || typeof item !== "object") throw new Error("Each region must be an object.");
    const r = item as Record<string, unknown>;
    const id = typeof r.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(r.id) ? r.id : `r${index + 1}`;
    if (ids.has(id)) throw new Error("Region ids must be unique.");
    ids.add(id);
    const fallback = r.kind === "area" ? `Area ${index + 1}` : `Line ${index + 1}`;
    const name = typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, MAX_NAME) : fallback;
    if (r.kind === "line") {
      const a = parsePoint(r.a);
      const b = parsePoint(r.b);
      if (length(a, b) < 0.01) throw new Error(`${name} is too short.`);
      const dir = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, 24) : undefined);
      return {
        id,
        name,
        kind: "line",
        a,
        b,
        forwardName: dir(r.forwardName),
        backwardName: dir(r.backwardName),
      };
    }
    if (r.kind === "area") {
      if (!Array.isArray(r.points) || r.points.length < 3) throw new Error(`${name} needs at least 3 points.`);
      if (r.points.length > MAX_AREA_POINTS) throw new Error(`${name} can have up to ${MAX_AREA_POINTS} points.`);
      return { id, name, kind: "area", points: r.points.map(parsePoint) };
    }
    throw new Error("Each region must be a line or an area.");
  });
};

const csvCell = (value: string | number): string => {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

const EVENT_LABELS: Record<EventKind, string> = {
  seen: "first seen",
  forward: "crossed",
  backward: "crossed",
  entered: "entered",
  left: "left",
};

export const eventLabel = (kind: EventKind, region?: Region, heading?: number): string => {
  const own = heading === undefined ? null : heading;
  if (region?.kind === "line" && kind === "forward") return directionNames(region, 16 / 9, { forward: own, backward: null }).forward;
  if (region?.kind === "line" && kind === "backward") return directionNames(region, 16 / 9, { forward: null, backward: own }).backward;
  return EVENT_LABELS[kind];
};

export interface ClockOptions {
  start?: Date | null;
  timeZone?: string;
}

export const clockTime = (seconds: number, options: ClockOptions, withSeconds = true): string | null => {
  if (!options.start) return null;
  const at = new Date(options.start.getTime() + seconds * 1000);
  return at.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: withSeconds ? "2-digit" : undefined,
    timeZone: options.timeZone,
  });
};

export const videoTime = (seconds: number): string => {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
};

const isoAt = (seconds: number, start: Date): string => new Date(start.getTime() + seconds * 1000).toISOString();

export const eventsCsv = (results: CountResults, regions: Region[], options: ClockOptions = {}): string => {
  const byId = new Map(regions.map((r) => [r.id, r]));
  const header = ["video_time", "seconds"];
  if (options.start) header.push("clock_time", "timestamp_utc");
  header.push("object", "object_id", "line_or_area", "event");
  const counted = regions.length > 0 ? results.events.filter((e) => e.kind !== "seen") : results.events;
  const described = counted.some((e) => e.details);
  if (described) header.push("type", "color", "also");
  const rows = [header];
  for (const e of counted) {
    const region = e.regionId ? byId.get(e.regionId) : undefined;
    const row = [videoTime(e.t), e.t.toFixed(2)];
    if (options.start) row.push(clockTime(e.t, options) ?? "", isoAt(e.t, options.start));
    row.push(e.label, String(e.trackId), region ? region.name : "whole frame", eventLabel(e.kind, region, e.heading));
    if (described) {
      const d = e.details ?? {};
      row.push(
        typeof d.kind === "string" ? wordFor("kind", d.kind) : "",
        typeof d.color === "string" ? wordFor("color", d.color) : "",
        [typeof d.moving === "string" ? wordFor("moving", d.moving) : "", ...tagsOf(d).map(tagWord)].filter(Boolean).join("; "),
      );
    }
    rows.push(row);
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
};

export interface Column {
  key: string;
  name: string;
  regionId: string | null;
  kind: EventKind;
}

export const columnsFor = (regions: Region[], results?: Pick<CountResults, "regions"> | null): Column[] => {
  const cols: Column[] = [];
  for (const r of regions) {
    if (r.kind === "line") {
      const result = results?.regions.find((x) => x.id === r.id);
      const names = directionNames(r, 16 / 9, result?.kind === "line" ? result.heading : null);
      cols.push({ key: `${r.id}:forward`, name: `${r.name} ${names.forward}`, regionId: r.id, kind: "forward" });
      cols.push({ key: `${r.id}:backward`, name: `${r.name} ${names.backward}`, regionId: r.id, kind: "backward" });
    } else {
      cols.push({ key: `${r.id}:entered`, name: `${r.name} entered`, regionId: r.id, kind: "entered" });
    }
  }
  if (cols.length === 0) cols.push({ key: "seen", name: "Objects seen", regionId: null, kind: "seen" });
  return cols;
};

export interface IntervalRow {
  start: number;
  end: number;
  values: Record<string, number>;
  total: number;
}

export const intervalTable = (
  results: CountResults,
  regions: Region[],
  duration: number,
  binSeconds: number,
  label?: string,
): { columns: Column[]; rows: IntervalRow[] } => {
  const columns = columnsFor(regions, results);
  const n = Math.max(1, Math.ceil(duration / binSeconds - 1e-9));
  const rows: IntervalRow[] = Array.from({ length: n }, (_, i) => ({
    start: i * binSeconds,
    end: Math.min(duration, (i + 1) * binSeconds),
    values: Object.fromEntries(columns.map((c) => [c.key, 0])),
    total: 0,
  }));
  const keyOf = (e: CountEvent) => (e.regionId ? `${e.regionId}:${e.kind}` : e.kind === "seen" ? "seen" : "");
  for (const e of results.events) {
    if (label && e.label !== label) continue;
    const key = keyOf(e);
    if (!(key in rows[0].values)) continue;
    const i = Math.min(n - 1, Math.max(0, Math.floor(e.t / binSeconds)));
    rows[i].values[key]++;
    rows[i].total++;
  }
  return { columns, rows };
};

export const intervalCsv = (
  results: CountResults,
  regions: Region[],
  duration: number,
  binSeconds: number,
  options: ClockOptions = {},
): string => {
  const { columns, rows } = intervalTable(results, regions, duration, binSeconds);
  const labels = Object.keys(results.totals).filter((l) => results.totals[l] > 0);
  const split = labels.length > 1;
  const header = options.start ? ["start", "end"] : ["start_video_time", "end_video_time"];
  for (const c of columns) {
    header.push(c.name);
    if (split) for (const l of labels) header.push(`${c.name} - ${l}`);
  }
  const perLabel = split
    ? Object.fromEntries(labels.map((l) => [l, intervalTable(results, regions, duration, binSeconds, l).rows]))
    : {};
  const out = [header];
  rows.forEach((row, i) => {
    const line = options.start
      ? [clockTime(row.start, options, false) ?? "", clockTime(row.end, options, false) ?? ""]
      : [videoTime(row.start), videoTime(row.end)];
    for (const c of columns) {
      line.push(String(row.values[c.key]));
      if (split) for (const l of labels) line.push(String(perLabel[l][i].values[c.key]));
    }
    out.push(line);
  });
  return out.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
};

export const busiestWindow = (
  results: CountResults,
  regions: Region[],
  duration: number,
  windowSeconds: number,
): { start: number; count: number } | null => {
  if (duration < windowSeconds) return null;
  const counted = new Set(columnsFor(regions).map((c) => c.key));
  const times = results.events
    .filter((e) => counted.has(e.regionId ? `${e.regionId}:${e.kind}` : e.kind))
    .map((e) => e.t)
    .sort((a, b) => a - b);
  if (times.length === 0) return null;
  const step = windowSeconds >= 3600 ? 900 : 60;
  let best = { start: 0, count: -1 };
  for (let start = 0; start + windowSeconds <= duration + 1e-6; start += step) {
    let count = 0;
    for (const t of times) if (t >= start && t < start + windowSeconds) count++;
    if (count > best.count) best = { start, count };
  }
  return best.count > 0 ? best : null;
};

export const SUMMARY_VERSION = 2;

export interface CountSummary {
  version?: number;
  totals: Record<string, number>;
  total: number;
  regions: RegionResult[];
  events: number;
}

export const toSummary = (results: CountResults): CountSummary => ({
  version: SUMMARY_VERSION,
  totals: results.totals,
  total: results.total,
  regions: results.regions,
  events: results.events.length,
});

export interface Headline {
  counted: number;
  tiles: { key: string; label: string; value: number }[];
}

const regionVerb = (r: RegionResult): string => (r.kind === "line" ? `Crossed ${r.name}` : `In ${r.name}`);

export const headline = (results: Pick<CountResults, "totals" | "total" | "regions">, regions: Region[] = []): Headline => {
  const byCount = (entries: [string, number][]) => entries.filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (results.regions.length === 0) {
    const labels = byCount(Object.entries(results.totals));
    return {
      counted: results.total,
      tiles: [
        { key: "total", label: "Total seen", value: results.total },
        ...(labels.length > 1 ? labels.map(([l, n]) => ({ key: l, label: capitalize(plural(l)), value: n })) : []),
      ],
    };
  }
  const counted = results.regions.reduce((s, r) => s + r.total, 0);
  if (results.regions.length > 1) {
    return { counted, tiles: results.regions.map((r) => ({ key: r.id, label: regionVerb(r), value: r.total })) };
  }
  const r = results.regions[0];
  const labels = byCount(
    Object.entries(r.byLabel).map(([l, v]): [string, number] => [l, typeof v === "number" ? v : v.forward + v.backward]),
  );
  const source = regions.find((x) => x.id === r.id);
  const directions =
    r.kind === "line" && source?.kind === "line" && r.total > 0
      ? [
          { key: `${r.id}:forward`, label: directionNames(source, 16 / 9, r.heading).forward, value: r.forward },
          { key: `${r.id}:backward`, label: directionNames(source, 16 / 9, r.heading).backward, value: r.backward },
        ]
      : [];
  return {
    counted,
    tiles: [
      { key: r.id, label: regionVerb(r), value: r.total },
      ...directions,
      ...(labels.length > 1 ? labels.map(([l, n]) => ({ key: l, label: capitalize(plural(l)), value: n })) : []),
    ],
  };
};

export const summaryText = (results: Pick<CountResults, "totals">): string => {
  const parts = Object.entries(results.totals)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([label, n]) => countOf(n, label));
  return parts.length ? `Found ${parts.join(", ")}.` : "No matching objects were found.";
};
