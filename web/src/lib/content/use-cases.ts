export interface UseCase {
  slug: string;
  short: string;
  title: string;
  description: string;
  headline: string;
  intro: string;
  targets: string[];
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
      "Daylight gives the best results. Night video works if the road is lit.",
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
  {
    slug: "wildlife",
    short: "Wildlife and birds",
    title: "Count birds and animals in trail camera video",
    description:
      "Count birds, deer, dogs and other animals in your trail camera or feeder video, with a playback to check every sighting.",
    headline: "Count birds and animals in your video",
    intro:
      "Upload trail camera or feeder footage and choose what to count. Common animals are counted with our standard model. You can also type a specific animal to try our open model.",
    targets: ["Birds", "Deer", "Dogs", "Cats"],
    setup: [
      "Choose the animals to count, or type one that isn't in the list.",
      "Leave out lines to count each animal seen, or draw an area around a feeder or a crossing.",
      "Check the preview frames to see whether the animal is being found before you start.",
    ],
    outputs: [
      "How many of each animal were seen",
      "When each one appeared, in a list you can click to jump to it",
      "Counts by hour",
      "A CSV of every sighting",
    ],
    tips: [
      "Animals that fill more of the frame are found more reliably.",
      "Specific species, like a cardinal, use our open model, which is in beta.",
      "Night infrared video works for larger animals.",
    ],
  },
];

export const findUseCase = (slug: string): UseCase | undefined => USE_CASES.find((u) => u.slug === slug);
