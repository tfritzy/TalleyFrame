"use client";

import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { formatDuration } from "@/lib/core/plans";

interface Props {
  duration: number;
  start: number;
  end: number;
  onChange: (start: number, end: number, moved: "start" | "end") => void;
}

const MIN_SPAN = 1;

export const TrimSlider = ({ duration, start, end, onChange }: Props) => {
  const track = useRef<HTMLDivElement>(null);
  const toTime = (clientX: number): number => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.min(duration, Math.max(0, ((clientX - rect.left) / rect.width) * duration));
  };
  const set = (which: "start" | "end", t: number) => {
    if (which === "start") onChange(Math.min(Math.max(0, t), end - MIN_SPAN), end, "start");
    else onChange(start, Math.max(Math.min(duration, t), start + MIN_SPAN), "end");
  };
  const grab = (e: ReactPointerEvent<HTMLButtonElement>, which: "start" | "end") => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => set(which, toTime(ev.clientX));
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const step = Math.max(1, Math.round(duration / 100));
  const keys = (which: "start" | "end") => (e: KeyboardEvent) => {
    const value = which === "start" ? start : end;
    const delta = e.key === "ArrowLeft" || e.key === "ArrowDown" ? -step : e.key === "ArrowRight" || e.key === "ArrowUp" ? step : 0;
    if (delta !== 0) {
      e.preventDefault();
      set(which, value + delta * (e.shiftKey ? 10 : 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      set(which, 0);
    } else if (e.key === "End") {
      e.preventDefault();
      set(which, duration);
    }
  };
  const pct = (t: number) => `${(t / duration) * 100}%`;
  const handle = "absolute top-1/2 h-8 w-5 -translate-x-1/2 -translate-y-1/2 rounded-md border border-gray-400 bg-white shadow-sm touch-none focus-visible:ring-2 focus-visible:ring-accent";
  return (
    <div className="px-2.5">
      <div ref={track} className="relative h-10">
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-gray-200" />
        <div className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-accent" style={{ left: pct(start), width: `${((end - start) / duration) * 100}%` }} />
        <button
          type="button"
          className={handle}
          style={{ left: pct(start) }}
          role="slider"
          aria-label="Start of the part to count"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(start)}
          aria-valuetext={formatDuration(start)}
          onPointerDown={(e) => grab(e, "start")}
          onKeyDown={keys("start")}
        >
          <span className="mx-auto block h-3 w-0.5 bg-gray-400" />
        </button>
        <button
          type="button"
          className={handle}
          style={{ left: pct(end) }}
          role="slider"
          aria-label="End of the part to count"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(end)}
          aria-valuetext={formatDuration(end)}
          onPointerDown={(e) => grab(e, "end")}
          onKeyDown={keys("end")}
        >
          <span className="mx-auto block h-3 w-0.5 bg-gray-400" />
        </button>
      </div>
    </div>
  );
};
