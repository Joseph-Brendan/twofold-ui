#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { buildCommand, buildPnpmPackCommand } from "./lib/command.mjs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const packageJsonPath = join(repoRoot, "package.json");
const distDirectory = join(repoRoot, "dist");
const packedSizeLimit = 200 * 1024;

const expectedExports = {
  ".": {
    types: "./dist/index.d.ts",
    default: "./dist/index.js",
  },
  "./overlay": {
    types: "./dist/overlay.d.ts",
    default: "./dist/overlay.js",
  },
  "./theme.css": "./dist/theme.css",
  "./package.json": "./package.json",
};

const expectedFiles = ["dist", "README.md", "LICENSE", "CHANGELOG.md"];
const expectedBin = { "twofold-ui": "./dist/cli.js" };
const expectedEngines = "^22.22.2 || ^24.15.0 || >=26.0.0";
const expectedPeerDependencies = { react: ">=18", "react-dom": ">=18" };
const expectedIgnoredBuilds = ["esbuild", "fsevents"];
const expectedDependencies = [
  "@modelcontextprotocol/server",
  "use-webmcp-tool",
];
const requiredPackedFiles = [
  "dist/index.js",
  "dist/index.d.ts",
  "dist/overlay.js",
  "dist/overlay.d.ts",
  "dist/cli.js",
  "dist/theme.css",
];
const installScriptNames = [
  "preinstall",
  "install",
  "postinstall",
  "prepare",
  "prepublishOnly",
];
const allowedDistFile = /^dist\/[^/]+\.(?:js|css|d\.ts)$/;
const forbiddenPackedPath =
  /(?:^|\/)(?:\.env[^/]*|[^/]*\.(?:map|node|pem|key)|binding\.gyp)$|^(?:src|tests?|examples?|coverage|research|reviews|\.changeset)\//;

let failed = false;

function pass(label, detail) {
  console.log(
    detail === undefined ? `PASS ${label}` : `PASS ${label}: ${detail}`,
  );
}

function fail(label, message) {
  failed = true;
  console.log(`FAIL ${label}: ${message}`);
}

function shortOutput(value) {
  const text = value.trim();
  if (text.length === 0) {
    return "the command printed no reason";
  }

  const lines = text.split("\n");
  return lines.slice(-8).join(" | ");
}

