"use client";

import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { videoTime } from "@/lib/core/counting";
import { countOf } from "@/lib/core/text";

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];

export const timelineBin = (duration: number): number => STEPS.find((s) => duration / s <= 60) ?? 7200;

interface Props {
  times: number[];
  duration: number;
  time: number;
  onSeek: (t: number) => void;
  unit: string;
  format?: (t: number) => string;
}

export const Timeline = ({ times, duration, time, onSeek, unit, format = videoTime }: Props) => {
  const ref = useRef<SVGSVGElement>(null);
  const bin = timelineBin(duration);
  const n = Math.max(1, Math.ceil(duration / bin));
  const bins = Array.from({ length: n }, () => 0);
  for (const t of times) bins[Math.min(n - 1, Math.max(0, Math.floor(t / bin)))]++;
  const max = Math.max(1, ...bins);
  const W = 1000;
  const H = 56;
  const slot = W / n;
  const gap = n > 40 ? 1 : 2;
  const current = Math.min(n - 1, Math.floor(time / bin));
  const toTime = (e: ReactPointerEvent) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.max(0, Math.min(duration, ((e.clientX - rect.left) / rect.width) * duration));
  };

  return (
    <div>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="block h-14 w-full cursor-pointer touch-none select-none"
        role="slider"
        tabIndex={0}
        aria-label="Crossings over the video. Pick a moment to jump there."
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={videoTime(time)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          onSeek(toTime(e));
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) onSeek(toTime(e));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") onSeek(Math.min(duration, time + Math.max(1, bin)));
          else if (e.key === "ArrowLeft") onSeek(Math.max(0, time - Math.max(1, bin)));
          else return;
          e.preventDefault();
        }}
      >
        <rect x={0} y={H - 1} width={W} height={1} className="fill-gray-300" />
        {bins.map((v, i) =>
          v === 0 ? null : (
            <rect
              key={i}
              x={i * slot + gap / 2}
              y={H - 1 - Math.max(3, (v / max) * (H - 6))}
              width={Math.max(1, slot - gap)}
              height={Math.max(3, (v / max) * (H - 6))}
              rx={Math.min(2, slot / 4)}
              className={i === current ? "fill-[var(--color-accent)]" : "fill-gray-400"}
            >
              <title>{`${format(i * bin)} to ${format(Math.min(duration, (i + 1) * bin))}: ${countOf(v, unit)}`}</title>
            </rect>
          ),
        )}
        <rect x={(time / Math.max(duration, 0.001)) * W - 1.5} y={0} width={3} height={H} className="fill-gray-900" />
      </svg>
      <div className="tabular mt-1 flex justify-between text-xs text-gray-500" aria-hidden="true">
        <span>{format(0)}</span>
        <span>{format(duration / 2)}</span>
        <span>{format(duration)}</span>
      </div>
    </div>
  );
};
