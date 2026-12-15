import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { TimelineChart, TotalsBars } from "../components/Charts";
import { ProgressBar } from "../components/FilePicker";
import { EventStrip, ObjectList, type ListPick } from "../components/ObjectList";
import { Player, type DrawMode } from "../components/Player";
import { api, errorMessage } from "../lib/api";
import { mediaUrl } from "../lib/demo";
import { dateTime, dollars, duration, minutes, multiplierLabel } from "../lib/format";
import { analyzeRegions, buildFrameIndex, countsAt, regionEvents } from "../lib/regions";
import type { JobDetail, Region, RegionConfig, RegionResult } from "../lib/types";
import { useJob, useTracks, videoSource } from "../lib/useJob";
import { StatusBadge } from "./Dashboard";

const STAGES: Record<string, string> = {
  queued: "Waiting for a free machine",
  downloading: "Getting the video",
  counting: "Counting",
  saving: "Saving results",
};

export const settingsSummary = (job: JobDetail): string => {
  const what = job.options.prompts.length ? job.options.prompts.join(", ") : job.options.classes.length ? job.options.classes.join(", ") : "every type";
  return `${job.model_name}: ${what}. Detail ${job.options.detail === "high" ? "High" : "Standard"}, confidence ${Math.round(job.options.confidence * 100)}%.`;
};

const Progress = ({ job, onCancel }: { job: JobDetail; onCancel: () => void }) => (
  <div className="card stack">
    {job.status === "awaiting_payment" ? (
      <p>We'll start counting as soon as the payment goes through. This page updates by itself.</p>
    ) : (
      <>
        <ProgressBar value={job.status === "running" ? job.progress : 0} label={STAGES[job.stage ?? "queued"] ?? "Working"} />
        <p className="muted small">
          {job.status === "queued" && job.queue_position ? `Number ${job.queue_position} in line. ` : ""}
          {job.processed_seconds > 0 ? `${duration(job.processed_seconds)} of video done. ` : ""}
          You can leave this page; the count keeps going.
        </p>
      </>
    )}
    <div><button type="button" className="button small danger" onClick={onCancel}>Cancel</button></div>
  </div>
);

const RegionResults = ({ results }: { results: RegionResult[] }) => {
  if (!results.length) return <p className="muted small">Draw a line or zone on the video to count what passes through.</p>;
  return (
    <div className="stack">
      {results.map((region) => (
        <div key={region.id}>
          <strong>{region.name}</strong>
          {region.counts.length === 0 ? (
            <p className="muted small">Nothing {region.type === "line" ? "crossed it" : "went in"}.</p>
          ) : region.type === "line" ? (
            <table className="table"><thead><tr><th>Type</th><th className="num">In</th><th className="num">Out</th><th className="num">Total</th></tr></thead>
              <tbody>{region.counts.map((row) => <tr key={row.name}><td>{row.name}</td><td className="num">{row.in}</td><td className="num">{row.out}</td><td className="num">{row.in + row.out}</td></tr>)}</tbody></table>
          ) : (
            <table className="table"><thead><tr><th>Type</th><th className="num">Went in</th><th className="num">Most at once</th><th className="num">Average stay</th></tr></thead>
              <tbody>{region.counts.map((row) => <tr key={row.name}><td>{row.name}</td><td className="num">{row.entered}</td><td className="num">{row.peak}</td><td className="num">{row.avg_dwell_seconds.toFixed(1)}s</td></tr>)}</tbody></table>
          )}
        </div>
      ))}
    </div>
  );
};

const RegionEditor = ({ config, onChange, selected, onSelect }: { config: RegionConfig; onChange: (config: RegionConfig) => void; selected: string | null; onSelect: (id: string | null) => void }) => {
  const update = (id: string, change: Partial<Region>) => onChange({ ...config, regions: config.regions.map((region) => (region.id === id ? { ...region, ...change } : region)) });
  return (
    <div className="stack">
      {config.regions.map((region) => (
        <div key={region.id} className="row" style={{ padding: 6, borderRadius: 8, background: region.id === selected ? "var(--accent-soft)" : undefined }} onClick={() => onSelect(region.id)}>
          <span className="badge">{region.type === "line" ? "Line" : "Zone"}</span>
          <input type="text" aria-label="Name" value={region.name} maxLength={40} onChange={(event) => update(region.id, { name: event.target.value })} style={{ flex: 1, minWidth: 120 }} />
          {region.type === "line" && (
            <button type="button" className="button small" title="Swap which side counts as in" onClick={() => update(region.id, { points: [...region.points].reverse() })}>Swap in and out</button>
          )}
          <button type="button" className="button small danger" onClick={() => onChange({ ...config, regions: config.regions.filter((item) => item.id !== region.id) })}>Remove</button>
        </div>
      ))}
    </div>
  );
};

