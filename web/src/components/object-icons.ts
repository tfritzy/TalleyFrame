import { createLucideIcon } from "lucide-react";

export const TrafficLight = createLucideIcon({
  name: "traffic-light",
  size: 24,
  node: [
    ["rect", { x: "7", y: "2", width: "10", height: "20", rx: "3", key: "traffic-light-0" }],
    ["circle", { cx: "12", cy: "7", r: "1.5", key: "traffic-light-1" }],
    ["circle", { cx: "12", cy: "12", r: "1.5", key: "traffic-light-2" }],
    ["circle", { cx: "12", cy: "17", r: "1.5", key: "traffic-light-3" }],
  ],
});

export const FireHydrant = createLucideIcon({
  name: "fire-hydrant",
  size: 24,
  node: [
    ["path", { d: "M8 7a4 4 0 0 1 8 0", key: "fire-hydrant-0" }],
    ["path", { d: "M12 2v1", key: "fire-hydrant-1" }],
    ["path", { d: "M7 7h10", key: "fire-hydrant-2" }],
    ["path", { d: "M8 7v12", key: "fire-hydrant-3" }],
    ["path", { d: "M16 7v12", key: "fire-hydrant-4" }],
    ["path", { d: "M8 10.5H5v4h3", key: "fire-hydrant-5" }],
    ["path", { d: "M16 10.5h3v4h-3", key: "fire-hydrant-6" }],
    ["circle", { cx: "12", cy: "12.5", r: "1.5", key: "fire-hydrant-7" }],
    ["path", { d: "M6 19h12v3H6z", key: "fire-hydrant-8" }],
  ],
});

export const StopSign = createLucideIcon({
  name: "stop-sign",
  size: 24,
  node: [
    ["path", { d: "M9.3 2.5h5.4l3.8 3.8v5.4l-3.8 3.8H9.3l-3.8-3.8V6.3z", key: "stop-sign-0" }],
    ["path", { d: "M12 15.5V22", key: "stop-sign-1" }],
    ["path", { d: "M9 22h6", key: "stop-sign-2" }],
  ],
});

export const Bench = createLucideIcon({
  name: "bench",
  size: 24,
  node: [
    ["path", { d: "M4 5h16", key: "bench-0" }],
    ["path", { d: "M4 9h16", key: "bench-1" }],
    ["path", { d: "M7 5v8", key: "bench-2" }],
    ["path", { d: "M17 5v8", key: "bench-3" }],
    ["path", { d: "M3 13h18", key: "bench-4" }],
    ["path", { d: "M5 13v7", key: "bench-5" }],
    ["path", { d: "M19 13v7", key: "bench-6" }],
    ["path", { d: "M5 17h14", key: "bench-7" }],
  ],
});

export const Horse = createLucideIcon({
  name: "horse",
  size: 24,
  node: [
    ["path", { d: "M16.5 20c1-2 2.5-5 2.5-9a7 7 0 0 0-7-7H6.635a1 1 0 0 0-.768 1.64L7 7l-2.32 5.802a2 2 0 0 0 .95 2.526l2.87 1.456", key: "horse-0" }],
    ["path", { d: "m15 7 1.425-1.425", key: "horse-1" }],
    ["path", { d: "m17 10 1.53-1.53", key: "horse-2" }],
    ["path", { d: "M9.713 14.185 7 20", key: "horse-3" }],
    ["path", { d: "M10 8h.01", key: "horse-4" }],
  ],
});

export const Zebra = createLucideIcon({
  name: "zebra",
  size: 24,
  node: [
    ["path", { d: "M16.5 20c1-2 2.5-5 2.5-9a7 7 0 0 0-7-7H6.635a1 1 0 0 0-.768 1.64L7 7l-2.32 5.802a2 2 0 0 0 .95 2.526l2.87 1.456", key: "zebra-0" }],
    ["path", { d: "M9.713 14.185 7 20", key: "zebra-1" }],
    ["path", { d: "M10 8h.01", key: "zebra-2" }],
    ["path", { d: "m13 4.5-1.5 3", key: "zebra-3" }],
    ["path", { d: "m16.5 6-3.5 4", key: "zebra-4" }],
    ["path", { d: "m18.5 10-5.5 4", key: "zebra-5" }],
    ["path", { d: "m18.5 15-5 2", key: "zebra-6" }],
  ],
});

