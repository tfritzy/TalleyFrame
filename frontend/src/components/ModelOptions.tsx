import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { multiplierLabel } from "../lib/format";
import type { DetailLevel, ModelInfo, Plan } from "../lib/types";

export interface ModelChoice {
  modelId: string;
  classes: string[];
  prompts: string[];
  detail: string;
  confidence: number;
  annotate: boolean;
}

export const defaultChoice: ModelChoice = {
  modelId: "everyday",
  classes: ["person", "car", "truck", "bus", "bicycle", "motorcycle", "dog", "cat"],
  prompts: [],
  detail: "standard",
  confidence: 0.35,
  annotate: false,
};

const PLAN_ORDER = ["free", "starter", "pro"];

export const planAllows = (plan: Plan | null, model: ModelInfo): boolean =>
  plan === null || PLAN_ORDER.indexOf(plan.id) >= PLAN_ORDER.indexOf(model.min_plan);

export const choiceMultiplier = (model: ModelInfo | undefined, choice: ModelChoice, levels: Record<string, DetailLevel>): number => {
  if (!model) return 1;
  const narrowed = model.narrow_max_classes > 0 && choice.classes.length > 0 && choice.classes.length <= model.narrow_max_classes;
  const base = narrowed ? model.narrow_multiplier : model.minute_multiplier;
  return base * (levels[choice.detail]?.multiplier ?? 1);
};

interface Props {
  models: ModelInfo[];
  plan: Plan | null;
  levels: Record<string, DetailLevel>;
  value: ModelChoice;
  onChange: (value: ModelChoice) => void;
}

