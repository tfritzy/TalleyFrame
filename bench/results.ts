import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { computeCounts, type LineRegion, type Tracks } from "../web/src/lib/core/counting";

interface Crossing {
  line: string;
  label: string;
  t: number;
}

interface Clip {
  id: string;
  title?: string;
  scene: string;
  category?: string;
  type?: string;
  classes: string[];
  page?: string;
  credit?: string;
  license?: string;
  public?: boolean;
  start: number;
  end: number;
  lines?: { name: string; a: { x: number; y: number }; b: { x: number; y: number } }[];
  truth?: Record<string, Record<string, number>>;
  crossings?: Crossing[];
}

interface Tally {
  truth: number;
  counted: number;
  matched: number;
}

const GROUPS: Record<string, string[]> = { vehicle: ["vehicle", "car", "truck", "bus", "motorcycle"] };
const MATCH_SECONDS = 1.5;

const [clipsPath, publicDir, armName, outPath, runDate] = process.argv.slice(2);
const clips = JSON.parse(readFileSync(clipsPath, "utf8")) as Clip[];

const sourceOf = (clip: Clip) => {
  const page = clip.page ?? "";
  if (page.includes("pexels.com")) return { name: "Pexels", license: clip.license ?? "Pexels License" };
  if (page.includes("mixkit.co")) return { name: "Mixkit", license: clip.license ?? "Mixkit License" };
  if (page.includes("mevadata")) return { name: "MEVA", license: clip.license ?? "CC BY 4.0" };
  return { name: "Other", license: clip.license ?? "" };
};

const groupOf = (label: string, wanted: Record<string, number>): string => {
  for (const [group, members] of Object.entries(GROUPS)) {
    if (group in wanted && members.includes(label)) return group;
  }
  return label;
};

const matchEvents = (truth: number[], counted: number[]): number => {
  const used = new Set<number>();
  let matched = 0;
  for (const t of [...truth].sort((a, b) => a - b)) {
    let best = -1;
    let bestGap = Infinity;
    counted.forEach((c, i) => {
      const gap = Math.abs(c - t);
      if (!used.has(i) && gap <= MATCH_SECONDS && gap < bestGap) {
        best = i;
        bestGap = gap;
      }
    });
    if (best >= 0) {
      used.add(best);
      matched += 1;
    }
  }
  return matched;
};

const out = [];
for (const clip of clips) {
  if (!clip.public || !clip.truth || !clip.lines?.length) continue;
  const path = join(publicDir, clip.id, "tracks.json.gz");
  if (!existsSync(path)) continue;
  const tracks = JSON.parse(gunzipSync(readFileSync(path)).toString("utf8")) as Tracks;
  const regions: LineRegion[] = clip.lines.map((l, i) => ({ id: `l${i}`, name: l.name, kind: "line", a: l.a, b: l.b }));
  const result = computeCounts(tracks, regions);
  const byObject: Record<string, Tally> = {};
  const lines = [];
  for (const region of regions) {
    const wanted = clip.truth[region.name] ?? {};
    const events = result.events.filter((e) => e.regionId === region.id && (e.kind === "forward" || e.kind === "backward"));
    const objects: Record<string, Tally> = {};
    for (const object of Object.keys(wanted)) {
      const counted = events.filter((e) => groupOf(e.label, wanted) === object);
      const truthTimes = clip.crossings?.filter((c) => c.line === region.name && c.label === object).map((c) => c.t);
      const matched =
        truthTimes && truthTimes.length === wanted[object]
          ? matchEvents(truthTimes, counted.map((e) => e.t))
          : Math.min(wanted[object], counted.length);
      objects[object] = { truth: wanted[object], counted: counted.length, matched };
      const all = (byObject[object] ??= { truth: 0, counted: 0, matched: 0 });
      all.truth += wanted[object];
      all.counted += counted.length;
      all.matched += matched;
    }
    lines.push({ name: region.name, a: region.a, b: region.b, objects });
  }
  const sum = Object.values(byObject).reduce((s, t) => ({ truth: s.truth + t.truth, counted: s.counted + t.counted, matched: s.matched + t.matched }), {
    truth: 0,
    counted: 0,
    matched: 0,
  });
  out.push({
    id: clip.id,
    title: clip.title ?? clip.scene,
    category: clip.category ?? clip.type ?? "Other",
    duration: Math.round((clip.end - clip.start) * 10) / 10,
    width: tracks.width,
    height: tracks.height,
    source: { ...sourceOf(clip), url: clip.page ?? "", credit: clip.credit ?? "" },
    lines,
    objects: byObject,
    ...sum,
    missed: sum.truth - sum.matched,
    extra: sum.counted - sum.matched,
  });
}

const results = { version: 1, updated: runDate || new Date().toISOString().slice(0, 10), setting: armName, clips: out };
writeFileSync(outPath, JSON.stringify(results, null, 2) + "\n");
console.log(`Wrote ${out.length} clips to ${outPath}`);
