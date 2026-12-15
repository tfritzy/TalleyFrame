import { describe, expect, it } from "vitest";
import type { CountEvent } from "./counting";
import { bucketSize, buckets, eventsCsv, filterEvents, peaks } from "./report";

const ev = (time: number, label: string, kind: CountEvent["kind"] = "appear", regionId: string | null = null): CountEvent => ({
  time,
  trackId: Math.round(time * 10),
  label,
  kind,
  regionId,
  direction: kind === "appear" ? null : "in",
});

describe("report helpers", () => {
  it("picks readable bucket sizes", () => {
    expect(bucketSize(54)).toBe(2);
    expect(bucketSize(600)).toBe(30);
    expect(bucketSize(3 * 3600)).toBe(600);
  });

  it("buckets events and finds peaks", () => {
    const events = [ev(1, "car"), ev(1.5, "car"), ev(5, "person"), ev(9, "car"), ev(9.5, "bus"), ev(9.7, "car")];
    const list = buckets(events, 10, 2);
    expect(list.map((b) => b.total)).toEqual([2, 0, 1, 0, 3]);
    expect(list[4]!.byLabel.get("car")).toBe(2);
    expect(peaks(list, 2).map((b) => b.start)).toEqual([0, 8]);
  });

  it("filters series", () => {
    const events = [ev(1, "car"), ev(2, "car", "cross", "l1"), ev(3, "car", "zone", "z1")];
    expect(filterEvents(events, "objects")).toHaveLength(1);
    expect(filterEvents(events, "regions")).toHaveLength(2);
    expect(filterEvents(events, "region:z1")).toHaveLength(1);
  });

  it("writes CSV with escaping", () => {
    const csv = eventsCsv([ev(2, "car", "cross", "l1")], [{ id: "l1", kind: "line", name: 'Gate, "north"', points: [] }]);
    expect(csv.split("\n")[1]).toBe('2.000,0:02.0,20,car,line_crossing,"Gate, ""north""",in');
  });
});
