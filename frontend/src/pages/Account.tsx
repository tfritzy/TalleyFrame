import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ProgressBar } from "../components/FilePicker";
import { api, errorMessage } from "../lib/api";
import { dateTime, minutes } from "../lib/format";
import { useSession } from "../lib/session";
import type { ApiKey } from "../lib/types";

const ApiKeys = () => {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState("");
  const [error, setError] = useState("");

  const load = () => api<{ keys: ApiKey[] }>("/api/keys").then((data) => setKeys(data.keys)).catch((problem) => setError(errorMessage(problem)));
  useEffect(() => { load(); }, []);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      const result = await api<{ key: string }>("/api/keys", { method: "POST", json: { name: name || "API key" } });
      setCreated(result.key);
      setName("");
      load();
    } catch (problem) {
      setError(errorMessage(problem));
    }
  };

  const revoke = async (key: ApiKey) => {
    if (!window.confirm(`Revoke "${key.name}"? Anything using it will stop working.`)) return;
    try { await api(`/api/keys/${key.id}`, { method: "DELETE" }); load(); } catch (problem) { setError(errorMessage(problem)); }
  };

  return (
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>API keys</h2><Link to="/docs" className="small">How to use the API</Link></div>
      <p className="muted small">Keys work on every plan and use the same minutes as the site.</p>
      {created && (
        <div className="notice">
          <div className="small">Copy this key now. It won't be shown again.</div>
          <pre style={{ margin: "8px 0 0", userSelect: "all" }}>{created}</pre>
        </div>
      )}
      <form className="row" onSubmit={create} style={{ margin: "12px 0" }}>
        <input aria-label="Key name" placeholder="Name, like Warehouse camera" value={name} maxLength={60} onChange={(event) => setName(event.target.value)} style={{ flex: 1, minWidth: 200 }} />
        <button className="button">Create key</button>
      </form>
      {error && <p className="error">{error}</p>}
      {keys.length > 0 && (
        <table className="table">
          <thead><tr><th>Name</th><th>Starts with</th><th>Created</th><th>Last used</th><th /></tr></thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key.id}>
                <td>{key.name}</td>
                <td><code>{key.prefix}…</code></td>
                <td>{dateTime(key.created_at)}</td>
                <td>{key.last_used_at ? dateTime(key.last_used_at) : "Never"}</td>
                <td className="num"><button type="button" className="button small danger" onClick={() => revoke(key)}>Revoke</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

export const Account = () => {
  const { user, config, refresh } = useSession();
  const [params] = useSearchParams();
  const [packs, setPacks] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (params.get("checkout") === "success" || params.get("minutes") === "success") refresh();
  }, [params, refresh]);

  if (!user || !config) return null;
  const { plan, usage } = user;
  const paid = plan.price_usd_month > 0;

  const go = async (path: string, json?: unknown) => {
    setBusy(true);
    setError("");
    try {
      const { url } = await api<{ url: string }>(path, { method: "POST", json });
      window.location.href = url;
    } catch (problem) {
      setError(errorMessage(problem));
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <h1>Account</h1>
      {params.get("checkout") === "success" && <p className="notice">Thanks! Your plan is active. It can take a few seconds to show here.</p>}
      {params.get("minutes") === "success" && <p className="notice">Thanks! Your extra minutes have been added.</p>}
      {error && <p className="error">{error}</p>}
      <div className="grid grid-2">
        <div className="card">
          <h2>Plan</h2>
          <div className="price">{plan.name}{paid && <small> ${plan.price_usd_month} a month</small>}</div>
          <p className="muted">
            {plan.monthly_minutes.toLocaleString()} minutes a month.
            {user.subscription_status && user.subscription_status !== "active" ? ` Subscription status: ${user.subscription_status.replace(/_/g, " ")}.` : ""}
            {user.current_period_end ? ` Renews ${dateTime(user.current_period_end)}.` : ""}
          </p>
          <div className="row">
            {!paid && <Link className="button primary" to="/pricing">See plans</Link>}
            {user.has_billing_account && <button type="button" className="button" disabled={busy} onClick={() => go("/api/billing/portal")}>Manage billing</button>}
          </div>
          <p className="hint">Signed in as {user.email}.</p>
        </div>
        <div className="card">
          <h2>This month</h2>
          <ProgressBar value={Math.min(1, usage.used_seconds / Math.max(1, usage.limit_seconds))} label={`${minutes(usage.used_seconds)} of ${minutes(usage.limit_seconds)} minutes used`} />
          <table className="table" style={{ marginTop: 12 }}>
            <tbody>
              <tr><td>Used</td><td className="num">{minutes(usage.used_seconds)}</td></tr>
              <tr><td>Running now</td><td className="num">{minutes(usage.reserved_seconds)}</td></tr>
              <tr><td>Extra minutes left</td><td className="num">{minutes(usage.extra_seconds)}</td></tr>
            </tbody>
          </table>
          {paid && config.minute_packs_enabled && (
            <div className="row" style={{ marginTop: 12 }}>
              <select aria-label="Packs" value={packs} onChange={(event) => setPacks(Number(event.target.value))} style={{ width: "auto" }}>
                {[1, 2, 3, 4, 5, 10].map((count) => (
                  <option key={count} value={count}>{(count * config.minute_pack.minutes).toLocaleString()} minutes for ${count * config.minute_pack.price_usd}</option>
                ))}
              </select>
              <button type="button" className="button" disabled={busy} onClick={() => go("/api/billing/minutes", { packs })}>Buy extra minutes</button>
            </div>
          )}
        </div>
      </div>
      <ApiKeys />
    </div>
  );
};
