import type { Track, Tracks } from "./counting";
import { reportedLabel } from "./targets";

const SAME_KIND: Record<string, string> = { bus: "vehicle" };
const DUPLICATE_IOU = 0.5;
const DUPLICATE_SHARE = 0.6;
const MAX_GAP = 2;
const MAX_STILL_GAP = 5;
const STILL_SPEED = 0.02;
const EDGE = 0.02;

interface Piece {
  track: Track;
  kind: string;
  start: number;
  end: number;
}

const cleaned = new WeakMap<Tracks, Tracks>();

const kindOf = (labels: string[], label: number): string => {
  const name = labels[label] ?? "";
  return SAME_KIND[name] ?? name;
};

const relabel = (tracks: Tracks): Tracks => {
  const names = tracks.labels.map(reportedLabel);
  const labels = [...new Set(names)];
  if (labels.length === tracks.labels.length && labels.every((l, i) => l === tracks.labels[i])) return tracks;
  const index = names.map((n) => labels.indexOf(n));
  return { ...tracks, labels, tracks: tracks.tracks.map((tr) => ({ ...tr, label: index[tr.label] ?? tr.label })) };
};

const iou = (a: number[], i: number, b: number[], j: number): number => {
  const ax2 = a[i] + a[i + 2];
  const ay2 = a[i + 1] + a[i + 3];
  const bx2 = b[j] + b[j + 2];
  const by2 = b[j + 1] + b[j + 3];
  const w = Math.min(ax2, bx2) - Math.max(a[i], b[j]);
  const h = Math.min(ay2, by2) - Math.max(a[i + 1], b[j + 1]);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / (a[i + 2] * a[i + 3] + b[j + 2] * b[j + 3] - inter);
};

const sameObject = (a: Track, b: Track): boolean => {
  let i = 0;
  let j = 0;
  let shared = 0;
  let hits = 0;
  while (i < a.t.length && j < b.t.length) {
    const d = a.t[i] - b.t[j];
    if (Math.abs(d) < 1e-3) {
      shared++;
      if (iou(a.b, i * 4, b.b, j * 4) >= DUPLICATE_IOU) hits++;
      i++;
      j++;
    } else if (d < 0) i++;
    else j++;
  }
  return shared >= 3 && hits >= DUPLICATE_SHARE * shared && shared >= 0.5 * Math.min(a.t.length, b.t.length);
};

const combine = (keep: Track, extra: Track[]): Track => {
  const points = new Map<number, number[]>();
  const votes = new Map<number, number>();
  for (const tr of [keep, ...extra]) {
    votes.set(tr.label, (votes.get(tr.label) ?? 0) + tr.t.length);
    for (let i = 0; i < tr.t.length; i++) {
      const key = Math.round(tr.t[i] * 1000);
      if (!points.has(key)) points.set(key, tr.b.slice(i * 4, i * 4 + 4));
    }
  }
  const keys = [...points.keys()].sort((x, y) => x - y);
  let label = keep.label;
  let best = -1;
  for (const [l, n] of votes) {
    if (n > best) {
      best = n;
      label = l;
    }
  }
  const described = [keep, ...extra].filter((tr) => tr.d).sort((x, y) => Number(Boolean(x.d?.junk)) - Number(Boolean(y.d?.junk)) || y.t.length - x.t.length);
  const merged: Track = { id: keep.id, label, t: keys.map((k) => k / 1000), b: keys.flatMap((k) => points.get(k) ?? []) };
  if (described[0]?.d) merged.d = described[0].d;
  return merged;
};

const groups = (n: number, pairs: [number, number][]): number[][] => {
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  for (const [a, b] of pairs) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  }
  const out = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const list = out.get(r);
    if (list) list.push(i);
    else out.set(r, [i]);
  }
  return [...out.values()];
};

const mergeDuplicates = (pieces: Piece[]): Piece[] => {
  const order = pieces.map((_, i) => i).sort((a, b) => pieces[a].start - pieces[b].start);
  const pairs: [number, number][] = [];
  for (let x = 0; x < order.length; x++) {
    const a = pieces[order[x]];
    for (let y = x + 1; y < order.length; y++) {
      const b = pieces[order[y]];
      if (b.start > a.end) break;
      if (a.kind === b.kind && sameObject(a.track, b.track)) pairs.push([order[x], order[y]]);
    }
  }
  if (pairs.length === 0) return pieces;
  return groups(pieces.length, pairs).map((members) => {
    if (members.length === 1) return pieces[members[0]];
    const sorted = members.map((m) => pieces[m]).sort((p, q) => q.track.t.length - p.track.t.length);
    const track = combine(sorted[0].track, sorted.slice(1).map((p) => p.track));
    return { track, kind: sorted[0].kind, start: track.t[0], end: track.t[track.t.length - 1] };
  });
};

