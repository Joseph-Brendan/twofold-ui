#!/usr/bin/env node
import { runCli } from "./cli/run.js";

async function startServer(): Promise<void> {
  const module = await import("./cli/server.js");
  await module.startMcpServer();
}

const code = await runCli(
  process.argv.slice(2),
  {
    stdout: (text) => {
      process.stdout.write(text);
    },
    stderr: (text) => {
      process.stderr.write(text);
    },
  },
  { startMcpServer: startServer },
);

process.exitCode = code;
