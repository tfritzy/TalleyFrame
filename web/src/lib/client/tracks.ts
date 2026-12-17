import type { Tracks } from "@/lib/core/counting";
import type { OverlayBox } from "@/components/region-editor";

export interface TrackIndex {
  tracks: Tracks;
  spans: { start: number; end: number; index: number }[];
}

export const indexTracks = (tracks: Tracks): TrackIndex => ({
  tracks,
  spans: tracks.tracks
    .map((tr, index) => ({ start: tr.t[0] ?? 0, end: tr.t[tr.t.length - 1] ?? 0, index }))
    .sort((a, b) => a.start - b.start),
});

const nearest = (times: number[], t: number): number => {
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(times[lo - 1] - t) < Math.abs(times[lo] - t)) return lo - 1;
  return lo;
};

export const boxesAt = (index: TrackIndex, t: number, highlight?: Set<number>): OverlayBox[] => {
  const { tracks } = index;
  const tolerance = 1.5 / Math.max(1, tracks.sampleFps);
  const out: OverlayBox[] = [];
  for (const span of index.spans) {
    if (span.start > t + tolerance) break;
    if (span.end < t - tolerance) continue;
    const tr = tracks.tracks[span.index];
    const i = nearest(tr.t, t);
    if (Math.abs(tr.t[i] - t) > tolerance) continue;
    out.push({
      x: tr.b[i * 4],
      y: tr.b[i * 4 + 1],
      w: tr.b[i * 4 + 2],
      h: tr.b[i * 4 + 3],
      label: tracks.labels[tr.label] ?? "",
      color: highlight?.has(tr.id) ? "#22c55e" : undefined,
    });
  }
  return out;
};
