import { startStreamUpload, type UploadHandle } from "./upload";

export interface VideoFacts {
  duration: number;
  width: number;
  height: number;
  bitrate: number;
}

const LONG_VIDEO_SECONDS = 10 * 60;

export const trimmedBytes = (seconds: number, facts: Pick<VideoFacts, "bitrate">): number =>
  Math.ceil(seconds * (facts.bitrate / 8) * 1.02) + 1_000_000;

export const inspectVideo = async (file: File): Promise<VideoFacts | null> => {
  if (typeof window === "undefined") return null;
  try {
    const mb = await import("mediabunny");
    const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) });
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const duration = (await input.getDurationFromMetadata()) ?? (await input.computeDuration());
    if (!duration || !Number.isFinite(duration)) return null;
    return { duration, width: track.displayWidth, height: track.displayHeight, bitrate: (file.size * 8) / duration };
  } catch {
    return null;
  }
};

export const worthTrimming = (facts: VideoFacts): boolean => facts.duration > LONG_VIDEO_SECONDS;

export const keyFrameBefore = async (file: File, seconds: number): Promise<number> => {
  if (seconds <= 0) return 0;
  try {
    const mb = await import("mediabunny");
    const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) });
    const track = await input.getPrimaryVideoTrack();
    if (!track) return seconds;
    const packet = await new mb.EncodedPacketSink(track).getKeyPacket(seconds, { verifyKeyPackets: true });
    return packet ? Math.max(0, Math.min(seconds, packet.timestamp)) : seconds;
  } catch {
    return seconds;
  }
};

export const trimAndUpload = (
  file: File,
  facts: VideoFacts,
  start: number,
  end: number,
  onProgress: (fraction: number) => void,
  onSent: (bytes: number) => void,
  onTotal: (bytes: number) => void,
): UploadHandle => {
  const name = `${file.name.replace(/\.[^.]+$/, "") || "video"}.mp4`;
  return startStreamUpload(
    name,
    trimmedBytes(end - start, facts),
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
      const conversion = await mb.Conversion.init({
        input,
        output,
        tracks: "primary",
        audio: { discard: true },
        trim: { start, end },
        copy: { mode: "forced", shiftTolerance: Infinity, boundaryPolicy: "expand" },
        tags: (tags) => ({ ...tags, creationTime: tags.creationTime ? new Date(tags.creationTime.getTime() + start * 1000) : null }),
        showWarnings: false,
      });
      if (!conversion.isValid) throw new Error("This video can't be cut in the browser. Upload the original instead.");
      conversion.onProgress = (p) => onProgress(Math.min(0.97, p * 0.97));
      signal.addEventListener("abort", () => void conversion.cancel(), { once: true });
      await conversion.execute();
    },
    onProgress,
    onSent,
    onTotal,
  );
};
