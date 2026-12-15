import type { Region } from "../api/types";
import { drawOverlay } from "./draw";
import { frameAt, type TrackIndex } from "./tracks";

export interface Keyframe {
  time: number;
  dataUrl: string;
  width: number;
  height: number;
}

const MAX_WIDTH = 960;

const waitFor = (video: HTMLVideoElement, event: "loadeddata" | "seeked") =>
  new Promise<void>((resolve, reject) => {
    const done = () => {
      cleanup();
      resolve();
    };
    const fail = () => {
      cleanup();
      reject(new Error("We couldn't read a frame from the video."));
    };
    const cleanup = () => {
      video.removeEventListener(event, done);
      video.removeEventListener("error", fail);
    };
    video.addEventListener(event, done);
    video.addEventListener("error", fail);
  });

export const captureKeyframes = async (
  videoUrl: string,
  times: number[],
  index: TrackIndex,
  regions: Region[],
): Promise<Keyframe[]> => {
  if (times.length === 0) return [];
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const loaded = waitFor(video, "loadeddata");
  video.src = videoUrl;
  await loaded;
  const width = Math.min(MAX_WIDTH, video.videoWidth || MAX_WIDTH);
  const height = Math.round(width * ((video.videoHeight || 9) / (video.videoWidth || 16)));
  const frames: Keyframe[] = [];
  for (const time of times) {
    const seeked = waitFor(video, "seeked");
    video.currentTime = Math.max(0, Math.min(video.duration || time, time));
    await seeked;
    const base = document.createElement("canvas");
    base.width = width;
    base.height = height;
    const ctx = base.getContext("2d");
    if (!ctx) continue;
    ctx.drawImage(video, 0, 0, width, height);
    const overlay = document.createElement("canvas");
    overlay.width = width;
    overlay.height = height;
    const octx = overlay.getContext("2d");
    if (octx) {
      drawOverlay(
        octx,
        index,
        frameAt(index, time),
        { showBoxes: true, showLabels: true, selectedTrack: null, regions, activeRegionId: null, draft: null },
        width / 640,
      );
      ctx.drawImage(overlay, 0, 0);
    }
    frames.push({ time, dataUrl: base.toDataURL("image/jpeg", 0.85), width, height });
  }
  video.removeAttribute("src");
  video.load();
  return frames;
};
