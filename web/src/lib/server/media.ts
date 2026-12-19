import { spawn } from "node:child_process";

export interface Probe {
  durationSeconds: number;
  width: number;
  height: number;
  fps: number;
  recordedAt: Date | null;
  sizeBytes: number | null;
}

interface FfprobeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  duration?: string;
  tags?: Record<string, string>;
  side_data_list?: { rotation?: number }[];
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: { duration?: string; size?: string; tags?: Record<string, string> };
}

const rate = (value: string | undefined): number => {
  if (!value) return 0;
  const [n, d] = value.split("/").map(Number);
  return d ? n / d : n;
};

const run = (args: string[], timeoutMs: number): Promise<string> =>
  new Promise((resolve, reject) => {
    const child = spawn("ffprobe", args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(err.trim().split("\n").pop() || `ffprobe exited with ${code}`));
    });
  });

export const parseProbe = (raw: FfprobeOutput): Probe | null => {
  const stream = raw.streams?.find((s) => s.codec_type === "video");
  if (!stream?.width || !stream.height) return null;
  const durationSeconds = Number(raw.format?.duration ?? stream.duration ?? 0);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;
  const rotation = Math.abs(stream.side_data_list?.find((d) => typeof d.rotation === "number")?.rotation ?? Number(stream.tags?.rotate ?? 0));
  const sideways = rotation % 180 === 90;
  const created = raw.format?.tags?.creation_time ?? stream.tags?.creation_time;
  const recordedAt = created ? new Date(created) : null;
  const size = Number(raw.format?.size);
  return {
    durationSeconds,
    width: sideways ? stream.height : stream.width,
    height: sideways ? stream.width : stream.height,
    fps: rate(stream.avg_frame_rate) || rate(stream.r_frame_rate) || 30,
    recordedAt: recordedAt && !Number.isNaN(recordedAt.getTime()) && recordedAt.getFullYear() > 2000 ? recordedAt : null,
    sizeBytes: Number.isFinite(size) && size > 0 ? Math.round(size) : null,
  };
};

export const probe = async (url: string): Promise<Probe | null> => {
  const out = await run(
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", "-rw_timeout", "30000000", url],
    90_000,
  );
  return parseProbe(JSON.parse(out) as FfprobeOutput);
};
