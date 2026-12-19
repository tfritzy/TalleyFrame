"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { CATALOG, CATALOG_VALUES, catalogItem, searchCatalog, type CatalogItem } from "@/lib/core/catalog";
import { TargetIcon } from "./target-icon";
import { buttonClass, inputClass } from "./ui";

interface Props {
  value: string[];
  featured: string[];
  seen?: Map<string, number> | null;
  onChange: (value: string[]) => void;
}

const GRID = "grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-4";
const TILE =
  "relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-lg border px-1 text-center text-xs font-medium leading-tight transition-colors sm:text-sm";

const items = (values: string[]): CatalogItem[] =>
  values.map(catalogItem).filter((i): i is CatalogItem => i !== undefined);

export const TargetPicker = ({ value, featured, seen, onChange }: Props) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const count = (v: string) => seen?.get(v) ?? 0;

  const tile = (item: CatalogItem) => {
    const on = value.includes(item.value);
    const n = count(item.value);
    return (
      <button
        key={item.value}
        type="button"
        aria-pressed={on}
        aria-label={seen ? `${item.label}, ${n} seen in the preview` : undefined}
        onClick={() => toggle(item.value)}
        className={`${TILE} ${on ? "border-accent bg-accent text-white" : "border-gray-300 bg-white text-gray-800 hover:bg-gray-50"}`}
      >
        <TargetIcon value={item.value} className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
        {item.label}
        {seen && n > 0 && (
          <span className={`absolute right-1.5 top-1 text-xs tabular-nums ${on ? "text-white/80" : "text-gray-500"}`}>{n}</span>
        )}
      </button>
    );
  };

  if (!open) {
    const pinned = items([...featured, ...value.filter((v) => !featured.includes(v))]);
    return (
      <div className={GRID} role="group" aria-label="Things to count">
        {pinned.map(tile)}
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setOpen(true)}
          className={`${TILE} border-dashed border-gray-300 bg-white text-gray-700 hover:bg-gray-50`}
        >
          <Plus className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" strokeWidth={1.75} aria-hidden="true" />
          More
        </button>
      </div>
    );
  }

  const found = CATALOG_VALUES.filter((v) => count(v) > 0).sort((a, b) => count(b) - count(a));
  const groups = query.trim()
    ? [{ name: "", items: searchCatalog(query) }]
    : [...(found.length > 0 ? [{ name: "In this video", items: items(found) }] : []), ...CATALOG];

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search"
          aria-label="Search things to count"
          className={`${inputClass} pl-9`}
        />
      </div>
      {groups.map((g) => (
        <div key={g.name || "results"} className="space-y-2">
          {g.name && <h3 className="text-sm font-medium text-gray-600">{g.name}</h3>}
          {g.items.length > 0 ? (
            <div className={GRID} role="group" aria-label={g.name || "Search results"}>
              {g.items.map(tile)}
            </div>
          ) : (
            <p className="text-sm text-gray-600">No matches</p>
          )}
        </div>
      ))}
      <button
        type="button"
        aria-expanded
        onClick={() => {
          setOpen(false);
          setQuery("");
        }}
        className={buttonClass("secondary", "md", "w-full")}
      >
        Show fewer
      </button>
    </div>
  );
};
