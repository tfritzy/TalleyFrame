import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Job, Point, Region, TrackData } from "../api/types";
import { totalsAt, sortedCounts, type CountEvent } from "../lib/counting";
import { regionColor } from "../lib/draw";
import { capitalize, formatTime, plural } from "../lib/format";
import { describeEvent } from "../lib/report";
import { labelColor, type TrackIndex } from "../lib/tracks";
import { LineIcon, PauseIcon, PlayIcon, StepBackIcon, StepForwardIcon, SwapIcon, TrashIcon, ZoneIcon } from "./icons";
import { Player, type Draft } from "./Player";

export type SaveState = "idle" | "saving" | "saved" | "error";

interface ResultsProps {
  job: Job;
  data: TrackData;
  index: TrackIndex;
  regions: Region[];
  events: CountEvent[];
  editable: boolean;
  saveState: SaveState;
  onRegionsChange: (next: Region[], commit: boolean) => void;
}

const newId = () => `r${Math.random().toString(36).slice(2, 10)}`;

const nextName = (regions: Region[], kind: "line" | "zone") => {
  const base = kind === "line" ? "Line" : "Zone";
  let n = regions.filter((r) => r.kind === kind).length + 1;
  while (regions.some((r) => r.name === `${base} ${n}`)) n += 1;
  return `${base} ${n}`;
};

const SPEEDS = [0.25, 0.5, 1, 2, 4];

