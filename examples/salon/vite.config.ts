import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const projectRoot = fileURLToPath(new URL("../..", import.meta.url));
const librarySource = fileURLToPath(new URL("../../src", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^twofold-ui$/,
        replacement: `${librarySource}/index.ts`,
      },
      {
        find: /^twofold-ui\/overlay$/,
        replacement: `${librarySource}/overlay.ts`,
      },
      {
        find: /^twofold-ui\/theme\.css$/,
        replacement: `${librarySource}/theme.css`,
      },
    ],
  },
  server: {
    fs: {
      allow: [projectRoot],
    },
  },
  preview: {
    host: "localhost",
    port: 4173,
    strictPort: true,
  },
});
