import { startStreamUpload, type UploadHandle } from "./upload";

export interface VideoFacts {
  duration: number;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
}

export const PREPARED_LONG_SIDE = 1280;
export const PREPARED_FPS = 30;
const PREPARED_BITRATE = 2_000_000;
const LONG_VIDEO_SECONDS = 10 * 60;

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export const preparedSize = (facts: Pick<VideoFacts, "width" | "height">): { width: number; height: number } => {
  const scale = Math.min(1, PREPARED_LONG_SIDE / Math.max(facts.width, facts.height));
  return { width: even(facts.width * scale), height: even(facts.height * scale) };
};

export const preparedBytes = (seconds: number): number => Math.ceil(seconds * (PREPARED_BITRATE / 8) * 1.1) + 1_000_000;

export const inspectVideo = async (file: File): Promise<VideoFacts | null> => {
  if (typeof window === "undefined" || typeof VideoEncoder === "undefined" || typeof VideoDecoder === "undefined") return null;
  try {
    const mb = await import("mediabunny");
    const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) });
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return null;
    const duration = (await input.getDurationFromMetadata()) ?? (await input.computeDuration());
    if (!duration || !Number.isFinite(duration)) return null;
    const facts = { duration, width: track.displayWidth, height: track.displayHeight, fps: 30, bitrate: (file.size * 8) / duration };
    const stats = await track.computePacketStats(120);
    if (Number.isFinite(stats.averagePacketRate) && stats.averagePacketRate > 0) facts.fps = stats.averagePacketRate;
    const size = preparedSize(facts);
    if (!(await mb.canEncodeVideo("avc", { ...size, bitrate: PREPARED_BITRATE }))) return null;
    return facts;
  } catch {
    return null;
  }
};

export const worthShrinking = (facts: VideoFacts): boolean =>
  Math.max(facts.width, facts.height) > PREPARED_LONG_SIDE * 1.1 || facts.fps > PREPARED_FPS * 1.5 || facts.bitrate > PREPARED_BITRATE * 2;

export const worthTrimming = (facts: VideoFacts): boolean => facts.duration > LONG_VIDEO_SECONDS;

export const prepareAndUpload = (
  file: File,
  facts: VideoFacts,
  start: number,
  end: number,
  onProgress: (fraction: number) => void,
): UploadHandle => {
  const name = `${file.name.replace(/\.[^.]+$/, "") || "video"}.mp4`;
  return startStreamUpload(
    name,
    preparedBytes(end - start),
    async (write, signal) => {
      const mb = await import("mediabunny");
      const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) });
      const stream = new WritableStream<{ type: "write"; data: Uint8Array; position: number }>({
        write: (chunk) => write(chunk.data, chunk.position),
      });
      const output = new mb.Output({
        format: new mb.Mp4OutputFormat({ fastStart: "fragmented" }),
        target: new mb.StreamTarget(stream, { chunked: true, chunkSize: 8 * 1024 * 1024 }),
      });
      const size = preparedSize(facts);
      const conversion = await mb.Conversion.init({
        input,
        output,
        tracks: "primary",
        video: {
          ...size,
          fit: "contain",
          frameRate: Math.min(PREPARED_FPS, Math.round(facts.fps)),
          bitrate: PREPARED_BITRATE,
          codec: "avc",
          keyFrameInterval: 2,
          forceTranscode: true,
        },
        audio: { discard: true },
        trim: { start, end },
      });
      if (!conversion.isValid) throw new Error("This browser can't shrink this video. Upload the original instead.");
      conversion.onProgress = (p) => onProgress(Math.min(0.97, p * 0.97));
      signal.addEventListener("abort", () => void conversion.cancel(), { once: true });
      await conversion.execute();
    },
    onProgress,
  );
};