export const Results = ({ job, data, index, regions, events, editable, saveState, onRegionsChange }: ResultsProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [showBoxes, setShowBoxes] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [selectedTrack, setSelectedTrack] = useState<number | null>(null);
  const [activeRegionId, setActiveRegionId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const duration = data.duration || job.duration_seconds || 0;
  const fps = data.fps || 30;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let raf = 0;
    let last = -1;
    const tick = () => {
      const now = video.currentTime;
      if (Math.abs(now - last) >= 0.08) {
        last = now;
        setTime(now);
      }
      if (!video.paused) raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      raf = requestAnimationFrame(tick);
    };
    const onPause = () => {
      setPlaying(false);
      cancelAnimationFrame(raf);
      setTime(video.currentTime);
    };
    const onSeek = () => setTime(video.currentTime);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onPause);
    video.addEventListener("seeked", onSeek);
    video.addEventListener("timeupdate", onSeek);
    return () => {
      cancelAnimationFrame(raf);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onPause);
      video.removeEventListener("seeked", onSeek);
      video.removeEventListener("timeupdate", onSeek);
    };
  }, []);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  const seek = useCallback(
    (t: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = Math.max(0, Math.min(duration, t));
      setTime(video.currentTime);
    },
    [duration],
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (video.ended || video.currentTime >= duration - 0.05) video.currentTime = 0;
      void video.play().catch(() => undefined);
    } else video.pause();
  }, [duration]);

  const step = useCallback(
    (frames: number) => {
      videoRef.current?.pause();
      seek((videoRef.current?.currentTime ?? 0) + frames / fps);
    },
    [fps, seek],
  );

  const onKeyDown = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest("input, select, textarea, button")) return;
    if (event.key === " " || event.key === "k") {
      event.preventDefault();
      togglePlay();
    } else if (event.key === "ArrowLeft" || event.key === ",") {
      event.preventDefault();
      step(event.shiftKey ? -fps : -1);
    } else if (event.key === "ArrowRight" || event.key === ".") {
      event.preventDefault();
      step(event.shiftKey ? fps : 1);
    } else if (event.key === "Escape") {
      setDraft(null);
      setActiveRegionId(null);
      setSelectedTrack(null);
    }
  };

  const startDraft = (kind: "line" | "zone") => {
    videoRef.current?.pause();
    setActiveRegionId(null);
    setSelectedTrack(null);
    setDraft({ kind, points: [] });
  };

  const finishZone = (points: Point[]) => {
    if (points.length < 3) return;
    const region: Region = { id: newId(), kind: "zone", name: nextName(regions, "zone"), points };
    onRegionsChange([...regions, region], true);
    setDraft(null);
    setActiveRegionId(region.id);
  };

  const onDraftPoint = (p: Point) => {
    if (!draft) return;
    if (draft.kind === "line") {
      if (draft.points.length === 0) {
        setDraft({ ...draft, points: [p] });
        return;
      }
      const first = draft.points[0]!;
      if (Math.hypot(first[0] - p[0], first[1] - p[1]) < 0.01) return;
      const region: Region = { id: newId(), kind: "line", name: nextName(regions, "line"), points: [first, p] };
      onRegionsChange([...regions, region], true);
      setDraft(null);
      setActiveRegionId(region.id);
      return;
    }
    const first = draft.points[0];
    if (first && draft.points.length >= 3) {
      const video = videoRef.current;
      const w = video?.clientWidth ?? 640;
      const h = video?.clientHeight ?? 360;
      if (Math.hypot((first[0] - p[0]) * w, (first[1] - p[1]) * h) < 18) {
        finishZone(draft.points);
        return;
      }
    }
    const points = [...draft.points, p];
    if (points.length >= 32) {
      finishZone(points);
      return;
    }
    setDraft({ ...draft, points });
  };

  const moveVertex = (regionId: string, vertex: number, point: Point) => {
    onRegionsChange(
      regions.map((r) => (r.id === regionId ? { ...r, points: r.points.map((p, i) => (i === vertex ? point : p)) } : r)),
      false,
    );
  };

  return (
    <div className="results" onKeyDown={onKeyDown}>
      <div className="results-main">
        <div className="player" tabIndex={-1}>
          <Player
            videoRef={videoRef}
            videoUrl={job.urls.video ?? ""}
            posterUrl={job.urls.poster}
            width={data.width || job.width || 16}
            height={data.height || job.height || 9}
            index={index}
            regions={regions}
            activeRegionId={activeRegionId}
            selectedTrack={selectedTrack}
            showBoxes={showBoxes}
            showLabels={showLabels}
            draft={editable ? draft : null}
            onDraftPoint={onDraftPoint}
            onSelectTrack={setSelectedTrack}
            onSelectRegion={(id) => setActiveRegionId(editable ? id : null)}
            onMoveVertex={moveVertex}
            onMoveEnd={() => onRegionsChange(regions, true)}
            onTogglePlay={togglePlay}
          />
          <div className="player-controls">
            <button type="button" className="icon-btn" onClick={togglePlay} aria-label={playing ? "Pause" : "Play"}>
              {playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <button type="button" className="icon-btn hide-xs" onClick={() => step(-1)} aria-label="Previous frame">
              <StepBackIcon />
            </button>
            <button type="button" className="icon-btn hide-xs" onClick={() => step(1)} aria-label="Next frame">
              <StepForwardIcon />
            </button>
            <span className="player-time num">
              {formatTime(time, true)} <span className="subtle">/ {formatTime(duration)}</span>
            </span>
            <div className="spacer" />
            <label className="toggle">
              <input type="checkbox" checked={showBoxes} onChange={(e) => setShowBoxes(e.target.checked)} />
              <span>Boxes</span>
            </label>
            <label className="toggle hide-xs">
              <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} />
              <span>Labels</span>
            </label>
            <label className="visually-hidden" htmlFor="speed">
              Playback speed
            </label>
            <select id="speed" className="select select-sm" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
          </div>
          <Timeline duration={duration} time={time} events={events} regions={regions} index={index} onSeek={seek} />
        </div>
        {editable && (
          <RegionsPanel
            regions={regions}
            activeRegionId={activeRegionId}
            draft={draft}
            saveState={saveState}
            onSelect={setActiveRegionId}
            onStart={startDraft}
            onCancelDraft={() => setDraft(null)}
            onFinishZone={() => draft && finishZone(draft.points)}
            onChange={onRegionsChange}
          />
        )}
      </div>
      <div className="results-side">
        <CountsPanel time={time} events={events} regions={regions} />
        <EventList
          events={events}
          regions={regions}
          labels={data.labels}
          time={time}
          selectedTrack={selectedTrack}
          onPick={(event) => {
            videoRef.current?.pause();
            seek(event.time);
            setSelectedTrack(event.trackId);
          }}
        />
      </div>
    </div>
  );
};

