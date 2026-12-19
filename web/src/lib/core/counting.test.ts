import { describe, expect, it } from "vitest";
import {
  crossingKey,
  areaVisits,
  busiestWindow,
  computeCounts,
  intervalCsv,
  intervalTable,
  eventsCsv,
  lineCrossings,
  averageHeading,
  travelAngle,
  parseRegions,
  pointInPolygon,
  headline,
  summaryText,
  suggestLine,
  directionNames,
  crossingCount,
  movingTracks,
  type AreaRegion,
  type LineRegion,
  type Track,
  type Tracks,
} from "./counting";

const track = (id: number, label: number, points: [number, number, number][]): Track => ({
  id,
  label,
  t: points.map((p) => p[0]),
  b: points.flatMap(([, x, y]) => [x - 0.02, y - 0.02, 0.04, 0.04]),
});

const horizontal: LineRegion = { id: "l1", name: "Road", kind: "line", a: { x: 0.1, y: 0.5 }, b: { x: 0.9, y: 0.5 } };

const box: AreaRegion = {
  id: "a1",
  name: "Lot",
  kind: "area",
  points: [
    { x: 0.2, y: 0.2 },
    { x: 0.4, y: 0.2 },
    { x: 0.4, y: 0.4 },
    { x: 0.2, y: 0.4 },
  ],
};

describe("lineCrossings", () => {
  it("counts a downward crossing as forward with an interpolated time", () => {
    const t = track(1, 0, [
      [0, 0.5, 0.3],
      [1, 0.5, 0.45],
      [2, 0.5, 0.55],
      [3, 0.5, 0.7],
    ]);
    const out = lineCrossings(horizontal, t);
    expect(out).toHaveLength(1);
    expect(out[0].direction).toBe("forward");
    expect(out[0].t).toBeCloseTo(1.5, 5);
  });

  it("counts an upward crossing as backward", () => {
    const t = track(1, 0, [
      [0, 0.5, 0.7],
      [1, 0.5, 0.6],
      [2, 0.5, 0.4],
    ]);
    expect(lineCrossings(horizontal, t).map((c) => c.direction)).toEqual(["backward"]);
  });

  it("ignores movement past the end of the line", () => {
    const t = track(1, 0, [
      [0, 0.95, 0.3],
      [1, 0.95, 0.7],
      [2, 0.95, 0.8],
    ]);
    expect(lineCrossings(horizontal, t)).toHaveLength(0);
  });

  it("does not double count jitter on the line", () => {
    const t = track(1, 0, [
      [0, 0.5, 0.4],
      [0.1, 0.5, 0.502],
      [0.2, 0.5, 0.498],
      [0.3, 0.5, 0.503],
      [0.4, 0.5, 0.6],
    ]);
    expect(lineCrossings(horizontal, t)).toHaveLength(1);
  });

  it("counts a real return trip", () => {
    const t = track(1, 0, [
      [0, 0.5, 0.3],
      [1, 0.5, 0.7],
      [3, 0.5, 0.7],
      [4, 0.5, 0.3],
    ]);
    expect(lineCrossings(horizontal, t).map((c) => c.direction)).toEqual(["forward", "backward"]);
  });
});

describe("areas", () => {
  it("detects points inside a polygon", () => {
    expect(pointInPolygon({ x: 0.3, y: 0.3 }, box.points)).toBe(true);
    expect(pointInPolygon({ x: 0.5, y: 0.3 }, box.points)).toBe(false);
  });

  it("records an entry from outside and the dwell time", () => {
    const t = track(1, 0, [
      [0, 0.1, 0.3],
      [1, 0.15, 0.3],
      [2, 0.3, 0.3],
      [3, 0.3, 0.3],
      [4, 0.3, 0.3],
      [5, 0.6, 0.3],
      [6, 0.7, 0.3],
    ]);
    const visits = areaVisits(box, t);
    expect(visits).toHaveLength(1);
    expect(visits[0]).toMatchObject({ enter: 2, exit: 4, enteredFromOutside: true });
  });

  it("does not count an object that was already inside as entering", () => {
    const t = track(1, 0, [
      [0, 0.3, 0.3],
      [1, 0.3, 0.3],
      [2, 0.3, 0.3],
    ]);
    expect(areaVisits(box, t)[0].enteredFromOutside).toBe(false);
  });
});

