#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { buildCommand } from "./lib/command.mjs";
import {
  createInputGuard,
  readFreshAnswer,
} from "./lib/release-confirmation.mjs";

const EXPECTED_NAME = "twofold-ui";
const EXPECTED_VERSION = "0.1.0";
const DEFAULT_POLL_INTERVAL_MS = 10000;
const DEFAULT_POLL_TIMEOUT_MS = 300000;
const DEFAULT_CONFIRM_TIMEOUT_MS = 120000;
const DEFAULT_PUBLISH_TIMEOUT_MS = 600000;

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const packageJsonPath = join(repoRoot, "package.json");
const releaseDirectory =
  process.env.TWOFOLD_RELEASE_DIR ?? join(homedir(), "twofold-release");
const buildLogPath =
  process.env.TWOFOLD_RELEASE_LOG ?? join(repoRoot, "BUILD-LOG.md");
const fakeNpmPath = process.env.TWOFOLD_NPM_BIN;
const fakeGitPath = process.env.TWOFOLD_GIT_BIN;

function readLimit(name, fallback) {
  const raw = process.env[name];

  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number.`);
  }

  return value;
}

const pollIntervalMs = readLimit(
  "TWOFOLD_PUBLISH_POLL_MS",
  DEFAULT_POLL_INTERVAL_MS,
);
const pollTimeoutMs = readLimit(
  "TWOFOLD_PUBLISH_TIMEOUT_MS",
  DEFAULT_POLL_TIMEOUT_MS,
);
const confirmTimeoutMs = readLimit(
  "TWOFOLD_CONFIRM_TIMEOUT_MS",
  DEFAULT_CONFIRM_TIMEOUT_MS,
);
const publishTimeoutMs = readLimit(
  "TWOFOLD_NPM_PUBLISH_TIMEOUT_MS",
  DEFAULT_PUBLISH_TIMEOUT_MS,
);
const inputGuard = createInputGuard(process.stdin);

function fail(message) {
  console.error(`Release publish stopped: ${message}`);
  process.exitCode = 1;
}

function targetFor(commandName, args) {
  if (commandName === "npm" && fakeNpmPath !== undefined) {
    return buildCommand(process.execPath, [fakeNpmPath, ...args]);
  }

  if (commandName === "git" && fakeGitPath !== undefined) {
    return buildCommand(process.execPath, [fakeGitPath, ...args]);
  }

  return buildCommand(commandName, args);
}

function run(commandName, args, timeout) {
  const target = targetFor(commandName, args);
  const result = spawnSync(target.file, target.args, {
    cwd: repoRoot,
    encoding: "utf8",
    timeout,
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: "1" },
  });

  if (result.error !== undefined) {
    return {
      status: -1,
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? "",
    };
  }

  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function readPackageJson() {
  const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));
  return packageJson;
}

function readLastReleaseRecord() {
  if (!existsSync(buildLogPath)) {
    return undefined;
  }

  const text = readFileSync(buildLogPath, "utf8");
  const start = text.lastIndexOf("## Release pack");

  if (start === -1) {
    return undefined;
  }

  const block = text.slice(start);
  const commit = block.match(/^- Packed commit: ([0-9a-f]{7,40})$/m);
  const checksum = block.match(/^- SHA-256: ([0-9a-f]{64})$/m);
  const version = block.match(/^- Version: (.+)$/m);
  const file = block.match(/^- Packed file: (.+)$/m);

  if (
    commit === null ||
    checksum === null ||
    version === null ||
    file === null
  ) {
    return undefined;
  }

  return {
    commit: commit[1],
    checksum: checksum[1],
    version: version[1].trim(),
    file: file[1].trim(),
  };
}

function sha256(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function findSingleTarball() {
  if (!existsSync(releaseDirectory)) {
    return undefined;
  }

  const tarballs = readdirSync(releaseDirectory)
    .filter((name) => name.endsWith(".tgz"))
    .sort();

  if (tarballs.length !== 1) {
    return { count: tarballs.length, names: tarballs };
  }

  const path = join(releaseDirectory, tarballs[0]);

  if (!statSync(path).isFile() || statSync(path).size === 0) {
    return { count: 0, names: [] };
  }

  return { path, name: basename(path) };
}

function isNotFound(result) {
  const output = `${result.stdout}\n${result.stderr}`.toLowerCase();

  return (
    output.includes("e404") ||
    output.includes("404 not found") ||
    output.includes("not found")
  );
}

function isPublishedFile(file, packageJson) {
  const normalized = file.replaceAll("\\", "/").replace(/^\.\//, "");

  if (
    normalized.startsWith("src/") ||
    normalized.startsWith("scripts/") ||
    normalized.startsWith("dist/")
  ) {
    return true;
  }

  const buildInputs = [
    "package.json",
    "tsconfig.json",
    "tsup.config.ts",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
  ];

  if (buildInputs.includes(normalized)) {
    return true;
  }

  const publishedEntries = [
    "package.json",
    ...(Array.isArray(packageJson.files) ? packageJson.files : []),
  ];

  return publishedEntries.some((entry) => {
    const clean = String(entry)
      .replaceAll("\\", "/")
      .replace(/^\.\//, "")
      .replace(/\/$/, "");

    return normalized === clean || normalized.startsWith(`${clean}/`);
  });
}

function checkSignIn() {
  const result = run("npm", ["whoami"], 30000);

  if (result.status !== 0 || result.stdout.trim() === "") {
    console.error("You are not signed in to npm. Run: npm login");
    process.exitCode = 1;
    return false;
  }

  return true;
}

function checkVersion(packageJson) {
  if (packageJson.name !== EXPECTED_NAME) {
    fail(
      `package.json name is ${String(packageJson.name)}, not ${EXPECTED_NAME}.`,
    );
    return false;
  }

  if (packageJson.version !== EXPECTED_VERSION) {
    fail(
      `package.json version is ${String(packageJson.version)}, not ${EXPECTED_VERSION}.`,
    );
    return false;
  }

  const result = run(
    "npm",
    ["view", `${EXPECTED_NAME}@${EXPECTED_VERSION}`, "version", "--json"],
    60000,
  );

  if (result.status === 0) {
    fail(`${EXPECTED_NAME}@${EXPECTED_VERSION} is already on npm.`);
    return false;
  }

  if (!isNotFound(result)) {
    fail(`could not check npm for ${EXPECTED_NAME}@${EXPECTED_VERSION}.`);
    return false;
  }

  return true;
}

function checkReleaseFile(packageJson) {
  const found = findSingleTarball();

  if (found === undefined) {
    fail(
      `the release folder ${releaseDirectory} does not exist. Run pnpm release:pack first.`,
    );
    return undefined;
  }

  if (found.path === undefined) {
    fail(
      `expected exactly one .tgz file in ${releaseDirectory}, found ${String(
        found.count,
      )}. Run pnpm release:pack first.`,
    );
    return undefined;
  }

  const record = readLastReleaseRecord();

  if (record === undefined) {
    fail("BUILD-LOG.md has no complete release record. Run pnpm release:pack.");
    return undefined;
  }

  if (record.version !== String(packageJson.version)) {
    fail(
      `the last release record is for version ${record.version}, not ${EXPECTED_VERSION}. Run pnpm release:pack again.`,
    );
    return undefined;
  }

  const checksum = sha256(found.path);

  if (checksum !== record.checksum) {
    fail(
      "the .tgz checksum does not match the last release record. Run pnpm release:pack again.",
    );
    return undefined;
  }

  return {
    path: found.path,
    name: found.name,
    checksum,
    commit: record.commit,
  };
}

function checkChangedFiles(record, packageJson) {
  const result = run(
    "git",
    ["diff", "--name-only", record.commit, "HEAD"],
    30000,
  );

  if (result.status !== 0) {
    fail(
      `could not compare ${record.commit} with HEAD. Run pnpm release:pack and Step 8.2 again.`,
    );
    return false;
  }

  const changed = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter((line) => isPublishedFile(line, packageJson));

  if (changed.length > 0) {
    fail(
      `these files changed after packing: ${changed.join(
        ", ",
      )}. Run pnpm release:pack and Step 8.2 again.`,
    );
    return false;
  }

  return true;
}

async function askForConfirmation(release) {
  await inputGuard.release();
  console.log("This exact file will be published:");
  console.log(`  Package: ${EXPECTED_NAME}@${EXPECTED_VERSION}`);
  console.log(`  File: ${release.path}`);
  console.log(`  SHA-256: ${release.checksum}`);
  console.log(`  Packed commit: ${release.commit}`);
  console.log(
    "  Contents: dist, README.md, LICENSE and CHANGELOG.md from package.json",
  );

  const answer = await readFreshAnswer({
    question: 'Type "yes" to publish: ',
    timeoutMs: confirmTimeoutMs,
  });

  if (answer === null) {
    process.exitCode = 1;
    return false;
  }

  if (answer.trim() !== "yes") {
    console.log(
      `You typed: ${JSON.stringify(answer.trim())}. Nothing was published.`,
    );
    process.exitCode = 1;
    return false;
  }

  return true;
}

function publish(release) {
  const target = targetFor("npm", ["publish", release.path]);
  const result = spawnSync(target.file, target.args, {
    cwd: repoRoot,
    stdio: "inherit",
    timeout: publishTimeoutMs,
    env: { ...process.env, NO_COLOR: "1" },
  });

  if (result.error !== undefined) {
    fail("npm publish could not run.");
    return false;
  }

  if (result.status !== 0) {
    fail("npm publish failed. Nothing else was done.");
    return false;
  }

  return true;
}

function hasVersion(result) {
  if (result.status !== 0) {
    return false;
  }

  const output = result.stdout.trim();

  if (output === "") {
    return false;
  }

  try {
    return JSON.parse(output) === EXPECTED_VERSION;
  } catch {
    return output.includes(EXPECTED_VERSION);
  }
}

async function waitForNpm() {
  const deadline = Date.now() + pollTimeoutMs;

  while (true) {
    const result = run(
      "npm",
      ["view", `${EXPECTED_NAME}@${EXPECTED_VERSION}`, "version", "--json"],
      Math.min(pollIntervalMs + 60000, pollTimeoutMs),
    );

    if (hasVersion(result)) {
      console.log(`Confirmed: ${EXPECTED_NAME}@${EXPECTED_VERSION} is on npm.`);
      return true;
    }

    const remaining = deadline - Date.now();

    if (remaining <= 0) {
      fail(
        `${EXPECTED_NAME}@${EXPECTED_VERSION} did not appear on npm within 5 minutes. Check npm before trying again.`,
      );
      return false;
    }

    await delay(Math.min(pollIntervalMs, remaining));
  }
}

async function main() {
  if (!checkSignIn()) {
    return;
  }

  const packageJson = readPackageJson();

  if (!checkVersion(packageJson)) {
    return;
  }

  const release = checkReleaseFile(packageJson);

  if (release === undefined) {
    return;
  }

  if (!checkChangedFiles(release, packageJson)) {
    return;
  }

  if (!(await askForConfirmation(release))) {
    return;
  }

  if (!publish(release)) {
    return;
  }

  await waitForNpm();
}

try {
  await main();
} finally {
  inputGuard.stop();
}
