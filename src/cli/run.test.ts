import { describe, expect, it, vi } from "vitest";
import { buildPromptPack, PACKAGE_VERSION } from "../guide/index";
import { helpText, runCli } from "./run";

function createCapture(): {
  readonly stdout: string[];
  readonly stderr: string[];
  readonly io: {
    readonly stdout: (text: string) => void;
    readonly stderr: (text: string) => void;
  };
} {
  const stdout: string[] = [];
  const stderr: string[] = [];

  return {
    stdout,
    stderr,
    io: {
      stdout: (text) => {
        stdout.push(text);
      },
      stderr: (text) => {
        stderr.push(text);
      },
    },
  };
}

describe("S9.3 twofold-ui command", () => {
  it("S9.3 prints help for no command and exits 0", async () => {
    const capture = createCapture();
    const startMcpServer = vi.fn(async () => undefined);

    const code = await runCli([], capture.io, { startMcpServer });

    expect(code).toBe(0);
    expect(capture.stdout.join("")).toBe(`${helpText()}\n`);
    expect(capture.stderr).toEqual([]);
    expect(startMcpServer).not.toHaveBeenCalled();
  });

  it("S9.3 prints help and exits 0", async () => {
    const capture = createCapture();
    const code = await runCli(["--help"], capture.io, {
      startMcpServer: async () => undefined,
    });

    expect(code).toBe(0);
    expect(capture.stdout.join("")).toContain("twofold-ui mcp");
    expect(capture.stdout.join("")).toContain("twofold-ui prompts");
    expect(capture.stderr).toEqual([]);
  });

  it("S9.3 prints the version and exits 0", async () => {
    const capture = createCapture();

    const explicit = await runCli(["--version"], capture.io, {
      startMcpServer: async () => undefined,
      version: "9.9.9",
    });
    expect(explicit).toBe(0);
    expect(capture.stdout.join("")).toBe("9.9.9\n");

    const fallbackCapture = createCapture();
    const fallback = await runCli(["--version"], fallbackCapture.io, {
      startMcpServer: async () => undefined,
    });
    expect(fallback).toBe(0);
    expect(fallbackCapture.stdout.join("")).toBe(`${PACKAGE_VERSION}\n`);
  });

  it("S9.3 prints the prompt pack and exits 0", async () => {
    const capture = createCapture();
    const code = await runCli(["prompts"], capture.io, {
      startMcpServer: async () => undefined,
    });

    expect(code).toBe(0);
    expect(capture.stdout.join("")).toBe(`${buildPromptPack()}\n`);
    expect(capture.stderr).toEqual([]);
  });

  it("S9.3 starts the MCP server and exits 0 when it closes", async () => {
    const capture = createCapture();
    const startMcpServer = vi.fn(async () => undefined);

    const code = await runCli(["mcp"], capture.io, { startMcpServer });

    expect(code).toBe(0);
    expect(startMcpServer).toHaveBeenCalledTimes(1);
    expect(capture.stdout).toEqual([]);
    expect(capture.stderr).toEqual([]);
  });

  it("S9.3 exits 1 when the MCP server cannot start", async () => {
    const capture = createCapture();
    const code = await runCli(["mcp"], capture.io, {
      startMcpServer: async () => {
        throw new Error("Secret server details.");
      },
    });

    expect(code).toBe(1);
    expect(capture.stdout).toEqual([]);
    expect(capture.stderr.join("")).toBe("Could not start the MCP server.\n");
    expect(capture.stderr.join("")).not.toContain("Secret server details.");
  });

  it("S9.3 exits 2 for an unknown command and writes only to stderr", async () => {
    const capture = createCapture();
    const code = await runCli(["unknown"], capture.io, {
      startMcpServer: async () => undefined,
    });

    expect(code).toBe(2);
    expect(capture.stdout).toEqual([]);
    expect(capture.stderr.join("")).toContain('Unknown command "unknown".');
    expect(capture.stderr.join("")).toContain("Run twofold-ui --help");
  });

  it("S9.3 exits 2 for extra words after help, version, prompts or mcp", async () => {
    for (const args of [
      ["--help", "extra"],
      ["--version", "extra"],
      ["prompts", "extra"],
      ["mcp", "extra"],
    ]) {
      const capture = createCapture();
      const code = await runCli(args, capture.io, {
        startMcpServer: async () => undefined,
      });

      expect(code, args.join(" ")).toBe(2);
      expect(capture.stdout, args.join(" ")).toEqual([]);
      expect(capture.stderr.join("")).toContain("takes no extra words");
    }
  });
});
