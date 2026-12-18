"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  busiestWindow,
  clockTime,
  computeCounts,
  directionAngle,
  headline,
  eventLabel,
  intervalTable,
  suggestLine,
  videoTime,
  type CountEvent,
  type LineRegion,
  type Region,
  type Tracks,
} from "@/lib/core/counting";
import { formatDuration } from "@/lib/core/plans";
import { capitalize, countOf, plural } from "@/lib/core/text";
import type { CountInfo } from "@/lib/client/types";
import { boxesAt, indexTracks } from "@/lib/client/tracks";
import { IntervalChart } from "../interval-chart";
import { DirectionArrow } from "../direction-arrow";
import { RegionEditor } from "../region-editor";
import { RegionList } from "../region-list";
import { regionColor } from "../region-colors";
import { buttonClass } from "../ui";

interface Props {
  count: CountInfo;
  tracks: Tracks;
  editable: boolean;
  onSaveRegions?: (regions: Region[]) => Promise<void>;
  shareQuery: string;
}

const BIN_OPTIONS = [
  { seconds: 300, label: "5 min" },
  { seconds: 900, label: "15 min" },
  { seconds: 3600, label: "1 hour" },
];

const EVENT_PAGE = 100;

const timeZone = (): string | undefined => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
};

const defaultBin = (duration: number): number => {
  if (duration >= 3 * 3600) return 3600;
  if (duration >= 30 * 60) return 900;
  if (duration >= 5 * 60) return 300;
  return Math.max(10, Math.ceil(duration / 12 / 10) * 10);
};

const binLabel = (seconds: number): string => {
  if (seconds >= 3600) return `${seconds / 3600} hour`;
  if (seconds >= 60) return `${seconds / 60} min`;
  return `${seconds} sec`;
};

