import everyday from "@/data/everyday.json";
import broad from "@/data/broad.json";

export type TargetSource = "everyday" | "broad" | "custom";
export type ModelId = "everyday" | "open";

export interface Target {
  input: string;
  label: string;
  source: TargetSource;
}

export interface TargetPlan {
  targets: Target[];
  model: ModelId;
  classes: string[];
}

export const MAX_TARGETS = 10;
export const MAX_TARGET_LENGTH = 60;
export const EVERYTHING = "everything";

const EVERYDAY: readonly string[] = everyday;
const EVERYDAY_SET = new Set(EVERYDAY);
const BROAD = new Map<string, string>(broad.map((label: string) => [label.toLowerCase(), label]));

const SYNONYMS: Record<string, string> = {
  people: "person",
  persons: "person",
  pedestrian: "person",
  pedestrians: "person",
  human: "person",
  humans: "person",
  man: "person",
  men: "person",
  woman: "person",
  women: "person",
  kid: "person",
  kids: "person",
  child: "person",
  children: "person",
  shopper: "person",
  shoppers: "person",
  customer: "person",
  customers: "person",
  visitor: "person",
  visitors: "person",
  bike: "bicycle",
  bikes: "bicycle",
  cyclist: "bicycle",
  cyclists: "bicycle",
  motorbike: "motorcycle",
  motorbikes: "motorcycle",
  plane: "airplane",
  planes: "airplane",
  aeroplane: "airplane",
  aircraft: "airplane",
  car: "vehicle",
  "cars and trucks": "vehicle",
  "car and truck": "vehicle",
  cars: "vehicle",
  truck: "vehicle",
  trucks: "vehicle",
  lorry: "vehicle",
  lorries: "vehicle",
  suv: "vehicle",
  suvs: "vehicle",
  ship: "boat",
  ships: "boat",
  puppy: "dog",
  puppies: "dog",
  kitten: "cat",
  kittens: "cat",
  television: "tv",
  phone: "cell phone",
  phones: "cell phone",
  cellphone: "cell phone",
  "mobile phone": "cell phone",
  sofa: "couch",
  ball: "sports ball",
  balls: "sports ball",
  "traffic signal": "traffic light",
  doughnut: "donut",
  automobile: "vehicle",
  automobiles: "vehicle",
  taxi: "vehicle",
  taxis: "vehicle",
  van: "vehicle",
  vans: "vehicle",
  pickup: "vehicle",
};

export const DETECTED_AS: Record<string, string[]> = { vehicle: ["car", "truck"] };

export const reportedLabel = (detected: string): string => {
  for (const [label, classes] of Object.entries(DETECTED_AS)) if (classes.includes(detected)) return label;
  return detected;
};

const GROUPS: Record<string, string[]> = {
  vehicles: ["vehicle", "bus", "motorcycle", "bicycle"],
  traffic: ["vehicle", "bus", "motorcycle", "bicycle", "person"],
  animal: ["bird", "cat", "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe"],
  animals: ["bird", "cat", "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe"],
  pet: ["cat", "dog"],
  pets: ["cat", "dog"],
  livestock: ["cow", "sheep", "horse"],
};

export const SUGGESTIONS: { label: string; value: string }[] = [
  { label: "People", value: "person" },
  { label: "Cars and trucks", value: "vehicle" },
  { label: "Bikes", value: "bicycle" },
  { label: "Buses", value: "bus" },
  { label: "Motorcycles", value: "motorcycle" },
  { label: "Dogs", value: "dog" },
  { label: "Birds", value: "bird" },
  { label: "Boats", value: "boat" },
];

export const normalize = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const singulars = (word: string): string[] => {
  const out = [word];
  if (word.endsWith("ies")) out.push(`${word.slice(0, -3)}y`);
  if (word.endsWith("es")) out.push(word.slice(0, -2));
  if (word.endsWith("s") && !word.endsWith("ss")) out.push(word.slice(0, -1));
  return out;
};

const lookupOne = (text: string): Omit<Target, "input"> | null => {
  for (const candidate of singulars(text)) {
    const mapped = SYNONYMS[candidate] ?? candidate;
    if (EVERYDAY_SET.has(mapped) || mapped in DETECTED_AS) return { label: mapped, source: "everyday" };
  }
  for (const candidate of singulars(text)) {
    const hit = BROAD.get(candidate);
    if (hit) return { label: hit, source: "broad" };
  }
  return null;
};

export const resolveTarget = (input: string): Target[] => {
  const text = normalize(input).slice(0, MAX_TARGET_LENGTH);
  if (!text) return [];
  if (text === EVERYTHING) return [...new Set(EVERYDAY.map(reportedLabel))].map((label) => ({ input, label, source: "everyday" }));
  const group = GROUPS[text];
  if (group) return group.map((label) => ({ input, label, source: "everyday" }));
  const hit = lookupOne(text);
  if (hit) return [{ input, ...hit }];
  return [{ input, label: text, source: "custom" }];
};

export type CameraView = "side" | "overhead";

export const planTargets = (inputs: string[], view: CameraView = "side"): TargetPlan => {
  const seen = new Set<string>();
  const targets: Target[] = [];
  for (const input of inputs) {
    for (const target of resolveTarget(input)) {
      if (seen.has(target.label)) continue;
      seen.add(target.label);
      targets.push(target);
    }
  }
  if (targets.length === 0) throw new Error("Add at least one thing to count.");
  const allEveryday = targets.every((t) => t.source === "everyday");
  if (!allEveryday && targets.length > MAX_TARGETS) {
    throw new Error(`You can count up to ${MAX_TARGETS} kinds of things at once.`);
  }
  return {
    targets,
    model: allEveryday && view === "side" ? "everyday" : "open",
    classes: targets.flatMap((t) => DETECTED_AS[t.label] ?? [t.label]),
  };
};

export const viewOf = (model: string, inputs: string[]): CameraView =>
  model === "open" && inputs.length > 0 && inputs.every((input) => resolveTarget(input).every((t) => t.source === "everyday")) ? "overhead" : "side";

export const suggest = (query: string, limit = 8): string[] => {
  const text = normalize(query);
  if (text.length < 2) return [];
  const out: string[] = [];
  const push = (label: string) => {
    if (!out.includes(label) && out.length < limit) out.push(label);
  };
  for (const label of EVERYDAY) if (label.startsWith(text)) push(label);
  for (const [key, label] of Object.entries(SYNONYMS)) if (key.startsWith(text)) push(label);
  for (const [lower, label] of BROAD) if (lower.startsWith(text)) push(label);
  for (const [lower, label] of BROAD) if (lower.includes(` ${text}`)) push(label);
  return out;
};
