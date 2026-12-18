export const DEMO = {
  id: "meva-g436-cars-20min",
  image: "/demo/driveway.webp",
  aspect: 16 / 9,
  line: { id: "driveway", name: "Driveway", kind: "line" as const, a: { x: 0.3, y: 0.55 }, b: { x: 0.72, y: 0.55 } },
  boxes: [
    { x: 0.3778, y: 0.5359, w: 0.0675, h: 0.1052, dir: "forward" as const },
    { x: 0.5104, y: 0.553, w: 0.0691, h: 0.0922, dir: "backward" as const },
  ],
  total: 18,
  forward: 7,
  backward: 11,
  heading: { forward: 80, backward: 231 },
  types: [
    { label: "Cars", value: 16 },
    { label: "Trucks", value: 2 },
  ],
  minutes: 20,
  events: [
    [88.0, "b"], [237.4, "b"], [258.8, "b"], [275.1, "b"], [352.4, "f"], [389.4, "b"], [396.7, "f"], [399.1, "b"], [458.7, "f"],
    [528.9, "f"], [560.0, "f"], [624.6, "b"], [704.0, "b"], [751.0, "f"], [805.7, "f"], [818.1, "b"], [920.3, "b"], [1178.2, "b"],
  ] as [number, "f" | "b"][],
};
