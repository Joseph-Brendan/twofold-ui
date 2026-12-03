#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCommand } from "./lib/command.mjs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const releaseDirectory =
  process.env.TWOFOLD_RELEASE_DIR ?? join(homedir(), "twofold-release");
const buildLogPath =
  process.env.TWOFOLD_RELEASE_LOG ?? join(repoRoot, "BUILD-LOG.md");

function run(commandName, args, options = {}) {
  const target = buildCommand(commandName, args);
  const result = spawnSync(target.file, target.args, {
    cwd: options.cwd ?? repoRoot,
    encoding: "utf8",
    timeout: options.timeout ?? 300000,
    maxBuffer: 30 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: "1" },
  });

  if (result.error !== undefined) {
    throw new Error(`${commandName} could not run. ${result.error.message}`);
  }

  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function fail(message) {
  console.error(`Release pack stopped: ${message}`);
  process.exitCode = 1;
}

function main() {
  const status = run("git", ["status", "--porcelain"], { timeout: 30000 });
  if (status.status !== 0) {
    fail("could not check the working tree.");
    return;
  }
  if (status.stdout.trim().length > 0) {
    fail("commit or discard all changes first.");
    return;
  }

  const commitResult = run("git", ["rev-parse", "HEAD"], { timeout: 30000 });
  if (commitResult.status !== 0) {
    fail("could not read the current commit.");
    return;
  }
  const commit = commitResult.stdout.trim();

  const packageJson = JSON.parse(
    readFileSync(join(repoRoot, "package.json"), "utf8"),
  );

  const build = run("pnpm", ["build"]);
  if (build.status !== 0) {
    fail("the build failed.");
    return;
  }

  mkdirSync(releaseDirectory, { recursive: true });
  for (const name of readdirSync(releaseDirectory)) {
    if (name.endsWith(".tgz")) {
      rmSync(join(releaseDirectory, name), { force: true });
    }
  }

  const pack = run("pnpm", ["pack", "--json"]);
  if (pack.status !== 0) {
    fail("pnpm pack failed.");
    return;
  }

  const start = pack.stdout.indexOf("{");
  const end = pack.stdout.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    fail("pnpm pack did not return the packed file name.");
    return;
  }

  const report = JSON.parse(pack.stdout.slice(start, end + 1));
  const reportedPath = String(report.filename);
  const sourcePath = isAbsolute(reportedPath)
    ? reportedPath
    : join(repoRoot, reportedPath);
  const tarballName = basename(sourcePath);
  const tarballPath = join(releaseDirectory, tarballName);

  copyFileSync(sourcePath, tarballPath);
  rmSync(sourcePath, { force: true });

  if (!existsSync(tarballPath) || statSync(tarballPath).size === 0) {
    fail("the packed file is missing or empty.");
    return;
  }

  const checksum = createHash("sha256")
    .update(readFileSync(tarballPath))
    .digest("hex");

  const record = [
    "## Release pack",
    `- Date: ${new Date().toISOString()}`,
    `- Version: ${String(packageJson.version)}`,
    `- Packed commit: ${commit}`,
    `- Packed file: ${tarballPath}`,
    `- SHA-256: ${checksum}`,
    "",
  ].join("\n");

  appendFileSync(
    buildLogPath,
    `${buildLogPath.endsWith("\n") ? "" : "\n"}${record}`,
    "utf8",
  );

  console.log(`Packed commit: ${commit}`);
  console.log(`Packed file: ${tarballPath}`);
  console.log(`SHA-256: ${checksum}`);
  console.log("Release pack complete.");
}

main();
