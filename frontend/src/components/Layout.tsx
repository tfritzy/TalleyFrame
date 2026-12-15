import { NavLink, Link, Outlet, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { DemoBanner } from "../demo/DemoBanner";
import { useSession } from "../lib/session";

export const Layout = () => {
  const { config, user, setUser } = useSession();
  const navigate = useNavigate();
  const name = config?.app_name ?? "Tallyframe";

  const signOut = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setUser(null);
    navigate("/");
  };

  return (
    <div className="shell">
      <DemoBanner />
      <header className="topbar">
        <div className="topbar-inner">
          <Link to={user ? "/app" : "/"} className="brand">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={22} height={22} />
            {name}
          </Link>
          <nav className="nav">
            {user && <NavLink to="/app">Videos</NavLink>}
            <NavLink to="/single">Count one video</NavLink>
            <NavLink to="/pricing">Pricing</NavLink>
            <NavLink to="/docs">API</NavLink>
          </nav>
          {user ? (
            <div className="row">
              <NavLink to="/account" className="muted small">{user.email}</NavLink>
              <button type="button" className="button small" onClick={signOut}>Sign out</button>
            </div>
          ) : (
            <Link to="/login" className="button small primary">Sign in</Link>
          )}
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="footer-inner">
          <span>{name} is open source under the AGPL-3.0 license.</span>
          <Link to="/terms">Terms</Link>
          <Link to="/privacy">Privacy</Link>
          {config && <a href={`mailto:${config.support_email}`}>Contact</a>}
        </div>
      </footer>
    </div>
  );
};

export const RequireUser = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useSession();
  if (loading) return <p className="muted">Loading…</p>;
  if (!user) {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    return (
      <div className="narrow card">
        <h2>Please sign in</h2>
        <p className="muted">You need to be signed in to see this page.</p>
        <Link className="button primary" to={`/login?next=${next}`}>Sign in</Link>
      </div>
    );
  }
  return <>{children}</>;
};
