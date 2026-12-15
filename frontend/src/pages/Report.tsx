import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { TimelineChart } from "../components/Charts";
import { EventStrip, ObjectList, type ListPick } from "../components/ObjectList";
import { Player } from "../components/Player";
import { errorMessage } from "../lib/api";
import { isDemo, mediaUrl, showDemoNotice } from "../lib/demo";
import { dateTime, duration, minutes, multiplierLabel } from "../lib/format";
import { captureKeyframes } from "../lib/keyframes";
import { analyzeRegions, buildFrameIndex, countsAt, peakMoments, regionEvents } from "../lib/regions";
import { useSession } from "../lib/session";
import type { JobDetail, RegionResult } from "../lib/types";
import { useJob, useTracks, videoSource } from "../lib/useJob";

const KEYFRAMES = 4;

const typesText = (job: JobDetail): string => {
  if (job.options.prompts.length) return job.options.prompts.join(", ");
  if (job.options.classes.length) return job.options.classes.join(", ");
  return "Every type the model knows";
};

const RegionTable = ({ region }: { region: RegionResult }) => {
  if (!region.counts.length) return <p className="muted small">Nothing {region.type === "line" ? "crossed this line" : "went into this zone"}.</p>;
  if (region.type === "line") {
    const totalIn = region.counts.reduce((sum, row) => sum + row.in, 0);
    const totalOut = region.counts.reduce((sum, row) => sum + row.out, 0);
    return (
      <table className="table">
        <thead><tr><th>Type</th><th className="num">In</th><th className="num">Out</th><th className="num">Total</th></tr></thead>
        <tbody>
          {region.counts.map((row) => <tr key={row.name}><td>{row.name}</td><td className="num">{row.in}</td><td className="num">{row.out}</td><td className="num">{row.in + row.out}</td></tr>)}
          {region.counts.length > 1 && <tr><td><strong>All types</strong></td><td className="num"><strong>{totalIn}</strong></td><td className="num"><strong>{totalOut}</strong></td><td className="num"><strong>{totalIn + totalOut}</strong></td></tr>}
        </tbody>
      </table>
    );
  }
  return (
    <table className="table">
      <thead><tr><th>Type</th><th className="num">Went in</th><th className="num">Most inside at once</th><th className="num">Average time inside</th></tr></thead>
      <tbody>{region.counts.map((row) => <tr key={row.name}><td>{row.name}</td><td className="num">{row.entered}</td><td className="num">{row.peak}</td><td className="num">{row.avg_dwell_seconds.toFixed(1)}s</td></tr>)}</tbody>
    </table>
  );
};