const centerAt = (tr: Track, i: number, aspect: number) => ({
  x: (tr.b[i * 4] + tr.b[i * 4 + 2] / 2) * aspect,
  y: tr.b[i * 4 + 1] + tr.b[i * 4 + 3] / 2,
});

const velocity = (tr: Track, aspect: number): { x: number; y: number } => {
  const last = tr.t.length - 1;
  let k = last;
  while (k > 0 && tr.t[last] - tr.t[k] < 0.5) k--;
  const dt = tr.t[last] - tr.t[k];
  if (dt <= 0) return { x: 0, y: 0 };
  const a = centerAt(tr, k, aspect);
  const b = centerAt(tr, last, aspect);
  return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
};

const leavingFrame = (tr: Track, v: { x: number; y: number }): boolean => {
  const i = (tr.t.length - 1) * 4;
  const [x, y, w, h] = tr.b.slice(i, i + 4);
  return (
    (x <= EDGE && v.x < 0) ||
    (y <= EDGE && v.y < 0) ||
    (x + w >= 1 - EDGE && v.x > 0) ||
    (y + h >= 1 - EDGE && v.y > 0)
  );
};

const stitch = (pieces: Piece[], aspect: number): Piece[] => {
  const byStart = pieces.map((_, i) => i).sort((a, b) => pieces[a].start - pieces[b].start);
  const starts = byStart.map((i) => pieces[i].start);
  const firstAfter = (t: number): number => {
    let lo = 0;
    let hi = starts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const candidates: { a: number; b: number; score: number }[] = [];
  for (let ai = 0; ai < pieces.length; ai++) {
    const a = pieces[ai];
    const tr = a.track;
    const last = tr.t.length - 1;
    const v = velocity(tr, aspect);
    const speed = Math.hypot(v.x, v.y);
    const still = speed < STILL_SPEED;
    if (!still && leavingFrame(tr, v)) continue;
    const end = centerAt(tr, last, aspect);
    const w = tr.b[last * 4 + 2];
    const h = tr.b[last * 4 + 3];
    const size = Math.max(w * aspect, h);
    const area = w * h;
    const window = still ? MAX_STILL_GAP : MAX_GAP;
    for (let k = firstAfter(a.end); k < byStart.length && starts[k] <= a.end + window; k++) {
      const bi = byStart[k];
      const b = pieces[bi];
      if (b.kind !== a.kind) continue;
      const gap = b.start - a.end;
      const bw = b.track.b[2];
      const bh = b.track.b[3];
      const ratio = (bw * bh) / (area || 1e-9);
      if (ratio < 0.4 || ratio > 2.5) continue;
      const start = centerAt(b.track, 0, aspect);
      const px = end.x + v.x * gap;
      const py = end.y + v.y * gap;
      const dist = Math.hypot(px - start.x, py - start.y);
      const limit = still ? 0.35 * size : size * (0.6 + 0.4 * gap);
      if (dist <= limit) candidates.push({ a: ai, b: bi, score: dist / limit + gap / window });
    }
  }
  if (candidates.length === 0) return pieces;
  candidates.sort((p, q) => p.score - q.score);
  const next = new Map<number, number>();
  const hasPrev = new Set<number>();
  for (const c of candidates) {
    if (next.has(c.a) || hasPrev.has(c.b)) continue;
    next.set(c.a, c.b);
    hasPrev.add(c.b);
  }
  const out: Piece[] = [];
  for (let i = 0; i < pieces.length; i++) {
    if (hasPrev.has(i)) continue;
    const chain = [pieces[i]];
    let cur = i;
    while (next.has(cur)) {
      cur = next.get(cur) as number;
      chain.push(pieces[cur]);
    }
    if (chain.length === 1) {
      out.push(chain[0]);
      continue;
    }
    const track = combine(chain[0].track, chain.slice(1).map((p) => p.track));
    out.push({ track, kind: chain[0].kind, start: track.t[0], end: track.t[track.t.length - 1] });
  }
  return out;
};

export const cleanTracks = (input: Tracks): Tracks => {
  const known = cleaned.get(input);
  if (known) return known;
  const tracks = relabel(input);
  const aspect = tracks.width > 0 && tracks.height > 0 ? tracks.width / tracks.height : 16 / 9;
  const pieces: Piece[] = tracks.tracks
    .filter((tr) => tr.t.length > 0)
    .map((track) => ({ track, kind: kindOf(tracks.labels, track.label), start: track.t[0], end: track.t[track.t.length - 1] }));
  const merged = stitch(mergeDuplicates(pieces), aspect);
  const result: Tracks = { ...tracks, tracks: merged.map((p) => p.track).sort((a, b) => a.t[0] - b.t[0] || a.id - b.id) };
  cleaned.set(input, result);
  cleaned.set(result, result);
  return result;
};
