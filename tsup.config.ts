import { copyFile, mkdir } from "node:fs/promises";
import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    overlay: "src/overlay.ts",
    cli: "src/cli.ts",
  },
  format: ["esm"],
  dts: true,
  splitting: true,
  sourcemap: false,
  clean: true,
  target: "es2022",
  external: [
    "react",
    "react-dom",
    "react/jsx-runtime",
    "react/jsx-dev-runtime",
    "use-webmcp-tool",
    "@modelcontextprotocol/server",
    "@modelcontextprotocol/server/stdio",
  ],
  async onSuccess() {
    await mkdir("dist", { recursive: true });
    await copyFile("src/theme.css", "dist/theme.css");
  },
});
