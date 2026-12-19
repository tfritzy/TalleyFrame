import { normalize, resolveTarget } from "./targets";

export interface CatalogItem {
  value: string;
  label: string;
}

export interface CatalogGroup {
  name: string;
  items: CatalogItem[];
}

export interface PickerPreset {
  featured: string[];
  selected: string[];
}

const item = (value: string, label: string): CatalogItem => ({ value, label });

export const CATALOG: CatalogGroup[] = [
  {
    name: "People and vehicles",
    items: [
      item("person", "People"),
      item("vehicle", "Vehicles"),
      item("bicycle", "Bikes"),
      item("motorcycle", "Motorcycles"),
      item("bus", "Buses"),
      item("train", "Trains"),
      item("airplane", "Planes"),
      item("boat", "Boats"),
    ],
  },
  {
    name: "Animals",
    items: [
      item("dog", "Dogs"),
      item("cat", "Cats"),
      item("bird", "Birds"),
      item("horse", "Horses"),
      item("sheep", "Sheep"),
      item("cow", "Cows"),
      item("elephant", "Elephants"),
      item("bear", "Bears"),
      item("zebra", "Zebras"),
      item("giraffe", "Giraffes"),
    ],
  },
  {
    name: "Street",
    items: [
      item("traffic light", "Traffic lights"),
      item("stop sign", "Stop signs"),
      item("fire hydrant", "Fire hydrants"),
      item("parking meter", "Parking meters"),
      item("bench", "Benches"),
    ],
  },
  {
    name: "Bags",
    items: [
      item("backpack", "Backpacks"),
      item("handbag", "Handbags"),
      item("suitcase", "Suitcases"),
      item("umbrella", "Umbrellas"),
      item("tie", "Ties"),
    ],
  },
  {
    name: "Sports",
    items: [
      item("sports ball", "Balls"),
      item("skateboard", "Skateboards"),
      item("surfboard", "Surfboards"),
      item("skis", "Skis"),
      item("snowboard", "Snowboards"),
      item("frisbee", "Frisbees"),
      item("kite", "Kites"),
      item("tennis racket", "Tennis rackets"),
      item("baseball bat", "Baseball bats"),
      item("baseball glove", "Baseball gloves"),
    ],
  },
  {
    name: "Food and drink",
    items: [
      item("bottle", "Bottles"),
      item("cup", "Cups"),
      item("wine glass", "Wine glasses"),
      item("bowl", "Bowls"),
      item("fork", "Forks"),
      item("knife", "Knives"),
      item("spoon", "Spoons"),
      item("banana", "Bananas"),
      item("apple", "Apples"),
      item("orange", "Oranges"),
      item("broccoli", "Broccoli"),
      item("carrot", "Carrots"),
      item("sandwich", "Sandwiches"),
      item("hot dog", "Hot dogs"),
      item("pizza", "Pizzas"),
      item("donut", "Donuts"),
      item("cake", "Cakes"),
    ],
  },
  {
    name: "Furniture",
    items: [
      item("chair", "Chairs"),
      item("couch", "Couches"),
      item("bed", "Beds"),
      item("dining table", "Tables"),
      item("potted plant", "Potted plants"),
      item("toilet", "Toilets"),
      item("sink", "Sinks"),
    ],
  },
  {
    name: "Electronics and appliances",
    items: [
      item("tv", "TVs"),
      item("laptop", "Laptops"),
      item("cell phone", "Phones"),
      item("keyboard", "Keyboards"),
      item("mouse", "Mice"),
      item("remote", "Remotes"),
      item("microwave", "Microwaves"),
      item("oven", "Ovens"),
      item("toaster", "Toasters"),
      item("refrigerator", "Fridges"),
      item("hair drier", "Hair dryers"),
    ],
  },
  {
    name: "Other",
    items: [
      item("book", "Books"),
      item("clock", "Clocks"),
      item("vase", "Vases"),
      item("scissors", "Scissors"),
      item("teddy bear", "Teddy bears"),
      item("toothbrush", "Toothbrushes"),
    ],
  },
];

const ITEMS = new Map(CATALOG.flatMap((g) => g.items.map((i) => [i.value, i] as const)));

export const CATALOG_VALUES: string[] = [...ITEMS.keys()];

export const catalogItem = (value: string): CatalogItem | undefined => ITEMS.get(value);

export const DEFAULT_PRESET: PickerPreset = {
  featured: ["person", "vehicle", "bicycle", "motorcycle", "bus", "train", "airplane", "boat", "dog", "cat", "bird"],
  selected: ["vehicle", "person"],
};

export const searchCatalog = (query: string): CatalogItem[] => {
  const q = normalize(query);
  if (!q) return [];
  const resolved = new Set(resolveTarget(q).map((t) => t.label));
  return [...ITEMS.values()].filter(
    (i) => resolved.has(i.value) || i.label.toLowerCase().includes(q) || i.value.includes(q),
  );
};