export const Report = () => {
  const { jobId = "" } = useParams();
  const { config: appConfig } = useSession();
  const { job, error } = useJob(jobId);
  const done = job?.status === "succeeded";
  const { tracks, error: trackError } = useTracks(jobId, Boolean(done && job?.has_tracks));
  const [frames, setFrames] = useState<string[]>([]);
  const [frameNote, setFrameNote] = useState("");
  const [current, setCurrent] = useState(0);
  const [seek, setSeek] = useState<{ time: number; nonce: number } | null>(null);
  const [highlight, setHighlight] = useState<number | null>(null);

  const regions = job?.regions ?? { anchor: "bottom" as const, regions: [] };
  const index = useMemo(() => (tracks ? buildFrameIndex(tracks) : null), [tracks]);
  const results = useMemo(() => (tracks ? analyzeRegions(tracks, regions) : []), [tracks, regions]);
  const events = useMemo(() => (tracks ? regionEvents(tracks, regions) : []), [tracks, regions]);
  const peaks = useMemo(() => (index ? peakMoments(index, KEYFRAMES) : []), [index]);
  const source = job ? videoSource(job) : null;
  const onTime = useCallback((seconds: number) => setCurrent((previous) => (Math.abs(previous - seconds) >= 0.05 ? seconds : previous)), []);

  useEffect(() => {
    if (!tracks || !index || !source || !peaks.length) return;
    let cancelled = false;
    captureKeyframes(source, tracks, index, regions, peaks.map((peak) => peak.time))
      .then((images) => { if (!cancelled) setFrames(images); })
      .catch((problem) => { if (!cancelled) setFrameNote(`Still pictures aren't available: ${errorMessage(problem)}`); });
    return () => { cancelled = true; };
  }, [tracks, index, source, peaks, regions]);

  useEffect(() => {
    if (job) document.title = `Report: ${job.source_name}`;
  }, [job]);

  if (error && !job) return <div className="card"><p className="error">{error}</p></div>;
  if (!job) return <p className="muted">Loading…</p>;
  if (!done || !job.result) return <div className="card"><p>This report is ready once the count finishes.</p><Link to={`/jobs/${job.id}`}>Back to the video</Link></div>;

  const result = job.result;
  const pick = ({ time, trackId }: ListPick) => { setHighlight(trackId); setSeek({ time, nonce: Date.now() }); };
  const peakAll = peaks.length ? Math.max(...peaks.map((peak) => peak.total)) : 0;
  const busiest = result.classes[0];
  const detail = appConfig?.detail_levels[job.options.detail];
  const export_ = (name: string) => `/api/jobs/${job.id}/export/${name}`;

  return (
    <article className="report stack">
      <div className="spread no-print">
        <Link to={`/jobs/${job.id}`} className="small">Back to the video</Link>
        <div className="row">
          <button type="button" className="button primary" onClick={() => (isDemo ? showDemoNotice("In the real site this opens the print dialog, where you can save the report as a PDF.") : window.print())}>Save as PDF</button>
          <a className="button" href={export_("summary.csv")}>Totals CSV</a>
          <a className="button" href={export_("timeline.csv")}>Timeline CSV</a>
          <a className="button" href={export_("tracks.csv")}>Every object CSV</a>
          <a className="button" href={export_("result.json")}>JSON</a>
          {job.has_video && <a className="button" href={`/api/jobs/${job.id}/video`}>Annotated video</a>}
        </div>
      </div>

      <header>
        <div className="small muted">{appConfig?.app_name ?? "Tallyframe"} count report</div>
        <h1 style={{ margin: "4px 0", overflowWrap: "anywhere" }}>{job.source_name}</h1>
        <div className="small muted">Counted {dateTime(job.finished_at)}</div>
      </header>

      <section className="card">
        <h2>Summary</h2>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <div><div className="stat">{result.total_objects.toLocaleString()}</div><div className="stat-label">things counted</div></div>
          <div><div className="stat">{result.classes.length}</div><div className="stat-label">types seen</div></div>
          <div><div className="stat">{peakAll}</div><div className="stat-label">most in view at once</div></div>
          <div><div className="stat">{duration(result.duration_seconds)}</div><div className="stat-label">of video</div></div>
        </div>
        {busiest && (
          <p style={{ marginBottom: 0 }}>
            The most common type was <strong>{busiest.name}</strong> with {busiest.total.toLocaleString()} counted, and up to {busiest.peak} in view at the same time.
            {results.map((region) => {
              if (region.type === "line") {
                const inCount = region.counts.reduce((sum, row) => sum + row.in, 0);
                const outCount = region.counts.reduce((sum, row) => sum + row.out, 0);
                return ` ${region.name}: ${inCount} in and ${outCount} out.`;
              }
              const entered = region.counts.reduce((sum, row) => sum + row.entered, 0);
              return ` ${region.name}: ${entered} went in.`;
            }).join("")}
          </p>
        )}
      </section>

      <section className="card">
        <h2>Totals by type</h2>
        <table className="table">
          <thead><tr><th>Type</th><th className="num">Counted</th><th className="num">Most in view at once</th><th className="num">Share</th></tr></thead>
          <tbody>
            {result.classes.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td className="num">{row.total.toLocaleString()}</td>
                <td className="num">{row.peak}</td>
                <td className="num">{result.total_objects ? `${Math.round((row.total / result.total_objects) * 100)}%` : "0%"}</td>
              </tr>
            ))}
            {result.classes.length === 0 && <tr><td colSpan={4} className="muted">Nothing was found.</td></tr>}
          </tbody>
        </table>
        <p className="hint">Each object is counted once, however long it stays in view. "Most in view at once" is the highest number seen in a single moment.</p>
      </section>

      {regions.regions.length > 0 && (
        <section className="card">
          <h2>Lines and zones</h2>
          <div className="stack">
            {results.map((region) => (
              <div key={region.id} className="avoid-break">
                <h3 style={{ marginBottom: 6 }}>{region.name} <span className="badge">{region.type === "line" ? "Line" : "Zone"}</span></h3>
                <RegionTable region={region} />
              </div>
            ))}
          </div>
          <p className="hint">Lines count objects whose {regions.anchor === "bottom" ? "bottom edge" : "center"} crosses them, split by direction. Zones count objects that went inside at least once.</p>
        </section>
      )}

      <section className="card avoid-break">
        <h2>Counts over time</h2>
        <p className="small muted" style={{ marginTop: 0 }}>How many of each type were in view, averaged over {result.bucket_seconds}-second steps.</p>
        <TimelineChart result={result} />
      </section>

      <section className="card">
        <h2>Busiest moments</h2>
        {peaks.length === 0 ? <p className="muted">Nothing was in view.</p> : (
          <div className="grid grid-2">
            {peaks.map((peak, position) => {
              const moment = tracks && index ? countsAt(tracks, index, regions, events, peak.time) : null;
              return (
                <figure key={peak.time} className="avoid-break" style={{ margin: 0 }}>
                  {frames[position] ? (
                    <button type="button" className="keyframe" onClick={() => setSeek({ time: peak.time, nonce: Date.now() })} title="Show this moment in the player">
                      <img src={frames[position]} alt={`Frame at ${duration(peak.time)}`} />
                    </button>
                  ) : (
                    <div className="keyframe-empty">{frameNote ? "No picture" : "Loading picture…"}</div>
                  )}
                  <figcaption className="small">
                    <strong>{duration(peak.time)}</strong>: {peak.total} in view
                    {moment && moment.visible.length > 0 && ` (${moment.visible.map((row) => `${row.count} ${row.name}`).join(", ")})`}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        )}
        {frameNote && <p className="hint">{frameNote}</p>}
      </section>

      {tracks && (
        <section className="no-print">
          <div className="grid" style={{ gridTemplateColumns: "minmax(0, 3fr) minmax(300px, 2fr)", alignItems: "start" }}>
            <div className="card">
              <h2>Check any moment</h2>
              <p className="small muted" style={{ marginTop: 0 }}>Scrub the video to see each counted object. Click a mark or a row to jump to it.</p>
              <Player src={source} poster={job.has_thumbnail ? mediaUrl(`/api/jobs/${job.id}/thumbnail`) : undefined} tracks={tracks} config={regions} onChange={() => undefined}
                mode="none" onModeDone={() => undefined} showBoxes selected={null} onSelect={() => undefined} highlight={highlight} seek={seek} onTime={onTime} />
              <EventStrip events={events} durationSeconds={result.duration_seconds} current={current} onPick={pick} />
            </div>
            <ObjectList tracks={tracks} config={regions} events={events} current={current} activeTrack={highlight} onPick={pick} fileName={job.source_name} />
          </div>
        </section>
      )}
      {trackError && <p className="error small no-print">{trackError}</p>}

      <section className="card avoid-break">
        <h2>Settings</h2>
        <table className="table">
          <tbody>
            <tr><td>Model</td><td>{job.model_name}</td></tr>
            <tr><td>Looked for</td><td>{typesText(job)}</td></tr>
            <tr><td>Detail</td><td>{detail ? `${detail.label} (${detail.image_size} pixels)` : job.options.detail}</td></tr>
            <tr><td>Confidence needed</td><td>{Math.round(job.options.confidence * 100)}%</td></tr>
            <tr><td>Lines and zones measured at</td><td>{regions.anchor === "bottom" ? "Bottom center of each box" : "Center of each box"}</td></tr>
            <tr><td>Video</td><td>{result.width} × {result.height}, {result.source_fps.toFixed(0)} frames a second, {duration(result.duration_seconds)}</td></tr>
            <tr><td>Frames checked</td><td>{result.frames_analyzed.toLocaleString()} ({result.analyzed_fps.toFixed(0)} a second)</td></tr>
            <tr><td>Minutes used</td><td>{job.billing === "single" ? "Paid as a single video" : `${minutes(result.duration_seconds * job.options.multiplier)} (${multiplierLabel(job.options.multiplier)})`}</td></tr>
          </tbody>
        </table>
      </section>

      <section className="card avoid-break">
        <h2>How this was counted</h2>
        <p style={{ marginTop: 0 }}>
          Every frame we checked was run through the object detector, and each detection was linked to the same object in the frames around it.
          An object only counts once it has been seen in several frames in a row, which keeps brief false sightings out.
          Objects that leave and come back after a long gap, or that are hidden behind something for a while, can be counted twice.
          Very small or distant objects can be missed at Standard detail.
        </p>
        {result.tracks_truncated && <p>This video had a very large number of objects. The totals include all of them, and the per-object list has the first 5,000.</p>}
      </section>
    </article>
  );
};
