import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { eq, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/lib/db";
import { appState, job } from "@/lib/db/schema";
import { computeCounts, toSummary, type LineRegion, type Tracks } from "@/lib/core/counting";
import { storage } from "./storage";
import { throttle } from "./jobs";

export interface BenchmarkTally {
  truth: number;
  counted: number;
  matched: number;
}

export interface BenchmarkLine {
  name: string;
  a: { x: number; y: number };
  b: { x: number; y: number };
  objects: Record<string, BenchmarkTally>;
}

export interface BenchmarkClip extends BenchmarkTally {
  id: string;
  title: string;
  category: string;
  duration: number;
  width: number;
  height: number;
  source: { name: string; license: string; url: string; credit: string };
  lines: BenchmarkLine[];
  objects: Record<string, BenchmarkTally>;
  missed: number;
  extra: number;
}

export interface BenchmarkResults {
  version: number;
  updated: string;
  setting: string;
  clips: BenchmarkClip[];
}

const SOURCE = "https://raw.githubusercontent.com/tfritzy/TalleyFrame/bench-results/public";
const RESULTS_KEY = "benchmark/results.json";
const GROUPS: Record<string, string[]> = { vehicle: ["car", "truck", "bus", "motorcycle"] };

export const benchmarkToken = (id: string): string => `benchmark-${id}`.slice(0, 40);

const download = async (path: string): Promise<Buffer> => {
  const res = await fetch(`${SOURCE}/${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Benchmark download failed for ${path}: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
};

const importClip = async (clip: BenchmarkClip, updated: string): Promise<void> => {
  const s = storage();
  const prefix = `benchmark/${clip.id}/`;
  const [preview, poster, tracksGz] = await Promise.all([
    download(`${clip.id}/preview.mp4`),
    download(`${clip.id}/poster.jpg`),
    download(`${clip.id}/tracks.json.gz`),
  ]);
  await s.putObject(`${prefix}preview.mp4`, preview, "video/mp4");
  await s.putObject(`${prefix}poster.jpg`, poster, "image/jpeg");
  await s.putObject(`${prefix}tracks.json.gz`, tracksGz, "application/gzip");
  const tracks = JSON.parse(gunzipSync(tracksGz).toString("utf8")) as Tracks;
  const regions: LineRegion[] = clip.lines.map((l, i) => ({ id: `line-${i + 1}`, name: l.name, kind: "line", a: l.a, b: l.b }));
  const objects = Object.keys(clip.objects).flatMap((o) => GROUPS[o] ?? [o]);
  const summary = toSummary(computeCounts(tracks, regions));
  const token = benchmarkToken(clip.id);
  const finishedAt = new Date(`${updated}T12:00:00Z`);
  const values = {
    name: clip.title,
    source: "benchmark",
    model: "everyday",
    classes: objects,
    prompts: objects,
    detail: "standard",
    regions,
    status: "done",
    progress: 1,
    durationSeconds: tracks.duration,
    trimStart: 0,
    trimEnd: tracks.duration,
    width: tracks.width,
    height: tracks.height,
    previewKey: `${prefix}preview.mp4`,
    posterKey: `${prefix}poster.jpg`,
    tracksKey: `${prefix}tracks.json.gz`,
    summary,
    notify: false,
    finishedAt,
    mediaDeletedAt: null,
  };
  const [existing] = await db.select({ id: job.id }).from(job).where(eq(job.shareToken, token)).limit(1);
  if (existing) await db.update(job).set(values).where(eq(job.id, existing.id));
  else await db.insert(job).values({ ...values, guestId: "benchmark", shareToken: token, createdAt: finishedAt, startedAt: finishedAt });
};

export const syncBenchmark = async (): Promise<boolean> => {
  const raw = await download("results.json");
  const hash = createHash("sha256").update(raw).digest("hex");
  const [state] = await db.select().from(appState).where(eq(appState.key, "benchmark_hash")).limit(1);
  if (state?.value === hash) return false;
  const results = JSON.parse(raw.toString("utf8")) as BenchmarkResults;
  for (const clip of results.clips) await importClip(clip, results.updated);
  await storage().putObject(RESULTS_KEY, raw, "application/json");
  await db.execute(sql`
    insert into app_state (key, value, updated_at) values ('benchmark_hash', ${hash}, now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
  `);
  return true;
};

const refresh = async (): Promise<void> => {
  if (!(await throttle("benchmark_check", 900))) return;
  await syncBenchmark().catch((error: unknown) => console.error("Benchmark sync failed", error));
};

export const loadBenchmark = cache(async (): Promise<BenchmarkResults | null> => {
  void refresh().catch(() => undefined);
  const raw = await storage().getObject(RESULTS_KEY);
  if (!raw) return null;
  return JSON.parse(raw.toString("utf8")) as BenchmarkResults;
});
