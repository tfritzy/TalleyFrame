"use client";

import { SUGGESTIONS } from "@/lib/core/targets";
import { TargetIcon } from "./target-icon";

interface Props {
  value: string[];
  seen?: Map<string, number> | null;
  onChange: (value: string[]) => void;
}

export const TargetPicker = ({ value, seen, onChange }: Props) => {
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="grid grid-cols-4 gap-2" role="group" aria-label="Common things to count">
        {SUGGESTIONS.map((s) => {
          const on = value.includes(s.value);
          const n = seen?.get(s.value) ?? 0;
          return (
            <button
              key={s.value}
              type="button"
              aria-pressed={on}
              aria-label={seen ? `${s.label}, ${n} seen in the preview` : undefined}
              onClick={() => toggle(s.value)}
              className={`relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors sm:text-sm ${
                on ? "border-accent bg-accent text-white" : "border-gray-300 bg-white text-gray-800 hover:bg-gray-50"
              }`}
            >
              <TargetIcon value={s.value} className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
              {s.label}
              {seen && n > 0 && (
                <span className={`absolute right-1.5 top-1 text-xs tabular-nums ${on ? "text-white/80" : "text-gray-500"}`}>{n}</span>
              )}
            </button>
          );
        })}
    </div>
  );
};
