"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  busiestWindow,
  clockTime,
  computeCounts,
  directionAngle,
  intervalTable,
  suggestLine,
  videoTime,
  type LineRegion,
  type Region,
  type Tracks,
} from "@/lib/core/counting";
import { capitalize, countOf, plural } from "@/lib/core/text";
import type { CountInfo } from "@/lib/client/types";
import { boxesAt, indexTracks } from "@/lib/client/tracks";
import { DirectionArrow } from "../direction-arrow";
import { RegionEditor } from "../region-editor";
import { RegionList } from "../region-list";
import { lineColors, regionColor } from "../region-colors";
import { buttonClass, inputClass } from "../ui";
import { CrossingList } from "./crossing-list";
import { Timeline } from "./timeline";

interface Props {
  count: CountInfo;
  tracks: Tracks;
  editable: boolean;
  onSaveRegions?: (regions: Region[]) => Promise<void>;
  onSaveRemoved?: (removed: string[]) => Promise<void>;
  onSaveStart?: (recordedAt: string | null, timeZone: string | null) => Promise<void>;
  shareQuery: string;
  actions?: ReactNode;
}

const browserZone = (): string | undefined => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
};

const localInput = (date: Date, timeZone?: string): string => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};

const footageNotes = (tracks: Tracks): string[] => {
  const notes: string[] = [];
  if (Math.min(tracks.width, tracks.height) > 0 && Math.min(tracks.width, tracks.height) < 480) {
    notes.push("This video is low resolution, so small or distant objects may be missed.");
  }
  const f = tracks.footage;
  if (f?.saturation != null && f.saturation < 12) notes.push("This video is black and white, like night vision, so some objects may be missed.");
  else if (f?.brightness != null && f.brightness < 60) notes.push("This video is dark, so some objects may be missed.");
  const perFrame = new Map<number, number>();
  for (const tr of tracks.tracks) for (const t of tr.t) perFrame.set(t, (perFrame.get(t) ?? 0) + 1);
  if (Math.max(0, ...perFrame.values()) >= 25) notes.push("This video gets crowded, so objects close together may be missed or counted once.");
  return notes;
};

