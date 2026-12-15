import type { TrackData } from "../api/types";

export interface Box {
  trackIndex: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TrackIndex {
  data: TrackData;
  byFrame: Int32Array[];
  frameCount: number;
}

const decompress = async (response: Response): Promise<string> => {
  const buffer = new Uint8Array(await response.arrayBuffer());
  const gzipped = buffer.length > 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
  if (!gzipped) return new TextDecoder().decode(buffer);
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
};

export const loadTracks = async (url: string, signal?: AbortSignal): Promise<TrackData> => {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("We couldn't load the tracking data.");
  return JSON.parse(await decompress(response)) as TrackData;
};

export const buildIndex = (data: TrackData): TrackIndex => {
  let frameCount = data.frame_count;
  for (const t of data.tracks) {
    const last = t.frames[t.frames.length - 1];
    if (last !== undefined && last + 1 > frameCount) frameCount = last + 1;
  }
  const counts = new Int32Array(frameCount);
  for (const t of data.tracks) for (const f of t.frames) counts[f]! += 1;
  const byFrame: Int32Array[] = new Array(frameCount);
  for (let f = 0; f < frameCount; f++) byFrame[f] = new Int32Array(counts[f]! * 2);
  const fill = new Int32Array(frameCount);
  data.tracks.forEach((t, ti) => {
    t.frames.forEach((f, j) => {
      const slot = fill[f]!;
      byFrame[f]![slot] = ti;
      byFrame[f]![slot + 1] = j;
      fill[f] = slot + 2;
    });
  });
  return { data, byFrame, frameCount };
};

export const frameAt = (index: TrackIndex, time: number): number =>
  Math.max(0, Math.min(index.frameCount - 1, Math.round(time * index.data.fps)));

export const boxesAt = (index: TrackIndex, frame: number): Box[] => {
  const entries = index.byFrame[frame];
  if (!entries) return [];
  const scale = index.data.box_scale || 10000;
  const boxes: Box[] = [];
  for (let i = 0; i < entries.length; i += 2) {
    const ti = entries[i]!;
    const j = entries[i + 1]!;
    const b = index.data.tracks[ti]!.boxes;
    boxes.push({
      trackIndex: ti,
      x1: b[j * 4]! / scale,
      y1: b[j * 4 + 1]! / scale,
      x2: b[j * 4 + 2]! / scale,
      y2: b[j * 4 + 3]! / scale,
    });
  }
  return boxes;
};

export const LABEL_COLORS = [
  "#2563eb",
  "#d97706",
  "#059669",
  "#dc2626",
  "#7c3aed",
  "#0891b2",
  "#c026d3",
  "#65a30d",
  "#ea580c",
  "#4f46e5",
];

export const labelColor = (labelIndex: number): string => LABEL_COLORS[labelIndex % LABEL_COLORS.length]!;
