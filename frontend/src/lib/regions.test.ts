import { describe, expect, it } from "vitest";
import raw from "./fixtures/regions.json?raw";
import { analyzeRegions, buildFrameIndex, countsAt, nearestFrame, peakMoments, regionEvents } from "./regions";
import type { RegionConfig, RegionResult, TrackData } from "./types";

interface Case {
  config: RegionConfig;
  expected: RegionResult[];
}

interface Fixture {
  tracks: TrackData;
  cases: Record<string, Case>;
}

const fixture: Fixture = JSON.parse(raw);
const { tracks, cases } = fixture;

describe("region analysis matches the server", () => {
  for (const [anchor, testCase] of Object.entries(cases)) {
    it(`agrees for the ${anchor} anchor`, () => {
      const actual = analyzeRegions(tracks, testCase.config);
      expect(actual.length).toBe(testCase.expected.length);
      actual.forEach((region, index) => {
        const expected = testCase.expected[index];
        expect(region.name).toBe(expected.name);
        expect(region.counts.length).toBe(expected.counts.length);
        region.counts.forEach((count, row) => {
          const want: Record<string, number | string> = { ...expected.counts[row] };
          for (const [key, value] of Object.entries(count)) {
            if (typeof value === "number") expect(value).toBeCloseTo(want[key] as number, 1);
            else expect(value).toBe(want[key]);
          }
        });
      });
    });
  }

  it("finds the nearest frame", () => {
    expect(nearestFrame([0, 0.1, 0.2, 0.3], 0.16)).toBe(2);
    expect(nearestFrame([0, 0.1, 0.2, 0.3], 9)).toBe(3);
    expect(nearestFrame([], 1)).toBe(-1);
  });

  it("lists the same crossings the totals count, and running counts end at the totals", () => {
    const index = buildFrameIndex(tracks);
    for (const testCase of Object.values(cases)) {
      const events = regionEvents(tracks, testCase.config);
      const end = countsAt(tracks, index, testCase.config, events, Number.MAX_SAFE_INTEGER);
      for (const region of analyzeRegions(tracks, testCase.config)) {
        const listed = events.filter((event) => event.regionId === region.id);
        const moment = end.regions.find((item) => item.id === region.id);
        if (region.type === "line") {
          const inTotal = region.counts.reduce((sum, row) => sum + row.in, 0);
          const outTotal = region.counts.reduce((sum, row) => sum + row.out, 0);
          expect(listed.filter((event) => event.kind === "in").length).toBe(inTotal);
          expect(listed.filter((event) => event.kind === "out").length).toBe(outTotal);
          expect(moment?.in).toBe(inTotal);
          expect(moment?.out).toBe(outTotal);
        } else {
          expect(listed.length).toBe(region.counts.reduce((sum, row) => sum + row.entered, 0));
        }
      }
      expect(events.every((event, position) => position === 0 || events[position - 1].time <= event.time)).toBe(true);
    }
  });

  it("picks busy moments spread across the video", () => {
    const index = buildFrameIndex(tracks);
    const peaks = peakMoments(index, 3);
    expect(peaks.length).toBeGreaterThan(0);
    expect(peaks.every((peak) => peak.total > 0)).toBe(true);
    expect(peaks.every((peak, position) => position === 0 || peaks[position - 1].time < peak.time)).toBe(true);
  });
});
