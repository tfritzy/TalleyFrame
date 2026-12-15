import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { Account as AccountData, ApiKey } from "../api/types";
import { PageHeader } from "../components/Layout";
import { Loading, Notice, ProgressBar } from "../components/ui";
import { useApp } from "../lib/app-state";
import { formatDate, formatDateTime, formatLimit, formatMinutes, formatMoney } from "../lib/format";
import { useTitle } from "../lib/hooks";

const message = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Please try again.");

export const AccountPage = () => {
  useTitle("Account");
  const { config, user, setUser } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [account, setAccount] = useState<AccountData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const billingResult = params.get("billing");

  useEffect(() => {
    api
      .account()
      .then(setAccount)
      .catch((err: unknown) => setError(message(err)));
  }, []);

  useEffect(() => {
    if (!account || !location.hash) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [account, location.hash]);

  const go = async (key: string, fn: () => Promise<{ url: string }>) => {
    setBusy(key);
    setActionError(null);
    try {
      const { url } = await fn();
      window.location.assign(url);
    } catch (err) {
      setActionError(message(err));
      setBusy(null);
    }
  };

  if (error) return <div className="container page container-narrow"><Notice tone="error">{error}</Notice></div>;
  if (!account || !config || !user) return <Loading label="Loading account" />;

  const plan = config.plans.find((p) => p.id === account.plan) ?? config.plans[0]!;
  const balance = account.balance;
  const paid = plan.id !== "free";

  return (
    <div className="container page container-narrow">
      <PageHeader title="Account" />
      <div className="stack-lg">
        {billingResult === "subscribed" && <Notice tone="success">Thanks for subscribing. Your new minutes are ready to use.</Notice>}
        {billingResult === "minutes" && <Notice tone="success">Your extra minutes have been added.</Notice>}
        {actionError && <Notice tone="error">{actionError}</Notice>}

        <section className="card" aria-labelledby="plan-title">
          <div className="card-header">
            <h2 id="plan-title" className="card-title">
              Plan
            </h2>
            {account.subscription_status && account.subscription_status !== "active" && (
              <span className="badge">{account.subscription_status.replace(/_/g, " ")}</span>
            )}
          </div>
          <div className="card-body stack">
            <div className="plan-summary">
              <div>
                <p className="plan-name">{plan.name}</p>
                <p className="small muted">
                  {paid ? `${formatMoney(plan.price_cents)} a month · ` : ""}{plan.monthly_minutes.toLocaleString("en-US")} minutes ·
                  videos up to {formatLimit(plan.max_video_seconds)}
                  {account.renews_at ? ` · Renews ${formatDate(account.renews_at)}` : ""}
                </p>
              </div>
              <div className="row">
                {account.has_billing && (
                  <button type="button" className="btn" disabled={busy !== null} onClick={() => go("portal", api.portal)}>
                    {busy === "portal" ? "Opening…" : "Manage billing"}
                  </button>
                )}
                <Link className={paid ? "btn" : "btn btn-primary"} to="/pricing">
                  {paid ? "Change plan" : "Upgrade"}
                </Link>
              </div>
            </div>
            <div className="stack-sm">
              <div className="row-between small">
                <span>Minutes used {balance.period_end ? "this billing period" : "this month"}</span>
                <span className="num">
                  {formatMinutes(balance.plan_used_minutes)} of {formatMinutes(balance.plan_minutes)}
                </span>
              </div>
              <ProgressBar value={balance.plan_used_minutes / Math.max(1, balance.plan_minutes)} label="Minutes used" />
              <p className="small subtle">
                {balance.period_end ? `Resets ${formatDate(balance.period_end)}.` : "Resets on the first of each month."}
              </p>
            </div>
          </div>
        </section>

        <section className="card" id="minutes" aria-labelledby="minutes-title">
          <div className="card-header">
            <h2 id="minutes-title" className="card-title">
              Extra minutes
            </h2>
            <span className="small muted num">{formatMinutes(balance.pack_minutes_left)} left</span>
          </div>
          <div className="card-body stack">
            <p className="small muted">
              Extra minutes are used after your plan's minutes run out. They don't expire while you're on a paid plan.
            </p>
            {paid ? (
              <div className="pack-grid">
                {config.minute_packs.map((pack) => (
                  <div key={pack.id} className="pack">
                    <div>
                      <p className="pack-minutes num">{pack.minutes.toLocaleString("en-US")} minutes</p>
                      <p className="small muted num">{formatMoney(pack.price_cents)}</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy !== null}
                      onClick={() => go(pack.id, () => api.buyMinutes(pack.id))}
                    >
                      {busy === pack.id ? "Opening…" : "Buy"}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <Notice>
                Extra minutes are available on the Starter and Pro plans. <Link to="/pricing">Compare plans</Link>
              </Notice>
            )}
          </div>
        </section>

        <ApiKeys />

        <section className="card" aria-labelledby="profile-title">
          <div className="card-header">
            <h2 id="profile-title" className="card-title">
              Sign-in
            </h2>
          </div>
          <div className="card-body stack">
            <div className="row-between">
              <div>
                <p>{user.email}</p>
                <p className="small subtle">You sign in with a link sent to this address.</p>
              </div>
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  await api.logout().catch(() => undefined);
                  setUser(null);
                  navigate("/");
                }}
              >
                Sign out
              </button>
            </div>
          </div>
        </section>

        <DeleteAccount
          paid={paid}
          onDeleted={() => {
            setUser(null);
            navigate("/");
          }}
        />
      </div>
    </div>
  );
};

const ApiKeys = () => {
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .apiKeys()
      .then(({ keys: list }) => setKeys(list))
      .catch((err: unknown) => setError(message(err)));
  }, []);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.createApiKey(name.trim() || "API key");
      setCreated(result.key);
      setCopied(false);
      setKeys((list) => [result.api_key, ...(list ?? [])]);
      setName("");
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (key: ApiKey) => {
    if (!window.confirm(`Revoke "${key.name}"? Anything using it will stop working.`)) return;
    try {
      await api.revokeApiKey(key.id);
      setKeys((list) => (list ?? []).filter((k) => k.id !== key.id));
    } catch (err) {
      setError(message(err));
    }
  };

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="card" id="api-keys" aria-labelledby="keys-title">
      <div className="card-header">
        <h2 id="keys-title" className="card-title">
          API keys
        </h2>
        <Link className="small" to="/docs">
          API docs
        </Link>
      </div>
      <div className="card-body stack">
        <p className="small muted">Keys use your plan's minutes and limits. Treat them like a password.</p>
        {error && <Notice tone="error">{error}</Notice>}
        {created && (
          <div className="new-key stack-sm" role="status">
            <p className="small">
              <strong>Copy your new key now.</strong> You won't be able to see it again.
            </p>
            <div className="input-row">
              <input className="input mono" readOnly value={created} aria-label="New API key" onFocus={(e) => e.target.select()} />
              <button type="button" className="btn" onClick={copy}>
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        )}
        <form className="input-row" onSubmit={create}>
          <label className="visually-hidden" htmlFor="key-name">
            Key name
          </label>
          <input
            id="key-name"
            className="input"
            placeholder="Key name, e.g. Production server"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn" disabled={busy}>
            {busy ? "Creating…" : "Create key"}
          </button>
        </form>
        {keys === null && !error && <p className="small subtle">Loading keys…</p>}
        {keys && keys.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Key</th>
                  <th scope="col" className="hide-sm">
                    Last used
                  </th>
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id}>
                    <td>{k.name}</td>
                    <td>
                      <code>{k.prefix}…</code>
                    </td>
                    <td className="hide-sm small muted">{k.last_used_at ? formatDateTime(k.last_used_at) : "Never"}</td>
                    <td className="num">
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => revoke(k)}>
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};