export const ModelOptions = ({ models, plan, levels, value, onChange }: Props) => {
  const model = models.find((item) => item.id === value.modelId);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<string[]>([]);
  const [promptText, setPromptText] = useState("");

  useEffect(() => {
    if (!model || model.kind !== "fixed") return;
    const handle = window.setTimeout(() => {
      api<{ classes: string[] }>(`/api/models/${model.id}/classes?q=${encodeURIComponent(query)}&limit=40`)
        .then((data) => setMatches(data.classes))
        .catch(() => setMatches([]));
    }, 150);
    return () => window.clearTimeout(handle);
  }, [model, query]);

  const multiplier = useMemo(() => choiceMultiplier(model, value, levels), [model, value, levels]);
  const narrowLimit = model?.narrow_max_classes ?? 0;

  const pickModel = (next: ModelInfo) => {
    onChange({ ...value, modelId: next.id, classes: next.kind === "fixed" ? next.default_classes : [], prompts: [] });
    setQuery("");
  };

  const addClass = (name: string) => {
    if (!value.classes.includes(name)) onChange({ ...value, classes: [...value.classes, name] });
    setQuery("");
  };

  const addPrompt = () => {
    const text = promptText.trim();
    if (text && !value.prompts.includes(text) && value.prompts.length < 20) onChange({ ...value, prompts: [...value.prompts, text] });
    setPromptText("");
  };

  return (
    <div className="stack">
      <div>
        <span className="field-title"><strong>What to count with</strong></span>
        <div className="grid grid-3" style={{ marginTop: 8 }}>
          {models.map((item) => {
            const allowed = planAllows(plan, item);
            const on = item.id === value.modelId;
            return (
              <button
                key={item.id}
                type="button"
                className="card"
                style={{ textAlign: "left", cursor: allowed ? "pointer" : "not-allowed", opacity: allowed ? 1 : 0.6, borderColor: on ? "var(--accent)" : undefined, boxShadow: on ? "0 0 0 1px var(--accent)" : undefined, font: "inherit", color: "inherit" }}
                onClick={() => allowed && pickModel(item)}
                aria-pressed={on}
                disabled={!allowed}
              >
                <div className="spread">
                  <strong>{item.name}</strong>
                  <span className={`badge ${item.minute_multiplier > 1 ? "warn" : ""}`}>
                    {item.narrow_max_classes > 0
                      ? `${multiplierLabel(item.narrow_multiplier)} or ${multiplierLabel(item.minute_multiplier)}`
                      : `${multiplierLabel(item.minute_multiplier)} minutes`}
                  </span>
                </div>
                <div className="muted small" style={{ marginTop: 6 }}>{item.description}</div>
                {!allowed && <div className="small" style={{ marginTop: 6 }}>Comes with Starter and Pro.</div>}
              </button>
            );
          })}
        </div>
      </div>

      {model?.kind === "fixed" && (
        <div>
          <label className="field">
            <span>Things to count</span>
            <input type="search" placeholder={`Search ${model.class_count.toLocaleString()} types`} value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          {query && (
            <div className="suggestions" role="listbox">
              {matches.length === 0 && <div className="muted small" style={{ padding: "8px 12px" }}>No matches.</div>}
              {matches.map((name) => (
                <button key={name} type="button" onClick={() => addClass(name)}>{name}</button>
              ))}
            </div>
          )}
          <div className="chips" style={{ marginTop: 10 }}>
            {value.classes.map((name) => (
              <span className="chip" key={name}>
                {name}
                <button type="button" aria-label={`Remove ${name}`} onClick={() => onChange({ ...value, classes: value.classes.filter((item) => item !== name) })}>×</button>
              </span>
            ))}
            {value.classes.length === 0 && <span className="muted small">{model.class_count > 500 ? "Pick at least one type." : "Nothing picked, so every type is counted."}</span>}
          </div>
          {narrowLimit > 0 && (
            <p className="hint">
              Up to {narrowLimit} types count at {multiplierLabel(model.narrow_multiplier)} minutes. More than that uses the full catalog at {multiplierLabel(model.minute_multiplier)}.
            </p>
          )}
        </div>
      )}

      {model?.kind === "prompt" && (
        <div>
          <label className="field">
            <span>Describe what to count</span>
            <div className="row">
              <input type="text" placeholder="red car, shopping cart, person with umbrella" value={promptText} maxLength={60}
                onChange={(event) => setPromptText(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addPrompt(); } }} style={{ flex: 1 }} />
              <button type="button" className="button" onClick={addPrompt}>Add</button>
            </div>
          </label>
          <div className="chips" style={{ marginTop: 10 }}>
            {value.prompts.map((text) => (
              <span className="chip" key={text}>
                {text}
                <button type="button" aria-label={`Remove ${text}`} onClick={() => onChange({ ...value, prompts: value.prompts.filter((item) => item !== text) })}>×</button>
              </span>
            ))}
          </div>
          <p className="hint">Short, plain descriptions work best. Up to 20.</p>
        </div>
      )}

      <div>
        <strong>Detail</strong>
        <div className="row" style={{ marginTop: 8 }}>
          <div className="segmented" role="group" aria-label="Detail">
            {Object.entries(levels).map(([key, level]) => (
              <button key={key} type="button" className={value.detail === key ? "on" : ""} onClick={() => onChange({ ...value, detail: key })}>
                {level.label}{level.multiplier > 1 ? ` (${multiplierLabel(level.multiplier)} minutes)` : ""}
              </button>
            ))}
          </div>
        </div>
        <p className="hint">Use High for small or faraway things, like cars far down a highway.</p>
      </div>

      <label className="field">
        <span>Confidence: {Math.round(value.confidence * 100)}%</span>
        <input type="range" min={0.1} max={0.9} step={0.05} value={value.confidence} onChange={(event) => onChange({ ...value, confidence: Number(event.target.value) })} style={{ width: "100%" }} />
        <div className="hint">Lower finds more but may count a few wrong things. 35% suits most videos.</div>
      </label>

      <label className="row small">
        <input type="checkbox" checked={value.annotate} onChange={(event) => onChange({ ...value, annotate: event.target.checked })} style={{ width: "auto" }} />
        Also make a downloadable video with the boxes drawn on it
      </label>

      <div className="notice small">
        Each minute of video uses <strong>{multiplierLabel(multiplier)}</strong> minutes{multiplier === 1 ? "." : " with these settings."}
      </div>
    </div>
  );
};