describe("computeCounts", () => {
  const tracks: Tracks = {
    version: 1,
    width: 1280,
    height: 720,
    duration: 10,
    sampleFps: 10,
    labels: ["car", "person"],
    tracks: [
      track(1, 0, [
        [0, 0.5, 0.3],
        [1, 0.5, 0.45],
        [2, 0.5, 0.55],
        [3, 0.5, 0.7],
      ]),
      track(2, 0, [
        [4, 0.3, 0.8],
        [5, 0.3, 0.6],
        [6, 0.3, 0.3],
        [7, 0.3, 0.3],
        [8, 0.3, 0.3],
      ]),
      track(3, 1, [
        [1, 0.7, 0.1],
        [2, 0.7, 0.1],
        [3, 0.7, 0.1],
      ]),
      track(4, 1, [
        [1, 0.1, 0.1],
        [2, 0.1, 0.1],
      ]),
    ],
  };

  it("totals unique objects and counts each line and area", () => {
    const results = computeCounts(tracks, [horizontal, box]);
    expect(results.totals).toEqual({ vehicle: 2, person: 1 });
    expect(results.total).toBe(3);
    const line = results.regions[0];
    expect(line.kind === "line" && [line.forward, line.backward]).toEqual([1, 1]);
    const area = results.regions[1];
    expect(area.kind === "area" && [area.total, area.entered, area.peak]).toEqual([1, 1, 1]);
    expect(results.events.filter((e) => e.regionId === "l1")).toHaveLength(2);
    expect(summaryText(results)).toBe("Found 2 vehicles, 1 person.");
  });

  it("leaves out crossings removed by hand", () => {
    const all = computeCounts(tracks, [horizontal]);
    const first = all.events.find((e) => e.regionId === "l1");
    if (!first) throw new Error("no crossing");
    const results = computeCounts(tracks, [horizontal], [crossingKey(first)]);
    const line = results.regions[0];
    expect(line.kind === "line" && line.total).toBe(1);
    expect(results.events.some((e) => e.regionId === "l1" && e.trackId === first.trackId)).toBe(false);
  });

  it("writes a CSV with one row per event and escapes formulas", () => {
    const regions = parseRegions([{ ...horizontal, name: "=Main st" }]);
    const csv = eventsCsv(computeCounts(tracks, regions), regions);
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe("video_time,seconds,object,object_id,line_or_area,event");
    expect(csv).toContain("'=Main st");
    expect(csv).not.toContain("first seen");
  });
});

describe("intervals and clock time", () => {
  const tracks: Tracks = {
    version: 1,
    width: 100,
    height: 100,
    duration: 120,
    sampleFps: 10,
    labels: ["car"],
    tracks: [0, 10, 70].map((start, i) =>
      track(i + 1, 0, [
        [start, 0.5, 0.3],
        [start + 1, 0.5, 0.45],
        [start + 2, 0.5, 0.55],
        [start + 3, 0.5, 0.7],
      ]),
    ),
  };
  const regions = parseRegions([{ ...horizontal, forwardName: "Southbound" }]);
  const results = computeCounts(tracks, regions);

  it("bins crossings per interval", () => {
    const { columns, rows } = intervalTable(results, regions, 120, 60);
    expect(columns.map((c) => c.name)).toEqual(["Road ↓ Southbound", "Road ↑"]);
    expect(rows.map((r) => r.values["l1:forward"])).toEqual([2, 1]);
  });

  it("writes real clock times when the start time is known", () => {
    const start = new Date("2026-03-02T13:00:00Z");
    const csv = intervalCsv(results, regions, 120, 60, { start, timeZone: "America/Chicago" });
    expect(csv.split("\n")[1]).toBe("7:00 AM,7:01 AM,2,0");
    expect(eventsCsv(results, regions, { start, timeZone: "UTC" })).toContain("1:00:01 PM");
  });

  it("finds the busiest window", () => {
    expect(busiestWindow(results, regions, 120, 60)).toEqual({ start: 0, count: 2 });
  });
});

