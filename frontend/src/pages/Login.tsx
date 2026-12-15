import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import { useSession } from "../lib/session";
import type { Account } from "../lib/types";

export const Login = () => {
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const next = params.get("next") ?? "/app";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/request-link", { method: "POST", json: { email, next } });
      setSent(true);
    } catch (problem) {
      setError(errorMessage(problem));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="narrow card">
      <h2>Sign in</h2>
      {sent ? (
        <p>We sent a sign-in link to <strong>{email}</strong>. Open it on this device. It works for 20 minutes.</p>
      ) : (
        <form onSubmit={submit} className="stack">
          <p className="muted">Enter your email and we'll send you a link. No password needed, and new accounts start on the free test run.</p>
          <label className="field">
            <span>Email</span>
            <input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="button primary" disabled={busy}>{busy ? "Sending…" : "Email me a link"}</button>
        </form>
      )}
    </div>
  );
};

export const Verify = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { setUser } = useSession();
  const [error, setError] = useState("");

  useEffect(() => {
    const token = params.get("token");
    const next = params.get("next") ?? "/app";
    if (!token) {
      setError("This link is missing its code.");
      return;
    }
    api<Account>("/api/auth/verify", { method: "POST", json: { token } })
      .then((account) => {
        setUser(account);
        navigate(next.startsWith("/") && !next.startsWith("//") ? next : "/app", { replace: true });
      })
      .catch((problem) => setError(errorMessage(problem)));
  }, [params, navigate, setUser]);

  return (
    <div className="narrow card">
      {error ? (
        <>
          <h2>That link didn't work</h2>
          <p className="error">{error}</p>
          <a className="button" href="/login">Get a new link</a>
        </>
      ) : (
        <p className="muted">Signing you in…</p>
      )}
    </div>
  );
};
