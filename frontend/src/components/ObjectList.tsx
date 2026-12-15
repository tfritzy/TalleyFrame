import { useMemo, useState } from "react";
import { duration } from "../lib/format";
import type { RegionEvent } from "../lib/regions";
import type { RegionConfig, TrackData } from "../lib/types";

export interface ListPick {
  time: number;
  trackId: number;
}

interface Row {
  key: string;
  time: number;
  trackId: number;
  label: string;
  detail: string;
}

const KIND_TEXT: Record<RegionEvent["kind"], string> = { in: "crossed in", out: "crossed out", entered: "entered" };

const csvCell = (value: string | number) => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

interface Props {
  tracks: TrackData;
  config: RegionConfig;
  events: RegionEvent[];
  current: number;
  activeTrack: number | null;
  onPick: (pick: ListPick) => void;
  fileName: string;
}

export const ObjectList = ({ tracks, config, events, current, activeTrack, onPick, fileName }: Props) => {
  const [typeFilter, setTypeFilter] = useState("all");
  const [regionFilter, setRegionFilter] = useState("objects");
  const types = useMemo(() => [...new Set(tracks.tracks.map((track) => tracks.classes[track.c]))].sort(), [tracks]);

  const rows = useMemo<Row[]>(() => {
    if (regionFilter === "objects") {
      const byTrack = new Map<number, RegionEvent[]>();
      for (const event of events) byTrack.set(event.trackId, [...(byTrack.get(event.trackId) ?? []), event]);
      return tracks.tracks
        .map((track) => {
          const first = tracks.frame_times[track.f[0]];
          const last = tracks.frame_times[track.f[track.f.length - 1]];
          const crossings = (byTrack.get(track.id) ?? []).map((event) => `${KIND_TEXT[event.kind]} ${event.regionName}`);
          return {
            key: `t${track.id}`,
            time: first,
            trackId: track.id,
            label: tracks.classes[track.c],
            detail: `in view ${duration(first)} to ${duration(last)}${crossings.length ? `, ${crossings.join(", ")}` : ""}`,
          };
        })
        .sort((a, b) => a.time - b.time);
    }
    return events
      .filter((event) => event.regionId === regionFilter)
      .map((event, index) => ({
        key: `e${index}`,
        time: event.time,
        trackId: event.trackId,
        label: event.label,
        detail: `${KIND_TEXT[event.kind]} ${event.regionName}`,
      }));
  }, [tracks, events, regionFilter]);

  const shown = rows.filter((row) => typeFilter === "all" || row.label === typeFilter);

  const download = () => {
    const lines = [["time_seconds", "time", "object_id", "type", "what_happened"], ...shown.map((row) => [row.time.toFixed(2), duration(row.time), row.trackId, row.label, row.detail])];
    const blob = new Blob([lines.map((line) => line.map(csvCell).join(",")).join("\n")], { type: "text/csv" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${fileName.replace(/\.[^.]+$/, "")}-${regionFilter === "objects" ? "objects" : "events"}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
      <div className="spread">
        <h3 style={{ margin: 0 }}>Counted {regionFilter === "objects" ? "objects" : "events"} ({shown.length.toLocaleString()})</h3>
        <button type="button" className="button small" onClick={download} disabled={!shown.length}>Download CSV</button>
      </div>
      <div className="row" style={{ margin: "10px 0" }}>
        <select aria-label="Show" value={regionFilter} onChange={(event) => setRegionFilter(event.target.value)} style={{ flex: 1 }}>
          <option value="objects">Every object</option>
          {config.regions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
        </select>
        <select aria-label="Type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} style={{ flex: 1 }}>
          <option value="all">All types</option>
          {types.map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
      </div>
      <div style={{ overflowY: "auto", maxHeight: 420 }}>
        <table className="table">
          <thead><tr><th>Time</th><th>Object</th><th>What happened</th></tr></thead>
          <tbody>
            {shown.slice(0, 1000).map((row) => {
              const on = row.trackId === activeTrack;
              const past = row.time <= current;
              return (
                <tr key={row.key} onClick={() => onPick({ time: row.time, trackId: row.trackId })}
                  style={{ cursor: "pointer", background: on ? "var(--accent-soft)" : undefined, color: past ? undefined : "var(--text-secondary)" }}>
                  <td style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{duration(row.time)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{row.label} {row.trackId}</td>
                  <td className="small">{row.detail}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length > 1000 && <p className="hint">Showing the first 1,000. The CSV has all of them.</p>}
        {shown.length === 0 && <p className="muted small">Nothing here yet.</p>}
      </div>
    </div>
  );
};

export const EventStrip = ({ events, durationSeconds, current, onPick }: { events: RegionEvent[]; durationSeconds: number; current: number; onPick: (pick: ListPick) => void }) => {
  if (durationSeconds <= 0) return null;
  return (
    <div style={{ position: "relative", height: 22, margin: "8px 0", background: "var(--surface-2)", borderRadius: 6 }} aria-label="Counting events along the video">
      {events.slice(0, 2000).map((event, index) => (
        <button key={index} type="button" title={`${duration(event.time)}: ${event.label} ${KIND_TEXT[event.kind]} ${event.regionName}`}
          onClick={() => onPick({ time: event.time, trackId: event.trackId })}
          style={{ position: "absolute", left: `calc(${(event.time / durationSeconds) * 100}% - 4px)`, top: 3, width: 8, height: 16, padding: 0, border: 0, borderRadius: 2, cursor: "pointer",
            background: event.kind === "out" ? "var(--series-2)" : "var(--series-1)" }} />
      ))}
      <div style={{ position: "absolute", left: `${Math.min(100, (current / durationSeconds) * 100)}%`, top: -2, bottom: -2, width: 2, background: "var(--text-primary)", pointerEvents: "none" }} />
    </div>
  );
};