const Timeline = ({
  duration,
  time,
  events,
  regions,
  index,
  onSeek,
}: {
  duration: number;
  time: number;
  events: CountEvent[];
  regions: Region[];
  index: TrackIndex;
  onSeek: (t: number) => void;
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const markers = useMemo(
    () => (regions.length ? events.filter((e) => e.kind !== "appear") : events.filter((e) => e.kind === "appear")),
    [events, regions.length],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!duration) return;
      const labelIndex = new Map(index.data.labels.map((l, i) => [l, i]));
      for (const e of markers) {
        const x = Math.round((e.time / duration) * (canvas.width - 2 * dpr)) + dpr;
        ctx.fillStyle = e.regionId ? regionColor(regions, e.regionId) : labelColor(labelIndex.get(e.label) ?? 0);
        ctx.fillRect(x - dpr, 0, 2 * dpr, canvas.height);
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [markers, duration, regions, index]);

  const rangeStyle: React.CSSProperties & Record<"--pos", string> = { "--pos": `${duration ? (time / duration) * 100 : 0}%` };

  return (
    <div className="timeline">
      <canvas ref={canvasRef} className="timeline-markers" aria-hidden="true" />
      <input
        className="timeline-range"
        type="range"
        min={0}
        max={duration || 0}
        step={0.01}
        value={Math.min(time, duration)}
        onChange={(e) => onSeek(Number(e.target.value))}
        aria-label="Seek"
        aria-valuetext={formatTime(time)}
        style={rangeStyle}
      />
      <p className="timeline-caption small subtle">
        {markers.length === 0
          ? "No events yet."
          : regions.length
            ? `${plural(markers.length, "crossing or zone visit", "crossings and zone visits")} marked`
            : `${plural(markers.length, "object")} marked where first seen`}
      </p>
    </div>
  );
};

const CountsPanel = ({ time, events, regions }: { time: number; events: CountEvent[]; regions: Region[] }) => {
  const now = useMemo(() => totalsAt(events, regions, time), [events, regions, time]);
  const final = useMemo(() => totalsAt(events, regions), [events, regions]);
  const objects = sortedCounts(final.objects);

  return (
    <section className="card counts-panel" aria-labelledby="counts-title">
      <div className="card-header">
        <h2 id="counts-title" className="card-title">
          Counts at <span className="num">{formatTime(time)}</span>
        </h2>
        <span className="small subtle">so far / total</span>
      </div>
      <div className="counts-body">
        {regions.map((r) => {
          const a = now.regions.get(r.id);
          const b = final.regions.get(r.id);
          const inWord = r.kind === "line" ? "In" : "Entered";
          const outWord = r.kind === "line" ? "Out" : "Left";
          return (
            <div key={r.id} className="count-group">
              <p className="count-group-title">
                <span className="dot" style={{ background: regionColor(regions, r.id) }} />
                {r.name}
              </p>
              <div className="count-table" role="table" aria-label={`${r.name} counts`}>
                <div className="count-row count-head" role="row">
                  <span role="columnheader">
                    <span className="visually-hidden">Type</span>
                  </span>
                  <span role="columnheader">{inWord}</span>
                  <span role="columnheader">{outWord}</span>
                </div>
                <div className="count-row count-total" role="row">
                  <span role="rowheader">All</span>
                  <span role="cell" className="num">
                    {a?.in ?? 0}
                    <span className="subtle"> / {b?.in ?? 0}</span>
                  </span>
                  <span role="cell" className="num">
                    {a?.out ?? 0}
                    <span className="subtle"> / {b?.out ?? 0}</span>
                  </span>
                </div>
                {b &&
                  [...b.byLabel.entries()]
                    .sort((x, y) => y[1].in + y[1].out - (x[1].in + x[1].out))
                    .slice(0, 6)
                    .map(([label, total]) => {
                      const cur = a?.byLabel.get(label) ?? { in: 0, out: 0 };
                      return (
                        <div key={label} className="count-row" role="row">
                          <span role="rowheader">{capitalize(label)}</span>
                          <span role="cell" className="num">
                            {cur.in}
                            <span className="subtle"> / {total.in}</span>
                          </span>
                          <span role="cell" className="num">
                            {cur.out}
                            <span className="subtle"> / {total.out}</span>
                          </span>
                        </div>
                      );
                    })}
              </div>
            </div>
          );
        })}
        <div className="count-group">
          <p className="count-group-title">Objects seen</p>
          {objects.length === 0 ? (
            <p className="small subtle">Nothing was detected in this video.</p>
          ) : (
            <ul className="count-list">
              {objects.map(([label, total]) => (
                <li key={label}>
                  <span>{capitalize(label)}</span>
                  <span className="num">
                    {now.objects.get(label) ?? 0}
                    <span className="subtle"> / {total}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
};

interface RegionsPanelProps {
  regions: Region[];
  activeRegionId: string | null;
  draft: Draft | null;
  saveState: SaveState;
  onSelect: (id: string | null) => void;
  onStart: (kind: "line" | "zone") => void;
  onCancelDraft: () => void;
  onFinishZone: () => void;
  onChange: (next: Region[], commit: boolean) => void;
}

const SAVE_TEXT: Record<SaveState, string> = {
  idle: "",
  saving: "Saving…",
  saved: "Saved",
  error: "Couldn't save. Retrying when you make the next change.",
};

const RegionsPanel = ({ regions, activeRegionId, draft, saveState, onSelect, onStart, onCancelDraft, onFinishZone, onChange }: RegionsPanelProps) => {
  const full = regions.length >= 20;
  return (
    <section className="card regions-panel" aria-labelledby="regions-title">
      <div className="card-header">
        <h2 id="regions-title" className="card-title">
          Lines and zones
        </h2>
        <span className={`small ${saveState === "error" ? "text-danger" : "subtle"}`} role="status">
          {SAVE_TEXT[saveState]}
        </span>
      </div>
      <div className="card-body stack">
        {draft ? (
          <div className="draft-bar">
            <p className="small">
              {draft.kind === "line"
                ? draft.points.length === 0
                  ? "Tap the video where the line starts."
                  : "Now tap where the line ends."
                : draft.points.length < 3
                  ? `Tap the video to place the zone's corners (${draft.points.length} placed).`
                  : "Keep adding corners, or tap the first corner to finish."}
            </p>
            <div className="row">
              {draft.kind === "zone" && (
                <button type="button" className="btn btn-primary btn-sm" disabled={draft.points.length < 3} onClick={onFinishZone}>
                  Finish zone
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={onCancelDraft}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="row">
            <button type="button" className="btn btn-sm" onClick={() => onStart("line")} disabled={full}>
              <LineIcon width={16} height={16} /> Add line
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onStart("zone")} disabled={full}>
              <ZoneIcon width={16} height={16} /> Add zone
            </button>
          </div>
        )}
        {regions.length === 0 && !draft && (
          <p className="small muted">
            Draw a line to count objects crossing it in each direction, or a zone to count objects entering and leaving an area.
            Counts update instantly.
          </p>
        )}
        {regions.length > 0 && (
          <ul className="region-list">
            {regions.map((r) => (
              <li key={r.id} className={r.id === activeRegionId ? "is-active" : undefined}>
                <button
                  type="button"
                  className="region-select"
                  aria-label={`Select ${r.name}`}
                  aria-pressed={r.id === activeRegionId}
                  onClick={() => onSelect(r.id === activeRegionId ? null : r.id)}
                >
                  <span className="dot" style={{ background: regionColor(regions, r.id) }} />
                  {r.kind === "line" ? <LineIcon width={16} height={16} /> : <ZoneIcon width={16} height={16} />}
                </button>
                <label className="visually-hidden" htmlFor={`region-name-${r.id}`}>
                  Name
                </label>
                <input
                  id={`region-name-${r.id}`}
                  className="input input-sm"
                  value={r.name}
                  maxLength={40}
                  onFocus={() => onSelect(r.id)}
                  onChange={(e) => onChange(regions.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)), false)}
                  onBlur={() => onChange(regions.map((x) => (x.id === r.id ? { ...x, name: x.name.trim() || (x.kind === "line" ? "Line" : "Zone") } : x)), true)}
                />
                {r.kind === "line" && (
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label={`Reverse direction of ${r.name}`}
                    title="Reverse direction"
                    onClick={() => onChange(regions.map((x) => (x.id === r.id ? { ...x, points: [...x.points].reverse() } : x)), true)}
                  >
                    <SwapIcon />
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  aria-label={`Delete ${r.name}`}
                  title="Delete"
                  onClick={() => {
                    if (r.id === activeRegionId) onSelect(null);
                    onChange(
                      regions.filter((x) => x.id !== r.id),
                      true,
                    );
                  }}
                >
                  <TrashIcon />
                </button>
              </li>
            ))}
          </ul>
        )}
        {activeRegionId && !draft && <p className="small subtle">Drag the white handles on the video to adjust the selected shape.</p>}
      </div>
    </section>
  );
};

const ROW_HEIGHT = 44;
const LIST_HEIGHT = 440;

const EventList = ({
  events,
  regions,
  labels,
  time,
  selectedTrack,
  onPick,
}: {
  events: CountEvent[];
  regions: Region[];
  labels: string[];
  time: number;
  selectedTrack: number | null;
  onPick: (event: CountEvent) => void;
}) => {
  const [typeFilter, setTypeFilter] = useState("");
  const [regionFilter, setRegionFilter] = useState<string>(regions.length ? "regions" : "objects");
  const [scrollTop, setScrollTop] = useState(0);
  const [follow, setFollow] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const labelIndex = useMemo(() => new Map(labels.map((l, i) => [l, i])), [labels]);

  const hadRegions = useRef(regions.length > 0);
  useEffect(() => {
    if (!hadRegions.current && regions.length > 0) setRegionFilter("regions");
    if (regions.length === 0) setRegionFilter("objects");
    hadRegions.current = regions.length > 0;
    if (regionFilter.startsWith("region:") && !regions.some((r) => `region:${r.id}` === regionFilter)) setRegionFilter("regions");
  }, [regions, regionFilter]);

  const filtered = useMemo(
    () =>
      events.filter((e) => {
        if (typeFilter && e.label !== typeFilter) return false;
        if (regionFilter === "objects") return e.kind === "appear";
        if (regionFilter === "regions") return e.kind !== "appear";
        if (regionFilter.startsWith("region:")) return e.regionId === regionFilter.slice(7);
        return true;
      }),
    [events, typeFilter, regionFilter],
  );

  const types = useMemo(() => [...new Set(events.map((e) => e.label))].sort(), [events]);

  const currentIndex = useMemo(() => {
    let lo = 0;
    let hi = filtered.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (filtered[mid]!.time <= time + 1e-3) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found;
  }, [filtered, time]);

  useEffect(() => {
    if (!follow || currentIndex < 0) return;
    const el = scrollRef.current;
    if (!el) return;
    const top = currentIndex * ROW_HEIGHT;
    if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - ROW_HEIGHT) el.scrollTop = Math.max(0, top - el.clientHeight / 2);
  }, [currentIndex, follow]);

  const viewport = Math.min(LIST_HEIGHT, filtered.length * ROW_HEIGHT);
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 8);
  const end = Math.min(filtered.length, Math.ceil((scrollTop + viewport) / ROW_HEIGHT) + 8);

  return (
    <section className="card events-panel" aria-labelledby="events-title">
      <div className="card-header">
        <h2 id="events-title" className="card-title">
          {plural(filtered.length, "event")}
        </h2>
        <label className="toggle small">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
          <span>Follow video</span>
        </label>
      </div>
      <div className="events-filters">
        <label className="visually-hidden" htmlFor="event-region">
          Show
        </label>
        <select id="event-region" className="select select-sm" value={regionFilter} onChange={(e) => setRegionFilter(e.target.value)}>
          {regions.length > 0 && <option value="regions">All lines and zones</option>}
          {regions.map((r) => (
            <option key={r.id} value={`region:${r.id}`}>
              {r.name}
            </option>
          ))}
          <option value="objects">Each object, first seen</option>
        </select>
        <label className="visually-hidden" htmlFor="event-type">
          Type
        </label>
        <select id="event-type" className="select select-sm" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">All types</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {capitalize(t)}
            </option>
          ))}
        </select>
      </div>
      {filtered.length === 0 ? (
        <p className="events-empty small muted">
          {regionFilter === "objects" ? "No objects match this filter." : "Nothing has crossed a line or entered a zone yet."}
        </p>
      ) : (
        <div
          ref={scrollRef}
          className="events-scroll"
          style={{ height: viewport }}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          role="list"
          aria-label="Events"
        >
          <div style={{ height: filtered.length * ROW_HEIGHT, position: "relative" }}>
            {filtered.slice(start, end).map((e, i) => {
              const idx = start + i;
              const classes = ["event-row"];
              if (e.trackId === selectedTrack) classes.push("is-selected");
              if (idx === currentIndex) classes.push("is-current");
              return (
                <button
                  type="button"
                  role="listitem"
                  key={`${e.trackId}-${e.kind}-${e.regionId ?? ""}-${e.direction ?? ""}-${e.time}`}
                  className={classes.join(" ")}
                  style={{ top: idx * ROW_HEIGHT, height: ROW_HEIGHT }}
                  onClick={() => onPick(e)}
                >
                  <span className="event-time num">{formatTime(e.time, true)}</span>
                  <span className="event-object">
                    <span className="dot" style={{ background: labelColor(labelIndex.get(e.label) ?? 0) }} />
                    <span className="event-label">{capitalize(e.label)}</span>
                    <span className="subtle num">{e.trackId}</span>
                  </span>
                  <span className="event-what">{describeEvent(e, regions)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
