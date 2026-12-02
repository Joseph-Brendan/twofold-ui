import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

async function collect(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await collect(path)));
      continue;
    }

    if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.test\.(ts|tsx)$/.test(entry.name)
    ) {
      files.push(path);
    }
  }

  return files;
}

async function commandSources(): Promise<readonly string[]> {
  const root = process.cwd();

  return [
    join(root, "src", "cli.ts"),
    ...(await collect(join(root, "src", "cli"))),
    ...(await collect(join(root, "src", "guide"))),
  ];
}

describe("S9.3 and S9.4 command source rules", () => {
  it("S9.3 and S9.4 never import React", async () => {
    const offenders: string[] = [];
    const pattern =
      /from\s+["']react(?:\/[^"']*)?["']|require\(\s*["']react(?:\/[^"']*)?["']\s*\)/;

    for (const file of await commandSources()) {
      const text = await readFile(file, "utf8");
      if (pattern.test(text)) {
        offenders.push(relative(process.cwd(), file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it("S9.3 and S9.4 never make a network request", async () => {
    const offenders: string[] = [];
    const pattern =
      /\bfetch\s*\(|XMLHttpRequest|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b/;

    for (const file of await commandSources()) {
      const text = await readFile(file, "utf8");
      if (pattern.test(text)) {
        offenders.push(relative(process.cwd(), file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it("S9.3 and S9.4 never read or change developer files and never spawn processes", async () => {
    const offenders: string[] = [];
    const pattern =
      /from\s+["']node:fs|from\s+["']fs|from\s+["']node:child_process|\breadFile\s*\(|\bwriteFile\s*\(|\bmkdir\s*\(|\bunlink\s*\(|\brm\s*\(|\bspawn\s*\(/;

    for (const file of await commandSources()) {
      const text = await readFile(file, "utf8");
      if (pattern.test(text)) {
        offenders.push(relative(process.cwd(), file));
      }
    }

    expect(offenders).toEqual([]);
    expect((await commandSources()).length).toBeGreaterThan(5);
  });
});