export const Giraffe = createLucideIcon({
  name: "giraffe",
  size: 24,
  node: [
    ["path", { d: "M9 22V10a4 4 0 0 1 4-4h5a2 2 0 0 1 0 4h-3l-1 1v11", key: "giraffe-0" }],
    ["path", { d: "M11 6V3", key: "giraffe-1" }],
    ["path", { d: "M14 6V3", key: "giraffe-2" }],
    ["path", { d: "M10.5 7 8 5.5", key: "giraffe-3" }],
    ["path", { d: "M15 8h.01", key: "giraffe-4" }],
    ["path", { d: "M11.5 13h.01", key: "giraffe-5" }],
    ["path", { d: "M11.5 17h.01", key: "giraffe-6" }],
    ["path", { d: "M11.5 20.5h.01", key: "giraffe-7" }],
  ],
});

export const Cow = createLucideIcon({
  name: "cow",
  size: 24,
  node: [
    ["path", { d: "M8 6C6 6 4.5 5 4.5 3", key: "cow-0" }],
    ["path", { d: "M16 6c2 0 3.5-1 3.5-3", key: "cow-1" }],
    ["path", { d: "M7 9H3.5l1.5 2.5h2", key: "cow-2" }],
    ["path", { d: "M17 9h3.5L19 11.5h-2", key: "cow-3" }],
    ["path", { d: "M7 14V8a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6", key: "cow-4" }],
    ["rect", { x: "6", y: "14", width: "12", height: "7", rx: "3.5", key: "cow-5" }],
    ["path", { d: "M10 17.5h.01", key: "cow-6" }],
    ["path", { d: "M14 17.5h.01", key: "cow-7" }],
    ["path", { d: "M10 10h.01", key: "cow-8" }],
    ["path", { d: "M14 10h.01", key: "cow-9" }],
  ],
});

export const Sheep = createLucideIcon({
  name: "sheep",
  size: 24,
  node: [
    ["path", { d: "M8 15.5a2.5 2.5 0 0 1-1.5-4.5 2.5 2.5 0 0 1 2.5-4 2.5 2.5 0 0 1 4-1 2.5 2.5 0 0 1 4 1.5 2.5 2.5 0 0 1 2.5 4 2.5 2.5 0 0 1-1 4 2.5 2.5 0 0 1-3.5 1 2.5 2.5 0 0 1-4 0 2.5 2.5 0 0 1-3-1z", key: "sheep-0" }],
    ["path", { d: "M6.5 10 4 9a2 2 0 0 0-2 2.5l.5 1A1.5 1.5 0 0 0 4 13.5h2", key: "sheep-1" }],
    ["path", { d: "M9 17v4", key: "sheep-2" }],
    ["path", { d: "M17 17v4", key: "sheep-3" }],
  ],
});

export const Bear = createLucideIcon({
  name: "bear",
  size: 24,
  node: [
    ["path", { d: "M2 14.5C2 19.47 6.48 22 12 22s10-2.53 10-7.5a10 10 0 0 0-1.3-4.83 4.5 4.5 0 1 0-7.05-5.5 8 8 0 0 0-3.3 0 4.5 4.5 0 1 0-7.04 5.5A10 10 0 0 0 2 14.5", key: "bear-0" }],
    ["path", { d: "M17.902 6.599a8 8 0 0 0-.5-.5", key: "bear-1" }],
    ["path", { d: "M6.099 6.599a8 8 0 0 1 .5-.5", key: "bear-2" }],
    ["path", { d: "M8.5 12h.01", key: "bear-3" }],
    ["path", { d: "M15.5 12h.01", key: "bear-4" }],
    ["ellipse", { cx: "12", cy: "17", rx: "3", ry: "2.5", key: "bear-5" }],
    ["path", { d: "M11.25 16h1.5L12 17z", key: "bear-6" }],
  ],
});

export const Elephant = createLucideIcon({
  name: "elephant",
  size: 24,
  node: [
    ["path", { d: "M8 6.5C4.5 4 2 6 2 9.5S4 15 7.5 14", key: "elephant-0" }],
    ["path", { d: "M16 6.5c3.5-2.5 6-.5 6 3S20 15 16.5 14", key: "elephant-1" }],
    ["path", { d: "M7.5 15V9a4.5 4.5 0 0 1 9 0v6c0 1-1 1.5-2 2v2.5a1.5 1.5 0 0 0 3 0", key: "elephant-2" }],
    ["path", { d: "M12 21.5a2.5 2.5 0 0 1-2.5-2.5v-2c-1-.5-2-1-2-2", key: "elephant-3" }],
    ["path", { d: "M10 10h.01", key: "elephant-4" }],
    ["path", { d: "M14 10h.01", key: "elephant-5" }],
  ],
});