export const CountResults = ({ count, tracks, editable, onSaveRegions, shareQuery }: Props) => {
  const [regions, setRegions] = useState<Region[]>(count.regions);
  const [savedRegions, setSavedRegions] = useState<Region[]>(count.regions);
  const [editing, setEditing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const duration = count.durationSeconds ?? tracks.duration;
  const [bin, setBin] = useState(() => defaultBin(duration));
  const [labelFilter, setLabelFilter] = useState<string>("all");
  const [eventFilter, setEventFilter] = useState<string>("all");
  const [eventLimit, setEventLimit] = useState(EVENT_PAGE);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [showTable, setShowTable] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const tz = useMemo(() => count.timeZone ?? timeZone(), [count.timeZone]);

  const results = useMemo(() => computeCounts(tracks, regions), [tracks, regions]);
  const index = useMemo(() => indexTracks(tracks), [tracks]);
  const start = useMemo(
    () => (count.recordedAt ? new Date(new Date(count.recordedAt).getTime() + count.trimStart * 1000) : null),
    [count.recordedAt, count.trimStart],
  );
  const clock = { start, timeZone: tz };
  const at = (t: number, seconds = true) => clockTime(t, clock, seconds) ?? videoTime(t);
  const spanTime = (t: number, end: number) => {
    const text = videoTime(t);
    return end >= 3600 && t < 3600 ? `0:${text.padStart(5, "0")}` : text;
  };
  const dateLabel = start?.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: tz });

  const labels = Object.entries(results.totals)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([l]) => l);
  const allLabels = [...new Set([...labels, ...count.classes])];
  const top = headline(results, regions);
  const binChoices = [...new Set([defaultBin(duration), ...BIN_OPTIONS.filter((o) => o.seconds < duration).map((o) => o.seconds)])].sort(
    (a, b) => a - b,
  );
  const seenText = labels.map((l) => countOf(results.totals[l], l)).join(", ");
  const table = intervalTable(results, regions, duration, bin, labelFilter === "all" ? undefined : labelFilter);
  const regionById = new Map(regions.map((r) => [r.id, r]));
  const directionCell = (line: LineRegion, kind: "forward" | "backward", color: string) => {
    const name = (kind === "forward" ? line.forwardName : line.backwardName)?.trim();
    return (
      <span className="inline-flex items-center gap-1.5">
        <DirectionArrow angle={directionAngle(line, kind, aspect)} color={color} size={18} label={name ? undefined : "This direction"} />
        {name}
      </span>
    );
  };
  const tileLabel = (tile: { key: string; label: string }) => {
    const [id, kind] = tile.key.split(":");
    const index = regions.findIndex((r) => r.id === id);
    const line = regions[index];
    if ((kind === "forward" || kind === "backward") && line?.kind === "line") return directionCell(line, kind, regionColor(index));
    return tile.label;
  };
  const unitWord = labelFilter === "all" ? (allLabels.length === 1 ? plural(allLabels[0]) : "objects") : plural(labelFilter);
  const peakWindow = duration >= 3600 ? 3600 : duration >= 900 ? 900 : null;
  const peak = peakWindow ? busiestWindow(results, regions, duration, peakWindow) : null;
  const dirty = JSON.stringify(regions) !== JSON.stringify(savedRegions);
  const lines = regions.filter((r): r is LineRegion => r.kind === "line");
  const onlyLine = lines.length === 1 ? lines[0] : null;
  const lineCrossed = results.regions.reduce((n, r) => (r.kind === "line" ? n + r.total : n), 0);
  const suggestion = useMemo(() => (editable && onlyLine ? suggestLine(tracks.tracks) : null), [editable, onlyLine, tracks]);
  const betterLine = !editing && onlyLine && suggestion && suggestion.crossings >= Math.max(2, lineCrossed * 2) ? suggestion : null;
  const placeLine = () => {
    if (!onlyLine || !suggestion) return;
    setRegions(regions.map((r) => (r.id === onlyLine.id ? { ...onlyLine, a: suggestion.a, b: suggestion.b } : r)));
    setSelectedId(onlyLine.id);
    setEditing(true);
  };

  const events: CountEvent[] = results.events.filter((e) => {
    if (regions.length > 0 && e.kind === "seen") return false;
    if (labelFilter !== "all" && e.label !== labelFilter) return false;
    if (eventFilter !== "all" && e.regionId !== eventFilter) return false;
    return true;
  });
  const highlight = useMemo(() => {
    const ids = new Set<number>();
    for (const e of results.events) if (e.kind !== "seen" && Math.abs(e.t - time) < 1.2) ids.add(e.trackId);
    return ids;
  }, [results.events, time]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    let frame = 0;
    const tick = () => {
      setTime(v.currentTime);
      if (!v.paused) frame = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      frame = requestAnimationFrame(tick);
    };
    const onPause = () => {
      setPlaying(false);
      cancelAnimationFrame(frame);
      setTime(v.currentTime);
    };
    const onSeek = () => setTime(v.currentTime);
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("seeked", onSeek);
    return () => {
      cancelAnimationFrame(frame);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("seeked", onSeek);
    };
  }, []);

  const seek = (t: number, scroll = false) => {
    const v = videoRef.current;
    const target = Math.max(0, Math.min(duration, t));
    if (v) {
      v.currentTime = target;
      v.pause();
    }
    setTime(target);
    if (scroll) playerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => undefined);
    else v.pause();
  };

  const save = async () => {
    if (!onSaveRegions) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveRegions(regions);
      setSavedRegions(regions);
      setEditing(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "We couldn't save your changes.");
    } finally {
      setSaving(false);
    }
  };

  const regionCounts = Object.fromEntries(
    results.regions.map((r) => [r.id, r.kind === "line" ? { forward: r.forward, backward: r.backward } : { entered: r.entered }]),
  );

  const boxes = boxesAt(index, time, highlight);
  const hasVideo = Boolean(count.previewUrl);
  const aspect = (count.width ?? tracks.width) / (count.height ?? tracks.height) || 16 / 9;

  return (
    <div className="space-y-10">
      <section aria-labelledby="totals-heading">
        <h2 id="totals-heading" className="sr-only">
          Totals
        </h2>
        {betterLine && onlyLine && (
          <div className="mb-4 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p>
              {`${countOf(results.total, "object")} seen in the video, but ${lineCrossed === 0 ? "none" : `only ${lineCrossed}`} crossed ${onlyLine.name}. With the line across their path, ${betterLine.crossings} would cross. Moving it is free and doesn't process the video again.`}
            </p>
            <button type="button" className="mt-1 font-medium underline" onClick={placeLine}>
              Place the line for me
            </button>
          </div>
        )}
        {!betterLine && top.counted === 0 && (
          <p className="mb-4 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Nothing was counted. {regions.length > 0 ? "Check that your lines cross the path objects take, or " : ""}
            if the objects are small or far away, count again with Small or distant objects turned on.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {top.tiles.map((tile, i) => (
            <div
              key={tile.key}
              className={`rounded-lg border border-gray-200 p-4 ${i === 0 && top.tiles.length % 2 === 1 ? "col-span-2 sm:col-span-1" : ""}`}
            >
              <p className="truncate text-sm text-gray-600">{tileLabel(tile)}</p>
              <p className="tabular mt-1 text-3xl font-semibold">{tile.value.toLocaleString("en-US")}</p>
            </div>
          ))}
        </div>
        {regions.length > 0 && results.total > 0 && (
          <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-gray-600">
            <p>
              {capitalize(seenText)} seen in the video
              {onlyLine && lines.length === regions.length ? `, and ${lineCrossed.toLocaleString("en-US")} crossed ${onlyLine.name}` : ", counted or not"}.
            </p>
            {editable && !editing && !betterLine && (
              <button
                type="button"
                className="font-medium text-accent hover:underline"
                onClick={() => {
                  setEditing(true);
                  playerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
              >
                {lines.length > 1 ? "Move the lines and recount for free" : lines.length === 1 ? "Move the line and recount for free" : "Change the area and recount for free"}
              </button>
            )}
          </div>
        )}

        {results.regions.length > 0 && !(onlyLine && regions.length === 1 && labels.length <= 1) && (
          <div className="mt-4 overflow-x-auto rounded-lg border border-gray-200">
            <table className="tabular w-full min-w-[28rem] text-sm">
              <thead className="bg-gray-50 text-left text-gray-600">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Line or area
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Direction
                  </th>
                  {labels.length > 1 &&
                    labels.map((l) => (
                      <th key={l} scope="col" className="px-4 py-2.5 text-right font-medium">
                        {capitalize(plural(l))}
                      </th>
                    ))}
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {results.regions.flatMap((r, i) => {
                  const region = regionById.get(r.id);
                  const swatch = <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: regionColor(i) }} aria-hidden="true" />;
                  if (r.kind === "line") {
                    const rows: { key: "forward" | "backward"; total: number }[] = [
                      { key: "forward", total: r.forward },
                      { key: "backward", total: r.backward },
                    ];
                    return rows.map((row, j) => (
                      <tr key={`${r.id}-${row.key}`}>
                        {j === 0 && (
                          <th scope="row" rowSpan={2} className="px-4 py-2.5 text-left align-top font-medium text-gray-900">
                            {swatch}
                            {r.name}
                          </th>
                        )}
                        <td className="px-4 py-2.5 text-gray-700">
                          {region?.kind === "line" ? directionCell(region, row.key, regionColor(i)) : null}
                        </td>
                        {labels.length > 1 &&
                          labels.map((l) => (
                            <td key={l} className="px-4 py-2.5 text-right">
                              {(r.byLabel[l]?.[row.key] ?? 0).toLocaleString("en-US")}
                            </td>
                          ))}
                        <td className="px-4 py-2.5 text-right font-semibold">{row.total.toLocaleString("en-US")}</td>
                      </tr>
                    ));
                  }
                  return [
                    <tr key={r.id}>
                      <th scope="row" className="px-4 py-2.5 text-left font-medium text-gray-900">
                        {swatch}
                        {r.name}
                      </th>
                      <td className="px-4 py-2.5 text-gray-700">
                        Went in
                        <span className="block text-xs text-gray-500">
                          Most at once: {r.peak} at {at(r.peakAt, false)}
                        </span>
                      </td>
                      {labels.length > 1 &&
                        labels.map((l) => (
                          <td key={l} className="px-4 py-2.5 text-right">
                            {(r.byLabel[l] ?? 0).toLocaleString("en-US")}
                          </td>
                        ))}
                      <td className="px-4 py-2.5 text-right font-semibold">{r.entered.toLocaleString("en-US")}</td>
                    </tr>,
                  ];
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="check-heading" className="no-print">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="check-heading" className="text-lg font-semibold">
              Check the counts
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              {hasVideo
                ? "Play the video or pick a count below to see it. Boxes turn green as they're counted."
                : "The video was deleted on schedule. Your counts and tables are still here."}
            </p>
          </div>
          {editable && !editing && (
            <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setEditing(true)}>
              Change lines and areas
            </button>
          )}
        </div>

        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div ref={playerRef} className="min-w-0 space-y-2">
            <div className="overflow-hidden rounded-lg bg-gray-900">
              <RegionEditor
                aspect={aspect}
                regions={regions}
                onChange={editing ? (next) => setRegions(next) : undefined}
                selectedId={editing ? selectedId : null}
                onSelect={editing ? setSelectedId : undefined}
                boxes={hasVideo ? boxes : []}
                counts={regionCounts}
              >
                {hasVideo && count.previewUrl ? (
                  <video
                    ref={videoRef}
                    src={count.previewUrl}
                    poster={count.posterUrl ?? undefined}
                    className="h-full w-full object-contain"
                    playsInline
                    muted
                    preload="metadata"
                    onClick={togglePlay}
                  />
                ) : count.posterUrl ? (
                  <img src={count.posterUrl} alt="" className="h-full w-full object-contain" />
                ) : (
                  <div className="h-full w-full bg-gray-800" />
                )}
              </RegionEditor>
            </div>
            {hasVideo && (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <button type="button" className={buttonClass("secondary", "sm", "w-20")} onClick={togglePlay}>
                    {playing ? "Pause" : "Play"}
                  </button>
                  <span className="tabular w-36 shrink-0 text-sm text-gray-700">
                    {at(time)}
                  </span>
                  <select
                    aria-label="Playback speed"
                    className="ml-auto h-8 rounded-md border border-gray-300 bg-white px-1.5 text-sm"
                    value={rate}
                    onChange={(e) => {
                      const r = Number(e.target.value);
                      setRate(r);
                      if (videoRef.current) videoRef.current.playbackRate = r;
                    }}
                  >
                    {[0.5, 1, 2, 4, 8].map((r) => (
                      <option key={r} value={r}>
                        {r}×
                      </option>
                    ))}
                  </select>
                </div>
                <div className="relative pt-3">
                  <svg className="pointer-events-none absolute inset-x-0 top-0 h-3 w-full" viewBox="0 0 1000 12" preserveAspectRatio="none" aria-hidden="true">
                    {events.map((e, i) => (
                      <rect
                        key={i}
                        x={(e.t / duration) * 1000 - 1}
                        y={2}
                        width={2}
                        height={10}
                        fill={e.regionId ? regionColor(regions.findIndex((r) => r.id === e.regionId)) : "#6b7280"}
                      />
                    ))}
                  </svg>
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={0.05}
                    value={time}
                    onChange={(e) => seek(Number(e.target.value))}
                    aria-label="Position in the video"
                    className="w-full accent-[var(--color-accent)]"
                  />
                </div>
              </div>
            )}
            {editing && (
              <div className="space-y-3 rounded-lg border border-gray-200 p-3">
                <p className="text-sm text-gray-700">
                  Drag the lines and corners. The counts update as you go, with no new processing and no charge.
                </p>
                <RegionList regions={regions} selectedId={selectedId} onSelect={setSelectedId} onChange={setRegions} aspect={aspect} />
                {saveError && <p className="text-sm text-red-700">{saveError}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={buttonClass("primary", "sm")} onClick={save} disabled={!dirty || saving}>
                    {saving ? "Saving…" : "Save changes"}
                  </button>
                  <button
                    type="button"
                    className={buttonClass("ghost", "sm")}
                    onClick={() => {
                      setRegions(savedRegions);
                      setEditing(false);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{countOf(events.length, "count")}</h3>
              {regions.length > 1 && (
                <select
                  aria-label="Show counts for"
                  className="h-8 rounded-md border border-gray-300 bg-white px-1.5 text-sm"
                  value={eventFilter}
                  onChange={(e) => {
                    setEventFilter(e.target.value);
                    setEventLimit(EVENT_PAGE);
                  }}
                >
                  <option value="all">All lines and areas</option>
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <ol className="mt-2 max-h-[28rem] divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
              {events.length === 0 && <li className="px-3 py-6 text-center text-sm text-gray-500">No counts to show.</li>}
              {events.slice(0, eventLimit).map((e, i) => {
                const region = e.regionId ? regionById.get(e.regionId) : undefined;
                const near = Math.abs(e.t - time) < 0.6;
                return (
                  <li key={`${e.trackId}-${e.t}-${i}`}>
                    <button
                      type="button"
                      onClick={() => seek(Math.max(0, e.t - 1.5), true)}
                      disabled={!hasVideo}
                      className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50 disabled:cursor-default ${near ? "bg-accent-soft" : ""}`}
                    >
                      <span className="tabular w-24 shrink-0 text-gray-600">{at(e.t)}</span>
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium text-gray-900">{capitalize(e.label)}</span>
                        {region && (
                          <span className="text-gray-600">
                            {" "}
                            · {region.name}, {eventLabel(e.kind, region).toLowerCase()}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
              {events.length > eventLimit && (
                <li>
                  <button type="button" className="w-full px-3 py-2 text-sm font-medium text-accent hover:bg-gray-50" onClick={() => setEventLimit((n) => n + EVENT_PAGE * 5)}>
                    Show more ({(events.length - eventLimit).toLocaleString("en-US")} left)
                  </button>
                </li>
              )}
            </ol>
            <p className="mt-2 text-xs text-gray-500">Times are {start ? "the time of day in the video" : count.trimStart > 0 ? `from the start of the counted part, which begins ${formatDuration(count.trimStart)} into the video` : "from the start of the video"}.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="time-heading" className="print-break">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="time-heading" className="text-lg font-semibold">
              Over time
            </h2>
            {peak && (
              <p className="mt-1 text-sm text-gray-700">
                Busiest {peakWindow === 3600 ? "hour" : "15 minutes"}:{" "}
                <span className="font-medium">
                  {start
                    ? `${at(peak.start, false)} to ${at(peak.start + (peakWindow ?? 0), false)}`
                    : `${spanTime(peak.start, peak.start + (peakWindow ?? 0))} to ${spanTime(peak.start + (peakWindow ?? 0), peak.start + (peakWindow ?? 0))} into the video`}
                </span>
                , {countOf(peak.count, labelFilter === "all" && allLabels.length !== 1 ? "object" : (labelFilter === "all" ? allLabels[0] : labelFilter))}
              </p>
            )}
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            {allLabels.length > 1 && (
              <select
                aria-label="Show"
                className="h-9 rounded-md border border-gray-300 bg-white px-2 text-sm"
                value={labelFilter}
                onChange={(e) => setLabelFilter(e.target.value)}
              >
                <option value="all">Everything</option>
                {allLabels.map((l) => (
                  <option key={l} value={l}>
                    {capitalize(plural(l))}
                  </option>
                ))}
              </select>
            )}
            {binChoices.length > 1 && (
              <div className="inline-flex rounded-md border border-gray-300 p-0.5" role="group" aria-label="Interval">
                {binChoices.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={bin === s}
                    onClick={() => setBin(s)}
                    className={`h-8 rounded px-2.5 text-sm ${bin === s ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}
                  >
                    {binLabel(s)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {dateLabel && <p className="mt-1 text-sm text-gray-500">{dateLabel}</p>}
        <div className="mt-4 rounded-lg border border-gray-200 p-3 sm:p-4">
          <IntervalChart
            unit={unitWord}
            title={`Chart of ${unitWord} counted every ${binLabel(bin)}`}
            bins={table.rows.map((row) => ({
              label: at(row.start, bin < 60),
              total: row.total,
              parts: table.columns.map((c) => ({ name: c.name, value: row.values[c.key] ?? 0 })),
            }))}
          />
        </div>
        <button type="button" className="no-print mt-3 text-sm font-medium text-accent hover:underline" onClick={() => setShowTable((s) => !s)}>
          {showTable ? "Hide the table" : "Show as a table"}
        </button>
        <div className={`${showTable ? "" : "hidden print:block"} mt-3 overflow-x-auto rounded-lg border border-gray-200`}>
          <table className="tabular w-full text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th scope="col" className="whitespace-nowrap px-3 py-2 text-left font-medium">
                  {start ? "Time" : "Video time"}
                </th>
                {table.columns.map((c) => (
                  <th key={c.key} scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">
                    {c.name}
                  </th>
                ))}
                {table.columns.length > 1 && (
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Total
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {table.rows.map((row) => (
                <tr key={row.start}>
                  <th scope="row" className="whitespace-nowrap px-3 py-1.5 text-left font-normal text-gray-700">
                    {at(row.start, bin < 60)} to {at(row.end, bin < 60)}
                  </th>
                  {table.columns.map((c) => (
                    <td key={c.key} className="px-3 py-1.5 text-right">
                      {row.values[c.key] ?? 0}
                    </td>
                  ))}
                  {table.columns.length > 1 && <td className="px-3 py-1.5 text-right font-medium">{row.total}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-gray-300 bg-gray-50 font-semibold">
              <tr>
                <th scope="row" className="px-3 py-2 text-left">
                  Total
                </th>
                {table.columns.map((c) => (
                  <td key={c.key} className="px-3 py-2 text-right">
                    {table.rows.reduce((n, r) => n + (r.values[c.key] ?? 0), 0)}
                  </td>
                ))}
                {table.columns.length > 1 && <td className="px-3 py-2 text-right">{table.rows.reduce((n, r) => n + r.total, 0)}</td>}
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="no-print mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <a className="font-medium text-accent hover:underline" href={`/api/v1/counts/${count.id}/intervals.csv?bin=${bin}${tz ? `&tz=${encodeURIComponent(tz)}` : ""}${shareQuery}`}>
            Download table (CSV)
          </a>
          <a className="font-medium text-accent hover:underline" href={`/api/v1/counts/${count.id}/events.csv?${tz ? `tz=${encodeURIComponent(tz)}` : ""}${shareQuery}`}>
            Download every count (CSV)
          </a>
        </div>
      </section>
    </div>
  );
};
