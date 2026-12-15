import { nearestFrame, type FrameIndex } from "./regions";
import type { RegionConfig, TrackData } from "./types";

const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const REGION_COLOR = "#ffd23f";

const seekTo = (video: HTMLVideoElement, seconds: number): Promise<void> =>
  new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => { cleanup(); reject(new Error("The video took too long to load.")); }, 15000);
    const done = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(new Error("The video couldn't be loaded.")); };
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener("seeked", done);
      video.removeEventListener("error", fail);
    };
    video.addEventListener("seeked", done);
    video.addEventListener("error", fail);
    video.currentTime = seconds;
  });

const waitForData = (video: HTMLVideoElement): Promise<void> =>
  video.readyState >= 2
    ? Promise.resolve()
    : new Promise((resolve, reject) => {
        video.addEventListener("loadeddata", () => resolve(), { once: true });
        video.addEventListener("error", () => reject(new Error("The video couldn't be loaded.")), { once: true });
      });

export const drawOverlay = (context: CanvasRenderingContext2D, width: number, height: number, tracks: TrackData, index: FrameIndex, config: RegionConfig, seconds: number) => {
  const frame = nearestFrame(index.times, seconds);
  const line = Math.max(2, Math.round(width / 480));
  context.font = `600 ${Math.max(12, Math.round(width / 70))}px system-ui, sans-serif`;
  for (const region of config.regions) {
    context.strokeStyle = REGION_COLOR;
    context.lineWidth = line + 1;
    context.beginPath();
    region.points.forEach(([x, y], position) => (position === 0 ? context.moveTo(x * width, y * height) : context.lineTo(x * width, y * height)));
    if (region.type === "zone") context.closePath();
    context.stroke();
    const [x, y] = region.points[0];
    context.fillStyle = REGION_COLOR;
    context.fillText(region.name, x * width + 6, y * height - 6);
  }
  if (frame < 0) return;
  for (const [trackIndex, position] of index.byFrame.get(frame) ?? []) {
    const track = tracks.tracks[trackIndex];
    const offset = position * 4;
    const x1 = (track.b[offset] / tracks.scale) * width;
    const y1 = (track.b[offset + 1] / tracks.scale) * height;
    const x2 = (track.b[offset + 2] / tracks.scale) * width;
    const y2 = (track.b[offset + 3] / tracks.scale) * height;
    const color = COLORS[track.c % COLORS.length];
    context.strokeStyle = color;
    context.lineWidth = line;
    context.strokeRect(x1, y1, x2 - x1, y2 - y1);
    const label = `${tracks.classes[track.c]} ${track.id}`;
    const size = parseInt(context.font.split(" ")[1], 10);
    context.fillStyle = color;
    context.fillRect(x1, Math.max(0, y1 - size - 6), context.measureText(label).width + 8, size + 6);
    context.fillStyle = "#ffffff";
    context.fillText(label, x1 + 4, Math.max(size, y1 - 5));
  }
};

export const captureKeyframes = async (src: string, tracks: TrackData, index: FrameIndex, config: RegionConfig, times: number[], maxWidth = 960): Promise<string[]> => {
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.preload = "auto";
  video.playsInline = true;
  video.src = src;
  try {
    await waitForData(video);
    const scale = Math.min(1, maxWidth / (video.videoWidth || maxWidth));
    const width = Math.round((video.videoWidth || tracks.width) * scale);
    const height = Math.round((video.videoHeight || tracks.height) * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return [];
    const images: string[] = [];
    for (const time of times) {
      await seekTo(video, time);
      context.drawImage(video, 0, 0, width, height);
      drawOverlay(context, width, height, tracks, index, config, time);
      images.push(canvas.toDataURL("image/jpeg", 0.85));
    }
    return images;
  } finally {
    video.removeAttribute("src");
    video.load();
  }
};
