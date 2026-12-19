import { spawn } from "node:child_process";
import path from "node:path";
import { ModalClient } from "modal";
import { env, workerBackend } from "@/lib/env";

export interface CountPayload {
  job_id: string;
  token: string;
  callback_url: string;
  video_url: string;
  model: string;
  classes: string[];
  detail: string;
  trim_start: number;
  trim_end: number | null;
  outputs: { tracks: string; preview: string; poster: string };
}

export interface PreviewPayload {
  video_url: string;
  model: string;
  classes: string[];
  times: number[];
  frame_urls: string[];
  motion?: { start: number; seconds: number; fps: number };
}

export interface PreviewBox {
  label: string;
  score: number;
  b: [number, number, number, number];
}

export interface PreviewResult {
  labels: string[];
  frames: { t: number; width: number; height: number; boxes: PreviewBox[] }[];
  tracks?: { id: number; label: number; t: number[]; b: number[] }[];
}

let modalClient: ModalClient | null = null;

const modal = (): ModalClient => {
  if (!modalClient) {
    const e = env();
    modalClient = new ModalClient({ tokenId: e.MODAL_TOKEN_ID, tokenSecret: e.MODAL_TOKEN_SECRET });
  }
  return modalClient;
};

const workerDir = (): string => path.resolve(process.cwd(), "..", "worker");

const runLocal = (command: "count" | "preview", payload: unknown, wait: boolean): Promise<string> =>
  new Promise((resolve, reject) => {
    const child = spawn(env().WORKER_PYTHON, ["-m", "tallyframe_worker.cli", command], {
      cwd: workerDir(),
      stdio: ["pipe", wait ? "pipe" : "inherit", "inherit"],
      detached: !wait,
    });
    let out = "";
    child.stdout?.on("data", (chunk) => (out += chunk));
    child.on("error", reject);
    child.stdin?.end(JSON.stringify(payload));
    if (!wait) {
      child.unref();
      resolve("");
      return;
    }
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`worker exited with ${code}`))));
  });

export const LONG_COUNT_SECONDS = 20 * 60;

export const spawnCount = async (payload: CountPayload, seconds = 0): Promise<string | null> => {
  const backend = workerBackend();
  if (backend === "none") return null;
  if (backend === "local") {
    await runLocal("count", payload, false);
    return "local";
  }
  const fn = await modal().functions.fromName(env().MODAL_APP, seconds > LONG_COUNT_SECONDS ? "count_long" : "count");
  const call = await fn.spawn([payload]);
  return call.functionCallId;
};

export const runPreview = async (payload: PreviewPayload): Promise<PreviewResult> => {
  const backend = workerBackend();
  if (backend === "none") return { labels: payload.classes, frames: [] };
  if (backend === "local") return JSON.parse(await runLocal("preview", payload, true)) as PreviewResult;
  const fn = await modal().functions.fromName(env().MODAL_APP, "preview");
  return (await fn.remote([payload])) as PreviewResult;
};

export const callbackUrl = (jobId: string): string => `${env().API_ORIGIN || env().PUBLIC_URL}/api/internal/jobs/${jobId}`;
