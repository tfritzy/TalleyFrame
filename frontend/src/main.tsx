import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, MemoryRouter } from "react-router-dom";
import { App } from "./App";
import { isDemo } from "./lib/demo";
import { SessionProvider } from "./lib/session";
import "./styles.css";

const render = (router: (children: ReactNode) => ReactNode) => {
  const root = document.getElementById("root");
  if (!root) return;
  createRoot(root).render(
    <StrictMode>
      {router(
        <SessionProvider>
          <App />
        </SessionProvider>,
      )}
    </StrictMode>,
  );
};

if (isDemo) {
  import("./demo/install")
    .then(({ installDemo }) => installDemo())
    .then((start) => render((children) => <MemoryRouter initialEntries={[start]}>{children}</MemoryRouter>))
    .catch((problem: unknown) => {
      const root = document.getElementById("root");
      if (root) root.textContent = `The preview couldn't load: ${problem instanceof Error ? problem.message : String(problem)}`;
    });
} else {
  render((children) => <BrowserRouter>{children}</BrowserRouter>);
}
