import { describe, expect, it } from "vitest";
import { computeCounts, eventsCsv, type LineRegion, type Tracks } from "./counting";
import { describeDetails, detailBreakdowns } from "./details";

const line: LineRegion = { id: "l", name: "Gate", kind: "line", a: { x: 0.5, y: 0 }, b: { x: 0.5, y: 1 } };

const crossing = (id: number, label: number, d?: Tracks["tracks"][number]["d"]) => ({
  id,
  label,
  t: [0, 0.1, 0.2, 0.3, 0.4, 0.5].map((t) => t + id * 2),
  b: [0.2, 0.3, 0.4, 0.5, 0.6, 0.7].flatMap((x) => [x, id * 0.15, 0.05, 0.1]),
  ...(d ? { d } : {}),
});

const tracks: Tracks = {
  version: 1,
  width: 1280,
  height: 720,
  duration: 10,
  sampleFps: 10,
  labels: ["car", "person"],
  tracks: [
    crossing(1, 0, { kind: "suv", color: "white", taxi: true }),
    crossing(2, 0, { kind: "sedan", color: "white" }),
    crossing(3, 0),
    crossing(4, 0, { junk: true }),
    crossing(5, 1, { kind: "child", moving: "bicycle" }),
  ],
};

describe("details", () => {
  it("drops tracks the classifier says are not real", () => {
    const results = computeCounts(tracks, [line]);
    expect(results.regions[0].total).toBe(4);
  });

  it("describes a vehicle or person in a few words", () => {
    expect(describeDetails({ kind: "suv", color: "white", taxi: true })).toBe("White SUV, taxi");
    expect(describeDetails({ kind: "box_truck", color: "red" })).toBe("Red box truck");
    expect(describeDetails({ kind: "child", moving: "bicycle" })).toBe("Child, on a bike");
    expect(describeDetails({ kind: "adult", moving: "walking" })).toBe("");
  });

  it("breaks down what crossed by type, color and tags", () => {
    const events = computeCounts(tracks, [line]).events.filter((e) => e.kind !== "seen");
    const [vehicles, people] = detailBreakdowns(events);
    expect(vehicles.label).toBe("vehicle");
    expect(vehicles.total).toBe(3);
    const kind = vehicles.groups.find((g) => g.field === "kind");
    expect(kind?.described).toBe(2);
    expect(vehicles.groups.find((g) => g.field === "color")?.rows).toEqual([{ key: "white", label: "White", count: 2 }]);
    expect(vehicles.groups.find((g) => g.field === "tags")?.rows).toEqual([{ key: "taxi", label: "Taxi", count: 1 }]);
    expect(people.groups.find((g) => g.field === "moving")?.rows[0].label).toBe("On a bike");
  });

  it("adds type and color columns to the CSV", () => {
    const results = computeCounts(tracks, [line]);
    const csv = eventsCsv(results, [line]);
    expect(csv.split("\n")[0]).toContain("type,color,also");
    expect(csv).toContain("SUV,White,Taxi");
  });
});
