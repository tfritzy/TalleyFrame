"use client";

import type { Region } from "@/lib/core/counting";
import { regionColor } from "./region-colors";

interface Props {
  regions: Region[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (regions: Region[]) => void;
  aspect?: number;
}

export const RegionList = ({ regions, selectedId, onSelect, onChange }: Props) => {
  const update = (id: string, patch: Partial<Region>) =>
    onChange(regions.map((r) => (r.id === id ? ({ ...r, ...patch } as Region) : r)));
  if (regions.length === 0) {
    return (
      <p className="text-sm text-gray-600">
        No lines or areas. Everything in view is counted once.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-gray-200 rounded-md border border-gray-200">
      {regions.map((r, i) => {
        const open = selectedId === r.id;
        return (
          <li key={r.id} className={open ? "bg-gray-50" : ""} onClick={() => onSelect(r.id)}>
            <div className="flex items-center gap-2 px-3 py-1.5">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: regionColor(i) }} aria-hidden="true" />
              <input
                aria-label={r.kind === "line" ? "Line name" : "Area name"}
                className="h-9 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm font-medium text-gray-900 hover:border-gray-300 focus:border-gray-400 focus:bg-white focus:outline-none"
                value={r.name}
                maxLength={40}
                onFocus={() => onSelect(r.id)}
                onChange={(e) => update(r.id, { name: e.target.value })}
              />
              <button
                type="button"
                aria-label={`Delete ${r.name}`}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-200 hover:text-red-700"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(regions.filter((x) => x.id !== r.id));
                  onSelect(null);
                }}
              >
                <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            {open && r.kind === "area" && (
              <div className="flex gap-2 px-3 pb-2 pl-8">
                <button
                  type="button"
                  className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-white disabled:opacity-50"
                  disabled={r.points.length >= 32}
                  onClick={() => {
                    const pts = r.points;
                    const a = pts[pts.length - 1];
                    const b = pts[0];
                    update(r.id, { points: [...pts, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }] });
                  }}
                >
                  Add corner
                </button>
                <button
                  type="button"
                  className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-white disabled:opacity-50"
                  disabled={r.points.length <= 3}
                  onClick={() => update(r.id, { points: r.points.slice(0, -1) })}
                >
                  Remove corner
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
