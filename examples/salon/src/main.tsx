import { createRoot } from "react-dom/client";
import { AgentOverlay } from "twofold-ui/overlay";
import "twofold-ui/theme.css";
import "./salon.css";
import { App } from "./App";

const rootElement = document.getElementById("root");

if (rootElement === null) {
  throw new Error("The page is missing its root element.");
}

// The query flag exists only for the example's browser tests.
const overlayForTests = new URLSearchParams(window.location.search).has(
  "overlay",
);
const overlayEnabled = import.meta.env.DEV || overlayForTests;

createRoot(rootElement).render(
  <>
    <App />
    <AgentOverlay
      enabled={overlayEnabled}
      allowInProduction={overlayForTests}
    />
  </>,
);
