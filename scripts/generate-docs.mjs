#!/usr/bin/env node
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "tsup";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const outputPath = join(repoRoot, "docs", "components.md");
const checkOnly = process.argv.includes("--check");
let tempDirectory;

try {
  tempDirectory = await mkdtemp(join(tmpdir(), "twofold-docs-"));

  await build({
    entry: { guide: join(repoRoot, "src", "guide", "index.ts") },
    outDir: tempDirectory,
    format: ["esm"],
    target: "es2022",
    dts: false,
    splitting: false,
    sourcemap: false,
    clean: true,
    silent: true,
  });

  const guideModule = await import(
    pathToFileURL(join(tempDirectory, "guide.js")).href
  );
  const content = guideModule.renderAllComponentDocs();

  if (checkOnly) {
    let existing = "";
    try {
      existing = await readFile(outputPath, "utf8");
    } catch {
      existing = "";
    }

    if (existing !== content) {
      console.error(
        `${relative(repoRoot, outputPath)} is out of date. Run pnpm docs:components and commit the result.`,
      );
      process.exitCode = 1;
    } else {
      console.log("docs/components.md is up to date.");
    }
  } else {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, content, "utf8");
    console.log("Wrote docs/components.md.");
  }
} finally {
  if (tempDirectory !== undefined) {
    await rm(tempDirectory, { recursive: true, force: true });
  }
}