describe("parseRegions", () => {
  it("rejects short lines and bad shapes", () => {
    expect(() => parseRegions([{ kind: "line", a: { x: 0.1, y: 0.1 }, b: { x: 0.1, y: 0.1 } }])).toThrow();
    expect(() => parseRegions([{ kind: "area", points: [{ x: 0, y: 0 }] }])).toThrow();
    expect(() => parseRegions([{ kind: "circle" }])).toThrow();
  });

  it("clamps points and fills in names", () => {
    const [r] = parseRegions([{ kind: "line", a: { x: -1, y: 0.5 }, b: { x: 2, y: 0.5 } }]);
    expect(r).toMatchObject({ id: "r1", name: "Line 1", a: { x: 0, y: 0.5 }, b: { x: 1, y: 0.5 } });
  });
});

describe("headline", () => {
  const tracks: Tracks = {
    version: 1,
    width: 100,
    height: 100,
    duration: 10,
    sampleFps: 10,
    labels: ["car", "person"],
    tracks: [
      { id: 1, label: 0, t: [0, 1, 2, 3], b: [0.1, 0.1, 0.2, 0.2, 0.1, 0.3, 0.2, 0.4, 0.1, 0.6, 0.2, 0.7, 0.1, 0.8, 0.2, 0.9] },
      { id: 2, label: 1, t: [0, 1, 2], b: [0.6, 0.1, 0.7, 0.2, 0.6, 0.15, 0.7, 0.25, 0.6, 0.2, 0.7, 0.3] },
    ],
  };
  const line: LineRegion = { id: "l", name: "Gate", kind: "line", a: { x: 0, y: 0.5 }, b: { x: 1, y: 0.5 } };

  it("leads with what crossed the line, not everything seen", () => {
    const top = headline(computeCounts(tracks, [line]));
    expect(top.counted).toBe(1);
    expect(top.tiles[0]).toEqual({ key: "l", label: "Crossed Gate", value: 1 });
    expect(top.tiles).toHaveLength(1);
  });

  it("splits a single line by direction", () => {
    const top = headline(computeCounts(tracks, [line]), [line]);
    expect(top.tiles.map((t) => [t.label, t.value])).toEqual([
      ["Crossed Gate", 1],
      ["↓", 1],
      ["↑", 0],
    ]);
  });

  it("shows everything seen when there are no lines", () => {
    const top = headline(computeCounts(tracks, []));
    expect(top.tiles.map((t) => [t.label, t.value])).toEqual([["Total seen", 2], ["Vehicles", 1], ["People", 1]]);
  });
});

describe("suggestLine", () => {
  const leftToRight = (id: number, y: number, offset = 0): Track =>
    track(id, 0, [0, 1, 2, 3, 4, 5].map((i) => [offset + i, 0.1 + i * 0.15, y] as [number, number, number]));

  it("returns nothing when nothing moves", () => {
    const still = track(1, 0, [
      [0, 0.5, 0.5],
      [1, 0.5, 0.5],
      [2, 0.5, 0.5],
    ]);
    expect(suggestLine([still])).toBeNull();
    expect(movingTracks([still])).toHaveLength(0);
  });

  it("draws a vertical line across side-on traffic and counts every pass", () => {
    const tracks = [leftToRight(1, 0.6), leftToRight(2, 0.62, 3), leftToRight(3, 0.58, 6)];
    const out = suggestLine(tracks);
    expect(out).not.toBeNull();
    expect(out?.a.x).toBeCloseTo(out?.b.x ?? 0, 5);
    expect(out?.crossings).toBe(3);
  });

  it("counts traffic in both directions along the same road", () => {
    const back = (id: number): Track =>
      track(id, 0, [0, 1, 2, 3, 4, 5].map((i) => [i, 0.85 - i * 0.15, 0.4] as [number, number, number]));
    const out = suggestLine([leftToRight(1, 0.6), back(2), back(3)]);
    expect(out?.crossings).toBe(3);
  });

  it("crosses the paths when traffic only uses part of the frame", () => {
    const down = (id: number, x: number): Track =>
      track(id, 0, [0, 1, 2, 3].map((i) => [i, x, 0.05 + i * 0.1] as [number, number, number]));
    const tracks = [down(1, 0.8), down(2, 0.82), down(3, 0.78)];
    const out = suggestLine(tracks);
    expect(out?.a.y).toBeCloseTo(out?.b.y ?? 0, 5);
    expect(out?.crossings).toBe(3);
    const line: LineRegion = { id: "x", name: "x", kind: "line", a: out!.a, b: out!.b };
    expect(crossingCount(line, tracks)).toBe(3);
  });
});

