"use client";

import { useId, useMemo, useState } from "react";
import { SUGGESTIONS, resolveTarget, suggest } from "@/lib/core/targets";
import { capitalize } from "@/lib/core/text";
import { TargetIcon } from "./target-icon";
import { inputClass } from "./ui";

interface Props {
  value: string[];
  seen?: Map<string, number> | null;
  onChange: (value: string[]) => void;
}

const isBeta = (input: string): boolean => resolveTarget(input).some((t) => t.source !== "everyday");

export const TargetPicker = ({ value, seen, onChange }: Props) => {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const options = useMemo(() => suggest(query).filter((o) => !value.includes(o)), [query, value]);
  const chipValues = new Set(SUGGESTIONS.map((s) => s.value));
  const extras = value.filter((v) => !chipValues.has(v));

  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const add = (v: string) => {
    const typed = v.trim().toLowerCase();
    const resolved = resolveTarget(typed);
    const text = resolved.length === 1 && chipValues.has(resolved[0].label) ? resolved[0].label : typed;
    if (!text || value.includes(text) || value.length >= 10) {
      setQuery("");
      return;
    }
    onChange([...value, text]);
    setQuery("");
    setActive(0);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Common things to count">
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
              className={`inline-flex h-10 items-center gap-1.5 rounded-full border pl-3 pr-3.5 text-sm font-medium transition-colors ${
                on ? "border-accent bg-accent text-white" : "border-gray-300 bg-white text-gray-800 hover:bg-gray-50"
              }`}
            >
              <TargetIcon value={s.value} className="h-5 w-5 shrink-0" />
              {s.label}
              {seen && n > 0 && <span className={`ml-1.5 tabular-nums ${on ? "text-white/80" : "text-gray-500"}`}>{n}</span>}
            </button>
          );
        })}
      </div>
      {seen && <p className="text-sm text-gray-600">{seen.size > 0 ? "Numbers show how many of each the preview spotted." : "The preview didn’t spot any of these. Pick what you want to count."}</p>}
      {extras.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {extras.map((v) => (
            <span key={v} className="inline-flex h-9 items-center gap-1 rounded-full border border-accent bg-accent-soft pl-3.5 pr-1 text-sm font-medium text-gray-900">
              {capitalize(v)}
              {isBeta(v) && <span className="ml-1 rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold uppercase text-gray-600">Beta</span>}
              <button type="button" onClick={() => toggle(v)} className="rounded-full p-1.5 text-gray-600 hover:bg-white" aria-label={`Remove ${v}`}>
                <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
                  <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <label htmlFor={`${listId}-input`} className="sr-only">
          Something else to count
        </label>
        <input
          id={`${listId}-input`}
          className={inputClass}
          placeholder="Something else? Type it, like forklift or deer"
          value={query}
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(options.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              add(options[active] ?? query);
            }
          }}
        />
        {query.trim().length >= 2 && (
          <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border border-gray-200 bg-white py-1 shadow-lg">
            {options.map((o, i) => (
              <li key={o} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm ${i === active ? "bg-gray-100" : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => add(o)}
                >
                  <span>{capitalize(o)}</span>
                  {isBeta(o) && <span className="text-xs text-gray-500">Beta</span>}
                </button>
              </li>
            ))}
            {!options.some((o) => o === query.trim().toLowerCase()) && (
              <li role="option" aria-selected={options.length === active}>
                <button type="button" className="w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100" onClick={() => add(query)}>
                  Count “{query.trim()}” <span className="text-xs text-gray-500">Beta</span>
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      {value.some(isBeta) && (
        <p className="text-sm text-gray-600">
          Things outside our standard list use our open model, which is in beta. Check the boxes in the preview before you start.
        </p>
      )}
    </div>
  );
};
