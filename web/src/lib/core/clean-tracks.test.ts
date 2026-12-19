import { describe, expect, it } from "vitest";
import { cleanTracks } from "./clean-tracks";
import { computeCounts, type LineRegion, type Track, type Tracks } from "./counting";

const walk = (id: number, label: number, from: number, to: number, x0: number, speed: number, y = 0.5): Track => {
  const t: number[] = [];
  const b: number[] = [];
  for (let s = from; s <= to + 1e-9; s += 0.1) {
    const time = Math.round(s * 1000) / 1000;
    t.push(time);
    b.push(x0 + speed * (time - from) - 0.03, y - 0.05, 0.06, 0.1);
  }
  return { id, label, t, b };
};

const make = (tracks: Track[]): Tracks => ({ version: 1, width: 1600, height: 900, duration: 20, sampleFps: 10, labels: ["person", "car", "truck"], tracks });
const line: LineRegion = { id: "l", name: "Line", kind: "line", a: { x: 0.5, y: 0 }, b: { x: 0.5, y: 1 } };

describe("cleanTracks", () => {
  it("joins a track that drops out for a moment into one object", () => {
    const first = walk(1, 0, 0, 2, 0.2, 0.1);
    const second = walk(2, 0, 2.6, 5, 0.2 + 0.1 * 2.6, 0.1);
    const out = cleanTracks(make([first, second]));
    expect(out.tracks).toHaveLength(1);
    expect(out.tracks[0].id).toBe(1);
  });

  it("counts one crossing when the object drops out right at the line", () => {
    const first = walk(1, 0, 0, 2.9, 0.2, 0.1);
    const second = walk(2, 0, 3.3, 6, 0.2 + 0.1 * 3.3, 0.1);
    const result = computeCounts(make([first, second]), [line]);
    expect(result.regions[0].total).toBe(1);
    expect(result.totals.person).toBe(1);
  });

  it("merges a car also seen as a truck at the same moment", () => {
    const car = walk(1, 1, 0, 6, 0.2, 0.1);
    const truck = walk(2, 2, 0, 6, 0.2, 0.1);
    const result = computeCounts(make([car, truck]), [line]);
    expect(result.regions[0].total).toBe(1);
  });

  it("keeps two people walking side by side apart", () => {
    const a = walk(1, 0, 0, 6, 0.2, 0.1, 0.3);
    const b = walk(2, 0, 0, 6, 0.2, 0.1, 0.7);
    expect(computeCounts(make([a, b]), [line]).regions[0].total).toBe(2);
  });

  it("keeps someone who leaves the frame apart from someone who comes in later", () => {
    const leaving = walk(1, 0, 0, 1, 0.08, -0.1);
    const coming = walk(2, 0, 1.5, 3, 0.03, 0.1);
    expect(cleanTracks(make([leaving, coming])).tracks).toHaveLength(2);
  });

  it("keeps a short real object", () => {
    const quick = walk(1, 0, 0, 0.4, 0.45, 0.3);
    expect(computeCounts(make([quick]), [line]).regions[0].total).toBe(1);
  });
});
