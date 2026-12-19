import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { computeCounts, type LineRegion, type Tracks } from "../web/src/lib/core/counting";

interface Clip {
  id: string;
  scene: string;
  type?: string;
  classes: string[];
  lines?: { name: string; a: { x: number; y: number }; b: { x: number; y: number } }[];
  truth?: Record<string, Record<string, number>>;
}

interface Arm {
  name: string;
  model: string;
  imgsz: number;
  fps: number;
  conf: number;
  tracker: string;
  group: string;
}

interface Total {
  error: number;
  truth: number;
  clips: number;
  gpuSeconds: number;
  videoSeconds: number;
  byType: Record<string, { error: number; truth: number }>;
}

const GROUPS: Record<string, string[]> = { vehicle: ["vehicle", "car", "truck", "bus", "motorcycle"] };
const GPU_DOLLARS_PER_HOUR = 0.8;
const SYNTHETIC = "synthetic cctv copy";

const [clipsPath, tracksDir, armsPath, reportPath] = process.argv.slice(2);
const clips = JSON.parse(readFileSync(clipsPath, "utf8")) as Clip[];
const arms = JSON.parse(readFileSync(armsPath, "utf8")) as Arm[];
const totals: Record<string, Total> = {};
const perClip: { clip: Clip; type: string; truth: number; cells: Record<string, string> }[] = [];

const typeOf = (clip: Clip) => (clip.id.endsWith("--cctv") ? SYNTHETIC : (clip.type ?? "other"));

for (const clip of clips) {
  if (!clip.truth || !clip.lines?.length) continue;
  const type = typeOf(clip);
  const truth = Object.values(clip.truth).reduce((s, c) => s + Object.values(c).reduce((a, b) => a + b, 0), 0);
  const cells: Record<string, string> = {};
  for (const arm of arms) {
    const path = join(tracksDir, `${clip.id}-${arm.name}.json`);
    if (!existsSync(path)) continue;
    const tracks = JSON.parse(readFileSync(path, "utf8")) as Tracks & { gpuSeconds?: number };
    const regions: LineRegion[] = clip.lines.map((l, i) => ({ id: `l${i}`, name: l.name, kind: "line", a: l.a, b: l.b }));
    const result = computeCounts(tracks, regions);
    let error = 0;
    let got = 0;
    for (const region of result.regions) {
      if (region.kind !== "line") continue;
      const expected = clip.truth[region.name] ?? {};
      const counted = (label: string) => (region.byLabel[label]?.forward ?? 0) + (region.byLabel[label]?.backward ?? 0);
      const grouped = new Set<string>();
      for (const [name, members] of Object.entries(GROUPS)) {
        if (!(name in expected)) continue;
        const n = members.reduce((s, m) => s + counted(m), 0);
        members.forEach((m) => grouped.add(m));
        got += n;
        error += Math.abs(n - expected[name]);
      }
      for (const label of clip.classes) {
        if (grouped.has(label)) continue;
        const n = counted(label);
        got += n;
        error += Math.abs(n - (expected[label] ?? 0));
      }
    }
    const t = (totals[arm.name] ??= { error: 0, truth: 0, clips: 0, gpuSeconds: 0, videoSeconds: 0, byType: {} });
    const bt = (t.byType[type] ??= { error: 0, truth: 0 });
    bt.error += error;
    bt.truth += truth;
    if (type !== SYNTHETIC) {
      t.error += error;
      t.truth += truth;
      t.clips += 1;
      t.gpuSeconds += tracks.gpuSeconds ?? 0;
      t.videoSeconds += tracks.duration;
    }
    cells[arm.name] = `${got} (off ${error})`;
  }
  if (Object.keys(cells).length) perClip.push({ clip, type, truth, cells });
}

const types = [...new Set(perClip.map((r) => r.type))].sort((a, b) => (a === SYNTHETIC ? 1 : b === SYNTHETIC ? -1 : a.localeCompare(b)));
const ranked = arms
  .filter((a) => totals[a.name])
  .sort((a, b) => {
    const ta = totals[a.name];
    const tb = totals[b.name];
    return ta.error - tb.error || ta.gpuSeconds / ta.videoSeconds - tb.gpuSeconds / tb.videoSeconds;
  });

const pct = (e: number, t: number) => `${((100 * e) / Math.max(1, t)).toFixed(1)}%`;
const lines: string[] = [];
lines.push(`GPU cost assumes $${GPU_DOLLARS_PER_HOUR.toFixed(2)} per GPU hour. Synthetic cctv copies are shown but left out of the totals.`, "");
lines.push(
  `| Setting | Group | Miscounted | Error | ${types.join(" | ")} | GPU s per video min | $ per video hour |`,
  `|---|---|---|---|${types.map(() => "---").join("|")}|---|---|`,
);
for (const arm of ranked) {
  const t = totals[arm.name];
  const perMin = t.videoSeconds ? (60 * t.gpuSeconds) / t.videoSeconds : 0;
  const dollars = (perMin * 60 * GPU_DOLLARS_PER_HOUR) / 3600;
  const byType = types.map((ty) => (t.byType[ty] ? `${t.byType[ty].error}/${t.byType[ty].truth}` : "–"));
  lines.push(`| ${arm.name} | ${arm.group} | ${t.error}/${t.truth} | ${pct(t.error, t.truth)} | ${byType.join(" | ")} | ${perMin.toFixed(1)} | ${dollars.toFixed(2)} |`);
}

const shown = [...new Set(["everyday", ...ranked.slice(0, 5).map((a) => a.name)])].filter((n) => totals[n]);
lines.push("", `| Clip | Type | Truth | ${shown.join(" | ")} |`, `|---|---|---|${shown.map(() => "---").join("|")}|`);
for (const row of perClip) {
  lines.push(`| ${row.clip.id} | ${row.type} | ${row.truth} | ${shown.map((n) => row.cells[n] ?? "–").join(" | ")} |`);
}

const report = lines.join("\n");
console.log(report);
if (reportPath) writeFileSync(reportPath, report + "\n");
