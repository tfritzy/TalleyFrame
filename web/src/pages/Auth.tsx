import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { Loading, Notice } from "../components/ui";
import { useApp } from "../lib/app-state";
import { useTitle } from "../lib/hooks";

const safeNext = (value: string | null): string => (value && value.startsWith("/") && !value.startsWith("//") ? value : "/dashboard");

export const Login = () => {
  useTitle("Sign in");
  const { user, userLoaded } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (userLoaded && user) navigate(next, { replace: true });
  }, [userLoaded, user, next, navigate]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login(email.trim(), next);
      setSent(email.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "The sign-in link couldn't be sent.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container page auth-page">
      <div className="card card-body auth-card stack">
        {sent ? (
          <>
            <h1>Check your email</h1>
            <p className="muted">
              We sent a sign-in link to <strong>{sent}</strong>. It works once and expires in 20 minutes.
            </p>
            <p className="small subtle">
              Nothing there? Check your spam folder, or{" "}
              <button type="button" className="link-btn" onClick={() => setSent(null)}>
                try another address
              </button>
              .
            </p>
          </>
        ) : (
          <>
            <h1>Sign in or create an account</h1>
            <p className="muted">Enter your email and we'll send you a link. No password needed.</p>
            <form className="stack" onSubmit={submit}>
              <div className="field">
                <label className="field-label" htmlFor="email">
                  Email
                </label>
                <input
                  id="email"
                  className="input"
                  type="email"
                  autoComplete="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {error && <Notice tone="error">{error}</Notice>}
              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
                {busy ? "Sending…" : "Email me a sign-in link"}
              </button>
            </form>
            <p className="small subtle">
              By continuing you agree to the <Link to="/terms">terms</Link> and <Link to="/privacy">privacy policy</Link>.
            </p>
          </>
        )}
      </div>
    </div>
  );
};

export const Verify = () => {
  useTitle("Signing in");
  const { setUser } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token");
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) {
      setError("This sign-in link is incomplete.");
      return;
    }
    api
      .verify(token)
      .then(({ user, next }) => {
        setUser(user);
        navigate(safeNext(next), { replace: true });
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "This sign-in link didn't work."));
  }, [token, setUser, navigate]);

  if (!error) return <Loading label="Signing you in" />;
  return (
    <div className="container page auth-page">
      <div className="card card-body auth-card stack">
        <h1>That link didn't work</h1>
        <p className="muted">{error} Sign-in links work once and expire after 20 minutes.</p>
        <Link className="btn btn-primary btn-block" to="/login">
          Send a new link
        </Link>
      </div>
    </div>
  );
};
