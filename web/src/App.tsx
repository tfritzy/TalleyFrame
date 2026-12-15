import { useEffect, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { SiteLayout } from "./components/Layout";
import { Loading } from "./components/ui";
import { useApp } from "./lib/app-state";
import { AccountPage } from "./pages/Account";
import { Login, Verify } from "./pages/Auth";
import { Dashboard } from "./pages/Dashboard";
import { Docs } from "./pages/Docs";
import { Home } from "./pages/Home";
import { JobPage } from "./pages/JobPage";
import { NotFound, Privacy, Terms } from "./pages/Legal";
import { NewCount } from "./pages/NewCount";
import { Pricing } from "./pages/Pricing";

const RequireUser = ({ children }: { children: ReactNode }) => {
  const { user, userLoaded } = useApp();
  const location = useLocation();
  if (!userLoaded) return <Loading />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`} replace />;
  return children;
};

const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

export const App = () => (
  <>
    <ScrollToTop />
    <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<Home />} />
        <Route path="new" element={<NewCount />} />
        <Route path="pricing" element={<Pricing />} />
        <Route path="docs" element={<Docs />} />
        <Route path="login" element={<Login />} />
        <Route path="auth/verify" element={<Verify />} />
        <Route path="terms" element={<Terms />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="jobs/:id" element={<JobPage />} />
        <Route path="r/:id" element={<JobPage />} />
        <Route
          path="dashboard"
          element={
            <RequireUser>
              <Dashboard />
            </RequireUser>
          }
        />
        <Route
          path="account"
          element={
            <RequireUser>
              <AccountPage />
            </RequireUser>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </>
);
