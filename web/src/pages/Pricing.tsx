import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { Plan } from "../api/types";
import { CheckIcon } from "../components/icons";
import { PageHeader } from "../components/Layout";
import { Loading, Notice } from "../components/ui";
import { useApp } from "../lib/app-state";
import { formatLimit, formatMoney, formatMoneyExact, formatMultiplier } from "../lib/format";
import { useTitle } from "../lib/hooks";

const features = (plan: Plan, extraCents: number): string[] => {
  const list = [
    `${plan.monthly_minutes.toLocaleString("en-US")} minutes of video a month`,
    `Videos up to ${formatLimit(plan.max_video_seconds)} long`,
    plan.streams ? `Live streams, up to ${formatLimit(plan.max_stream_minutes * 60)} each` : "Uploaded videos",
    `Results kept for ${plan.retention_days} days`,
    plan.concurrent_jobs > 1 ? `${plan.concurrent_jobs} counts at once` : "1 count at a time",
    "API access",
  ];
  if (plan.extra_minutes) list.push(`Extra minutes at ${formatMoneyExact(extraCents)} each`);
  return list;
};

export const Pricing = () => {
  useTitle("Pricing");
  const { config, user } = useApp();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!config) return <Loading label="Loading pricing" />;
  const m = config.multipliers;
  const ppv = config.pay_per_video;

  const choose = async (plan: Plan) => {
    if (plan.id === "free") {
      navigate(user ? "/new" : "/login?next=/new");
      return;
    }
    if (!user) {
      navigate(`/login?next=${encodeURIComponent("/pricing")}`);
      return;
    }
    setBusy(plan.id);
    setError(null);
    try {
      const { url } = await api.subscribe(plan.id);
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout couldn't be opened.");
      setBusy(null);
    }
  };

  const label = (plan: Plan) => {
    if (user?.plan === plan.id) return "Current plan";
    if (plan.id === "free") return user ? "Start a count" : "Get started";
    return user && user.plan !== "free" ? `Switch to ${plan.name}` : `Choose ${plan.name}`;
  };

  return (
    <div className="container page">
      <PageHeader title="Pricing">
        <p className="muted">Pay for the minutes of video you count. Cancel any time.</p>
      </PageHeader>
      {error && (
        <div className="page-notice">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <div className="plan-grid">
        {config.plans.map((plan) => (
          <section key={plan.id} className={`card plan${plan.id === "starter" ? " plan-featured" : ""}`} aria-labelledby={`plan-${plan.id}`}>
            <div className="plan-head">
              <h2 id={`plan-${plan.id}`}>{plan.name}</h2>
              <p className="plan-price">
                <span className="num">{formatMoney(plan.price_cents)}</span>
                <span className="muted small">{plan.price_cents ? "/month" : " forever"}</span>
              </p>
            </div>
            <ul className="feature-list">
              {features(plan, config.extra_minute_cents).map((f) => (
                <li key={f}>
                  <CheckIcon width={16} height={16} />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={`btn btn-block ${plan.id === "starter" ? "btn-primary" : ""}`}
              disabled={busy !== null || user?.plan === plan.id}
              onClick={() => choose(plan)}
            >
              {busy === plan.id ? "Opening checkout…" : label(plan)}
            </button>
          </section>
        ))}
        <section className="card plan" aria-labelledby="plan-once">
          <div className="plan-head">
            <h2 id="plan-once">One video</h2>
            <p className="plan-price">
              <span className="num">{formatMoneyExact(ppv.cents_per_minute)}</span>
              <span className="muted small">/video minute</span>
            </p>
          </div>
          <ul className="feature-list">
            <li>
              <CheckIcon width={16} height={16} />
              <span>No account needed</span>
            </li>
            <li>
              <CheckIcon width={16} height={16} />
              <span>{formatMoney(ppv.minimum_cents)} minimum per video</span>
            </li>
            <li>
              <CheckIcon width={16} height={16} />
              <span>Videos up to {formatLimit(ppv.max_video_seconds)} long</span>
            </li>
            <li>
              <CheckIcon width={16} height={16} />
              <span>Results link sent by email, kept {ppv.retention_days} days</span>
            </li>
            <li>
              <CheckIcon width={16} height={16} />
              <span>Automatic refund if processing fails</span>
            </li>
          </ul>
          <Link className="btn btn-block" to="/new">
            Upload a video
          </Link>
        </section>
      </div>

      <div className="pricing-details">
        <section aria-labelledby="mult-title" className="stack">
          <h2 id="mult-title" className="section-subtitle">
            How minutes are counted
          </h2>
          <p className="muted">
            One minute of video uses one minute from your plan. Some settings do more work per frame, so they use minutes faster.
            You always see the total before a count starts.
          </p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Setting</th>
                  <th scope="col" className="num">
                    Minutes per video minute
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Everyday objects</td>
                  <td className="num">{formatMultiplier(m.everyday)}</td>
                </tr>
                <tr>
                  <td>Describe it</td>
                  <td className="num">{formatMultiplier(m.describe)}</td>
                </tr>
                <tr>
                  <td>Broad catalog, up to {m.broad_narrow_max_types} types picked</td>
                  <td className="num">{formatMultiplier(m.broad_narrowed)}</td>
                </tr>
                <tr>
                  <td>Broad catalog, all types</td>
                  <td className="num">{formatMultiplier(m.broad_full)}</td>
                </tr>
                <tr>
                  <td>High detail</td>
                  <td className="num">{formatMultiplier(m.detail_high)} on top</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="small subtle">
            Example: a 10 minute video in High detail with all broad catalog types uses{" "}
            {10 * m.broad_full * m.detail_high} minutes. One-video payments use the same multipliers.
          </p>
        </section>
        <section aria-labelledby="pricing-faq" className="stack">
          <h2 id="pricing-faq" className="section-subtitle">
            Common questions
          </h2>
          <dl className="faq faq-compact">
            <div className="faq-item">
              <dt>What if I run out of minutes?</dt>
              <dd className="muted">
                On Starter and Pro you can buy extra minutes at {formatMoneyExact(config.extra_minute_cents)} each, in packs. On Free,
                upgrade or pay for a single video.
              </dd>
            </div>
            <div className="faq-item">
              <dt>Do unused minutes roll over?</dt>
              <dd className="muted">Plan minutes reset each billing period. Extra minutes you buy stay until you use them.</dd>
            </div>
            <div className="faq-item">
              <dt>Does redrawing lines cost anything?</dt>
              <dd className="muted">No. Lines and zones are applied to results you already have, as often as you like.</dd>
            </div>
            <div className="faq-item">
              <dt>What if a count fails?</dt>
              <dd className="muted">Minutes are returned to your plan, and one-video payments are refunded automatically.</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
};
