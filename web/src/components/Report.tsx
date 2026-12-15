import { useEffect, useMemo, useRef, useState } from "react";
import type { Job, Region, TrackData } from "../api/types";
import type { CountEvent } from "../lib/counting";
import { regionColor } from "../lib/draw";
import { capitalize, formatDateTime, formatDuration, formatMinutes, formatMultiplier, formatTime, plural } from "../lib/format";
import { captureKeyframes, type Keyframe } from "../lib/keyframes";
import { buildPdf } from "../lib/pdf";
import {
  bucketSize,
  buckets as toBuckets,
  buildReport,
  downloadBlob,
  eventsCsv,
  filterEvents,
  peakFrameTime,
  peaks as toPeaks,
  safeFilename,
  type Bucket,
  type SeriesKey,
} from "../lib/report";
import type { TrackIndex } from "../lib/tracks";
import { DownloadIcon } from "./icons";
import { Notice, Spinner } from "./ui";

interface ReportProps {
  job: Job;
  data: TrackData;
  index: TrackIndex;
  regions: Region[];
  events: CountEvent[];
}

const DETAIL_TEXT = { standard: "Standard", high: "High" } as const;

export const settingsRows = (job: Job, data: TrackData): [string, string][] => {
  const rows: [string, string][] = [["Objects", job.model_name]];
  if (job.settings.model === "describe") rows.push(["Descriptions", job.settings.prompts.join(", ")]);
  else rows.push(["Types", job.settings.classes.length ? job.settings.classes.join(", ") : "All"]);
  rows.push(["Detail", DETAIL_TEXT[job.settings.detail]]);
  rows.push([job.source === "stream" ? "Recording" : "Video length", formatDuration(data.duration || job.duration_seconds || 0)]);
  rows.push(["Processed at", `${data.width}×${data.height}, ${Math.round(data.fps * 100) / 100} fps`]);
  rows.push(["Minutes used", `${formatMinutes(job.billable_minutes)} (${formatMultiplier(job.multiplier)})`]);
  if (job.finished_at) rows.push(["Finished", formatDateTime(job.finished_at)]);
  return rows;
};

const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
};

const BarChart = ({ list, duration, color }: { list: Bucket[]; duration: number; color: string }) => {
  const { ref, width } = useWidth();
  return (
    <div ref={ref} className="chart-wrap">
      {width > 0 && <BarChartSvg list={list} duration={duration} color={color} width={width} />}
    </div>
  );
};

const BarChartSvg = ({ list, duration, color, width }: { list: Bucket[]; duration: number; color: string; width: number }) => {
  const W = width;
  const H = width < 500 ? 180 : 220;
  const left = 32;
  const bottom = 22;
  const top = 8;
  const max = Math.max(1, ...list.map((b) => b.total));
  const plotW = W - left;
  const plotH = H - bottom - top;
  const gap = list.length > 40 ? 1 : 3;
  const barW = Math.max(1, (plotW - gap * (list.length - 1)) / list.length);
  const ticks = [0, Math.round(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);
  const xLabels = (W < 500 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) => f * duration);
  return (
    <svg className="chart" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Counts over time">
      {ticks.map((t) => {
        const y = top + plotH - (t / max) * plotH;
        return (
          <g key={t}>
            <line x1={left} x2={W} y1={y} y2={y} className="chart-grid" />
            <text x={left - 6} y={y + 4} textAnchor="end" className="chart-axis">
              {t}
            </text>
          </g>
        );
      })}
      {list.map((b, i) => {
        const h = (b.total / max) * plotH;
        return (
          <rect key={b.start} x={left + i * (barW + gap)} y={top + plotH - h} width={barW} height={h} fill={color}>
            <title>{`${formatTime(b.start)} to ${formatTime(b.end)}: ${b.total}`}</title>
          </rect>
        );
      })}
      {xLabels.map((t, i) => (
        <text
          key={i}
          x={left + (t / (duration || 1)) * plotW}
          y={H - 6}
          textAnchor={i === 0 ? "start" : i === xLabels.length - 1 ? "end" : "middle"}
          className="chart-axis"
        >
          {formatTime(t)}
        </text>
      ))}
    </svg>
  );
};

