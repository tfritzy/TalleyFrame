import { useMemo, useRef, useState } from "react";
import { duration } from "../lib/format";
import type { ClassTotal, JobResult } from "../lib/types";

const SERIES_LIMIT = 8;
const seriesColor = (index: number) => `var(--series-${index + 1})`;

interface Hover {
  index: number;
  x: number;
}

export const TimelineChart = ({ result }: { result: JobResult }) => {
  const [hover, setHover] = useState<Hover | null>(null);
  const [showTable, setShowTable] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const labels = useMemo(
    () => result.classes.map((item) => item.name).filter((name) => result.series[name]).slice(0, SERIES_LIMIT),
    [result],
  );
  const buckets = labels.length ? result.series[labels[0]].visible.length : 0;
  if (!labels.length || buckets < 2) return <p className="muted">The video is too short for a timeline.</p>;

  const width = 720;
  const height = 240;
  const pad = { left: 36, right: labels.length <= 4 ? 90 : 16, top: 12, bottom: 28 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const max = Math.max(1, ...labels.flatMap((name) => result.series[name].visible));
  const niceMax = max <= 5 ? max : Math.ceil(max / 5) * 5;
  const x = (index: number) => pad.left + (index / (buckets - 1)) * plotW;
  const y = (value: number) => pad.top + plotH - (value / niceMax) * plotH;
  const ticks = Array.from(new Set([0, Math.round(niceMax / 2), niceMax]));
  const timeTicks = [0, Math.floor((buckets - 1) / 2), buckets - 1];

  const onMove = (event: React.PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    const index = Math.max(0, Math.min(buckets - 1, Math.round(ratio * (buckets - 1))));
    setHover({ index, x: (x(index) / width) * (frame.current?.clientWidth ?? width) });
  };

  const ends = labels.map((name, index) => ({ name, index, y: y(result.series[name].visible[buckets - 1]) }));
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i += 1) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 14);

  return (
    <div className="chart" ref={frame}>
      <div className="spread">
        <div className="legend" aria-label="Legend">
          {labels.length > 1 && labels.map((name, index) => (
            <span key={name}><i className="key-line" style={{ background: seriesColor(index) }} />{name}</span>
          ))}
        </div>
        <button type="button" className="link-button small" onClick={() => setShowTable(!showTable)}>{showTable ? "Show chart" : "Show table"}</button>
      </div>
      {showTable ? (
        <div style={{ overflowX: "auto", maxHeight: 320 }}>
          <table className="table">
            <thead><tr><th>Time</th>{labels.map((name) => <th key={name} className="num">{name}</th>)}</tr></thead>
            <tbody>
              {Array.from({ length: buckets }, (_, index) => (
                <tr key={index}><td>{duration(index * result.bucket_seconds)}</td>{labels.map((name) => <td key={name} className="num">{result.series[name].visible[index]}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="How many of each thing were in view over time">
            {ticks.map((tick) => (
              <g key={tick}>
                <line className="gridline" x1={pad.left} x2={pad.left + plotW} y1={y(tick)} y2={y(tick)} />
                <text className="axis-label" x={pad.left - 8} y={y(tick) + 4} textAnchor="end">{tick}</text>
              </g>
            ))}
            {timeTicks.map((index) => (
              <text key={index} className="axis-label" x={x(index)} y={height - 8} textAnchor={index === 0 ? "start" : index === buckets - 1 ? "end" : "middle"}>
                {duration(index * result.bucket_seconds)}
              </text>
            ))}
            {labels.map((name, index) => (
              <polyline key={name} fill="none" stroke={seriesColor(index)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
                points={result.series[name].visible.map((value, i) => `${x(i)},${y(value)}`).join(" ")} />
            ))}
            {labels.length <= 4 && ends.map((end) => (
              <text key={end.name} x={pad.left + plotW + 8} y={end.y + 4} fontSize={12} fill="var(--text-secondary)">{end.name}</text>
            ))}
            {hover && (
              <g>
                <line x1={x(hover.index)} x2={x(hover.index)} y1={pad.top} y2={pad.top + plotH} stroke="var(--text-muted)" strokeWidth={1} />
                {labels.map((name, index) => (
                  <circle key={name} cx={x(hover.index)} cy={y(result.series[name].visible[hover.index])} r={4} fill={seriesColor(index)} stroke="var(--surface-1)" strokeWidth={2} />
                ))}
              </g>
            )}
            <rect x={pad.left} y={pad.top} width={plotW} height={plotH} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
          </svg>
          {hover && (
            <div className="tooltip" style={{ left: Math.min(hover.x + 12, (frame.current?.clientWidth ?? 400) - 170), top: 40 }}>
              <div className="muted small" style={{ marginBottom: 4 }}>{duration(hover.index * result.bucket_seconds)}</div>
              {labels.map((name, index) => (
                <div className="t-row" key={name}>
                  <i className="key-line" style={{ background: seriesColor(index) }} />
                  <strong>{result.series[name].visible[hover.index]}</strong>
                  <span className="muted">{name}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <p className="hint">Things in view at each moment. The highest point is the most seen at once.</p>
    </div>
  );
};

export const TotalsBars = ({ classes }: { classes: ClassTotal[] }) => {
  const shown = classes.slice(0, 12);
  const max = Math.max(1, ...shown.map((item) => item.total));
  if (!shown.length) return <p className="muted">Nothing was counted.</p>;
  return (
    <div>
      {shown.map((item) => (
        <div className="bar-row" key={item.name} title={`${item.name}: ${item.total} in total, at most ${item.peak} at once`}>
          <span className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</span>
          <div className="bar-track"><div className="bar" style={{ width: `${(item.total / max) * 100}%` }} /></div>
          <span className="value">{item.total.toLocaleString()}</span>
        </div>
      ))}
      {classes.length > shown.length && <p className="hint">{classes.length - shown.length} more types are in the CSV export.</p>}
    </div>
  );
};