describe("directionNames", () => {
  it("shows each direction as an arrow pointing where things go on screen", () => {
    expect(directionNames(horizontal)).toEqual({ forward: "↓", backward: "↑" });
    const vertical: LineRegion = { id: "v", name: "V", kind: "line", a: { x: 0.5, y: 0.9 }, b: { x: 0.5, y: 0.1 } };
    expect(directionNames(vertical)).toEqual({ forward: "→", backward: "←" });
    const diagonal: LineRegion = { id: "d", name: "D", kind: "line", a: { x: 0.2, y: 0.2 }, b: { x: 0.8, y: 0.8 } };
    expect(directionNames(diagonal, 1)).toEqual({ forward: "↙", backward: "↗" });
  });

  it("keeps names people typed", () => {
    expect(directionNames({ ...horizontal, forwardName: "Northbound", backwardName: " " })).toEqual({
      forward: "↓ Northbound",
      backward: "↑",
    });
  });
});

describe("headings", () => {
  const square: Tracks = { version: 1, width: 100, height: 100, duration: 10, sampleFps: 10, labels: ["car"], tracks: [] };

  it("gives a straight crossing the line's own direction", () => {
    const t = track(1, 0, [
      [0, 0.5, 0.3],
      [0.5, 0.5, 0.45],
      [1, 0.5, 0.55],
      [1.5, 0.5, 0.7],
    ]);
    expect(lineCrossings(horizontal, t, 1)[0].heading).toBeCloseTo(90, 5);
  });

  it("follows a diagonal crossing", () => {
    const t = track(1, 0, [
      [0, 0.3, 0.3],
      [0.5, 0.45, 0.45],
      [1, 0.55, 0.55],
      [1.5, 0.7, 0.7],
    ]);
    expect(lineCrossings(horizontal, t, 1)[0].heading).toBeCloseTo(45, 5);
  });

  it("keeps a heading on the side it crossed to", () => {
    const t = track(1, 0, [
      [0, 0.2, 0.49],
      [0.5, 0.5, 0.495],
      [1, 0.8, 0.51],
    ]);
    const h = lineCrossings({ ...horizontal, a: { x: 0, y: 0.5 }, b: { x: 1, y: 0.5 } }, t, 1)[0].heading;
    expect(h).toBeGreaterThanOrEqual(10);
    expect(h).toBeLessThanOrEqual(170);
  });

  it("averages headings and stays within 60 degrees of the line's direction", () => {
    expect(averageHeading(horizontal, "forward", [45, 135], 1)).toBeCloseTo(90, 5);
    expect(averageHeading(horizontal, "forward", [30, 40], 1)).toBeCloseTo(35, 5);
    expect(averageHeading(horizontal, "forward", [5, 5], 1)).toBeCloseTo(30, 5);
    expect(averageHeading(horizontal, "backward", [], 1)).toBeNull();
  });

  it("reports the average heading per direction and on each crossing", () => {
    const results = computeCounts(
      {
        ...square,
        tracks: [
          track(1, 0, [
            [0, 0.3, 0.3],
            [0.5, 0.45, 0.45],
            [1, 0.55, 0.55],
            [1.5, 0.7, 0.7],
          ]),
          track(2, 0, [
            [0, 0.7, 0.3],
            [0.5, 0.55, 0.45],
            [1, 0.45, 0.55],
            [1.5, 0.3, 0.7],
          ]),
        ],
      },
      [horizontal],
    );
    const line = results.regions[0];
    expect(line.kind === "line" && line.heading.forward).toBeCloseTo(90, 5);
    expect(line.kind === "line" && line.heading.backward).toBeNull();
    expect(results.events.filter((e) => e.regionId).map((e) => e.heading)).toEqual([45, 135]);
    expect(travelAngle(horizontal, "backward", 1, line.kind === "line" ? line : null)).toBeCloseTo(270, 5);
  });
});
