import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildFrameIndex, nearestFrame } from "../lib/regions";
import type { Point, Region, RegionConfig, TrackData } from "../lib/types";

export type DrawMode = "none" | "line" | "zone";

const VIEW = 1000;
const CLOSE_DISTANCE = 0.02;
const SERIES_COUNT = 8;

interface Props {
  src: string | null;
  poster?: string;
  tracks: TrackData | null;
  config: RegionConfig;
  onChange: (config: RegionConfig) => void;
  mode: DrawMode;
  onModeDone: () => void;
  showBoxes: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  highlight?: number | null;
  seek?: { time: number; nonce: number } | null;
  onTime?: (seconds: number) => void;
}

const readColors = (element: HTMLElement): string[] => {
  const style = getComputedStyle(element);
  return Array.from({ length: SERIES_COUNT }, (_, index) => style.getPropertyValue(`--series-${index + 1}`).trim() || "#257de0");
};

const nextId = (config: RegionConfig): string => {
  let index = config.regions.length + 1;
  while (config.regions.some((region) => region.id === `r${index}`)) index += 1;
  return `r${index}`;
};

export const Player = ({ src, poster, tracks, config, onChange, mode, onModeDone, showBoxes, selected, onSelect, highlight = null, seek = null, onTime }: Props) => {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<Point[]>([]);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [drag, setDrag] = useState<{ region: string; point: number } | null>(null);
  const index = useMemo(() => (tracks ? buildFrameIndex(tracks) : null), [tracks]);

  const draw = useCallback(() => {
    const element = canvas.current;
    const player = video.current;
    if (!element || !player) return;
    const width = element.clientWidth;
    const height = element.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    if (element.width !== Math.round(width * ratio)) element.width = Math.round(width * ratio);
    if (element.height !== Math.round(height * ratio)) element.height = Math.round(height * ratio);
    const context = element.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    onTime?.(player.currentTime);
    if (!showBoxes || !tracks || !index) return;
    const frame = nearestFrame(index.times, player.currentTime);
    if (frame < 0 || Math.abs(index.times[frame] - player.currentTime) > 0.5) return;
    const colors = readColors(element);
    context.lineWidth = 2;
    context.font = "600 12px system-ui, sans-serif";
    for (const [trackIndex, position] of index.byFrame.get(frame) ?? []) {
      const track = tracks.tracks[trackIndex];
      const offset = position * 4;
      const x1 = (track.b[offset] / tracks.scale) * width;
      const y1 = (track.b[offset + 1] / tracks.scale) * height;
      const x2 = (track.b[offset + 2] / tracks.scale) * width;
      const y2 = (track.b[offset + 3] / tracks.scale) * height;
      const lit = highlight === track.id;
      const color = lit ? "#ffd23f" : colors[track.c % SERIES_COUNT];
      context.strokeStyle = color;
      context.lineWidth = lit ? 4 : 2;
      context.strokeRect(x1, y1, x2 - x1, y2 - y1);
      const label = `${tracks.classes[track.c]} ${track.id}`;
      const textWidth = context.measureText(label).width + 8;
      context.fillStyle = color;
      context.fillRect(x1 - 1, Math.max(0, y1 - 18), textWidth, 18);
      context.fillStyle = lit ? "#111111" : "#ffffff";
      context.fillText(label, x1 + 3, Math.max(13, y1 - 5));
    }
  }, [showBoxes, tracks, index, highlight, onTime]);

  useEffect(() => {
    const player = video.current;
    if (!player || !seek) return;
    player.pause();
    player.currentTime = Math.max(0, seek.time);
  }, [seek]);

  useEffect(() => {
    const player = video.current;
    if (!player) return;
    let handle = 0;
    const loop = () => {
      draw();
      if (!player.paused && !player.ended) handle = requestAnimationFrame(loop);
    };
    const start = () => { cancelAnimationFrame(handle); handle = requestAnimationFrame(loop); };
    player.addEventListener("play", start);
    player.addEventListener("seeked", draw);
    player.addEventListener("timeupdate", draw);
    player.addEventListener("loadeddata", draw);
    window.addEventListener("resize", draw);
    draw();
    return () => {
      cancelAnimationFrame(handle);
      player.removeEventListener("play", start);
      player.removeEventListener("seeked", draw);
      player.removeEventListener("timeupdate", draw);
      player.removeEventListener("loadeddata", draw);
      window.removeEventListener("resize", draw);
    };
  }, [draw]);

  useEffect(() => {
    setDraft([]);
    setCursor(null);
  }, [mode]);

  const toPoint = (event: React.PointerEvent | React.MouseEvent): Point => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return [0, 0];
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    return [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000];
  };

  const finish = (points: Point[], type: "line" | "zone") => {
    const id = nextId(config);
    const count = config.regions.filter((region) => region.type === type).length + 1;
    const region: Region = { id, type, name: `${type === "line" ? "Line" : "Zone"} ${count}`, points };
    onChange({ ...config, regions: [...config.regions, region] });
    onSelect(id);
    setDraft([]);
    onModeDone();
  };

  const onClick = (event: React.MouseEvent<SVGSVGElement>) => {
    if (mode === "none") return;
    const point = toPoint(event);
    if (mode === "line") {
      const next = [...draft, point];
      if (next.length === 2) finish(next, "line");
      else setDraft(next);
      return;
    }
    if (draft.length >= 3) {
      const [fx, fy] = draft[0];
      if (Math.hypot(fx - point[0], fy - point[1]) < CLOSE_DISTANCE) {
        finish(draft, "zone");
        return;
      }
    }
    const next = [...draft, point];
    if (next.length >= 32) finish(next, "zone");
    else setDraft(next);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (mode === "none") return;
      if (event.key === "Escape") { setDraft([]); onModeDone(); }
      if (event.key === "Enter" && mode === "zone" && draft.length >= 3) finish(draft, "zone");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (drag) {
      const point = toPoint(event);
      onChange({
        ...config,
        regions: config.regions.map((region) =>
          region.id === drag.region ? { ...region, points: region.points.map((p, i) => (i === drag.point ? point : p)) } : region,
        ),
      });
      return;
    }
    if (mode !== "none") setCursor(toPoint(event));
  };

  const scaled = (points: Point[]) => points.map(([x, y]) => `${x * VIEW},${y * VIEW}`).join(" ");

  return (
    <div className="player">
      {src ? (
        <video ref={video} src={src} poster={poster} controls playsInline preload="auto" crossOrigin="anonymous" />
      ) : (
        <img src={poster} alt="Still from the stream" style={{ display: "block", width: "100%" }} />
      )}
      <canvas ref={canvas} aria-hidden="true" />
      <svg
        ref={svg}
        className={`regions ${mode !== "none" || drag ? "drawing" : ""}`}
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        preserveAspectRatio="none"
        onClick={onClick}
        onPointerMove={onPointerMove}
        onPointerUp={() => setDrag(null)}
        onDoubleClick={() => { if (mode === "zone" && draft.length >= 3) finish(draft, "zone"); }}
      >
        {config.regions.map((region) => {
          const on = region.id === selected;
          const stroke = on ? "#ffd23f" : "#ffffff";
          if (region.type === "line") {
            const [a, b] = region.points;
            const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const length = Math.hypot(dx, dy) || 1;
            const normal: Point = [-dy / length, dx / length];
            const tip: Point = [mid[0] + normal[0] * 0.05, mid[1] + normal[1] * 0.05];
            return (
              <g key={region.id}>
                <line x1={a[0] * VIEW} y1={a[1] * VIEW} x2={b[0] * VIEW} y2={b[1] * VIEW} stroke="#000" strokeOpacity={0.5} strokeWidth={7} vectorEffect="non-scaling-stroke" />
                <line x1={a[0] * VIEW} y1={a[1] * VIEW} x2={b[0] * VIEW} y2={b[1] * VIEW} stroke={stroke} strokeWidth={3} vectorEffect="non-scaling-stroke" />
                <line x1={mid[0] * VIEW} y1={mid[1] * VIEW} x2={tip[0] * VIEW} y2={tip[1] * VIEW} stroke={stroke} strokeWidth={2} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
                <circle cx={tip[0] * VIEW} cy={tip[1] * VIEW} r={6} fill={stroke} />
                {region.points.map((p, i) => (
                  <circle key={i} cx={p[0] * VIEW} cy={p[1] * VIEW} r={9} fill={stroke} stroke="#000" strokeWidth={1} style={{ pointerEvents: mode === "none" ? "all" : "none", cursor: "grab" }}
                    onPointerDown={(event) => { event.stopPropagation(); onSelect(region.id); setDrag({ region: region.id, point: i }); }} />
                ))}
              </g>
            );
          }
          return (
            <g key={region.id}>
              <polygon points={scaled(region.points)} fill={on ? "rgba(255,210,63,0.22)" : "rgba(255,255,255,0.14)"} stroke={stroke} strokeWidth={3} vectorEffect="non-scaling-stroke"
                style={{ pointerEvents: mode === "none" ? "all" : "none", cursor: "pointer" }} onClick={(event) => { event.stopPropagation(); onSelect(region.id); }} />
              {region.points.map((p, i) => (
                <circle key={i} cx={p[0] * VIEW} cy={p[1] * VIEW} r={8} fill={stroke} stroke="#000" strokeWidth={1} style={{ pointerEvents: mode === "none" ? "all" : "none", cursor: "grab" }}
                  onPointerDown={(event) => { event.stopPropagation(); onSelect(region.id); setDrag({ region: region.id, point: i }); }} />
              ))}
            </g>
          );
        })}
        {draft.length > 0 && (
          <g>
            <polyline points={scaled(cursor ? [...draft, cursor] : draft)} fill="none" stroke="#ffd23f" strokeWidth={3} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
            {draft.map((p, i) => <circle key={i} cx={p[0] * VIEW} cy={p[1] * VIEW} r={i === 0 && mode === "zone" ? 12 : 8} fill="#ffd23f" />)}
          </g>
        )}
      </svg>
    </div>
  );
};
