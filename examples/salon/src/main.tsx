import { createRoot } from "react-dom/client";
import "twofold-ui/theme.css";
import "./salon.css";
import { App } from "./App";

const rootElement = document.getElementById("root");

if (rootElement === null) {
  throw new Error("The page is missing its root element.");
}

createRoot(rootElement).render(<App />);
