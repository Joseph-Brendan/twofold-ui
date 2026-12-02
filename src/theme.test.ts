import { exec } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execAsync = promisify(exec);
const projectRoot = process.cwd();
const themeSourcePath = join(projectRoot, "src", "theme.css");
const themeBuildPath = join(projectRoot, "dist", "theme.css");

const REQUIRED_VARIABLES = [
  "--tf-font",
  "--tf-font-mono",
  "--tf-font-size-sm",
  "--tf-font-size-md",
  "--tf-font-size-lg",
  "--tf-line-height",
  "--tf-bg",
  "--tf-bg-subtle",
  "--tf-bg-disabled",
  "--tf-bg-backdrop",
  "--tf-fg",
  "--tf-fg-muted",
  "--tf-border",
  "--tf-border-strong",
  "--tf-button-bg",
  "--tf-button-fg",
  "--tf-button-bg-hover",
  "--tf-button-secondary-bg",
  "--tf-button-secondary-fg",
  "--tf-button-secondary-bg-hover",
  "--tf-button-danger-bg",
  "--tf-button-danger-fg",
  "--tf-button-danger-border",
  "--tf-space-1",
  "--tf-space-2",
  "--tf-space-3",
  "--tf-space-4",
  "--tf-space-6",
  "--tf-radius-sm",
  "--tf-radius-md",
  "--tf-radius-lg",
  "--tf-focus-color",
  "--tf-focus-width",
  "--tf-focus-offset",
] as const;

const TEXT_PAIRS = [
  ["--tf-fg", "--tf-bg"],
  ["--tf-fg", "--tf-bg-subtle"],
  ["--tf-fg", "--tf-bg-disabled"],
  ["--tf-fg", "--tf-button-secondary-bg"],
  ["--tf-fg", "--tf-button-danger-bg"],
  ["--tf-fg-muted", "--tf-bg"],
  ["--tf-fg-muted", "--tf-bg-subtle"],
  ["--tf-fg-muted", "--tf-bg-disabled"],
  ["--tf-fg-muted", "--tf-button-danger-bg"],
  ["--tf-button-fg", "--tf-button-bg"],
  ["--tf-button-fg", "--tf-button-bg-hover"],
  ["--tf-button-secondary-fg", "--tf-button-secondary-bg"],
  ["--tf-button-secondary-fg", "--tf-button-secondary-bg-hover"],
  ["--tf-button-danger-fg", "--tf-button-danger-bg"],
  ["--tf-focus-color", "--tf-bg"],
  ["--tf-focus-color", "--tf-bg-subtle"],
  ["--tf-focus-color", "--tf-bg-disabled"],
  ["--tf-border", "--tf-bg"],
  ["--tf-border-strong", "--tf-bg"],
] as const;

interface Rgb {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
}

function parseHex(value: string): Rgb {
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim());

  if (match === null || match[1] === undefined) {
    throw new Error(`Expected a six digit hex colour, found: ${value}`);
  }

  const digits = match[1];

  return {
    red: Number.parseInt(digits.slice(0, 2), 16),
    green: Number.parseInt(digits.slice(2, 4), 16),
    blue: Number.parseInt(digits.slice(4, 6), 16),
  };
}

function channel(value: number): number {
  const ratio = value / 255;
  return ratio <= 0.04045 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
}

function luminance(colour: Rgb): number {
  return (
    0.2126 * channel(colour.red) +
    0.7152 * channel(colour.green) +
    0.0722 * channel(colour.blue)
  );
}

function contrastRatio(first: Rgb, second: Rgb): number {
  const firstLuminance = luminance(first);
  const secondLuminance = luminance(second);
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);

  return (lighter + 0.05) / (darker + 0.05);
}

function readRootVariables(css: string): ReadonlyMap<string, string> {
  const rootMatch = /:root\s*\{([\s\S]*?)\}/.exec(css);

  if (rootMatch === null || rootMatch[1] === undefined) {
    throw new Error("theme.css is missing its :root variable block.");
  }

  const variables = new Map<string, string>();

  for (const declaration of rootMatch[1].split(";")) {
    const separator = declaration.indexOf(":");

    if (separator < 0) {
      continue;
    }

    const name = declaration.slice(0, separator).trim();
    const value = declaration.slice(separator + 1).trim();

    if (name.startsWith("--tf-")) {
      variables.set(name, value);
    }
  }

  return variables;
}

