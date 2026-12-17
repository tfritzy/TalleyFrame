const IRREGULAR: Record<string, string> = {
  person: "people",
  mouse: "mice",
  sheep: "sheep",
  deer: "deer",
  fish: "fish",
  goose: "geese",
  child: "children",
  man: "men",
  woman: "women",
  bus: "buses",
  knife: "knives",
  skis: "skis",
  scissors: "scissors",
  "potted plant": "potted plants",
};

export const plural = (word: string): string => {
  const lower = word.toLowerCase();
  if (IRREGULAR[lower]) return IRREGULAR[lower];
  const parts = word.split(" ");
  const last = parts[parts.length - 1];
  let out: string;
  if (/(s|x|z|ch|sh)$/i.test(last)) out = `${last}es`;
  else if (/[^aeiou]y$/i.test(last)) out = `${last.slice(0, -1)}ies`;
  else out = `${last}s`;
  parts[parts.length - 1] = out;
  return parts.join(" ");
};

export const countOf = (n: number, word: string): string => `${n.toLocaleString("en-US")} ${n === 1 ? word : plural(word)}`;

export const capitalize = (text: string): string => (text ? text[0].toUpperCase() + text.slice(1) : text);
