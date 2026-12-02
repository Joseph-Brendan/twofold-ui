import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const projectRoot = process.cwd();

async function collectMarkdown(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git") {
      continue;
    }

    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await collectMarkdown(path)));
      continue;
    }

    if (entry.name.endsWith(".md")) {
      files.push(path);
    }
  }

  return files;
}

describe("S9.4 and package documentation", () => {
  it("S9.4 docs/components.md matches the generated guide output", async () => {
    const result = await execFileAsync(
      process.execPath,
      [join(projectRoot, "scripts", "generate-docs.mjs"), "--check"],
      {
        cwd: projectRoot,
        timeout: 120000,
        maxBuffer: 10 * 1024 * 1024,
        encoding: "utf8",
      },
    );

    expect(String(result.stdout)).toContain(
      "docs/components.md is up to date.",
    );
  }, 120000);

  it("S3 no Markdown file outside node_modules contains an em or en dash", async () => {
    const offenders: string[] = [];

    for (const file of await collectMarkdown(projectRoot)) {
      const text = await readFile(file, "utf8");
      if (text.includes("\u2014") || text.includes("\u2013")) {
        offenders.push(relative(projectRoot, file));
      }
    }

    expect(offenders).toEqual([]);
  });
});