export const Report = ({ job, data, index, regions, events }: ReportProps) => {
  const duration = data.duration || job.duration_seconds || 0;
  const report = useMemo(() => buildReport(events, regions, duration), [events, regions, duration]);
  const [series, setSeries] = useState<SeriesKey>(regions.length ? "regions" : "objects");
  const [keyframes, setKeyframes] = useState<Map<number, Keyframe>>(new Map());
  const [keyframeError, setKeyframeError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (series.startsWith("region:") && !regions.some((r) => `region:${r.id}` === series)) setSeries(regions.length ? "regions" : "objects");
    if (series === "regions" && regions.length === 0) setSeries("objects");
  }, [regions, series]);

  const size = bucketSize(duration);
  const seriesEvents = useMemo(() => filterEvents(events, series), [events, series]);
  const bucketList = useMemo(() => toBuckets(seriesEvents, duration, size), [seriesEvents, duration, size]);
  const peakList = useMemo(() => toPeaks(bucketList), [bucketList]);
  const peakTimes = useMemo(() => peakList.map((b) => peakFrameTime(seriesEvents, b)), [peakList, seriesEvents]);
  const peakKey = peakTimes.map((t) => t.toFixed(2)).join(",") + JSON.stringify(regions);

  useEffect(() => {
    const url = job.urls.video;
    if (!url || peakTimes.length === 0) {
      setKeyframes(new Map());
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      captureKeyframes(url, peakTimes, index, regions)
        .then((frames) => {
          if (cancelled) return;
          setKeyframes(new Map(frames.map((f) => [f.time, f])));
          setKeyframeError(null);
        })
        .catch(() => !cancelled && setKeyframeError("Frame previews couldn't be loaded."));
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [peakKey, job.urls.video, index]);

  const seriesLabel =
    series === "objects"
      ? "Objects first seen"
      : series === "regions"
        ? "Line crossings and zone visits"
        : (regions.find((r) => `region:${r.id}` === series)?.name ?? "Region");
  const chartColor = series.startsWith("region:") ? regionColor(regions, series.slice(7)) : "#1d4ed8";
  const base = safeFilename(job.name);
  const settings = settingsRows(job, data);

  const exportPdf = async () => {
    setExporting("pdf");
    setExportError(null);
    try {
      const blob = await buildPdf({
        title: job.name,
        subtitle: `${formatDuration(duration)} video · ${plural(report.objectsTotal, "object")} · Generated ${formatDateTime(new Date().toISOString())}`,
        report,
        chartTitle: `${seriesLabel}, per ${formatDuration(size)}`,
        buckets: bucketList,
        peaks: peakList.map((bucket, i) => ({ bucket, keyframe: keyframes.get(peakTimes[i] ?? -1) ?? null })),
        settings,
      });
      downloadBlob(blob, `${base}-report.pdf`);
    } catch {
      setExportError("The PDF couldn't be created. Try again.");
    } finally {
      setExporting(null);
    }
  };

  const exportCsv = () => downloadBlob(new Blob([eventsCsv(events, regions)], { type: "text/csv" }), `${base}-events.csv`);

  const exportJson = () => {
    const body = {
      job: { id: job.id, name: job.name, created_at: job.created_at, finished_at: job.finished_at, duration_seconds: duration },
      settings: job.settings,
      regions,
      totals: {
        objects: report.objectsTotal,
        by_type: report.byType,
        regions: report.regions.map((r) => ({ id: r.id, name: r.name, kind: r.kind, in: r.in, out: r.out, by_type: r.byLabel })),
      },
      events: events.map((e) => ({
        time: Number(e.time.toFixed(3)),
        object_id: e.trackId,
        type: e.label,
        event: e.kind === "appear" ? "first_seen" : e.kind === "cross" ? "line_crossing" : "zone",
        region_id: e.regionId,
        direction: e.direction,
      })),
    };
    downloadBlob(new Blob([JSON.stringify(body, null, 2)], { type: "application/json" }), `${base}-counts.json`);
  };

  const busiest = peakList.length ? [...peakList].sort((a, b) => b.total - a.total)[0] : null;

  return (
    <div className="report stack-lg">
      <div className="report-actions">
        <p className="muted small">Download the report, or the full event list for a spreadsheet.</p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={exportPdf} disabled={exporting !== null}>
            {exporting === "pdf" ? <Spinner label="Creating PDF" /> : <DownloadIcon width={16} height={16} />} PDF report
          </button>
          <button type="button" className="btn" onClick={exportCsv}>
            <DownloadIcon width={16} height={16} /> CSV
          </button>
          <button type="button" className="btn" onClick={exportJson}>
            <DownloadIcon width={16} height={16} /> JSON
          </button>
        </div>
      </div>
      {exportError && <Notice tone="error">{exportError}</Notice>}

      <div className="stat-row">
        <div className="stat">
          <span className="stat-label">Objects</span>
          <span className="stat-value num">{report.objectsTotal.toLocaleString("en-US")}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Types</span>
          <span className="stat-value num">{report.byType.length}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Lines and zones</span>
          <span className="stat-value num">{regions.length}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Busiest moment</span>
          <span className="stat-value num">{busiest ? formatTime(busiest.start) : "None"}</span>
        </div>
      </div>

      <div className="report-grid">
        <section className="card" aria-labelledby="types-title">
          <div className="card-header">
            <h2 id="types-title" className="card-title">
              Totals by type
            </h2>
          </div>
          {report.byType.length === 0 ? (
            <p className="card-body muted small">No objects were detected in this video.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Type</th>
                  <th scope="col" className="num">
                    Objects
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.byType.map((t) => (
                  <tr key={t.label}>
                    <td>{capitalize(t.label)}</td>
                    <td className="num">{t.count}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td className="num">
                    <strong>{report.objectsTotal}</strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </section>

        <section className="card" aria-labelledby="regions-report-title">
          <div className="card-header">
            <h2 id="regions-report-title" className="card-title">
              Lines and zones
            </h2>
          </div>
          {report.regions.length === 0 ? (
            <p className="card-body muted small">Add a line or zone on the Results tab to count crossings and visits.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col" className="num">
                    In
                  </th>
                  <th scope="col" className="num">
                    Out
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.regions.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <span className="row-tight">
                        <span className="dot" style={{ background: regionColor(regions, r.id) }} />
                        <span>
                          {r.name}
                          {r.byLabel.length > 0 && (
                            <span className="table-sub">
                              {r.byLabel
                                .slice(0, 4)
                                .map((l) => `${capitalize(l.label)}: ${l.in} in, ${l.out} out`)
                                .join(" · ")}
                            </span>
                          )}
                        </span>
                      </span>
                    </td>
                    <td className="num">{r.in}</td>
                    <td className="num">{r.out}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="chart-title">
        <div className="card-header card-header-wrap">
          <h2 id="chart-title" className="card-title">
            Over time <span className="subtle small">per {formatDuration(size)}</span>
          </h2>
          <label className="visually-hidden" htmlFor="chart-series">
            Series
          </label>
          <select id="chart-series" className="select select-sm" value={series} onChange={(e) => setSeries(e.target.value as SeriesKey)}>
            <option value="objects">Objects first seen</option>
            {regions.length > 0 && <option value="regions">All lines and zones</option>}
            {regions.map((r) => (
              <option key={r.id} value={`region:${r.id}`}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
        <div className="card-body">
          {seriesEvents.length === 0 ? <p className="muted small">No events to chart.</p> : <BarChart list={bucketList} duration={duration} color={chartColor} />}
        </div>
      </section>

      {peakList.length > 0 && (
        <section aria-labelledby="peaks-title" className="stack">
          <h2 id="peaks-title" className="section-subtitle">
            Busiest moments
          </h2>
          {keyframeError && <p className="small subtle">{keyframeError}</p>}
          <div className="peaks">
            {peakList.map((b, i) => {
              const frame = keyframes.get(peakTimes[i] ?? -1);
              return (
                <figure key={b.start} className="card peak">
                  {frame ? (
                    <img src={frame.dataUrl} alt={`Annotated frame at ${formatTime(frame.time)}`} width={frame.width} height={frame.height} />
                  ) : (
                    <div className="peak-placeholder" style={{ aspectRatio: `${data.width} / ${data.height}` }}>
                      {!keyframeError && <Spinner label="Loading frame" />}
                    </div>
                  )}
                  <figcaption>
                    <strong className="num">
                      {formatTime(b.start)} to {formatTime(b.end)}
                    </strong>
                    <span className="muted num">{plural(b.total, "event")}</span>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </section>
      )}

      <section className="card" aria-labelledby="settings-title">
        <div className="card-header">
          <h2 id="settings-title" className="card-title">
            Settings used
          </h2>
        </div>
        <dl className="settings-list card-body">
          {settings.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
};
