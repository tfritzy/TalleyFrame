import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { computeCounts, type LineRegion, type Tracks } from "../web/src/lib/core/counting";

interface Clip {
  id: string;
  classes: string[];
  lines?: { name: string; a: { x: number; y: number }; b: { x: number; y: number } }[];
  truth?: Record<string, Record<string, number>>;
}

const [clipsPath, tracksDir, armsPath] = process.argv.slice(2);
const clips = JSON.parse(readFileSync(clipsPath, "utf8")) as Clip[];
const arms = JSON.parse(readFileSync(armsPath, "utf8")) as { name: string }[];

for (const clip of clips) {
  if (!clip.truth || !clip.lines?.length) continue;
  for (const arm of arms) {
    const path = join(tracksDir, `${clip.id}-${arm.name}.json`);
    if (!existsSync(path)) continue;
    const tracks = JSON.parse(readFileSync(path, "utf8")) as Tracks;
    const regions: LineRegion[] = clip.lines.map((l, i) => ({ id: `l${i}`, name: l.name, kind: "line", a: l.a, b: l.b }));
    const result = computeCounts(tracks, regions);
    for (const region of regions) {
      const evs = result.events
        .filter((e) => e.regionId === region.id && clip.classes.includes(e.label))
        .map((e) => `${e.t.toFixed(1)}${e.label[0]}${e.kind === "forward" ? ">" : "<"}`);
      console.log(`${clip.id}\t${arm.name}\t${region.name}\t${evs.length}\t${evs.join(" ")}`);
    }
  }
}
