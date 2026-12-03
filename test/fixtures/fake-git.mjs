#!/usr/bin/env node
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
const logPath = process.env.FAKE_GIT_LOG;

if (logPath !== undefined) {
  appendFileSync(logPath, `${args.join(" ")}\n`, "utf8");
}

if (args[0] === "diff" && args[1] === "--name-only") {
  if (process.env.FAKE_GIT_FAIL === "yes") {
    process.stderr.write("fatal: bad revision\n");
    process.exit(1);
  }

  const diffPath = process.env.FAKE_GIT_DIFF_FILE;
  const diff =
    diffPath !== undefined && existsSync(diffPath)
      ? readFileSync(diffPath, "utf8")
      : (process.env.FAKE_GIT_DIFF ?? "");

  if (diff.length > 0) {
    process.stdout.write(diff.endsWith("\n") ? diff : `${diff}\n`);
  }

  process.exit(0);
}

process.stderr.write(`fake git: unsupported command ${args.join(" ")}\n`);
process.exit(1);
