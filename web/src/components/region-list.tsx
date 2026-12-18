"use client";

import { directionAngle, type Region } from "@/lib/core/counting";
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

export const RegionList = ({ regions, selectedId, onSelect, onChange, aspect = 16 / 9 }: Props) => {
  const update = (id: string, patch: Partial<Region>) =>
    onChange(regions.map((r) => (r.id === id ? ({ ...r, ...patch } as Region) : r)));
  if (regions.length === 0) {
    return (
      <p className="text-sm text-gray-600">
        No lines or areas. Each object seen in the video will be counted once.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-gray-200 rounded-md border border-gray-200">
      {regions.map((r, i) => {
        const open = selectedId === r.id;
        return (
          <li key={r.id} className={open ? "bg-gray-50" : ""}>
            <div className="flex items-center gap-2 px-3 py-2">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: regionColor(i) }} aria-hidden="true" />
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left text-sm font-medium text-gray-900"
                onClick={() => onSelect(open ? null : r.id)}
                aria-expanded={open}
              >
                {r.name}
                <span className="ml-2 font-normal text-gray-500">{r.kind === "line" ? "Line" : "Area"}</span>
              </button>
              <button
                type="button"
                className="rounded px-2 py-1 text-sm text-gray-600 hover:bg-gray-200"
                onClick={() => onSelect(open ? null : r.id)}
              >
                {open ? "Done" : "Edit"}
              </button>
            </div>
            {open && (
              <div className="space-y-3 px-3 pb-3">
                <label className="block text-sm">
                  <span className="text-gray-700">Name</span>
                  <input className={`${inputClass} mt-1`} value={r.name} maxLength={40} onChange={(e) => update(r.id, { name: e.target.value })} />
                </label>
                {r.kind === "line" && (
                  <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                    <label className="block text-sm">
                      <span className="flex items-center gap-1.5 text-gray-700">
                        <DirectionArrow angle={directionAngle(r, "forward", aspect)} color={lineColors(regions, i).forward} label="This direction" />
                        Name, if you want one
                      </span>
                      <input
                        className={`${inputClass} mt-1`}
                        value={r.forwardName ?? ""}
                        placeholder="Like Into the store"
                        maxLength={24}
                        onChange={(e) => update(r.id, { forwardName: e.target.value })}
                      />
                    </label>
                    <button
                      type="button"
                      title="Swap the two names"
                      className="mb-1 h-8 rounded-md border border-gray-300 px-2 text-sm text-gray-700 hover:bg-white disabled:opacity-40"
                      disabled={!r.forwardName?.trim() && !r.backwardName?.trim()}
                      onClick={() => update(r.id, { forwardName: r.backwardName, backwardName: r.forwardName })}
                    >
                      Swap
                    </button>
                    <label className="block text-sm">
                      <span className="flex items-center gap-1.5 text-gray-700">
                        <DirectionArrow angle={directionAngle(r, "backward", aspect)} color={lineColors(regions, i).backward} label="This direction" />
                        Name, if you want one
                      </span>
                      <input
                        className={`${inputClass} mt-1`}
                        value={r.backwardName ?? ""}
                        placeholder="Like Out of the store"
                        maxLength={24}
                        onChange={(e) => update(r.id, { backwardName: e.target.value })}
                      />
                    </label>
                  </div>
                )}
                {r.kind === "area" && (
                  <div className="flex gap-2">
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
                <button
                  type="button"
                  className="text-sm font-medium text-red-700 hover:underline"
                  onClick={() => {
                    onChange(regions.filter((x) => x.id !== r.id));
                    onSelect(null);
                  }}
                >
                  Delete {r.kind === "line" ? "line" : "area"}
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
