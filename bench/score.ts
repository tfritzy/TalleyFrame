import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { computeCounts, type LineRegion, type Tracks } from "../web/src/lib/core/counting";

interface Clip {
  id: string;
  pexels?: number;
  scene: string;
  classes: string[];
  lines?: { name: string; a: { x: number; y: number }; b: { x: number; y: number } }[];
  truth?: Record<string, Record<string, number>>;
}

const [clipsPath, tracksDir, reportPath] = process.argv.slice(2);
const clips = JSON.parse(readFileSync(clipsPath, "utf8")) as Clip[];
const ORDER = ["everyday", "everyday-low", "everyday-high", "everyday-loose", "open", "open-loose", "open-high", "open-high-low"];
const found = new Set(
  (existsSync(tracksDir) ? readdirSync(tracksDir) : [])
    .map((f) => /^.+?-(everyday|everyday-low|everyday-high|everyday-loose|open|open-loose|open-high|open-high-low)\.json$/.exec(f)?.[1])
    .filter((m): m is string => Boolean(m)),
);
const models = ORDER.filter((m) => found.has(m));
const totals: Record<string, { error: number; truth: number; clips: number }> = {};
const rows: string[] = ["| Clip | Scene | Truth | " + models.join(" | ") + " |", "|---|---|---|" + models.map(() => "---").join("|") + "|"];

for (const clip of clips) {
  if (!clip.truth || !clip.lines?.length) continue;
  if (!models.some((m) => existsSync(join(tracksDir, `${clip.id}-${m}.json`)))) continue;
  const truth = Object.values(clip.truth).reduce((s, c) => s + Object.values(c).reduce((a, b) => a + b, 0), 0);
  const cells: string[] = [];
  for (const model of models) {
    const path = join(tracksDir, `${clip.id}-${model}.json`);
    if (!existsSync(path)) {
      cells.push("–");
      continue;
    }
    const tracks = JSON.parse(readFileSync(path, "utf8")) as Tracks;
    const regions: LineRegion[] = clip.lines.map((l, i) => ({ id: `l${i}`, name: l.name, kind: "line", a: l.a, b: l.b }));
    const result = computeCounts(tracks, regions);
    let error = 0;
    let got = 0;
    for (const region of result.regions) {
      if (region.kind !== "line") continue;
      const expected = clip.truth[region.name] ?? {};
      for (const label of clip.classes) {
        const counted = (region.byLabel[label]?.forward ?? 0) + (region.byLabel[label]?.backward ?? 0);
        got += counted;
        error += Math.abs(counted - (expected[label] ?? 0));
      }
    }
    const t = (totals[model] ??= { error: 0, truth: 0, clips: 0 });
    t.error += error;
    t.truth += truth;
    t.clips += 1;
    cells.push(`${got} (off ${error})`);
  }
  rows.push(`| ${clip.id} | ${clip.scene} | ${truth} | ${cells.join(" | ")} |`);
}

const summary = models.map((m) => {
  const t = totals[m];
  if (!t) return `${m}: no results`;
  return `${m}: ${t.error} miscounted of ${t.truth} crossings over ${t.clips} clips (${((100 * t.error) / Math.max(1, t.truth)).toFixed(1)}% error)`;
});
const report = [...summary, "", ...rows].join("\n");
console.log(report);
if (reportPath) writeFileSync(reportPath, report + "\n");