export const Tie = createLucideIcon({
  name: "tie",
  size: 24,
  node: [
    ["path", { d: "M10 2h4l-1 3h-2z", key: "tie-0" }],
    ["path", { d: "m11 5-2 12 3 4 3-4-2-12", key: "tie-1" }],
    ["path", { d: "M7 2.5 10 4", key: "tie-2" }],
    ["path", { d: "M17 2.5 14 4", key: "tie-3" }],
  ],
});

export const Skis = createLucideIcon({
  name: "skis",
  size: 24,
  node: [
    ["path", { d: "M5.5 5.5C4.5 4.5 4.5 3 5.5 2.5S7.5 3 8 4l13 17", key: "skis-0" }],
    ["path", { d: "M18.5 5.5c1-1 1-2.5 0-3S16.5 3 16 4L3 21", key: "skis-1" }],
    ["path", { d: "m8 11.5 2-1.5", key: "skis-2" }],
    ["path", { d: "m16 11.5-2-1.5", key: "skis-3" }],
  ],
});

export const Snowboard = createLucideIcon({
  name: "snowboard",
  size: 24,
  node: [
    ["path", { d: "M4.5 16.5 16.5 4.5a3.54 3.54 0 0 1 5 5l-12 12a3.54 3.54 0 0 1-5-5z", key: "snowboard-0" }],
    ["path", { d: "m9.5 12 2.5 2.5", key: "snowboard-1" }],
    ["path", { d: "m12 9.5 2.5 2.5", key: "snowboard-2" }],
  ],
});

export const Kite = createLucideIcon({
  name: "kite",
  size: 24,
  node: [
    ["path", { d: "M14 2l7 7-7 9-7-9z", key: "kite-0" }],
    ["path", { d: "M7 9h14", key: "kite-1" }],
    ["path", { d: "M14 2v16", key: "kite-2" }],
    ["path", { d: "M14 18c-2 0-2 2-4 2s-2-2-4-2-2 2-3 2", key: "kite-3" }],
    ["path", { d: "m7 19-1 1.5", key: "kite-4" }],
  ],
});

export const BaseballBat = createLucideIcon({
  name: "baseball-bat",
  size: 24,
  node: [
    ["path", { d: "M15.5 3.5a2.83 2.83 0 0 1 4 4L10 17l-3 1 1-3z", key: "baseball-bat-0" }],
    ["path", { d: "m7.5 16.5-3.5 3.5", key: "baseball-bat-1" }],
    ["path", { d: "m3 19 2 2", key: "baseball-bat-2" }],
    ["circle", { cx: "18.5", cy: "17.5", r: "2.5", key: "baseball-bat-3" }],
  ],
});

export const BaseballGlove = createLucideIcon({
  name: "baseball-glove",
  size: 24,
  node: [
    ["path", { d: "M6 13V6.5a1.5 1.5 0 0 1 3 0V5a1.5 1.5 0 0 1 3 0v.5a1.5 1.5 0 0 1 3 0V7a1.5 1.5 0 0 1 3 0v6l1.7-2.2a1.6 1.6 0 0 1 2.6 1.9L18.5 17A7 7 0 0 1 12.5 21h-1A5.5 5.5 0 0 1 6 15.5z", key: "baseball-glove-0" }],
    ["path", { d: "M9 6.5V12", key: "baseball-glove-1" }],
    ["path", { d: "M12 5.5V12", key: "baseball-glove-2" }],
    ["path", { d: "M15 7v5", key: "baseball-glove-3" }],
    ["path", { d: "M8 21h7", key: "baseball-glove-4" }],
  ],
});

export const Skateboard = createLucideIcon({
  name: "skateboard",
  size: 24,
  node: [
    ["path", { d: "M2 9c0 1.5.5 2 2 2h16c1.5 0 2-.5 2-2", key: "skateboard-0" }],
    ["path", { d: "M7 11v2", key: "skateboard-1" }],
    ["path", { d: "M17 11v2", key: "skateboard-2" }],
    ["circle", { cx: "7", cy: "16", r: "2", key: "skateboard-3" }],
    ["circle", { cx: "17", cy: "16", r: "2", key: "skateboard-4" }],
  ],
});

