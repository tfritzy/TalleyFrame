import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import { dollars, multiplierLabel } from "../lib/format";
import { useSession } from "../lib/session";
import { useModels } from "./Dashboard";

export const Pricing = () => {
  const { config, user } = useSession();
  const [params] = useSearchParams();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const models = useModels();
  if (!config) return <p className="muted">Loading…</p>;

  const subscribe = async (plan: string) => {
    setBusy(plan);
    setError("");
    try {
      const { url } = await api<{ url: string }>("/api/billing/checkout", { method: "POST", json: { plan } });
      window.location.href = url;
    } catch (problem) {
      setError(errorMessage(problem));
      setBusy("");
    }
  };

  const high = config.detail_levels.high;
  const single = config.single_video;

  return (
    <div className="stack">
      <div>
        <h1>Pricing</h1>
        <p className="muted">Plans are billed by minutes of video. The API works on every plan.</p>
        {params.get("checkout") === "cancelled" && <p className="notice">Checkout was cancelled, so nothing was charged.</p>}
        {error && <p className="error">{error}</p>}
      </div>
      <div className="grid grid-3">
        {config.plans.map((plan) => {
          const current = user?.plan.id === plan.id;
          return (
            <div key={plan.id} className={`card plan-card ${plan.id === "starter" ? "featured" : ""}`}>
              <h3>{plan.name}</h3>
              <div className="price">{plan.price_usd_month === 0 ? "Free" : `$${plan.price_usd_month}`}<small>{plan.price_usd_month ? " a month" : ""}</small></div>
              <div className="muted">{plan.monthly_minutes.toLocaleString()} minutes of video a month</div>
              <ul>
                {plan.highlights.map((line) => <li key={line}>{line}</li>)}
                <li>Videos up to {plan.max_video_minutes} minute{plan.max_video_minutes === 1 ? "" : "s"} and {plan.max_upload_mb >= 1024 ? `${plan.max_upload_mb / 1024} GB` : `${plan.max_upload_mb} MB`}</li>
                <li>Results kept for {plan.retention_days} days</li>
              </ul>
              {current ? (
                <span className="badge accent">Your plan</span>
              ) : plan.price_usd_month === 0 ? (
                !user && <Link className="button" to="/login">Start free</Link>
              ) : user ? (
                <button className="button primary" disabled={!config.billing_enabled || busy !== ""} onClick={() => subscribe(plan.id)}>
                  {busy === plan.id ? "Opening checkout…" : `Choose ${plan.name}`}
                </button>
              ) : (
                <Link className="button primary" to={`/login?next=${encodeURIComponent("/pricing")}`}>Sign in to choose</Link>
              )}
            </div>
          );
        })}
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h3>One video, no subscription</h3>
          <p className="muted">
            {single.cents_per_minute} cents a minute of video, with a {dollars(single.minimum_cents)} minimum. You see the price before paying, and results are kept for {single.retention_days} days. If a count fails, the payment is refunded.
          </p>
          <Link className="button" to="/single">Count one video</Link>
        </div>
        <div className="card">
          <h3>Extra minutes</h3>
          <p className="muted">On Starter and Pro, add {config.minute_pack.minutes} minutes for ${config.minute_pack.price_usd}. They don't expire while your plan is active.</p>
        </div>
      </div>

      <div className="card">
        <h3>How minutes are counted</h3>
        <table className="table">
          <thead><tr><th>Setting</th><th className="num">Minutes used per minute of video</th></tr></thead>
          <tbody>
            {models.flatMap((model) => {
              if (model.narrow_max_classes > 0) {
                return [
                  <tr key={`${model.id}-narrow`}><td>{model.name}, up to {model.narrow_max_classes} types picked</td><td className="num">{multiplierLabel(model.narrow_multiplier)}</td></tr>,
                  <tr key={model.id}><td>{model.name}, more than {model.narrow_max_classes} types</td><td className="num">{multiplierLabel(model.minute_multiplier)}</td></tr>,
                ];
              }
              return [<tr key={model.id}><td>{model.name}</td><td className="num">{multiplierLabel(model.minute_multiplier)}</td></tr>];
            })}
            <tr><td>Detail set to High</td><td className="num">times {multiplierLabel(high?.multiplier ?? 3)}</td></tr>
          </tbody>
        </table>
        <p className="hint">Use High detail for small or faraway things, like cars far down a highway. Video resolution doesn't change the price.</p>
      </div>
    </div>
  );
};
