"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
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
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export const RegionEditor = ({ aspect, regions, onChange, selectedId, onSelect, boxes, children, counts }: Props) => {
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
  const stroke = 3.5 * unit;
  const font = 13 * unit;

  const labelSize = (text: string, big = false) => {
    const size = big ? font * 1.25 : font;
    return { size, w: text.length * size * 0.6 + 12 * unit, h: size + 9 * unit };
  };

  const label = (text: string, at: { x: number; y: number }, color: string, key: string, big = false) => {
    const { size, w, h } = labelSize(text, big);
    return (
      <g key={key} pointerEvents="none">
        <rect x={at.x - w / 2} y={at.y - h / 2} width={w} height={h} rx={4 * unit} fill="white" opacity={0.92} />
        <text x={at.x} y={at.y + size * 0.35} textAnchor="middle" fontSize={size} fontWeight={700} fill={color}>
          {text}
        </text>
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
    const nx = -dy / len;
    const ny = dx / len;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const arrow = 22 * unit;
    const selected = selectedId === r.id;
    const c = counts?.[r.id];
    const fwdText = [c ? (c.forward ?? 0).toLocaleString("en-US") : "", r.forwardName?.trim() ?? ""].filter(Boolean).join(" ");
    const backText = [c ? (c.backward ?? 0).toLocaleString("en-US") : "", r.backwardName?.trim() ?? ""].filter(Boolean).join(" ");
    const tip = 8 * unit + arrow;
    const away = (text: string) => {
      const box = labelSize(text, true);
      return tip + 6 * unit + Math.abs(nx) * (box.w / 2) + Math.abs(ny) * (box.h / 2);
    };
    const fwdAt = { x: mid.x + nx * away(fwdText), y: mid.y + ny * away(fwdText) };
    const backAt = { x: mid.x - nx * away(backText), y: mid.y - ny * away(backText) };
    return (
      <g key={r.id}>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#16181d" strokeWidth={stroke + 3 * unit} strokeLinecap="round" opacity={0.85} />
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={stroke} strokeLinecap="round" />
        {[1, -1].map((sign) => {
          const fill = sign === 1 ? colors.forward : colors.backward;
          const ux = -ny;
          const uy = nx;
          const head = 10 * unit;
          const half = 7 * unit;
          const tx = mid.x + sign * nx * tip;
          const ty = mid.y + sign * ny * tip;
          const bx = tx - sign * nx * head;
          const by = ty - sign * ny * head;
          const pts = `${tx},${ty} ${bx + ux * half},${by + uy * half} ${bx - ux * half},${by - uy * half}`;
          const shaft = `M ${mid.x + sign * nx * 6 * unit} ${mid.y + sign * ny * 6 * unit} L ${bx} ${by}`;
          return (
            <g key={sign} pointerEvents="none">
              <path d={shaft} stroke="white" strokeWidth={7 * unit} strokeLinecap="round" />
              <polygon points={pts} fill="white" stroke="white" strokeWidth={3 * unit} strokeLinejoin="round" />
              <path d={shaft} stroke={fill} strokeWidth={4 * unit} strokeLinecap="round" />
              <polygon points={pts} fill={fill} />
            </g>
          );
        })}
        {fwdText && label(fwdText, fwdAt, colors.forward, "f", true)}
        {backText && label(backText, backAt, colors.backward, "b", true)}
        {editable && (
          <>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="transparent"
              strokeWidth={hitR * 1.4}
              style={{ cursor: "move", touchAction: "none" }}
              onPointerDown={(e) => begin(e, { kind: "line", id: r.id })}
            />
            {(["a", "b"] as const).map((k) => {
              const p = k === "a" ? a : b;
              return (
                <g key={k} style={{ cursor: "grab", touchAction: "none" }} onPointerDown={(e) => begin(e, { kind: k, id: r.id })}>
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
          style={editable ? { cursor: "move", touchAction: "none" } : undefined}
          onPointerDown={editable ? (e) => begin(e, { kind: "area", id: r.id }) : undefined}
        />
        {label(c ? `${r.name}: ${c.entered ?? 0}` : r.name, { x: cx, y: cy }, color, "n")}
        {editable &&
          pts.map((p, i) => (
            <g key={i} style={{ cursor: "grab", touchAction: "none" }} onPointerDown={(e) => begin(e, { kind: "vertex", id: r.id, index: i })}>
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
        {boxes?.map((bx, i) => (
          <g key={`box-${i}`} pointerEvents="none">
            <rect
              x={bx.x * W}
              y={bx.y * H}
              width={bx.w * W}
              height={bx.h * H}
              fill="none"
              stroke={bx.color ?? "rgba(255,255,255,0.9)"}
              strokeWidth={(bx.color ? 2.5 : 1.5) * unit}
            />
            <text x={bx.x * W + 3 * unit} y={bx.y * H - 4 * unit} fontSize={11 * unit} fontWeight={600} fill={bx.color ?? "white"} stroke="black" strokeWidth={0.6 * unit} paintOrder="stroke">
              {bx.label}
            </text>
          </g>
        ))}
        {regions.map((r, i) => (r.kind === "line" ? renderLine(r, i) : renderArea(r, i)))}
      </svg>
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
