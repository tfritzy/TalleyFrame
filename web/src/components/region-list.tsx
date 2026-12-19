"use client";

import { useState } from "react";
import { ArrowLeftRight, Trash2 } from "lucide-react";
import { directionAngle, type LineRegion, type Region } from "@/lib/core/counting";
import { DirectionArrow } from "./direction-arrow";
import { lineColors, regionColor } from "./region-colors";
import { inputClass } from "./ui";

interface Props {
  regions: Region[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (regions: Region[]) => void;
  aspect?: number;
}

const smallButton = "inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-40";
const iconButton = "flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-gray-500 disabled:opacity-40";

export const RegionList = ({ regions, selectedId, onSelect, onChange, aspect = 16 / 9 }: Props) => {
  const [namingDirections, setNamingDirections] = useState<Set<string>>(() => new Set());
  const update = (id: string, patch: Partial<Region>) =>
    onChange(regions.map((r) => (r.id === id ? ({ ...r, ...patch } as Region) : r)));
  const remove = (id: string) => {
    onChange(regions.filter((x) => x.id !== id));
    onSelect(null);
  };

  if (regions.length === 0) {
    return <p className="text-sm text-gray-600">No lines or areas. Each object seen in the video will be counted once.</p>;
  }

  const directions = (r: LineRegion, i: number) => {
    const colors = lineColors(regions, i);
    const named = Boolean(r.forwardName?.trim() || r.backwardName?.trim());
    if (!named && !namingDirections.has(r.id)) {
      return (
        <button type="button" className={`${smallButton} -ml-2`} onClick={() => setNamingDirections((s) => new Set(s).add(r.id))}>
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          Name directions
        </button>
      );
    }
    return (
      <div className="flex items-center gap-2">
        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
          {(["forward", "backward"] as const).map((dir) => (
            <div key={dir} className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
                <DirectionArrow angle={directionAngle(r, dir, aspect)} color={colors[dir]} />
              </span>
              <input
                aria-label={dir === "forward" ? "Name for this direction" : "Name for the other direction"}
                className={`${inputClass} pl-9`}
                value={(dir === "forward" ? r.forwardName : r.backwardName) ?? ""}
                placeholder="Direction name"
                maxLength={24}
                autoFocus={dir === "forward" && !named}
                onChange={(e) => update(r.id, dir === "forward" ? { forwardName: e.target.value } : { backwardName: e.target.value })}
              />
            </div>
          ))}
        </div>
        <button
          type="button"
          className={`${iconButton} hover:bg-gray-100 hover:text-gray-900`}
          aria-label="Swap direction names"
          title="Swap"
          disabled={!named}
          onClick={() => update(r.id, { forwardName: r.backwardName, backwardName: r.forwardName })}
        >
          <ArrowLeftRight className="h-4 w-4 rotate-90 sm:rotate-0" aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <ul className="space-y-2">
      {regions.map((r, i) => {
        const color = r.kind === "line" ? lineColors(regions, i).line : regionColor(i);
        const label = r.kind === "line" ? "Line" : "Area";
        return (
          <li
            key={r.id}
            className={`rounded-lg border p-3 ${selectedId === r.id ? "border-gray-400 bg-gray-50" : "border-gray-200 bg-white"}`}
            onFocus={() => onSelect(r.id)}
          >
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: color }} aria-hidden="true" />
              <input aria-label={`${label} name`} className={`${inputClass} font-medium`} value={r.name} maxLength={40} onChange={(e) => update(r.id, { name: e.target.value })} />
              <button
                type="button"
                className={`${iconButton} hover:bg-red-50 hover:text-red-700`}
                aria-label={`Delete ${r.name.trim() || label.toLowerCase()}`}
                title="Delete"
                onClick={() => remove(r.id)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-2 pl-5">
              {r.kind === "line" ? (
                directions(r, i)
              ) : (
                <div className="-ml-2 flex gap-1">
                  <button
                    type="button"
                    className={smallButton}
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
                  <button type="button" className={smallButton} disabled={r.points.length <= 3} onClick={() => update(r.id, { points: r.points.slice(0, -1) })}>
                    Remove corner
                  </button>
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
};
