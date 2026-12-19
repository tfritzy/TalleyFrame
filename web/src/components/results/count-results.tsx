"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  busiestWindow,
  clockTime,
  computeCounts,
  travelAngle,
  intervalTable,
  suggestLine,
  videoTime,
  type LineRegion,
  type Region,
  type Tracks,
} from "@/lib/core/counting";
import { capitalize, countOf, plural } from "@/lib/core/text";
import { reportedLabel } from "@/lib/core/targets";
import type { CountInfo } from "@/lib/client/types";
import { boxesAt, indexTracks } from "@/lib/client/tracks";
import { DirectionArrow, directionWords } from "../direction-arrow";
import { IntervalChart, type ChartBin } from "../interval-chart";
import { Menu } from "../menu";
import { RegionEditor } from "../region-editor";
import { RegionList } from "../region-list";
import { lineColors, regionColor } from "../region-colors";
import { buttonClass, cardClass, inputClass } from "../ui";
import { CrossingList } from "./crossing-list";
import { DirectionRows, LineFrame } from "./direction-summary";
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

const VEHICLES = new Set(["vehicle", "car", "truck", "bus", "motorcycle"]);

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
  const [frameReady, setFrameReady] = useState(false);
  const [buffering, setBuffering] = useState(false);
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
  const short = duration < 10 * 60;
  const when = (t: number, seconds = short) => clockTime(t, clock, seconds) ?? videoTime(t);

  const removedSet = useMemo(() => new Set(removed), [removed]);
  const results = useMemo(() => computeCounts(tracks, regions, removed), [tracks, regions, removed]);
  const travel = (line: LineRegion, kind: "forward" | "backward"): number => {
    const r = results.regions.find((x) => x.id === line.id);
    return travelAngle(line, kind, aspect, r?.kind === "line" ? r : null);
  };
  const headings = useMemo(
    () => Object.fromEntries(results.regions.flatMap((r) => (r.kind === "line" ? [[r.id, r.heading] as const] : []))),
    [results],
  );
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
  const asked = count.classes.length <= 6 ? [...new Set(count.classes.map(reportedLabel))] : [];
  const rows: [string, number][] = [...parts, ...asked.filter((c) => !parts.some(([l]) => l === c)).map((c): [string, number] => [c, 0])];
  const single = parts.length === 1 ? parts[0][0] : null;
  const group = single ?? (parts.length > 0 && parts.every(([l]) => VEHICLES.has(l)) ? "vehicle" : null);
  const caption = (() => {
    const what = group ? (counted === 1 ? group : plural(group)) : counted === 1 ? "object" : "objects";
    if (regions.length === 0) return `${capitalize(what)} seen in the video`;
    if (onlyLine) return `${capitalize(what)} crossed the line`;
    if (regions.length === 1) return `${capitalize(what)} went into the area`;
    return `${capitalize(what)} counted across ${regions.length} lines and areas`;
  })();
  const unit = group ?? "object";

  const listEvents = everything.events.filter((e) => (regions.length > 0 ? e.kind !== "seen" : true));
  const keptTimes = results.events.filter((e) => (regions.length > 0 ? e.kind !== "seen" : true)).map((e) => e.t);
  const peakWindow = duration >= 3 * 3600 ? 3600 : duration >= 45 * 60 ? 900 : duration >= 10 * 60 ? 300 : duration >= 3 * 60 ? 60 : null;
  const peak = peakWindow ? busiestWindow(results, regions, duration, peakWindow) : null;
  const tableBin = duration >= 300 ? ([60, 300, 900, 3600].find((b) => duration / b <= 48) ?? 3600) : null;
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
    const onSeek = () => {
      setTime(v.currentTime);
      if (v.readyState >= 2) {
        setFrameReady(true);
        setBuffering(false);
      }
    };
    const onWaiting = () => setBuffering(true);
    const onSeeking = () => {
      if (v.readyState < 3) setBuffering(true);
    };
    const onLoaded = () => setBuffering(false);
    const onReady = () => setBuffering(false);
    const onPlaying = () => {
      setFrameReady(true);
      setBuffering(false);
    };
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("seeked", onSeek);
    v.addEventListener("seeking", onSeeking);
    v.addEventListener("waiting", onWaiting);
    v.addEventListener("loadeddata", onLoaded);
    v.addEventListener("playing", onPlaying);
    v.addEventListener("canplay", onReady);
    return () => {
      cancelAnimationFrame(frame);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("seeked", onSeek);
      v.removeEventListener("seeking", onSeeking);
      v.removeEventListener("waiting", onWaiting);
      v.removeEventListener("loadeddata", onLoaded);
      v.removeEventListener("playing", onPlaying);
      v.removeEventListener("canplay", onReady);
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
    if (v.readyState < 3) setBuffering(true);
    v.play().catch(() => setBuffering(false));
    const rect = playerRef.current?.getBoundingClientRect();
    if (rect && (rect.bottom < 80 || rect.top > window.innerHeight - 80)) playerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (v.readyState < 3) setBuffering(true);
      v.play().catch(() => setBuffering(false));
    } else v.pause();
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
  const onlyResult = onlyLine && results.regions[0]?.kind === "line" ? results.regions[0] : null;
  const perHour = duration >= 600 ? (counted / duration) * 3600 : null;
  const windowName = peakWindow === 3600 ? "hour" : peakWindow === 900 ? "15 minutes" : peakWindow === 300 ? "5 minutes" : "minute";
  const span = (from: number, to: number) => (start ? `${when(from)} to ${when(to)}` : `${videoTime(from)} to ${videoTime(to)} into the video`);
  const columnName = (key: string): { name: string; color?: string } => {
    const c = table?.columns.find((x) => x.key === key);
    if (!c) return { name: key };
    const i = regions.findIndex((r) => r.id === c.regionId);
    const r = regions[i];
    const kind = c.kind === "forward" || c.kind === "backward" ? c.kind : null;
    if (r?.kind === "line" && kind) {
      const custom = (kind === "forward" ? r.forwardName : r.backwardName)?.trim();
      const words = custom || directionWords(travel(r, kind));
      const colors = lineColors(regions, i);
      if (regions.length > 1) return { name: `${r.name}: ${words.toLowerCase()}`, color: kind === "forward" ? colors.forward : `${colors.backward}99` };
      return { name: words, color: kind === "forward" ? colors.forward : colors.backward };
    }
    return { name: c.name, color: i >= 0 ? regionColor(i) : undefined };
  };
  const bins: ChartBin[] = table
    ? table.rows.map((row) => ({
        label: when(row.start),
        total: row.total,
        parts: table.columns.map((c) => ({ ...columnName(c.key), value: row.values[c.key] ?? 0 })),
      }))
    : [];

  const whenCard = (
    <>
          <h2 className="text-sm font-medium text-gray-600">When</h2>
          <dl className="mt-3 space-y-4">
            {peak && peakWindow ? (
              <div>
                <dt className="text-sm text-gray-600">Busiest {windowName}</dt>
                <dd className="mt-0.5 text-gray-900">
                  <span className="font-semibold">{span(peak.start, peak.start + peakWindow)}</span>
                  <span className="text-gray-600">, {countOf(peak.count, unit)}</span>
                </dd>
              </div>
            ) : null}
            {perHour !== null && counted > 0 && (
              <div>
                <dt className="text-sm text-gray-600">Average</dt>
                <dd className="mt-0.5 text-gray-900">
                  <span className="tabular font-semibold">{perHour >= 10 ? Math.round(perHour).toLocaleString("en-US") : perHour.toFixed(1)}</span> {plural(unit)} an hour
                </dd>
              </div>
            )}
            <div>
              <dt className="text-sm text-gray-600">Video</dt>
              <dd className="mt-0.5 text-gray-900">
                {start
                  ? `${start.toLocaleString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      year: start.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                      second: short ? "2-digit" : undefined,
                      timeZone: tz,
                    })} to ${when(duration)}`
                  : `${videoTime(duration)} long`}
              </dd>
            </div>
          </dl>
          <div className="no-print mt-4 border-t border-gray-100 pt-3 text-sm text-gray-600">
            {settingStart ? (
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveStart(startDraft || null);
                }}
              >
                <label className="w-full text-gray-700" htmlFor="recording-start">
                  When did the recording start?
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
            ) : onSaveStart ? (
              <button
                type="button"
                className="link font-medium text-gray-900"
                onClick={() => {
                  setStartDraft(start ? localInput(start, tz) : "");
                  setSettingStart(true);
                }}
              >
                {start ? "Change the start time" : "Set the start time to see clock times"}
              </button>
            ) : (
              <p>{start ? "Times are from the camera's clock." : "Times are minutes into the video."}</p>
            )}
          </div>
    </>
  );

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Menu
          width="w-60"
          label={
            <>
              Download
              <Caret />
            </>
          }
        >
          <a className="block px-3 py-2 text-sm text-gray-800 hover:bg-gray-50" href={`/api/v1/counts/${count.id}/intervals.csv?${csvTz}${shareQuery}`}>
              Totals over time (CSV)
            </a>
            <a className="block px-3 py-2 text-sm text-gray-800 hover:bg-gray-50" href={`/api/v1/counts/${count.id}/events.csv?${csvTz}${shareQuery}`}>
              Every count, one per row (CSV)
            </a>
            <button
              type="button"
              className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-50"
              onClick={() => window.print()}
            >
              Print or save as PDF
            </button>
        </Menu>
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

      <section aria-label="Summary" className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className={`${cardClass} p-5`}>
          <h2 className="text-sm font-medium text-gray-600">Total</h2>
          <p className="tabular mt-2 text-5xl font-semibold leading-none tracking-tight text-gray-900 sm:text-6xl">{counted.toLocaleString("en-US")}</p>
          <p className="mt-2 text-gray-700">{caption}</p>
          {rows.length > 1 && (
            <ul className="mt-5 space-y-2.5 border-t border-gray-100 pt-4">
              {rows.map(([label, n]) => (
                <li key={label}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="text-gray-700">{capitalize(plural(label))}</span>
                    <span className="tabular font-semibold text-gray-900">{n.toLocaleString("en-US")}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                    <div className="h-full rounded-full bg-gray-800" style={{ width: `${n === 0 ? 0 : Math.max(2, (n / Math.max(1, counted)) * 100)}%` }} />
                  </div>
                </li>
              ))}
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
        </div>

        {onlyLine && onlyResult ? (
          <div className={`${cardClass} p-5`}>
            <h2 className="text-sm font-medium text-gray-600">By direction</h2>
            <div className="mt-3">
              <LineFrame image={count.posterUrl} aspect={aspect} line={onlyLine} forward={onlyResult.forward} backward={onlyResult.backward} heading={onlyResult.heading} />
            </div>
            <div className="mt-4">
              <DirectionRows aspect={aspect} line={onlyLine} forward={onlyResult.forward} backward={onlyResult.backward} heading={onlyResult.heading} />
            </div>
          </div>
        ) : regions.length > 1 ? (
          <div className={`${cardClass} p-5`}>
            <h2 className="text-sm font-medium text-gray-600">By line and area</h2>
            <ul className="mt-3 divide-y divide-gray-100 text-sm">
              {results.regions.map((r, i) => {
                const source = regions[i];
                const colors = lineColors(regions, i);
                return (
                  <li key={r.id} className="flex items-center gap-2 py-2.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: regionColor(i) }} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-gray-800">{r.name}</span>
                    {r.kind === "line" && source?.kind === "line" && (
                      <span className="tabular flex items-center gap-2 text-gray-600">
                        <span className="flex items-center gap-0.5">
                          <DirectionArrow angle={travel(source, "forward")} color={colors.forward} size={13} />
                          {r.forward}
                        </span>
                        <span className="flex items-center gap-0.5">
                          <DirectionArrow angle={travel(source, "backward")} color={colors.backward} size={13} />
                          {r.backward}
                        </span>
                      </span>
                    )}
                    <span className="tabular w-10 text-right font-semibold text-gray-900">{r.total}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className={`${cardClass} hidden p-5 md:col-span-2 md:block lg:col-span-1`}>{whenCard}</div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <section aria-label="Video" ref={playerRef} className="min-w-0 scroll-mt-20 space-y-3">
          <div className="overflow-hidden rounded-xl bg-gray-900">
            <RegionEditor
              aspect={aspect}
              regions={regions}
              onChange={editing ? (next) => setRegions(next) : undefined}
              selectedId={editing ? selectedId : null}
              onSelect={editing ? setSelectedId : undefined}
              boxes={hasVideo && frameReady && !buffering ? boxes : []}
              counts={regionCounts}
              headings={editing ? undefined : headings}
              overlay={
                buffering && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 print:hidden" role="status">
                    <span className="flex items-center gap-2 rounded-full bg-gray-900/85 px-3 py-1.5 text-sm text-white">
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                      Loading video
                    </span>
                  </div>
                )
              }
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
              {start ? when(time, true) : videoTime(time)} <span className="text-gray-400">/ {start ? when(duration) : videoTime(duration)}</span>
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
          <Timeline times={keptTimes} duration={duration} time={time} onSeek={seek} unit={unit} format={start ? (t) => when(t) : undefined} />
        </section>

        <section aria-label="Every count" className="no-print min-w-0">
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

      <div className={`${cardClass} p-5 md:hidden`}>{whenCard}</div>

      {table && tableBin && (
        <section aria-labelledby="over-time" className={`${cardClass} p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="over-time" className="text-base font-semibold text-gray-900">
                Over time
              </h2>
              <p className="text-sm text-gray-600">
                {plural(capitalize(unit))} every {binName(tableBin)}
                {start ? "" : ", by time into the video"}
              </p>
            </div>
            <div className="no-print inline-flex rounded-md border border-gray-300 p-0.5 text-sm" role="group" aria-label="Show as">
              {(["Chart", "Table"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={showTable === (v === "Table")}
                  onClick={() => setShowTable(v === "Table")}
                  className={`h-7 rounded px-3 ${showTable === (v === "Table") ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          {bins.some((b) => b.parts.filter((p) => p.value > 0).length > 0 && b.parts.length > 1) && !showTable && (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-700">
              {table.columns.map((c) => {
                const info = columnName(c.key);
                return (
                  <li key={c.key} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: info.color ?? "#16181d" }} aria-hidden="true" />
                    {info.name}
                  </li>
                );
              })}
            </ul>
          )}
          <div className={`${showTable ? "hidden print:block" : ""} mt-4`}>
            <IntervalChart bins={bins} unit={plural(unit)} title={`Chart of ${plural(unit)} counted every ${binName(tableBin)}`} />
          </div>
          <div className={`${showTable ? "" : "hidden print:block"} mt-4 max-h-[28rem] overflow-auto rounded-lg border border-gray-200`}>
            <table className="tabular w-full text-sm">
              <thead className="sticky top-0 bg-gray-50 text-gray-600">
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
                              angle={travel(r, kind)}
                              color={kind === "forward" ? lineColors(regions, i).forward : lineColors(regions, i).backward}
                              size={15}
                              label={columnName(c.key).name}
                            />
                            {(kind === "forward" ? r.forwardName : r.backwardName)?.trim()}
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
        </section>
      )}

      <div className="space-y-2 text-sm text-gray-600">
        {notes.length > 0 && (
          <ul className="space-y-1.5 text-gray-700">
            {notes.map((n) => (
              <li key={n} className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                {n}
              </li>
            ))}
          </ul>
        )}
        <p className="no-print">
          Every number here comes from the boxes in the video, so you can check any count by playing it.{" "}
          <Link href="/benchmark" className="link text-gray-900">
            How accurate is Tallyframe?
          </Link>
        </p>
      </div>
    </div>
  );
};

const binName = (seconds: number): string =>
  seconds === 3600 ? "hour" : seconds === 60 ? "minute" : `${Math.round(seconds / 60)} minutes`;

const Caret = () => (
  <svg viewBox="0 0 12 12" className="h-3 w-3 text-gray-500" aria-hidden="true">
    <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