export const Surfboard = createLucideIcon({
  name: "surfboard",
  size: 24,
  node: [
    ["path", { d: "M12 2c-3 3-4.5 8-4.5 12.5S9.5 22 12 22s4.5-3 4.5-7.5S15 5 12 2z", key: "surfboard-0" }],
    ["path", { d: "M12 5v14", key: "surfboard-1" }],
    ["path", { d: "M10.5 19.5 12 17l1.5 2.5", key: "surfboard-2" }],
  ],
});

export const TennisRacket = createLucideIcon({
  name: "tennis-racket",
  size: 24,
  node: [
    ["ellipse", { cx: "14.5", cy: "9.5", rx: "5.5", ry: "6.5", transform: "rotate(45 14.5 9.5)", key: "tennis-racket-0" }],
    ["path", { d: "m10.5 13.5-7 7", key: "tennis-racket-1" }],
    ["path", { d: "m2.5 19.5 2 2", key: "tennis-racket-2" }],
    ["path", { d: "M14.5 5.5v8", key: "tennis-racket-3" }],
    ["path", { d: "M10.5 9.5h8", key: "tennis-racket-4" }],
  ],
});

export const Bottle = createLucideIcon({
  name: "bottle",
  size: 24,
  node: [
    ["path", { d: "M10 2h4", key: "bottle-0" }],
    ["path", { d: "M10 2v4L8 9v11a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V9l-2-3V2", key: "bottle-1" }],
    ["path", { d: "M8 12h8", key: "bottle-2" }],
    ["path", { d: "M8 17h8", key: "bottle-3" }],
  ],
});

export const Fork = createLucideIcon({
  name: "fork",
  size: 24,
  node: [
    ["path", { d: "M8 2v5a4 4 0 0 0 8 0V2", key: "fork-0" }],
    ["path", { d: "M12 2v5", key: "fork-1" }],
    ["path", { d: "M12 11v11", key: "fork-2" }],
  ],
});

export const Knife = createLucideIcon({
  name: "knife",
  size: 24,
  node: [
    ["path", { d: "M15 2c-3 1-5 4-5 9v1h5z", key: "knife-0" }],
    ["path", { d: "M12.5 12v8.5a1.5 1.5 0 0 1-3 0V12", key: "knife-1" }],
    ["path", { d: "M15 12v10", key: "knife-2" }],
  ],
});

export const Spoon = createLucideIcon({
  name: "spoon",
  size: 24,
  node: [
    ["ellipse", { cx: "12", cy: "6.5", rx: "3.5", ry: "4.5", key: "spoon-0" }],
    ["path", { d: "M12 11v11", key: "spoon-1" }],
  ],
});

export const HotDog = createLucideIcon({
  name: "hot-dog",
  size: 24,
  node: [
    ["path", { d: "M3 12a5 5 0 0 0 5 5h8a5 5 0 0 0 5-5", key: "hot-dog-0" }],
    ["rect", { x: "2", y: "8", width: "20", height: "5", rx: "2.5", key: "hot-dog-1" }],
    ["path", { d: "m6 10.5 1.5-1 1.5 1 1.5-1 1.5 1 1.5-1 1.5 1 1.5-1 1.5 1", key: "hot-dog-2" }],
  ],
});

export const Chair = createLucideIcon({
  name: "chair",
  size: 24,
  node: [
    ["path", { d: "M7 2v20", key: "chair-0" }],
    ["path", { d: "M7 13h9a1 1 0 0 1 1 1v8", key: "chair-1" }],
    ["path", { d: "M7 17h10", key: "chair-2" }],
    ["path", { d: "M7 3h3v10", key: "chair-3" }],
  ],
});

export const DiningTable = createLucideIcon({
  name: "dining-table",
  size: 24,
  node: [
    ["path", { d: "M2 9.5 5 6h14l3 3.5z", key: "dining-table-0" }],
    ["path", { d: "M4 9.5V20", key: "dining-table-1" }],
    ["path", { d: "M20 9.5V20", key: "dining-table-2" }],
    ["path", { d: "M7.5 9.5V17", key: "dining-table-3" }],
    ["path", { d: "M16.5 9.5V17", key: "dining-table-4" }],
  ],
});