function runTarget(target, label, timeout, cwd = repoRoot) {
  const result = spawnSync(target.file, target.args, {
    cwd,
    encoding: "utf8",
    timeout,
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: "1" },
  });

  if (result.error !== undefined) {
    throw new Error(`${label} could not run. ${result.error.message}`);
  }

  if (result.status !== 0) {
    throw new Error(
      `${label} exited with code ${String(result.status)}. ${shortOutput(
        `${result.stdout ?? ""}\n${result.stderr ?? ""}`,
      )}`,
    );
  }

  return `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
}

function run(commandName, args, label, timeout, cwd = repoRoot) {
  return runTarget(buildCommand(commandName, args), label, timeout, cwd);
}

function checkFields() {
  const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));
  const problems = [];

  if (packageJson.name !== "twofold-ui") {
    problems.push("the name is not twofold-ui");
  }
  if (packageJson.version !== "0.1.0") {
    problems.push("the version is not 0.1.0");
  }
  if (Object.hasOwn(packageJson, "private")) {
    problems.push("private must be removed");
  }
  if (packageJson.type !== "module") {
    problems.push("type is not module");
  }
  if (packageJson.license !== "MIT") {
    problems.push("license is not MIT");
  }
  if (
    typeof packageJson.description !== "string" ||
    packageJson.description.trim().length === 0
  ) {
    problems.push("description is missing");
  }
  if (packageJson.types !== "./dist/index.d.ts") {
    problems.push("the top level types field is wrong");
  }
  if (!isDeepStrictEqual(packageJson.exports, expectedExports)) {
    problems.push("exports do not match the three public entries");
  }
  if (!isDeepStrictEqual(packageJson.sideEffects, ["*.css"])) {
    problems.push("sideEffects does not list only CSS files");
  }
  if (!isDeepStrictEqual(packageJson.files, expectedFiles)) {
    problems.push("the files list is wrong");
  }
  if (!isDeepStrictEqual(packageJson.bin, expectedBin)) {
    problems.push("the bin field is wrong");
  }
  if (packageJson.engines === undefined) {
    problems.push("engines is missing");
  } else if (packageJson.engines.node !== expectedEngines) {
    problems.push("the engines node range is wrong");
  }
  if (
    !isDeepStrictEqual(packageJson.peerDependencies, expectedPeerDependencies)
  ) {
    problems.push("peerDependencies must be react and react-dom 18 or later");
  }
  if (
    !Array.isArray(packageJson.keywords) ||
    packageJson.keywords.length < 3 ||
    packageJson.keywords.some(
      (keyword) => typeof keyword !== "string" || keyword.trim().length === 0,
    )
  ) {
    problems.push("keywords are missing or empty");
  }
  if (
    packageJson.repository === undefined ||
    packageJson.repository.type !== "git" ||
    packageJson.repository.url !==
      "git+https://github.com/Joseph-Brendan/twofold-ui.git"
  ) {
    problems.push("repository does not point to the real GitHub repository");
  }
  if (
    packageJson.homepage !==
    "https://github.com/Joseph-Brendan/twofold-ui#readme"
  ) {
    problems.push("homepage does not point to the real GitHub repository");
  }
  if (
    packageJson.bugs === undefined ||
    packageJson.bugs.url !==
      "https://github.com/Joseph-Brendan/twofold-ui/issues"
  ) {
    problems.push("bugs does not point to the real GitHub repository");
  }
  if (packageJson.packageManager !== "pnpm@10.34.9") {
    problems.push("packageManager is not the pinned pnpm version");
  }
  if (
    packageJson.pnpm === undefined ||
    !isDeepStrictEqual(
      packageJson.pnpm.ignoredBuiltDependencies,
      expectedIgnoredBuilds,
    )
  ) {
    problems.push("pnpm.ignoredBuiltDependencies is wrong");
  }
  if (
    packageJson.dependencies === undefined ||
    !isDeepStrictEqual(
      Object.keys(packageJson.dependencies).sort(),
      expectedDependencies,
    )
  ) {
    problems.push("runtime dependencies do not match the stack");
  }

  for (const scriptName of installScriptNames) {
    if (
      packageJson.scripts !== undefined &&
      packageJson.scripts[scriptName] !== undefined
    ) {
      problems.push(`the package has an ${scriptName} script`);
    }
  }

  for (const entry of [".", "./overlay"]) {
    const exportEntry = packageJson.exports?.[entry];
    if (
      exportEntry === undefined ||
      typeof exportEntry !== "object" ||
      typeof exportEntry.types !== "string"
    ) {
      problems.push(`${entry} has no types`);
    }
  }

  if (!existsSync(join(repoRoot, "dist", "index.d.ts"))) {
    problems.push("dist/index.d.ts does not exist, run pnpm build");
  }
  if (!existsSync(join(repoRoot, "dist", "overlay.d.ts"))) {
    problems.push("dist/overlay.d.ts does not exist, run pnpm build");
  }
  if (!existsSync(join(repoRoot, "dist", "cli.js"))) {
    problems.push("dist/cli.js does not exist, run pnpm build");
  }

  if (problems.length > 0) {
    fail("package fields", problems.join("; "));
    return;
  }

  pass("package fields match SPEC section 10 and the package is public");
}

function checkPublint() {
  try {
    const output = run(
      "pnpm",
      ["exec", "publint", "--strict"],
      "publint",
      180000,
    );
    if (!output.includes("All good!")) {
      throw new Error("publint did not report All good");
    }
    pass("publint found no packaging problems");
  } catch (error) {
    fail("publint", error instanceof Error ? error.message : String(error));
  }
}

function checkTypes() {
  try {
    run(
      "pnpm",
      [
        "exec",
        "attw",
        "--pack",
        ".",
        "--profile",
        "esm-only",
        "--entrypoints",
        ".",
        "./overlay",
      ],
      "the type check",
      180000,
    );
    pass("the type declarations work for ESM and bundler projects");
  } catch (error) {
    fail(
      "type declarations",
      error instanceof Error ? error.message : String(error),
    );
  }
}

function walk(directory, root = directory, found = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, root, found);
    } else {
      found.push(relative(root, fullPath).split(sep).join("/"));
    }
  }
  return found;
}

function checkPackedPackage() {
  if (!existsSync(distDirectory)) {
    fail("packed file list", "dist does not exist, run pnpm build");
    return;
  }

  const temporaryDirectory = mkdtempSync(join(tmpdir(), "twofold-package-"));
  let tarballPath = "";
  let packedSourcePath = "";

  try {
    const output = runTarget(
      buildPnpmPackCommand(),
      "pnpm pack",
      180000,
      repoRoot,
    );
    const start = output.indexOf("{");
    const end = output.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) {
      throw new Error("pnpm pack did not return the packed file list");
    }

    const report = JSON.parse(output.slice(start, end + 1));
    const reportedPath = String(report.filename);
    packedSourcePath = isAbsolute(reportedPath)
      ? reportedPath
      : join(repoRoot, reportedPath);
    tarballPath = join(temporaryDirectory, basename(packedSourcePath));
    copyFileSync(packedSourcePath, tarballPath);
    rmSync(packedSourcePath, { force: true });
    packedSourcePath = "";
    const packedFiles = report.files.map((file) => String(file.path)).sort();
    const distFiles = walk(distDirectory)
      .map((file) => `dist/${file}`)
      .sort();
    const expected = [
      "CHANGELOG.md",
      "LICENSE",
      "README.md",
      "package.json",
      ...distFiles,
    ].sort();

    const problems = [];
    if (!isDeepStrictEqual(packedFiles, expected)) {
      const missing = expected.filter((file) => !packedFiles.includes(file));
      const extra = packedFiles.filter((file) => !expected.includes(file));
      problems.push(
        `the packed list differs (missing: ${missing.join(", ") || "none"}; extra: ${
          extra.join(", ") || "none"
        })`,
      );
    }

    for (const file of packedFiles) {
      if (forbiddenPackedPath.test(file)) {
        problems.push(`the packed package contains ${file}`);
      }
      if (file.startsWith("dist/") && !allowedDistFile.test(file)) {
        problems.push(
          `the packed package contains an unexpected build file ${file}`,
        );
      }
    }

    for (const file of requiredPackedFiles) {
      if (!packedFiles.includes(file)) {
        problems.push(`the packed package is missing ${file}`);
      }
    }

    if (problems.length > 0) {
      fail("packed file list", problems.join("; "));
      return;
    }

    const size = statSync(tarballPath).size;
    if (size >= packedSizeLimit) {
      fail(
        "packed size",
        `${(size / 1024).toFixed(1)} KB is not under 200.0 KB`,
      );
      return;
    }

    pass("packed file list matches SPEC section 10 exactly");
    pass(`packed size is under 200 KB (${(size / 1024).toFixed(1)} KB)`);
  } catch (error) {
    fail(
      "packed package",
      error instanceof Error ? error.message : String(error),
    );
  } finally {
    if (packedSourcePath !== "") {
      rmSync(packedSourcePath, { force: true });
    }
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
}

function checkAudit() {
  try {
    const output = run(
      "pnpm",
      ["audit", "--prod", "--json"],
      "the production audit",
      180000,
    );
    const start = output.indexOf("{");
    const end = output.lastIndexOf("}");
    const report = JSON.parse(output.slice(start, end + 1));
    const advisories =
      report.advisories === undefined ? [] : Object.values(report.advisories);
    const vulnerabilityCount =
      report.metadata?.vulnerabilities === undefined
        ? 0
        : Object.values(report.metadata.vulnerabilities).reduce(
            (total, count) => total + Number(count),
            0,
          );

    if (advisories.length > 0 || vulnerabilityCount > 0) {
      throw new Error(
        `${String(advisories.length)} advisories were reported for production dependencies`,
      );
    }

    pass("production audit has zero advisories");
  } catch (error) {
    fail(
      "production audit",
      error instanceof Error ? error.message : String(error),
    );
  }
}

checkFields();
checkPublint();
checkTypes();
checkPackedPackage();
checkAudit();

if (failed) {
  console.log("FAIL package check");
  process.exitCode = 1;
} else {
  console.log("PASS package check");
}
