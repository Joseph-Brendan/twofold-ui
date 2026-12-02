import { exec, spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { type CallToolResult, Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import { beforeAll, describe, expect, it } from "vitest";
import {
  buildPromptPack,
  COMPONENT_GUIDES,
  renderComponentGuide,
  renderComponentList,
  renderReplacementSteps,
  renderSetupGuide,
  validComponentNames,
} from "./guide/index";

const execAsync = promisify(exec);
const projectRoot = process.cwd();
const distDirectory = join(projectRoot, "dist");
const cliPath = join(distDirectory, "cli.js");

interface ProcessResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolveFn: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    resolveFn = resolve;
  });
  return { promise, resolve: resolveFn };
}

async function buildOnce(): Promise<void> {
  await execAsync("pnpm build", {
    cwd: projectRoot,
    timeout: 120000,
    maxBuffer: 10 * 1024 * 1024,
  });
}

function runCommand(
  command: string,
  args: readonly string[],
): Promise<ProcessResult> {
  const child = spawn(command, args, {
    cwd: projectRoot,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });
  child.stdin.end();
  const result = deferred<ProcessResult>();
  const timeout = setTimeout(() => {
    child.kill("SIGKILL");
  }, 15000);
  child.on("close", (code) => {
    clearTimeout(timeout);
    result.resolve({ code, stdout, stderr });
  });
  return result.promise;
}

function runCli(args: readonly string[]): Promise<ProcessResult> {
  return runCommand(process.execPath, [cliPath, ...args]);
}

async function readBuiltFile(name: string): Promise<string> {
  return readFile(join(distDirectory, name), "utf8");
}

function readToolText(result: CallToolResult): string {
  for (const item of result.content) {
    if (item.type === "text") {
      return item.text;
    }
  }
  throw new Error("The MCP tool returned no text.");
}

async function readPackageVersion(): Promise<string> {
  const text = await readFile(join(projectRoot, "package.json"), "utf8");
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== "object" || parsed === null || !("version" in parsed)) {
    throw new Error("package.json has no version.");
  }
  const version = Reflect.get(parsed, "version");
  if (typeof version !== "string") {
    throw new Error("package.json version is not text.");
  }
  return version;
}

async function waitForMessage(
  getStdout: () => string,
  predicate: (message: Record<string, unknown>) => boolean,
  timeoutMs = 5000,
): Promise<Record<string, unknown>> {
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    const lines = getStdout()
      .split("\n")
      .filter((line) => line.trim().length > 0);

    for (const line of lines) {
      const parsed: unknown = JSON.parse(line);
      if (typeof parsed === "object" && parsed !== null) {
        const record: Record<string, unknown> = { ...parsed };
        if (predicate(record)) {
          return record;
        }
      }
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 25);
    });
  }

  throw new Error("Timed out waiting for an MCP message.");
}

beforeAll(async () => {
  await buildOnce();
}, 120000);

