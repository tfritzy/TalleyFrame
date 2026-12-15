import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../lib/app-state";
import { CloseIcon, MenuIcon } from "./icons";

export const SOURCE_URL = "https://github.com/tfritzy/TalleyFrame";

export const Logo = () => (
  <Link to="/" className="logo" aria-label="Tallyframe home">
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <rect x="1" y="1" width="18" height="18" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M6 6v8M10 6v8M14 6v8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
    <span>Tallyframe</span>
  </Link>
);

const AccountMenu = () => {
  const { user, setUser } = useApp();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) return null;
  const signOut = async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
    navigate("/");
  };
  return (
    <div className="menu" ref={ref}>
      <button
        type="button"
        className="btn btn-ghost account-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="avatar" aria-hidden="true">
          {user.email[0]?.toUpperCase()}
        </span>
        <span className="visually-hidden">Account menu</span>
      </button>
      {open && (
        <div className="menu-list" role="menu">
          <p className="menu-email small subtle">{user.email}</p>
          <Link role="menuitem" to="/account" onClick={() => setOpen(false)}>
            Account and billing
          </Link>
          <Link role="menuitem" to="/account#api-keys" onClick={() => setOpen(false)}>
            API keys
          </Link>
          <button role="menuitem" type="button" onClick={signOut}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
};

export const SiteHeader = () => {
  const { user, userLoaded } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setMobileOpen(false), [location.pathname]);

  return (
    <header className="site-header">
      <div className="container container-wide site-header-inner">
        <Logo />
        <nav className="site-nav" aria-label="Main">
          {user && <NavLink to="/dashboard">Counts</NavLink>}
          <NavLink to="/pricing">Pricing</NavLink>
          <NavLink to="/docs">API</NavLink>
        </nav>
        <div className="spacer" />
        <div className="site-actions">
          {userLoaded && !user && (
            <Link className="btn btn-ghost hide-sm" to="/login">
              Sign in
            </Link>
          )}
          <Link className="btn btn-primary" to="/new">
            New count
          </Link>
          {user && <AccountMenu />}
          <button
            type="button"
            className="icon-btn show-sm"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>
      {mobileOpen && (
        <nav className="mobile-nav" aria-label="Main">
          {user && <NavLink to="/dashboard">Counts</NavLink>}
          <NavLink to="/pricing">Pricing</NavLink>
          <NavLink to="/docs">API docs</NavLink>
          {user ? <NavLink to="/account">Account</NavLink> : <NavLink to="/login">Sign in</NavLink>}
        </nav>
      )}
    </header>
  );
};

export const SiteFooter = () => (
  <footer className="site-footer">
    <div className="container container-wide site-footer-inner">
      <p className="subtle small">© {new Date().getFullYear()} Tallyframe</p>
      <nav className="footer-nav" aria-label="Footer">
        <Link to="/pricing">Pricing</Link>
        <Link to="/docs">API docs</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/privacy">Privacy</Link>
        <a href={SOURCE_URL} target="_blank" rel="noreferrer">
          Source code
        </a>
      </nav>
    </div>
  </footer>
);

export const SiteLayout = () => (
  <div className="site">
    <a className="skip-link" href="#main">
      Skip to content
    </a>
    <SiteHeader />
    <main id="main" className="site-main">
      <Outlet />
    </main>
    <SiteFooter />
  </div>
);

export const PageHeader = ({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) => (
  <div className="page-header">
    <div className="page-header-text">
      <h1>{title}</h1>
      {children}
    </div>
    {actions && <div className="page-header-actions">{actions}</div>}
  </div>
);
