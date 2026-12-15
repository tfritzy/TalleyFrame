import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Region, TrackData } from "../api/types";
import { computeEvents, pointInPolygon, totalsAt } from "./counting";

interface Case {
  name: string;
  data: Pick<TrackData, "fps" | "box_scale" | "labels" | "tracks">;
  regions: Region[];
  expected: { time: number; track_id: number; kind: string; region_id: string | null; direction: string | null }[];
}

const cases = JSON.parse(
  readFileSync(resolve(__dirname, "../../../api/tests/fixtures/counting_cases.json"), "utf8"),
) as Case[];

describe("counting matches the API", () => {
  for (const c of cases) {
    it(c.name, () => {
      const got = computeEvents(c.data, c.regions).map((e) => ({
        time: Math.round(e.time * 1000) / 1000,
        track_id: e.trackId,
        kind: e.kind,
        region_id: e.regionId,
        direction: e.direction,
      }));
      expect(got).toEqual(c.expected);
    });
  }
});

describe("totalsAt", () => {
  const several = cases.find((c) => c.name === "several objects and regions")!;
  const events = computeEvents(several.data, several.regions);

  it("counts everything by the end", () => {
    const totals = totalsAt(events, several.regions);
    expect(totals.objects.get("car")).toBe(2);
    expect(totals.objects.get("truck")).toBe(1);
    expect(totals.regions.get("l1")).toMatchObject({ in: 1, out: 1 });
    expect(totals.regions.get("z1")).toMatchObject({ in: 2, out: 1 });
  });

  it("counts only what happened so far", () => {
    const totals = totalsAt(events, several.regions, 0.6);
    expect(totals.objects.get("car")).toBe(1);
    expect(totals.objects.get("truck")).toBe(1);
    expect(totals.regions.get("l1")).toMatchObject({ in: 1, out: 0 });
  });
});

describe("pointInPolygon", () => {
  it("handles concave shapes", () => {
    const shape: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0.5, 0.4],
      [0, 1],
    ];
    expect(pointInPolygon(0.2, 0.2, shape)).toBe(true);
    expect(pointInPolygon(0.5, 0.8, shape)).toBe(false);
  });
});
