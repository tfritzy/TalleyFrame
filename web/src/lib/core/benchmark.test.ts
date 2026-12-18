import { describe, expect, it } from "vitest";
import { byCategory, byObject, overall } from "./benchmark";

const clips: Parameters<typeof overall>[0] = [
  { category: "Street", truth: 10, counted: 11, matched: 9, objects: { person: { truth: 6, counted: 7, matched: 6 }, vehicle: { truth: 4, counted: 4, matched: 3 } } },
  { category: "Street", truth: 4, counted: 2, matched: 2, objects: { person: { truth: 4, counted: 2, matched: 2 } } },
  { category: "Thermal", truth: 5, counted: 5, matched: 5, objects: { vehicle: { truth: 5, counted: 5, matched: 5 } } },
];

describe("benchmark summaries", () => {
  it("keeps misses and extras apart so they can't cancel out", () => {
    const all = overall(clips);
    expect(all).toMatchObject({ truth: 19, counted: 18, matched: 16, missed: 3, extra: 2, videos: 3 });
  });

  it("groups by footage type and by object", () => {
    expect(byCategory(clips).map((g) => [g.label, g.videos, g.matched, g.truth])).toEqual([
      ["Street", 2, 11, 14],
      ["Thermal", 1, 5, 5],
    ]);
    expect(byObject(clips).map((g) => [g.label, g.missed, g.extra])).toEqual([
      ["People", 2, 1],
      ["Vehicles", 1, 1],
    ]);
  });
});
