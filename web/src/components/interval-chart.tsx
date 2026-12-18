"use client";

import { useEffect, useRef, useState } from "react";

export interface ChartBin {
  label: string;
  total: number;
  parts: { name: string; value: number; color?: string }[];
}

interface Props {
  bins: ChartBin[];
  unit: string;
  height?: number;
  title: string;
}

const niceMax = (value: number): number => {
  if (value <= 10) return Math.max(2, Math.ceil(value / 2) * 2);
  const pow = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 5, 10]) {
    if (m * pow >= value) return m * pow;
  }
  return 10 * pow;
};

export const IntervalChart = ({ bins, unit, height = 220, title }: Props) => {
  const [hover, setHover] = useState<number | null>(null);
  const figureRef = useRef<HTMLElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = figureRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const H = height;
  const left = 36;
  const bottom = 26;
  const top = 10;
  const plotW = W - left - 8;
  const plotH = H - top - bottom;
  const max = niceMax(Math.max(0, ...bins.map((b) => b.total)));
  const ticks = [0, max / 2, max];
  const slot = plotW / Math.max(1, bins.length);
  const gap = Math.min(2, slot * 0.2);
  const barW = Math.max(1, Math.min(56, slot - gap));
  const labelEvery = Math.max(1, Math.ceil(bins.length / Math.max(2, Math.floor(plotW / 90))));
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const active = hover !== null ? bins[hover] : null;

  return (
    <figure ref={figureRef} className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="block w-full select-none"
        role="img"
        aria-label={title}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W - 8} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth={1} />
            <text x={left - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#6b7280">
              {Number.isInteger(t) ? t : t.toFixed(1)}
            </text>
          </g>
        ))}
        {bins.map((b, i) => {
          const x = left + i * slot + (slot - barW) / 2;
          const h = Math.max(b.total > 0 ? 1 : 0, (b.total / max) * plotH);
          const r = Math.min(4, barW / 2, h);
          const yTop = top + plotH - h;
          return (
            <g key={i}>
              {h > 0 &&
                (() => {
                  const colored = b.parts.filter((p) => p.value > 0 && p.color);
                  const dim = hover !== null && hover !== i;
                  if (colored.length === 0) {
                    return (
                      <path
                        d={`M${x},${top + plotH} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${top + plotH} Z`}
                        fill="#16181d"
                        opacity={dim ? 0.35 : 1}
                      />
                    );
                  }
                  let base = top + plotH;
                  return colored.map((p) => {
                    const ph = (p.value / max) * plotH;
                    base -= ph;
                    return <rect key={p.name} x={x} y={base} width={barW} height={Math.max(0.5, ph - 0.75)} fill={p.color} opacity={dim ? 0.35 : 1} />;
                  });
                })()}
              {i % labelEvery === 0 && (
                <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="#6b7280">
                  {b.label}
                </text>
              )}
              <rect x={left + i * slot} y={top} width={slot} height={plotH} fill="transparent" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} />
            </g>
          );
        })}
        <line x1={left} x2={W - 8} y1={top + plotH} y2={top + plotH} stroke="#9ca3af" strokeWidth={1} />
      </svg>
      {active && hover !== null && (
        <div
          className="pointer-events-none absolute top-0 z-10 min-w-36 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm shadow-md"
          style={{
            left: `${((left + (hover + 0.5) * slot) / W) * 100}%`,
            transform: hover > bins.length / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)",
          }}
        >
          <p className="font-medium text-gray-900">{active.label}</p>
          <p className="tabular text-gray-700">
            {active.total.toLocaleString("en-US")} {unit}
          </p>
          {active.parts.length > 1 &&
            active.parts
              .filter((p) => p.value > 0)
              .map((p) => (
                <p key={p.name} className="tabular flex justify-between gap-4 text-xs text-gray-600">
                  <span className="flex items-center gap-1.5">
                    {p.color && <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} aria-hidden="true" />}
                    {p.name}
                  </span>
                  <span>{p.value.toLocaleString("en-US")}</span>
                </p>
              ))}
        </div>
      )}
    </figure>
  );
};
