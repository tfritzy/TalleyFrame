"use client";

import { useMemo, useState } from "react";
import { crossingKey, directionAngle, videoTime, type CountEvent, type LineRegion, type Region, type Tracks } from "@/lib/core/counting";
import { capitalize, countOf, plural } from "@/lib/core/text";
import { DirectionArrow, directionWords } from "../direction-arrow";
import { lineColors, regionColor } from "../region-colors";
import { useThumbnails } from "./use-thumbnails";

const PAGE = 50;
const BRIEF_SECONDS = 1;

interface Props {
  events: CountEvent[];
  regions: Region[];
  tracks: Tracks;
  aspect: number;
  time: number;
  removed: Set<string>;
  videoUrl: string | null;
  onPlay: (t: number) => void;
  onToggle?: (key: string) => void;
}

export const CrossingList = ({ events, regions, tracks, aspect, time, removed, videoUrl, onPlay, onToggle }: Props) => {
  const [filter, setFilter] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const thumb = useThumbnails(videoUrl, tracks);
  const spans = useMemo(() => new Map(tracks.tracks.map((t) => [t.id, (t.t[t.t.length - 1] ?? 0) - (t.t[0] ?? 0)])), [tracks]);
  const regionIndex = new Map(regions.map((r, i) => [r.id, i]));
  const kept = events.filter((e) => !removed.has(crossingKey(e)));
  const byLabel = new Map<string, number>();
  for (const e of kept) byLabel.set(e.label, (byLabel.get(e.label) ?? 0) + 1);
  const chips = [...byLabel.entries()].sort((a, b) => b[1] - a[1]);
  const shown = events.filter((e) => filter === "all" || e.label === filter);
  const brief = kept.filter((e) => (spans.get(e.trackId) ?? 0) < BRIEF_SECONDS).length;
  const many = regions.length > 1;

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold text-gray-900">Every count</h2>
        {brief > 0 && (
          <p className="text-xs text-gray-500">
            <span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-500 align-middle" aria-hidden="true" />
            {brief} seen only briefly, worth a look
          </p>
        )}
      </div>
      {chips.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {[["all", kept.length] as const, ...chips].map(([key, n]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => {
                setFilter(key);
                setLimit(PAGE);
              }}
              className={`tabular h-8 rounded-full border px-3 text-sm ${filter === key ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 text-gray-700 hover:bg-gray-50"}`}
            >
              {key === "all" ? "All" : capitalize(plural(key))} {n}
            </button>
          ))}
        </div>
      )}
      <ol className="mt-3 min-h-0 flex-1 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 max-h-[26rem] lg:max-h-[30rem]">
        {shown.length === 0 && <li className="px-3 py-8 text-center text-sm text-gray-500">Nothing crossed yet.</li>}
        {shown.slice(0, limit).map((e) => {
          const key = crossingKey(e);
          const gone = removed.has(key);
          const index = e.regionId ? (regionIndex.get(e.regionId) ?? 0) : 0;
          const region = regions[index];
          const line = region?.kind === "line" ? (region as LineRegion) : null;
          const colors = lineColors(regions, index);
          const dir = e.kind === "forward" || e.kind === "backward" ? e.kind : null;
          const name = line && dir ? (dir === "forward" ? line.forwardName : line.backwardName)?.trim() : "";
          const isBrief = (spans.get(e.trackId) ?? 0) < BRIEF_SECONDS;
          const near = !gone && Math.abs(e.t - time) < 0.6;
          return (
            <li key={key} className={`flex items-center gap-1 pr-1.5 ${near ? "bg-accent-soft" : ""}`}>
              <button
                type="button"
                onClick={() => onPlay(e.t)}
                disabled={!videoUrl || gone}
                className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-2 text-left text-sm enabled:hover:bg-gray-50 disabled:cursor-default"
              >
                <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-md bg-gray-100">
                  {videoUrl && <canvas ref={thumb({ key, t: e.t, trackId: e.trackId })} width={88} height={88} className={`h-full w-full ${gone ? "opacity-40 grayscale" : ""}`} aria-hidden="true" />}
                </span>
                <span className={`min-w-0 flex-1 ${gone ? "text-gray-400 line-through" : ""}`}>
                  <span className="flex items-center gap-1.5">
                    <span className="font-medium text-gray-900">{capitalize(e.label)}</span>
                    {line && dir && (
                      <DirectionArrow
                        angle={e.heading ?? directionAngle(line, dir, aspect)}
                        color={gone ? "#9ca3af" : dir === "forward" ? colors.forward : colors.backward}
                        size={15}
                        label={name ? undefined : directionWords(e.heading ?? directionAngle(line, dir, aspect))}
                      />
                    )}
                    {name && <span className="truncate text-gray-600">{name}</span>}
                    {many && region && (
                      <span className="flex min-w-0 items-center gap-1 truncate text-gray-500">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: regionColor(index) }} aria-hidden="true" />
                        {region.name}
                      </span>
                    )}
                  </span>
                  {gone ? (
                    <span className="block text-xs text-gray-500 no-underline">Removed, not in the totals</span>
                  ) : (
                    isBrief && (
                      <span className="flex items-center gap-1 text-xs text-amber-800">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                        Seen only briefly
                      </span>
                    )
                  )}
                </span>
                <span className="tabular shrink-0 text-gray-600">{videoTime(e.t)}</span>
              </button>
              {onToggle && (
                <button
                  type="button"
                  onClick={() => onToggle(key)}
                  className="shrink-0 rounded-md px-2 py-1.5 text-xs font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                  aria-label={gone ? `Put back the ${e.label} at ${videoTime(e.t)}` : `Remove the ${e.label} at ${videoTime(e.t)} from the totals`}
                >
                  {gone ? "Put back" : "Remove"}
                </button>
              )}
            </li>
          );
        })}
        {shown.length > limit && (
          <li>
            <button type="button" className="w-full px-3 py-2.5 text-sm font-medium text-accent hover:bg-gray-50" onClick={() => setLimit((n) => n + PAGE * 4)}>
              Show more ({countOf(shown.length - limit, "count")} left)
            </button>
          </li>
        )}
      </ol>
      {onToggle && kept.length > 0 && <p className="mt-2 text-xs text-gray-500">Tap a count to watch it. Remove any that are wrong and the totals update.</p>}
    </div>
  );
};
