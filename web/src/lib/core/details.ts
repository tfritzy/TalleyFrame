import type { CountEvent, TrackDetails } from "./counting";

const WORDS: Record<string, Record<string, string>> = {
  kind: {
    sedan: "Sedan",
    hatchback: "Hatchback",
    suv: "SUV",
    pickup: "Pickup",
    minivan: "Minivan",
    van: "Van",
    box_truck: "Box truck",
    semi: "Semi truck",
    bus: "Bus",
    motorcycle: "Motorcycle",
    other: "Other",
    adult: "Adult",
    child: "Child",
  },
  color: {
    white: "White",
    black: "Black",
    gray: "Gray",
    red: "Red",
    blue: "Blue",
    green: "Green",
    brown: "Brown",
    yellow: "Yellow",
    orange: "Orange",
  },
  moving: {
    walking: "Walking",
    running: "Running",
    bicycle: "On a bike",
    scooter: "On a scooter",
    wheelchair: "Wheelchair",
    other: "Other",
  },
};

export const SWATCHES: Record<string, string> = {
  white: "#f3f4f6",
  black: "#111827",
  gray: "#9ca3af",
  red: "#dc2626",
  blue: "#2563eb",
  green: "#16a34a",
  brown: "#92633a",
  yellow: "#facc15",
  orange: "#f97316",
};

const TAGS: Record<string, string> = {
  taxi: "Taxi",
  work: "Work vehicle",
  emergency: "Emergency",
  trailer: "Towing a trailer",
  stroller: "Stroller",
  dog: "With a dog",
  vest: "Safety vest",
};

export const wordFor = (field: string, value: string): string => WORDS[field]?.[value] ?? value;

export const tagsOf = (d: TrackDetails | undefined): string[] =>
  d ? Object.keys(TAGS).filter((k) => d[k] === true) : [];

export const tagWord = (tag: string): string => TAGS[tag] ?? tag;

export const describeDetails = (d: TrackDetails | undefined): string => {
  if (!d) return "";
  const color = typeof d.color === "string" ? wordFor("color", d.color) : "";
  const kind = typeof d.kind === "string" && d.kind !== "adult" ? wordFor("kind", d.kind) : "";
  const moving = typeof d.moving === "string" && d.moving !== "walking" ? wordFor("moving", d.moving).toLowerCase() : "";
  const main = [color, color && kind ? kind.toLowerCase().replace("suv", "SUV") : kind].filter(Boolean).join(" ");
  return [main, moving, ...tagsOf(d).map((t) => tagWord(t).toLowerCase())].filter(Boolean).join(", ");
};

export interface DetailRow {
  key: string;
  label: string;
  count: number;
}

export interface DetailGroup {
  field: "kind" | "color" | "moving" | "tags";
  rows: DetailRow[];
  described: number;
}

export interface DetailBreakdown {
  label: string;
  total: number;
  groups: DetailGroup[];
}

const tally = (events: CountEvent[], pick: (d: TrackDetails) => string[]): { rows: DetailRow[]; described: number } => {
  const counts = new Map<string, number>();
  let described = 0;
  for (const e of events) {
    const values = e.details ? pick(e.details) : [];
    if (values.length) described++;
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const rows = [...counts].sort((a, b) => b[1] - a[1]).map(([key, count]) => ({ key, label: key, count }));
  return { rows, described };
};

const single = (field: string) => (d: TrackDetails): string[] => (typeof d[field] === "string" ? [d[field] as string] : []);

export const detailBreakdowns = (events: CountEvent[]): DetailBreakdown[] => {
  const byLabel = new Map<string, CountEvent[]>();
  for (const e of events) {
    const list = byLabel.get(e.label) ?? [];
    list.push(e);
    byLabel.set(e.label, list);
  }
  const out: DetailBreakdown[] = [];
  for (const [label, list] of byLabel) {
    if (!list.some((e) => e.details && Object.keys(e.details).length)) continue;
    const groups: DetailGroup[] = [];
    for (const field of ["kind", "color", "moving"] as const) {
      const { rows, described } = tally(list, single(field));
      if (rows.length) groups.push({ field, rows: rows.map((r) => ({ ...r, label: wordFor(field, r.key) })), described });
    }
    const tags = tally(list, (d) => tagsOf(d));
    if (tags.rows.length) groups.push({ field: "tags", rows: tags.rows.map((r) => ({ ...r, label: tagWord(r.key) })), described: list.length });
    if (groups.length) out.push({ label, total: list.length, groups });
  }
  return out.sort((a, b) => b.total - a.total);
};