export const Remote = createLucideIcon({
  name: "remote",
  size: 24,
  node: [
    ["rect", { x: "8", y: "2", width: "8", height: "20", rx: "2", key: "remote-0" }],
    ["circle", { cx: "12", cy: "6", r: "1", key: "remote-1" }],
    ["path", { d: "M11 10h2", key: "remote-2" }],
    ["path", { d: "M12 9v2", key: "remote-3" }],
    ["path", { d: "M10.5 14h.01", key: "remote-4" }],
    ["path", { d: "M13.5 14h.01", key: "remote-5" }],
    ["path", { d: "M10.5 17h.01", key: "remote-6" }],
    ["path", { d: "M13.5 17h.01", key: "remote-7" }],
  ],
});

export const Oven = createLucideIcon({
  name: "oven",
  size: 24,
  node: [
    ["rect", { x: "3", y: "2", width: "18", height: "20", rx: "2", key: "oven-0" }],
    ["path", { d: "M3 7h18", key: "oven-1" }],
    ["path", { d: "M7 4.5h.01", key: "oven-2" }],
    ["path", { d: "M10 4.5h.01", key: "oven-3" }],
    ["path", { d: "M14 4.5h3", key: "oven-4" }],
    ["rect", { x: "6", y: "11", width: "12", height: "7", rx: "1", key: "oven-5" }],
    ["path", { d: "M9 9.5h6", key: "oven-6" }],
  ],
});

export const Toaster = createLucideIcon({
  name: "toaster",
  size: 24,
  node: [
    ["path", { d: "M4 11a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z", key: "toaster-0" }],
    ["path", { d: "M8 7V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v3", key: "toaster-1" }],
    ["path", { d: "M13 7V5a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v2", key: "toaster-2" }],
    ["path", { d: "M20 12h2", key: "toaster-3" }],
    ["path", { d: "M8 14h8", key: "toaster-4" }],
    ["path", { d: "M6 20v2", key: "toaster-5" }],
    ["path", { d: "M18 20v2", key: "toaster-6" }],
  ],
});

export const Sink = createLucideIcon({
  name: "sink",
  size: 24,
  node: [
    ["path", { d: "M2 13h20", key: "sink-0" }],
    ["path", { d: "M3 13v1a6 6 0 0 0 6 6h6a6 6 0 0 0 6-6v-1", key: "sink-1" }],
    ["path", { d: "M10 13V5a2 2 0 0 1 4 0v.5", key: "sink-2" }],
    ["path", { d: "M14 5.5h2", key: "sink-3" }],
    ["path", { d: "M6 10V8", key: "sink-4" }],
    ["path", { d: "M18 10V8", key: "sink-5" }],
  ],
});

export const HairDrier = createLucideIcon({
  name: "hair-drier",
  size: 24,
  node: [
    ["path", { d: "M8 3h7l6 2v5l-6 2H8a4.5 4.5 0 0 1 0-9z", key: "hair-drier-0" }],
    ["circle", { cx: "8", cy: "7.5", r: "1.5", key: "hair-drier-1" }],
    ["path", { d: "M8 12l1 9h3l-1-9", key: "hair-drier-2" }],
    ["path", { d: "M15 3v9", key: "hair-drier-3" }],
  ],
});

export const TeddyBear = createLucideIcon({
  name: "teddy-bear",
  size: 24,
  node: [
    ["circle", { cx: "12", cy: "7", r: "4", key: "teddy-bear-0" }],
    ["path", { d: "M8.5 5a2 2 0 1 1 1.5-2.5", key: "teddy-bear-1" }],
    ["path", { d: "M15.5 5A2 2 0 1 0 14 2.5", key: "teddy-bear-2" }],
    ["path", { d: "M9 10.8A5.5 5.5 0 0 0 6.5 15.5V18a3 3 0 0 0 3 3h5a3 3 0 0 0 3-3v-2.5a5.5 5.5 0 0 0-2.5-4.7", key: "teddy-bear-3" }],
    ["path", { d: "M7 13.5 4.5 12", key: "teddy-bear-4" }],
    ["path", { d: "m17 13.5 2.5-1.5", key: "teddy-bear-5" }],
    ["circle", { cx: "12", cy: "16", r: "2", key: "teddy-bear-6" }],
    ["path", { d: "M10.5 6.5h.01", key: "teddy-bear-7" }],
    ["path", { d: "M13.5 6.5h.01", key: "teddy-bear-8" }],
  ],
});
