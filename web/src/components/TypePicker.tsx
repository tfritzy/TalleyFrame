import { useId, useMemo, useRef, useState } from "react";
import { CloseIcon } from "./icons";

interface TypePickerProps {
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  label: string;
  max?: number;
}

const MAX_RESULTS = 40;

export const TypePicker = ({ options, selected, onChange, placeholder, label, max = 200 }: TypePickerProps) => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const chosen = new Set(selected);
    const pool = options.filter((o) => !chosen.has(o));
    if (!q) return pool.slice(0, MAX_RESULTS);
    const starts: string[] = [];
    const contains: string[] = [];
    for (const o of pool) {
      const lower = o.toLowerCase();
      if (lower.startsWith(q)) starts.push(o);
      else if (lower.includes(q)) contains.push(o);
      if (starts.length >= MAX_RESULTS) break;
    }
    return [...starts, ...contains].slice(0, MAX_RESULTS);
  }, [options, selected, query]);

  const add = (value: string) => {
    if (selected.length >= max || selected.includes(value)) return;
    onChange([...selected, value]);
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(matches.length - 1, a + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (event.key === "Enter") {
      if (open && matches[active]) {
        event.preventDefault();
        add(matches[active]);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
    } else if (event.key === "Backspace" && !query && selected.length) {
      onChange(selected.slice(0, -1));
    }
  };

  return (
    <div className="type-picker">
      {selected.length > 0 && (
        <ul className="chips" aria-label={`Selected ${label}`}>
          {selected.map((item) => (
            <li key={item} className="chip">
              <span>{item}</span>
              <button type="button" aria-label={`Remove ${item}`} onClick={() => onChange(selected.filter((s) => s !== item))}>
                <CloseIcon width={14} height={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="combo">
        <label htmlFor={inputId} className="visually-hidden">
          {label}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          className="input"
          role="combobox"
          aria-expanded={open && matches.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
          placeholder={selected.length >= max ? `You've picked ${max} types` : placeholder}
          disabled={selected.length >= max}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          autoComplete="off"
        />
        {open && matches.length > 0 && (
          <ul id={listId} role="listbox" className="combo-list">
            {matches.map((m, i) => (
              <li
                key={m}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? "is-active" : undefined}
                onMouseDown={(e) => {
                  e.preventDefault();
                  add(m);
                }}
                onMouseEnter={() => setActive(i)}
              >
                {m}
              </li>
            ))}
          </ul>
        )}
        {open && query.trim() && matches.length === 0 && (
          <p className="combo-empty small subtle">No types match "{query.trim()}". Try "Describe it" instead.</p>
        )}
      </div>
    </div>
  );
};
