import { buildPromptPack, PACKAGE_VERSION } from "../guide/index.js";

export interface CliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

export interface CliOptions {
  readonly startMcpServer: () => Promise<void>;
  readonly version?: string;
}

export function helpText(): string {
  return [
    "Twofold UI",
    "",
    "Usage:",
    "  twofold-ui mcp",
    "  twofold-ui prompts",
    "  twofold-ui --help",
    "  twofold-ui --version",
    "",
    "Commands:",
    "  mcp       Runs the MCP server over standard input and output.",
    "  prompts   Prints ready-to-paste prompts for a coding agent.",
    "",
    "Options:",
    "  --help     Shows this help.",
    "  --version  Shows the package version.",
  ].join("\n");
}

function usageError(io: CliIo, message: string): number {
  io.stderr(`${message}\nRun twofold-ui --help for the commands.\n`);
  return 2;
}

export async function runCli(
  args: readonly string[],
  io: CliIo,
  options: CliOptions,
): Promise<number> {
  const command = args[0];

  if (command === undefined) {
    io.stdout(`${helpText()}\n`);
    return 0;
  }

  if (command === "--help" || command === "-h") {
    if (args.length > 1) {
      return usageError(io, "The help option takes no extra words.");
    }
    io.stdout(`${helpText()}\n`);
    return 0;
  }

  if (command === "--version" || command === "-v") {
    if (args.length > 1) {
      return usageError(io, "The version option takes no extra words.");
    }
    io.stdout(`${options.version ?? PACKAGE_VERSION}\n`);
    return 0;
  }

  if (command === "prompts") {
    if (args.length > 1) {
      return usageError(io, "The prompts command takes no extra words.");
    }
    io.stdout(`${buildPromptPack()}\n`);
    return 0;
  }

  if (command === "mcp") {
    if (args.length > 1) {
      return usageError(io, "The mcp command takes no extra words.");
    }

    try {
      await options.startMcpServer();
      return 0;
    } catch {
      io.stderr("Could not start the MCP server.\n");
      return 1;
    }
  }

  return usageError(io, `Unknown command "${command}".`);
}