export const JobPage = () => {
  const { jobId = "" } = useParams();
  const navigate = useNavigate();
  const { job, setJob, error, reload } = useJob(jobId);
  const done = job?.status === "succeeded";
  const { tracks, error: trackError } = useTracks(jobId, Boolean(done && job?.has_tracks));
  const [config, setConfig] = useState<RegionConfig>({ anchor: "bottom", regions: [] });
  const [saved, setSaved] = useState<string>("");
  const [mode, setMode] = useState<DrawMode>("none");
  const [selected, setSelected] = useState<string | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [current, setCurrent] = useState(0);
  const [seek, setSeek] = useState<{ time: number; nonce: number } | null>(null);
  const [highlight, setHighlight] = useState<number | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (job && !saved) {
      setConfig(job.regions);
      setSaved(JSON.stringify(job.regions));
    }
  }, [job, saved]);

  const index = useMemo(() => (tracks ? buildFrameIndex(tracks) : null), [tracks]);
  const results = useMemo(() => (tracks ? analyzeRegions(tracks, config) : []), [tracks, config]);
  const events = useMemo(() => (tracks ? regionEvents(tracks, config) : []), [tracks, config]);
  const moment = useMemo(() => (tracks && index ? countsAt(tracks, index, config, events, current) : null), [tracks, index, config, events, current]);
  const onTime = useCallback((seconds: number) => setCurrent((previous) => (Math.abs(previous - seconds) >= 0.05 ? seconds : previous)), []);
  const dirty = JSON.stringify(config) !== saved;

  if (error && !job) return <div className="card"><p className="error">{error}</p><Link to="/app">Back to your videos</Link></div>;
  if (!job) return <p className="muted">Loading…</p>;

  const pick = ({ time, trackId }: ListPick) => {
    setHighlight(trackId);
    setSeek({ time, nonce: Date.now() });
  };

  const cancel = async () => {
    try { setJob(await api<JobDetail>(`/api/jobs/${job.id}/cancel`, { method: "POST" })); } catch (problem) { setMessage(errorMessage(problem)); }
  };

  const remove = async () => {
    if (!window.confirm("Delete this video and its results? This can't be undone.")) return;
    try { await api(`/api/jobs/${job.id}`, { method: "DELETE" }); navigate("/app"); } catch (problem) { setMessage(errorMessage(problem)); }
  };

  const save = async () => {
    try {
      const stored = await api<RegionConfig>(`/api/jobs/${job.id}/regions`, { method: "PUT", json: config });
      setConfig(stored);
      setSaved(JSON.stringify(stored));
      setMessage("Lines and zones saved.");
      reload();
    } catch (problem) {
      setMessage(errorMessage(problem));
    }
  };

  const result = job.result;
  const source = videoSource(job);
  const poster = job.has_thumbnail ? mediaUrl(`/api/jobs/${job.id}/thumbnail`) : undefined;
  const peak = result ? Math.max(0, ...result.classes.map((item) => item.peak)) : 0;

  return (
    <div className="stack">
      <div className="spread">
        <div style={{ minWidth: 0 }}>
          <div className="small muted"><Link to="/app">Your videos</Link></div>
          <h1 style={{ marginBottom: 4, overflowWrap: "anywhere" }}>{job.source_name}</h1>
          <div className="row small muted">
            <StatusBadge job={job} />
            <span>{dateTime(job.created_at)}</span>
            <span>{settingsSummary(job)}</span>
          </div>
        </div>
        <div className="row">
          {done && <Link className="button primary" to={`/jobs/${job.id}/report`}>Open report</Link>}
          {done && <a className="button" href={`/api/jobs/${job.id}/export/summary.csv`}>Totals CSV</a>}
          {done && job.has_video && <a className="button" href={`/api/jobs/${job.id}/video`}>Annotated video</a>}
          {!["queued", "running", "awaiting_payment"].includes(job.status) && <button type="button" className="button danger" onClick={remove}>Delete</button>}
        </div>
      </div>
      {message && <p className="notice">{message}</p>}

      {["queued", "running", "awaiting_payment"].includes(job.status) && <Progress job={job} onCancel={cancel} />}
      {job.status === "failed" && (
        <div className="notice bad">
          {job.error}
          {job.billing === "single" && job.price_cents ? ` ${job.refunded ? `Your ${dollars(job.price_cents)} payment was refunded.` : "We'll refund your payment."}` : ""}
        </div>
      )}
      {job.status === "cancelled" && <div className="notice">{job.error ?? "This count was cancelled."}</div>}

      {done && result && (
        <>
          <div className="grid grid-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
            <div className="card"><div className="stat">{result.total_objects.toLocaleString()}</div><div className="stat-label">things counted</div></div>
            <div className="card"><div className="stat">{result.classes.length}</div><div className="stat-label">types seen</div></div>
            <div className="card"><div className="stat">{peak}</div><div className="stat-label">most of one type in view at once</div></div>
            <div className="card"><div className="stat">{duration(result.duration_seconds)}</div><div className="stat-label">of video, used {minutes(result.duration_seconds * job.options.multiplier)} min ({multiplierLabel(job.options.multiplier)})</div></div>
          </div>

          <div className="grid" style={{ gridTemplateColumns: "minmax(0, 3fr) minmax(300px, 2fr)", alignItems: "start" }}>
            <div className="card">
              <div className="toolbar">
                <button type="button" className={`button small ${mode === "line" ? "primary" : ""}`} onClick={() => setMode(mode === "line" ? "none" : "line")} disabled={!tracks}>Add line</button>
                <button type="button" className={`button small ${mode === "zone" ? "primary" : ""}`} onClick={() => setMode(mode === "zone" ? "none" : "zone")} disabled={!tracks}>Add zone</button>
                <label className="row small"><input type="checkbox" checked={showBoxes} onChange={(event) => setShowBoxes(event.target.checked)} /> Show boxes</label>
                <label className="row small">
                  Count by
                  <select value={config.anchor} onChange={(event) => setConfig({ ...config, anchor: event.target.value === "center" ? "center" : "bottom" })} style={{ width: "auto" }}>
                    <option value="bottom">bottom of each box</option>
                    <option value="center">center of each box</option>
                  </select>
                </label>
                <span style={{ flex: 1 }} />
                <button type="button" className="button small primary" onClick={save} disabled={!dirty}>{dirty ? "Save lines and zones" : "Saved"}</button>
              </div>
              <Player src={source} poster={poster} tracks={tracks} config={config} onChange={setConfig} mode={mode} onModeDone={() => setMode("none")}
                showBoxes={showBoxes} selected={selected} onSelect={setSelected} highlight={highlight} seek={seek} onTime={onTime} />
              {mode !== "none" && (
                <p className="notice small" style={{ marginTop: 8 }}>
                  {mode === "line" ? "Click two points on the video. The arrow points to the side that counts as in." : "Click the corners of the area. Click the first corner again, double-click, or press Enter to finish. Esc cancels."}
                </p>
              )}
              {tracks && <EventStrip events={events} durationSeconds={result.duration_seconds} current={current} onPick={pick} />}
              {events.length > 0 && <p className="hint" style={{ marginTop: 0 }}>Each mark is a crossing or zone entry: blue for in or entered, orange for out. Click one to jump there.</p>}
              {trackError && <p className="error small">{trackError}</p>}
              {!source && <p className="hint">Live streams aren't recorded, so there's a still picture to draw on instead of a video.</p>}
              {config.regions.length > 0 && <div style={{ marginTop: 12 }}><RegionEditor config={config} onChange={setConfig} selected={selected} onSelect={setSelected} /></div>}
            </div>

            <div className="stack">
              {moment && (
                <div className="card">
                  <h3>At {duration(current)}</h3>
                  <table className="table">
                    <tbody>
                      {moment.visible.length === 0 && <tr><td className="muted">Nothing in view</td></tr>}
                      {moment.visible.map((row) => <tr key={row.name}><td>{row.name} in view</td><td className="num">{row.count}</td></tr>)}
                      {moment.regions.map((row) => (
                        <tr key={row.id}>
                          <td>{row.name}</td>
                          <td className="num">{row.type === "line" ? `${row.in} in, ${row.out} out so far` : `${row.inside} inside now, ${row.in} went in`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="card">
                <h3>Lines and zones</h3>
                <RegionResults results={results} />
              </div>
            </div>
          </div>

          {tracks && (
            <ObjectList tracks={tracks} config={config} events={events} current={current} activeTrack={highlight} onPick={pick} fileName={job.source_name} />
          )}

          <div className="card"><h3>Counts over time</h3><TimelineChart result={result} /></div>
          <div className="card"><h3>Totals by type</h3><TotalsBars classes={result.classes} /></div>
          {result.tracks_truncated && <p className="hint">This video had a very large number of objects, so the list shows the first 5,000. Totals include all of them.</p>}
          {job.expires_at && <p className="hint">The video and results are kept until {dateTime(job.expires_at)}.</p>}
        </>
      )}
    </div>
  );
};