export const CountResults = ({ count, tracks, editable, onSaveRegions, onSaveRemoved, onSaveStart, shareQuery, actions }: Props) => {
  const [regions, setRegions] = useState<Region[]>(count.regions);
  const [savedRegions, setSavedRegions] = useState<Region[]>(count.regions);
  const [removed, setRemoved] = useState<string[]>(count.removed ?? []);
  const [editing, setEditing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [showTable, setShowTable] = useState(false);
  const [settingStart, setSettingStart] = useState(false);
  const [startDraft, setStartDraft] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const duration = count.durationSeconds ?? tracks.duration;
  const tz = count.timeZone ?? browserZone();
  const start = useMemo(
    () => (count.recordedAt ? new Date(new Date(count.recordedAt).getTime() + count.trimStart * 1000) : null),
    [count.recordedAt, count.trimStart],
  );
  const clock = { start, timeZone: tz };
  const when = (t: number, seconds = false) => clockTime(t, clock, seconds) ?? videoTime(t);

  const removedSet = useMemo(() => new Set(removed), [removed]);
  const results = useMemo(() => computeCounts(tracks, regions, removed), [tracks, regions, removed]);
  const everything = useMemo(() => computeCounts(tracks, regions), [tracks, regions]);
  const index = useMemo(() => indexTracks(tracks), [tracks]);
  const notes = useMemo(() => footageNotes(tracks), [tracks]);
  const aspect = (count.width ?? tracks.width) / (count.height ?? tracks.height) || 16 / 9;
  const hasVideo = Boolean(count.previewUrl);
  const lines = regions.filter((r): r is LineRegion => r.kind === "line");
  const onlyLine = lines.length === 1 && regions.length === 1 ? lines[0] : null;

  const counted = regions.length ? results.regions.reduce((n, r) => n + r.total, 0) : results.total;
  const split = new Map<string, number>();
  if (regions.length === 0) for (const [l, n] of Object.entries(results.totals)) split.set(l, n);
  for (const r of results.regions) {
    for (const [l, v] of Object.entries(r.byLabel)) split.set(l, (split.get(l) ?? 0) + (typeof v === "number" ? v : v.forward + v.backward));
  }
  const parts = [...split.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const single = parts.length === 1 ? parts[0][0] : null;
  const caption = (() => {
    const what = single ? (counted === 1 ? single : plural(single)) : counted === 1 ? "object" : "objects";
    if (regions.length === 0) return `${capitalize(what)} seen in the video`;
    if (onlyLine) return `${capitalize(what)} crossed the line`;
    if (regions.length === 1) return `${capitalize(what)} went into the area`;
    return `${capitalize(what)} counted across ${regions.length} lines and areas`;
  })();
  const unit = single ?? "object";

  const listEvents = everything.events.filter((e) => (regions.length > 0 ? e.kind !== "seen" : true));
  const keptTimes = results.events.filter((e) => (regions.length > 0 ? e.kind !== "seen" : true)).map((e) => e.t);
  const peakWindow = duration >= 3 * 3600 ? 3600 : duration >= 30 * 60 ? 900 : duration >= 5 * 60 ? 60 : null;
  const peak = peakWindow ? busiestWindow(results, regions, duration, peakWindow) : null;
  const tableBin = duration >= 3600 ? 900 : duration >= 600 ? 300 : null;
  const table = tableBin ? intervalTable(results, regions, duration, tableBin) : null;

  const lineCrossed = onlyLine ? counted : 0;
  const suggestion = useMemo(() => (editable && onlyLine ? suggestLine(tracks.tracks) : null), [editable, onlyLine, tracks]);
  const betterLine = !editing && onlyLine && suggestion && suggestion.crossings >= Math.max(2, lineCrossed * 2) ? suggestion : null;
  const dirty = JSON.stringify(regions) !== JSON.stringify(savedRegions);

  const highlight = useMemo(() => {
    const ids = new Set<number>();
    for (const e of results.events) if (e.kind !== "seen" && Math.abs(e.t - time) < 1.2) ids.add(e.trackId);
    return ids;
  }, [results.events, time]);
  const boxes = boxesAt(index, time, highlight);
  const regionCounts = Object.fromEntries(
    results.regions.map((r) => [r.id, r.kind === "line" ? { forward: r.forward, backward: r.backward } : { entered: r.entered }]),
  );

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

  const seek = (t: number) => {
    const target = Math.max(0, Math.min(duration, t));
    const v = videoRef.current;
    if (v) {
      v.currentTime = target;
      v.pause();
    }
    setTime(target);
  };

  const playFrom = (t: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, t - 1.5);
    v.play().catch(() => undefined);
    const rect = playerRef.current?.getBoundingClientRect();
    if (rect && (rect.bottom < 80 || rect.top > window.innerHeight - 80)) playerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => undefined);
    else v.pause();
  };

  const toggleRemoved = (key: string) => {
    const next = removedSet.has(key) ? removed.filter((k) => k !== key) : [...removed, key];
    setRemoved(next);
    if (!onSaveRemoved) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      onSaveRemoved(next).catch(() => setSaveError("We couldn't save that change. Check your connection and try again."));
    }, 500);
  };

  const save = async () => {
    if (!onSaveRegions) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveRegions(regions);
      setSavedRegions(regions);
      setRemoved([]);
      setEditing(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "We couldn't save your changes.");
    } finally {
      setSaving(false);
    }
  };

  const saveStart = async (value: string | null) => {
    if (!onSaveStart) return;
    try {
      await onSaveStart(value ? new Date(value).toISOString() : null, value ? (browserZone() ?? null) : null);
      setSettingStart(false);
    } catch {
      setSaveError("We couldn't save the start time. Try again.");
    }
  };

  const startEditing = () => {
    setEditing(true);
    playerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const changeLabel = lines.length > 1 || regions.length > 1 ? "Change lines" : onlyLine ? "Change the line" : regions.length ? "Change the area" : "Add a line";
  const csvTz = tz ? `tz=${encodeURIComponent(tz)}` : "";

  return (
    <div className="space-y-8">
      <div className="no-print flex flex-wrap items-center gap-2">
        <details className="relative">
          <summary className={buttonClass("secondary", "sm", "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
            Download CSV
            <Caret />
          </summary>
          <div className="absolute left-0 z-20 mt-1 w-56 rounded-md border border-gray-200 bg-white py-1 shadow-sm">
            <a className="block px-3 py-2 text-sm text-gray-800 hover:bg-gray-50" href={`/api/v1/counts/${count.id}/intervals.csv?${csvTz}${shareQuery}`}>
              Totals over time
            </a>
            <a className="block px-3 py-2 text-sm text-gray-800 hover:bg-gray-50" href={`/api/v1/counts/${count.id}/events.csv?${csvTz}${shareQuery}`}>
              Every count, one per row
            </a>
          </div>
        </details>
        {actions}
        {editable && !editing && (
          <button type="button" className={buttonClass("secondary", "sm")} onClick={startEditing}>
            {changeLabel}
          </button>
        )}
      </div>

      {betterLine && onlyLine && (
        <div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>
            {`Only ${lineCrossed} crossed the line, but ${betterLine.crossings} would cross with the line across their path. Moving it is free and doesn't process the video again.`}
          </p>
          <button
            type="button"
            className="mt-1 font-medium underline"
            onClick={() => {
              setRegions(regions.map((r) => (r.id === onlyLine.id ? { ...onlyLine, a: betterLine.a, b: betterLine.b } : r)));
              setSelectedId(onlyLine.id);
              setEditing(true);
            }}
          >
            Place the line for me
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-8">
        <section aria-label="Totals" className="lg:col-start-2 lg:row-start-1">
          <p className="tabular text-6xl font-semibold leading-none tracking-tight text-gray-900">{counted.toLocaleString("en-US")}</p>
          <p className="mt-2 text-base text-gray-700">{caption}</p>
          {onlyLine && (
            <p className="sr-only">
              {`${results.regions[0]?.kind === "line" ? results.regions[0].forward : 0} one way and ${results.regions[0]?.kind === "line" ? results.regions[0].backward : 0} the other way.`}
            </p>
          )}
          {parts.length > 1 && (
            <ul className="mt-5 space-y-2.5">
              {parts.map(([label, n]) => (
                <li key={label}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="text-gray-800">{capitalize(plural(label))}</span>
                    <span className="tabular font-semibold text-gray-900">{n.toLocaleString("en-US")}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                    <div className="h-full rounded-full bg-gray-700" style={{ width: `${Math.max(2, (n / Math.max(1, counted)) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {regions.length > 1 && (
            <ul className="mt-5 divide-y divide-gray-100 border-y border-gray-100 text-sm">
              {results.regions.map((r, i) => {
                const source = regions[i];
                const colors = lineColors(regions, i);
                return (
                  <li key={r.id} className="flex items-center gap-2 py-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: regionColor(i) }} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-gray-800">{r.name}</span>
                    {r.kind === "line" && source?.kind === "line" && (
                      <span className="tabular flex items-center gap-2 text-gray-600">
                        <span className="flex items-center gap-0.5">
                          <DirectionArrow angle={directionAngle(source, "forward", aspect)} color={colors.forward} size={13} />
                          {r.forward}
                        </span>
                        <span className="flex items-center gap-0.5">
                          <DirectionArrow angle={directionAngle(source, "backward", aspect)} color={colors.backward} size={13} />
                          {r.backward}
                        </span>
                      </span>
                    )}
                    <span className="tabular w-10 text-right font-semibold text-gray-900">{r.total}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {removed.length > 0 && (
            <p className="mt-4 text-sm text-gray-600">
              {countOf(removed.filter((k) => listEvents.some((e) => `${e.regionId ?? ""}:${e.trackId}:${e.kind}:${e.t.toFixed(2)}` === k)).length, "count")} removed by hand.
            </p>
          )}
          {counted === 0 && !betterLine && (
            <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Nothing was counted. {regions.length > 0 ? "Check that the line crosses the path objects take. " : ""}If the objects are small or far away, count again with Small or distant objects turned on.
            </p>
          )}
          {notes.length > 0 && (
            <ul className="mt-4 space-y-1.5 text-sm text-gray-700">
              {notes.map((n) => (
                <li key={n} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                  {n}
                </li>
              ))}
            </ul>
          )}
          <Link href="/accuracy" className="no-print mt-4 inline-block text-sm text-gray-600 underline decoration-gray-300 underline-offset-2 hover:text-gray-900">
            How accurate is Tallyframe?
          </Link>
        </section>

        <section aria-label="Video" ref={playerRef} className="min-w-0 scroll-mt-20 space-y-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <div className="overflow-hidden rounded-xl bg-gray-900">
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
                <>
                  <video
                    ref={videoRef}
                    src={count.previewUrl}
                    poster={count.posterUrl ?? undefined}
                    className="h-full w-full object-contain print:hidden"
                    playsInline
                    muted
                    preload="metadata"
                    onClick={togglePlay}
                  />
                  {count.posterUrl && <img src={count.posterUrl} alt="" className="hidden h-full w-full object-contain print:block" />}
                </>
              ) : count.posterUrl ? (
                <img src={count.posterUrl} alt="" className="h-full w-full object-contain" />
              ) : (
                <div className="h-full w-full bg-gray-800" />
              )}
            </RegionEditor>
          </div>

          {editing && (
            <div className="space-y-3 rounded-lg border border-gray-200 p-3">
              <p className="text-sm text-gray-700">Drag the line or its ends. The counts update as you go, with no new processing and no charge.</p>
              <RegionList regions={regions} selectedId={selectedId} onSelect={setSelectedId} onChange={setRegions} aspect={aspect} />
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

          <div>
            <div className="no-print flex items-center gap-3">
              {hasVideo && (
                <button
                  type="button"
                  onClick={togglePlay}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-900 text-white hover:bg-gray-700"
                  aria-label={playing ? "Pause" : "Play"}
                >
                  {playing ? (
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
                      <rect x="3" y="2" width="3.5" height="12" rx="1" fill="currentColor" />
                      <rect x="9.5" y="2" width="3.5" height="12" rx="1" fill="currentColor" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 16 16" className="ml-0.5 h-3.5 w-3.5" aria-hidden="true">
                      <path d="M4 2.5v11l9-5.5z" fill="currentColor" />
                    </svg>
                  )}
                </button>
              )}
              <span className="tabular text-sm text-gray-700">
                {videoTime(time)} <span className="text-gray-400">/ {videoTime(duration)}</span>
              </span>
              {hasVideo && (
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
              )}
            </div>
          </div>

          <div className="pt-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-base font-semibold text-gray-900">When</h2>
              {peak && peakWindow && (
                <p className="text-sm text-gray-700">
                  Busiest {peakWindow === 3600 ? "hour" : peakWindow === 900 ? "15 minutes" : "minute"}:{" "}
                  <span className="font-medium text-gray-900">
                    {when(peak.start)} to {when(peak.start + peakWindow)}
                  </span>
                  , {countOf(peak.count, unit)}
                </p>
              )}
            </div>
            <div className="mt-3">
              <Timeline times={keptTimes} duration={duration} time={time} onSeek={seek} unit={unit} format={start ? (t) => when(t) : undefined} />
            </div>
            <div className="no-print mt-2 text-sm text-gray-600">
              {settingStart ? (
                <form
                  className="flex flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveStart(startDraft || null);
                  }}
                >
                  <label className="text-gray-700" htmlFor="recording-start">
                    Recording started
                  </label>
                  <input
                    id="recording-start"
                    type="datetime-local"
                    className={`${inputClass} h-9 w-auto`}
                    value={startDraft}
                    onChange={(e) => setStartDraft(e.target.value)}
                  />
                  <button type="submit" className={buttonClass("primary", "sm")}>
                    Save
                  </button>
                  {count.recordedAt && (
                    <button type="button" className={buttonClass("ghost", "sm")} onClick={() => void saveStart(null)}>
                      Use video time
                    </button>
                  )}
                  <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setSettingStart(false)}>
                    Cancel
                  </button>
                </form>
              ) : start ? (
                <p>
                  Recording started{" "}
                  {start.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz })}.
                  {onSaveStart && (
                    <button
                      type="button"
                      className="ml-2 font-medium text-accent hover:underline"
                      onClick={() => {
                        setStartDraft(localInput(start, tz));
                        setSettingStart(true);
                      }}
                    >
                      Change
                    </button>
                  )}
                </p>
              ) : (
                onSaveStart && (
                  <button
                    type="button"
                    className="font-medium text-accent hover:underline"
                    onClick={() => {
                      setStartDraft("");
                      setSettingStart(true);
                    }}
                  >
                    Set when the recording started to see real times
                  </button>
                )
              )}
            </div>
          </div>

          {table && tableBin && (
            <div className="pt-2">
              <button type="button" className="no-print text-sm font-medium text-accent hover:underline" onClick={() => setShowTable((s) => !s)}>
                {showTable ? "Hide" : "Show"} the {tableBin === 900 ? "15-minute" : "5-minute"} table
              </button>
              <div className={`${showTable ? "" : "hidden print:block"} mt-3 overflow-x-auto rounded-lg border border-gray-200`}>
                <table className="tabular w-full text-sm">
                  <thead className="bg-gray-50 text-gray-600">
                    <tr>
                      <th scope="col" className="whitespace-nowrap px-3 py-2 text-left font-medium">
                        {start ? "Time" : "Video time"}
                      </th>
                      {table.columns.map((c) => {
                        const i = regions.findIndex((r) => r.id === c.regionId);
                        const r = regions[i];
                        const kind = c.kind === "forward" || c.kind === "backward" ? c.kind : null;
                        return (
                          <th key={c.key} scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">
                            {r?.kind === "line" && kind ? (
                              <span className="inline-flex items-center gap-1">
                                {regions.length > 1 && <span className="text-gray-500">{r.name}</span>}
                                <DirectionArrow
                                  angle={directionAngle(r, kind, aspect)}
                                  color={kind === "forward" ? lineColors(regions, i).forward : lineColors(regions, i).backward}
                                  size={15}
                                  label={(kind === "forward" ? r.forwardName : r.backwardName)?.trim() || "This direction"}
                                />
                              </span>
                            ) : (
                              c.name
                            )}
                          </th>
                        );
                      })}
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
                          {when(row.start)} to {when(row.end)}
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
                </table>
              </div>
            </div>
          )}
        </section>

        <section aria-label="Every count" className="no-print min-w-0 lg:col-start-2 lg:row-start-2">
          <CrossingList
            events={listEvents}
            regions={regions}
            tracks={tracks}
            aspect={aspect}
            time={time}
            removed={removedSet}
            videoUrl={count.previewUrl}
            onPlay={playFrom}
            onToggle={editable && regions.length > 0 && !editing ? toggleRemoved : undefined}
          />
          {saveError && <p className="mt-2 text-sm text-red-700">{saveError}</p>}
        </section>
      </div>
    </div>
  );
};

const Caret = () => (
  <svg viewBox="0 0 12 12" className="h-3 w-3 text-gray-500" aria-hidden="true">
    <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