function usedVariableNames(css: string): readonly string[] {
  const names: string[] = [];

  for (const match of css.matchAll(/var\(\s*(--tf-[a-z0-9-]+)\s*\)/g)) {
    const name = match[1];

    if (name !== undefined) {
      names.push(name);
    }
  }

  return names;
}

async function readTheme(): Promise<string> {
  return readFile(themeSourcePath, "utf8");
}

describe("S8.2 and S8.3 theme.css", () => {
  it("S8.2 defines every designed variable and no other variable", async () => {
    const css = await readTheme();
    const variables = readRootVariables(css);

    expect(Array.from(variables.keys()).sort()).toEqual(
      [...REQUIRED_VARIABLES].sort(),
    );

    const used = usedVariableNames(css);

    for (const name of used) {
      expect(variables.has(name), `${name} is used but not defined`).toBe(true);
    }
  });

  it("S8.2 uses only the designed variables, with no hard coded colours in rules", async () => {
    const css = await readTheme();
    const rootMatch = /:root\s*\{[\s\S]*?\}/.exec(css);

    if (rootMatch === null) {
      throw new Error("theme.css is missing its :root variable block.");
    }

    const rules = css.replace(rootMatch[0], "");

    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(rules).not.toMatch(/\brgba?\(/i);
    expect(rules).not.toMatch(/\bhsla?\(/i);
    expect(rules).not.toMatch(
      /:\s*(?:black|white|gray|grey|silver|navy|maroon)\s*(?:;|})/i,
    );
  });

  it("S8.3 every text and background colour pair meets 4.5 to 1", async () => {
    const css = await readTheme();
    const variables = readRootVariables(css);
    const failures: string[] = [];

    for (const [foregroundName, backgroundName] of TEXT_PAIRS) {
      const foreground = variables.get(foregroundName);
      const background = variables.get(backgroundName);

      if (foreground === undefined || background === undefined) {
        failures.push(`${foregroundName} or ${backgroundName} is missing`);
        continue;
      }

      const ratio = contrastRatio(parseHex(foreground), parseHex(background));

      if (ratio < 4.5) {
        failures.push(
          `${foregroundName} on ${backgroundName} is ${ratio.toFixed(2)} to 1`,
        );
      }
    }

    expect(failures).toEqual([]);
  });

  it("S8.3 gives every interactive element a visible focus outline", async () => {
    const css = await readTheme();

    expect(css).toContain(
      "outline: var(--tf-focus-width) solid var(--tf-focus-color)",
    );
    expect(css).toContain("outline-offset: var(--tf-focus-offset)");

    for (const selector of [
      ".tf-button:focus-visible",
      ".tf-input:focus-visible",
      ".tf-select:focus-visible",
      ".tf-textarea:focus-visible",
      ".tf-checkbox:focus-visible",
      ".tf-radio:focus-visible",
      ".tf-search-result-link:focus-visible",
      ".tf-overlay-toggle:focus-visible",
      ".tf-dialog :focus-visible",
    ]) {
      expect(css, `${selector} is missing from the focus rule`).toContain(
        selector,
      );
    }
  });

  it("S8.2, S2.8 and S10 builds theme.css and keeps overlay code out of the main entry", async () => {
    await execAsync("pnpm build", {
      cwd: projectRoot,
      timeout: 90000,
      maxBuffer: 10 * 1024 * 1024,
    });

    const source = await readTheme();
    const built = await readFile(themeBuildPath, "utf8");
    const mainBundle = await readFile(
      join(projectRoot, "dist", "index.js"),
      "utf8",
    );
    const overlayBundle = await readFile(
      join(projectRoot, "dist", "overlay.js"),
      "utf8",
    );
    const mainTypes = await readFile(
      join(projectRoot, "dist", "index.d.ts"),
      "utf8",
    );
    const overlayTypes = await readFile(
      join(projectRoot, "dist", "overlay.d.ts"),
      "utf8",
    );

    expect(built).toBe(source);
    expect(mainBundle).not.toContain("tf-overlay-panel");
    expect(mainBundle).not.toContain("Developer overlay");
    expect(mainBundle).not.toContain("Try as agent");
    expect(overlayBundle).toContain("tf-overlay-panel");
    expect(overlayBundle).toContain("Try as agent");
    expect(mainTypes).not.toContain("AgentOverlay");
    expect(overlayTypes).toContain("AgentOverlay");
  }, 120000);
});