const DeleteAccount = ({ paid, onDeleted }: { paid: boolean; onDeleted: () => void }) => {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount();
      onDeleted();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-labelledby="delete-title">
      <div className="card-header">
        <h2 id="delete-title" className="card-title">
          Delete account
        </h2>
      </div>
      <div className="card-body stack">
        <p className="small muted">
          Deletes your videos, results and API keys.{paid ? " Your subscription is canceled and no further charges are made." : ""} This
          can't be undone.
        </p>
        {!open ? (
          <div>
            <button type="button" className="btn btn-danger" onClick={() => setOpen(true)}>
              Delete account
            </button>
          </div>
        ) : (
          <form className="stack-sm" onSubmit={remove}>
            <label className="field-label" htmlFor="confirm-delete">
              Type DELETE to confirm
            </label>
            <div className="input-row">
              <input
                id="confirm-delete"
                className="input"
                value={confirm}
                autoComplete="off"
                onChange={(e) => setConfirm(e.target.value)}
              />
              <button type="submit" className="btn btn-danger" disabled={confirm !== "DELETE" || busy}>
                {busy ? "Deleting…" : "Delete for good"}
              </button>
            </div>
            {error && <Notice tone="error">{error}</Notice>}
          </form>
        )}
      </div>
    </section>
  );
};