describe("S9.3, S9.4 and S10 built CLI and MCP server", () => {
  it("S8.2, S2.8 and S10 builds the theme and keeps overlay, CLI and MCP code out of the main entry", async () => {
    const source = await readFile(
      join(projectRoot, "src", "theme.css"),
      "utf8",
    );
    const mainBundle = await readBuiltFile("index.js");
    const overlayBundle = await readBuiltFile("overlay.js");
    const mainTypes = await readBuiltFile("index.d.ts");
    const jsFiles = (await readdir(distDirectory)).filter((name) =>
      name.endsWith(".js"),
    );
    const allScripts = (
      await Promise.all(jsFiles.map((name) => readBuiltFile(name)))
    ).join("\n");

    expect(await readBuiltFile("theme.css")).toBe(source);
    expect(mainBundle).not.toContain("tf-overlay-panel");
    expect(mainBundle).not.toContain("Try as agent");
    expect(mainBundle).not.toContain("twofold_list_components");
    expect(mainBundle).not.toContain("Twofold UI prompt pack");
    expect(mainBundle).not.toContain("twofold-ui mcp");
    expect(overlayBundle).toContain("tf-overlay-panel");
    expect(overlayBundle).toContain("Try as agent");
    expect(mainTypes).not.toContain("AgentOverlay");
    expect(mainTypes).not.toContain("twofold_list_components");
    expect(allScripts).toContain("twofold_list_components");
    expect(allScripts).toContain("Twofold UI prompt pack");
    expect(allScripts).toContain("twofold-ui mcp");
  }, 120000);

  it("S9.3 prints help with exit 0 for no command and --help", async () => {
    const noArgs = await runCli([]);
    const help = await runCli(["--help"]);

    for (const result of [noArgs, help]) {
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("Usage:");
      expect(result.stdout).toContain("twofold-ui mcp");
      expect(result.stdout).toContain("twofold-ui prompts");
      expect(result.stderr).toBe("");
    }
  });

  it("S9.3 prints the package version with exit 0", async () => {
    const result = await runCli(["--version"]);
    const version = await readPackageVersion();

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(`${version}\n`);
    expect(result.stderr).toBe("");
  });

  it("S9.3 prints the exact prompt pack with exit 0", async () => {
    const result = await runCli(["prompts"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(`${buildPromptPack()}\n`);
    expect(result.stderr).toBe("");
  });

  it("S9.3 exits 2 for bad usage and writes only to stderr", async () => {
    const unknown = await runCli(["unknown"]);
    const extra = await runCli(["prompts", "extra"]);

    expect(unknown.code).toBe(2);
    expect(unknown.stdout).toBe("");
    expect(unknown.stderr).toContain('Unknown command "unknown".');

    expect(extra.code).toBe(2);
    expect(extra.stdout).toBe("");
    expect(extra.stderr).toContain("takes no extra words");
  });

  it("S9.3 every standard output line from mcp mode is a valid MCP message", async () => {
    const child = spawn(process.execPath, [cliPath, "mcp"], {
      cwd: projectRoot,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: LATEST_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: "twofold-raw-test", version: "1.0.0" },
        },
      })}\n`,
    );

    try {
      const response = await waitForMessage(
        () => stdout,
        (message) => message.id === 1,
      );
      expect(response.jsonrpc).toBe("2.0");
      expect(response.result).toBeTypeOf("object");

      child.stdin.end();
      const exited = deferred<void>();
      const timeout = setTimeout(() => {
        child.kill("SIGKILL");
      }, 5000);
      child.on("close", () => {
        clearTimeout(timeout);
        exited.resolve();
      });
      await exited.promise;

      const lines = stdout.split("\n").filter((line) => line.trim().length > 0);
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        const parsed: unknown = JSON.parse(line);
        expect(parsed).toMatchObject({ jsonrpc: "2.0" });
      }
      expect(stderr).toBe("");
    } finally {
      if (!child.killed) {
        child.kill("SIGKILL");
      }
    }
  }, 15000);

  it("S9.3 a real MCP client calls every tool over stdio", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cliPath, "mcp"],
      cwd: projectRoot,
      stderr: "pipe",
    });
    const client = new Client(
      { name: "twofold-build-test", version: "1.0.0" },
      { capabilities: {} },
    );

    try {
      await client.connect(transport);

      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        "twofold_get_component_guide",
        "twofold_get_replacement_steps",
        "twofold_get_setup",
        "twofold_list_components",
      ]);
      for (const tool of tools) {
        expect(tool.description?.trim().length ?? 0).toBeGreaterThan(20);
        expect(tool.annotations?.readOnlyHint).toBe(true);
      }

      const list = await client.callTool({
        name: "twofold_list_components",
        arguments: {},
      });
      expect(list.isError ?? false).toBe(false);
      expect(readToolText(list)).toBe(renderComponentList());

      const setup = await client.callTool({
        name: "twofold_get_setup",
        arguments: {},
      });
      expect(setup.isError ?? false).toBe(false);
      expect(readToolText(setup)).toBe(renderSetupGuide());

      for (const guide of COMPONENT_GUIDES) {
        const guideResult = await client.callTool({
          name: "twofold_get_component_guide",
          arguments: { component: guide.name },
        });
        expect(guideResult.isError ?? false, guide.name).toBe(false);
        expect(readToolText(guideResult), guide.name).toBe(
          renderComponentGuide(guide),
        );

        const replacement = await client.callTool({
          name: "twofold_get_replacement_steps",
          arguments: {
            component: guide.name,
            current: "A React form with local state and a save function.",
          },
        });
        expect(replacement.isError ?? false, guide.name).toBe(false);
        expect(readToolText(replacement), guide.name).toBe(
          renderReplacementSteps(
            guide,
            "A React form with local state and a save function.",
          ),
        );
      }

      const unknown = await client.callTool({
        name: "twofold_get_component_guide",
        arguments: { component: "MissingForm" },
      });
      expect(unknown.isError).toBe(true);
      expect(readToolText(unknown)).toContain(
        'Unknown component "MissingForm".',
      );
      expect(readToolText(unknown)).toContain(validComponentNames());
    } finally {
      await client.close();
    }
  }, 30000);
});
