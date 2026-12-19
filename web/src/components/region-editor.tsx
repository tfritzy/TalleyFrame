"use client";

import { useCallback, useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { type AreaRegion, type LineRegion, type Point, type Region } from "@/lib/core/counting";
import { lineColors, regionColor } from "./region-colors";

type Drag =
  | { kind: "a" | "b" | "line"; id: string; start: Point; original: Region[] }
  | { kind: "vertex"; id: string; index: number; start: Point; original: Region[] }
  | { kind: "area"; id: string; start: Point; original: Region[] };

type DragTarget = Drag extends infer D ? (D extends Drag ? Omit<D, "start" | "original"> : never) : never;

export interface OverlayBox {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  color?: string;
}

interface Props {
  aspect: number;
  regions: Region[];
  onChange?: (regions: Region[], commit: Region[] | null) => void;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  boxes?: OverlayBox[];
  children: ReactNode;
  counts?: Record<string, { forward?: number; backward?: number; entered?: number }>;
  headings?: Record<string, { forward: number | null; backward: number | null }>;
  markAt?: number;
  overlay?: ReactNode;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export const RegionEditor = ({ aspect, regions, onChange, selectedId, onSelect, boxes, children, counts, headings, markAt, overlay }: Props) => {
  const shadowId = `shadow${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [width, setWidth] = useState(600);
  const editable = Boolean(onChange);
  const W = 1000;
  const H = W / aspect;
  const unit = W / Math.max(200, width);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const hold = (e: TouchEvent) => {
      if (e.target instanceof Element && e.target.closest("[data-handle]")) e.preventDefault();
    };
    el.addEventListener("touchstart", hold, { passive: false });
    el.addEventListener("touchmove", hold, { passive: false });
    return () => {
      el.removeEventListener("touchstart", hold);
      el.removeEventListener("touchmove", hold);
    };
  }, []);

  const toPoint = useCallback((e: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { x: 0, y: 0 };
    return { x: clamp((e.clientX - rect.left) / rect.width), y: clamp((e.clientY - rect.top) / rect.height) };
  }, []);

  const begin = (e: ReactPointerEvent, next: DragTarget) => {
    if (!editable) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    onSelect?.(next.id);
    setDrag({ ...next, start: toPoint(e), original: regions } as Drag);
  };

  const move = (e: ReactPointerEvent) => {
    if (!drag || !onChange) return;
    const p = toPoint(e);
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    const next = drag.original.map((r) => {
      if (r.id !== drag.id) return r;
      if (r.kind === "line") {
        if (drag.kind === "a") return { ...r, a: p };
        if (drag.kind === "b") return { ...r, b: p };
        if (drag.kind === "line") {
          const sx = Math.min(1 - Math.max(r.a.x, r.b.x), Math.max(-Math.min(r.a.x, r.b.x), dx));
          const sy = Math.min(1 - Math.max(r.a.y, r.b.y), Math.max(-Math.min(r.a.y, r.b.y), dy));
          return { ...r, a: { x: r.a.x + sx, y: r.a.y + sy }, b: { x: r.b.x + sx, y: r.b.y + sy } };
        }
      } else {
        if (drag.kind === "vertex") return { ...r, points: r.points.map((q, i) => (i === drag.index ? p : q)) };
        if (drag.kind === "area") {
          const xs = r.points.map((q) => q.x);
          const ys = r.points.map((q) => q.y);
          const sx = Math.min(1 - Math.max(...xs), Math.max(-Math.min(...xs), dx));
          const sy = Math.min(1 - Math.max(...ys), Math.max(-Math.min(...ys), dy));
          return { ...r, points: r.points.map((q) => ({ x: q.x + sx, y: q.y + sy })) };
        }
      }
      return r;
    });
    onChange(next, null);
  };

  const end = () => {
    if (drag && onChange) onChange(regions, drag.original);
    setDrag(null);
  };

  const px = (p: Point) => ({ x: p.x * W, y: p.y * H });
  const handleR = 7 * unit;
  const hitR = 20 * unit;
  const stroke = (editable ? 3.5 : 2.5) * unit;

  const chipH = (editable ? 24 : 20) * unit;
  const chipFont = (editable ? 13 : 11.5) * unit;

  const chipSize = (text: string, arrow: boolean) => {
    if (!text) return { w: chipH, h: chipH };
    const icon = arrow ? 17 * unit : 0;
    return { w: 18 * unit + icon + text.length * chipFont * 0.62, h: chipH };
  };

  const chip = (key: string, at: Point, color: string, text: string, angle?: number) => {
    const { w, h } = chipSize(text, angle !== undefined);
    const left = at.x - w / 2;
    const iconX = text ? left + 9 * unit + 6 * unit : at.x;
    return (
      <g key={key} pointerEvents="none" filter={`url(#${shadowId})`}>
        <rect x={left} y={at.y - h / 2} width={w} height={h} rx={h / 2} fill={color} stroke="white" strokeWidth={1.5 * unit} />
        {angle !== undefined && (
          <g transform={`translate(${iconX} ${at.y}) rotate(${angle}) scale(${unit})`}>
            <path d="M-5 0 H2" stroke="white" strokeWidth={2.2} strokeLinecap="round" />
            <path d="M0.5 -4.5 L6 0 L0.5 4.5 Z" fill="white" />
          </g>
        )}
        {text && (
          <text
            x={angle !== undefined ? iconX + 10 * unit : at.x}
            y={at.y + chipFont * 0.36}
            textAnchor={angle !== undefined ? "start" : "middle"}
            fontSize={chipFont}
            fontWeight={650}
            fill="white"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {text}
          </text>
        )}
      </g>
    );
  };

  const renderLine = (r: LineRegion, index: number) => {
    const colors = lineColors(regions, index);
    const color = colors.line;
    const a = px(r.a);
    const b = px(r.b);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const n = { x: -dy / len, y: dx / len };
    const edgeDistance = (p: Point) => Math.min(p.x, W - p.x, p.y, H - p.y);
    const outer = edgeDistance(a) <= edgeDistance(b) ? 0.12 : 0.88;
    const at = markAt ?? (editable ? 0.5 : outer);
    const anchor = { x: a.x + dx * at, y: a.y + dy * at };
    const selected = selectedId === r.id;
    const c = counts?.[r.id];
    const normalAngle = (sign: 1 | -1) => (Math.atan2(sign * n.y, sign * n.x) * 180) / Math.PI;
    const marks = ([1, -1] as const).map((sign) => {
      const dir = sign === 1 ? "forward" : "backward";
      const value = c?.[dir];
      const name = (sign === 1 ? r.forwardName : r.backwardName)?.trim() ?? "";
      const shortName = name.length > 16 ? `${name.slice(0, 15)}…` : name;
      const text = [c ? (value ?? 0).toLocaleString("en-US") : "", shortName].filter(Boolean).join(" ");
      const angle = headings?.[r.id]?.[dir] ?? normalAngle(sign);
      const size = chipSize(text, true);
      const dist = 7 * unit + stroke / 2 + Math.abs(n.x) * (size.w / 2) + Math.abs(n.y) * (size.h / 2);
      const at = { x: anchor.x + sign * n.x * dist, y: anchor.y + sign * n.y * dist };
      return chip(dir, at, sign === 1 ? colors.forward : colors.backward, text, angle);
    });
    return (
      <g key={r.id}>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#0f1115" strokeOpacity={editable ? 0.55 : 0.35} strokeWidth={stroke + (editable ? 3 : 1.5) * unit} strokeLinecap="round" />
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeOpacity={editable ? 1 : 0.85} strokeWidth={stroke} strokeLinecap="round" />
        {marks}
        {editable && (
          <>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="transparent"
              strokeWidth={hitR * 1.4}
              data-handle=""
              style={{ cursor: "move", touchAction: "none" }}
              onPointerDown={(e) => begin(e, { kind: "line", id: r.id })}
            />
            {(["a", "b"] as const).map((k) => {
              const p = k === "a" ? a : b;
              return (
                <g key={k} data-handle="" style={{ cursor: "grab", touchAction: "none" }} onPointerDown={(e) => begin(e, { kind: k, id: r.id })}>
                  <circle cx={p.x} cy={p.y} r={hitR} fill="transparent" />
                  <circle cx={p.x} cy={p.y} r={handleR * (selected ? 1.25 : 1)} fill="white" stroke={color} strokeWidth={2.5 * unit} />
                </g>
              );
            })}
          </>
        )}
      </g>
    );
  };

  const renderArea = (r: AreaRegion, index: number) => {
    const color = regionColor(index);
    const pts = r.points.map(px);
    const d = pts.map((p, i) => `${i ? "L" : "M"} ${p.x} ${p.y}`).join(" ") + " Z";
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const c = counts?.[r.id];
    return (
      <g key={r.id}>
        <path d={d} fill={color} fillOpacity={0.12} stroke="white" strokeWidth={stroke + 3 * unit} strokeLinejoin="round" opacity={0.9} />
        <path
          d={d}
          fill={color}
          fillOpacity={0.12}
          stroke={color}
          strokeWidth={stroke}
          strokeLinejoin="round"
          data-handle={editable ? "" : undefined}
          style={editable ? { cursor: "move", touchAction: "none" } : undefined}
          onPointerDown={editable ? (e) => begin(e, { kind: "area", id: r.id }) : undefined}
        />
        {chip("n", { x: cx, y: cy }, color, c ? `${r.name}: ${(c.entered ?? 0).toLocaleString("en-US")}` : r.name)}
        {editable &&
          pts.map((p, i) => (
            <g key={i} data-handle="" style={{ cursor: "grab", touchAction: "none" }} onPointerDown={(e) => begin(e, { kind: "vertex", id: r.id, index: i })}>
              <circle cx={p.x} cy={p.y} r={hitR} fill="transparent" />
              <circle cx={p.x} cy={p.y} r={handleR} fill="white" stroke={color} strokeWidth={2.5 * unit} />
            </g>
          ))}
      </g>
    );
  };

  return (
    <div className="relative w-full overflow-hidden rounded-md bg-gray-900" style={{ aspectRatio: String(aspect) }}>
      <div className="absolute inset-0">{children}</div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full select-none"
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerDown={() => editable && onSelect?.(null)}
        style={{ touchAction: drag ? "none" : "auto" }}
      >
        <defs>
          <filter id={shadowId} x="-20%" y="-40%" width="140%" height="180%">
            <feDropShadow dx={0} dy={unit} stdDeviation={1.5 * unit} floodColor="#000" floodOpacity={0.35} />
          </filter>
        </defs>
        {boxes?.map((bx, i) => (
          <g key={`box-${i}`} pointerEvents="none">
            <rect
              x={bx.x * W}
              y={bx.y * H}
              width={bx.w * W}
              height={bx.h * H}
              fill="none"
              stroke={bx.color ?? "rgba(255,255,255,0.75)"}
              strokeOpacity={bx.color ? 0.9 : 1}
              strokeWidth={(bx.color ? 2 : 1.25) * unit}
            />
            {bx.label && (
            <text x={bx.x * W + 3 * unit} y={bx.y * H - 4 * unit} fontSize={10 * unit} fontWeight={600} fill={bx.color ?? "white"} stroke="black" strokeWidth={0.6 * unit} paintOrder="stroke">
              {bx.label}
            </text>
            )}
          </g>
        ))}
        {regions.map((r, i) => (r.kind === "line" ? renderLine(r, i) : renderArea(r, i)))}
      </svg>
      {overlay}
    </div>
  );
};

export const newLine = (regions: Region[]): LineRegion => {
  const n = regions.filter((r) => r.kind === "line").length;
  const id = `line-${Date.now().toString(36)}`;
  const offset = (n % 4) * 0.08;
  return { id, kind: "line", name: `Line ${n + 1}`, a: { x: 0.15, y: 0.55 + offset - 0.12 }, b: { x: 0.85, y: 0.55 + offset - 0.12 } };
};

export const newArea = (regions: Region[]): AreaRegion => {
  const n = regions.filter((r) => r.kind === "area").length;
  const id = `area-${Date.now().toString(36)}`;
  const o = (n % 3) * 0.05;
  return {
    id,
    kind: "area",
    name: `Area ${n + 1}`,
    points: [
      { x: 0.3 + o, y: 0.3 + o },
      { x: 0.7 + o, y: 0.3 + o },
      { x: 0.7 + o, y: 0.7 + o },
      { x: 0.3 + o, y: 0.7 + o },
    ],
  };
};
