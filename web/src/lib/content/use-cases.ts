import type { PickerPreset } from "@/lib/core/catalog";

export interface UseCase {
  slug: string;
  short: string;
  title: string;
  description: string;
  headline: string;
  intro: string;
  targets: string[];
  picker: PickerPreset;
  setup: string[];
  outputs: string[];
  tips: string[];
}

export const USE_CASES: UseCase[] = [
  {
    slug: "traffic-counts",
    short: "Traffic counts",
    title: "Traffic counts from video",
    description:
      "Count cars, trucks, buses, motorcycles and bikes from your own traffic video. Counts by direction and by 15 minutes, with a playback you can check.",
    headline: "Traffic counts from your own video",
    intro:
      "Film a road or intersection with a phone or any camera, upload the video, and draw a line across each lane or approach. Tallyframe counts every vehicle that crosses, by type and direction.",
    targets: ["Cars", "Trucks", "Buses", "Motorcycles", "Bikes"],
    picker: {
      featured: ["vehicle", "bus", "motorcycle", "bicycle", "person", "train", "skateboard", "dog", "horse", "bird", "boat"],
      selected: ["vehicle", "bus", "motorcycle", "bicycle"],
    },
    setup: [
      "Draw one line across the road for a two-way count, or one line per approach for an intersection.",
      "Name the directions, for example Northbound and Southbound.",
      "Set the time the recording started so the table shows real clock times.",
    ],
    outputs: [
      "Totals by vehicle type and direction",
      "Counts in 15-minute and 1-hour intervals, with the peak hour",
      "A CSV of every crossing with its time, for your own analysis",
      "A playback with boxes and lines so you can check any count",
    ],
    tips: [
      "Mount the camera high and keep it still. A pole, a window or a tripod works well.",
      "Keep the whole road in view, with the line away from the edges of the frame.",
      "Daylight gives the best results. For night video, check the preview frames before you start.",
    ],
  },
  {
    slug: "foot-traffic",
    short: "Foot traffic",
    title: "Count people walking past or through a door",
    description:
      "Count people entering and leaving a shop, a venue or a trail from video. See totals by hour and how many people were in an area at once.",
    headline: "Count people from video",
    intro:
      "Point a camera at a door, a sidewalk or a trailhead. Draw a line where people cross, or an area to see how many were inside at once.",
    targets: ["People"],
    picker: {
      featured: ["person", "bicycle", "dog", "backpack", "suitcase", "handbag", "umbrella", "skateboard", "vehicle", "cat", "bird"],
      selected: ["person"],
    },
    setup: [
      "Draw a line across the doorway or path. If you like, name each direction, like Into the store and Out of the store.",
      "Add an area to count how many people were in a space at the busiest moment.",
      "Count only part of the video if you only need opening hours.",
    ],
    outputs: [
      "People in and out, by 15 minutes or by hour",
      "The busiest hour and the most people in an area at once",
      "A CSV of every crossing with its time",
      "A playback to check any count",
    ],
    tips: [
      "Film from above head height so people don't hide each other.",
      "Put the line where people walk across it, not along it.",
      "Video of a crowd counts best when people are at least a few pixels apart.",
    ],
  },
  {
    slug: "security-camera-footage",
    short: "Security camera footage",
    title: "Count people and vehicles in security camera footage",
    description:
      "Upload recorded security camera footage and count the people and vehicles that pass a door, a gate or a driveway, by direction and hour.",
    headline: "Count people and vehicles in security camera footage",
    intro:
      "Export a recording from your camera or recorder, upload it, and draw a line across the door, gate or driveway. Tallyframe counts everyone and everything that crosses, by direction and time of day.",
    targets: ["People", "Cars", "Trucks", "Bikes"],
    picker: {
      featured: ["person", "vehicle", "bicycle", "motorcycle", "bus", "dog", "cat", "bird", "backpack", "suitcase", "handbag"],
      selected: ["person", "vehicle"],
    },
    setup: [
      "Export the recording as MP4 from your recorder or its player. Most other video files work too.",
      "Draw a line across the doorway, gate or driveway. If you like, name each direction, like Arriving and Leaving.",
      "Set the time the recording started so the table shows real clock times.",
    ],
    outputs: [
      "People and vehicles in and out, by 15 minutes or by hour",
      "The busiest hour",
      "A CSV of every crossing with its time",
      "A playback to check any count",
    ],
    tips: [
      "A camera mounted high on a wall and angled down works best.",
      "Check the preview frames before you start, especially for night or black and white footage.",
      "Straight-down drone or aerial footage isn't supported.",
    ],
  },
  {
    slug: "bike-counts",
    short: "Bike counts",
    title: "Bike lane and trail counts from video",
    description:
      "Count bikes and people on a bike lane, path or trail from your own video, by direction and time of day.",
    headline: "Count bikes on a lane, path or trail",
    intro:
      "Film the lane or path, draw a line across it, and see how many bikes and people passed each way, hour by hour.",
    targets: ["Bikes", "People"],
    picker: {
      featured: ["bicycle", "person", "motorcycle", "skateboard", "vehicle", "bus", "dog", "horse", "bird", "cat", "umbrella"],
      selected: ["bicycle", "person"],
    },
    setup: [
      "Draw one line across the whole path so both directions are counted.",
      "Count bikes and people together, and the results split them for you.",
      "Set the recording start time to see the morning and evening peaks.",
    ],
    outputs: [
      "Bikes and people by direction",
      "Counts by 15 minutes and by hour, with the peak hour",
      "A CSV you can open in any spreadsheet",
      "A playback to check any count",
    ],
    tips: [
      "Film from the side of the path, a little above head height.",
      "Avoid pointing the camera into the sun.",
      "A riding bike is counted as a bike, and its rider as a person.",
    ],
  },
];

export const findUseCase = (slug: string): UseCase | undefined => USE_CASES.find((u) => u.slug === slug);
