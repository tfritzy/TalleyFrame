import { Route, Routes } from "react-router-dom";
import { Layout, RequireUser } from "./components/Layout";
import { Account } from "./pages/Account";
import { Dashboard } from "./pages/Dashboard";
import { Docs } from "./pages/Docs";
import { Home } from "./pages/Home";
import { JobPage } from "./pages/Job";
import { NotFound, Privacy, Terms } from "./pages/Legal";
import { Login, Verify } from "./pages/Login";
import { Pricing } from "./pages/Pricing";
import { Report } from "./pages/Report";
import { Single, SingleThanks } from "./pages/Single";

export const App = () => (
  <Routes>
    <Route element={<Layout />}>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/auth/verify" element={<Verify />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/docs" element={<Docs />} />
      <Route path="/single" element={<Single />} />
      <Route path="/single/thanks" element={<SingleThanks />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/app" element={<RequireUser><Dashboard /></RequireUser>} />
      <Route path="/account" element={<RequireUser><Account /></RequireUser>} />
      <Route path="/jobs/:jobId" element={<RequireUser><JobPage /></RequireUser>} />
      <Route path="/jobs/:jobId/report" element={<RequireUser><Report /></RequireUser>} />
      <Route path="*" element={<NotFound />} />
    </Route>
  </Routes>
);
