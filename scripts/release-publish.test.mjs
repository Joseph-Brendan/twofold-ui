import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const repoRoot = process.cwd();
const scriptPath = join(repoRoot, "scripts", "release-publish.mjs");
const fakeNpmPath = join(repoRoot, "test", "fixtures", "fake-npm.mjs");
const fakeGitPath = join(repoRoot, "test", "fixtures", "fake-git.mjs");
const packedCommit = "a".repeat(40);
const token = "super-secret-token";

const temporaryDirectories = [];

function createContext() {
  const root = mkdtempSync(join(tmpdir(), "twofold-release-publish-"));
  temporaryDirectories.push(root);
  const releaseDir = join(root, "release");
  mkdirSync(releaseDir);
  const context = {
    root,
    releaseDir,
    logPath: join(root, "BUILD-LOG.md"),
    npmLog: join(root, "npm.log"),
    gitLog: join(root, "git.log"),
    viewCount: join(root, "view-count.txt"),
  };
  return context;
}

function writeTarball(context, name = "twofold-ui-0.1.0.tgz") {
  const path = join(context.releaseDir, name);
  writeFileSync(path, `tarball bytes for ${name}\n`, "utf8");
  return path;
}

function checksum(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function writeReleaseRecord(context, options = {}) {
  const record = [
    "# Build log",
    "",
    "## Release pack",
    "- Date: 2026-12-03T00:00:00.000Z",
    `- Version: ${options.version ?? "0.1.0"}`,
    `- Packed commit: ${options.commit ?? packedCommit}`,
    `- Packed file: ${options.file ?? join(context.releaseDir, "twofold-ui-0.1.0.tgz")}`,
    `- SHA-256: ${options.checksum ?? "0".repeat(64)}`,
    "",
  ].join("\n");
  writeFileSync(context.logPath, record, "utf8");
}

function baseEnvironment(context) {
  return {
    ...process.env,
    TWOFOLD_RELEASE_DIR: context.releaseDir,
    TWOFOLD_RELEASE_LOG: context.logPath,
    TWOFOLD_NPM_BIN: fakeNpmPath,
    TWOFOLD_GIT_BIN: fakeGitPath,
    TWOFOLD_PUBLISH_POLL_MS: "20",
    TWOFOLD_PUBLISH_TIMEOUT_MS: "200",
    TWOFOLD_CONFIRM_TIMEOUT_MS: "1000",
    TWOFOLD_NPM_PUBLISH_TIMEOUT_MS: "3000",
    FAKE_NPM_LOG: context.npmLog,
    FAKE_NPM_VIEW_COUNT: context.viewCount,
    FAKE_NPM_VIEW_SEQUENCE: "missing",
    FAKE_GIT_LOG: context.gitLog,
    FAKE_GIT_DIFF: "",
    NPM_TOKEN: token,
  };
}

function readLog(path) {
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

function runToStop(environment) {
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: repoRoot,
    encoding: "utf8",
    env: environment,
    timeout: 5000,
  });

  return {
    status: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function startInteractive(environment) {
  const child = spawn(process.execPath, [scriptPath], {
    cwd: repoRoot,
    env: environment,
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stdout = "";
  let stderr = "";
  const listeners = new Set();

  const notify = () => {
    for (const listener of Array.from(listeners)) {
      listener();
    }
  };

  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
    notify();
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
    notify();
  });

  const exited = new Promise((resolve) => {
    child.on("exit", (code, signal) => {
      resolve({ code, signal });
    });
  });

  function waitForOutput(text, timeoutMs = 3000) {
    return new Promise((resolve, reject) => {
      const check = () => {
        if (`${stdout}${stderr}`.includes(text)) {
          cleanup();
          resolve();
        }
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(
          new Error(
            `Timed out waiting for ${JSON.stringify(text)}. Output: ${stdout}${stderr}`,
          ),
        );
      }, timeoutMs);
      const cleanup = () => {
        clearTimeout(timer);
        listeners.delete(check);
      };

      listeners.add(check);
      check();
    });
  }

  return {
    child,
    exited,
    waitForOutput,
    output: () => `${stdout}${stderr}`,
  };
}

afterEach(() => {
  while (temporaryDirectories.length > 0) {
    rmSync(temporaryDirectories.pop(), { recursive: true, force: true });
  }
});

describe("release publish checks", () => {
  it("stops when npm is not signed in", () => {
    const context = createContext();
    const environment = {
      ...baseEnvironment(context),
      FAKE_NPM_WHOAMI: "fail",
    };

    const result = runToStop(environment);

    expect(result.status).toBe(1);
    expect(result.output).toContain(
      "You are not signed in to npm. Run: npm login",
    );
    expect(readLog(context.npmLog)).toContain("whoami");
    expect(readLog(context.npmLog)).not.toContain("view");
    expect(readLog(context.gitLog)).toBe("");
  });

  it("stops when version 0.1.0 is already on npm", () => {
    const context = createContext();
    const environment = {
      ...baseEnvironment(context),
      FAKE_NPM_VIEW_SEQUENCE: "0.1.0",
    };

    const result = runToStop(environment);

    expect(result.status).toBe(1);
    expect(result.output).toContain("twofold-ui@0.1.0 is already on npm.");
    expect(readLog(context.npmLog)).not.toContain("publish");
    expect(readLog(context.gitLog)).toBe("");
  });

  it("stops when the release folder has no tarball", () => {
    const context = createContext();
    rmSync(context.releaseDir, { recursive: true, force: true });

    const result = runToStop(baseEnvironment(context));

    expect(result.status).toBe(1);
    expect(result.output).toContain("Run pnpm release:pack first.");
    expect(readLog(context.npmLog)).not.toContain("publish");
    expect(readLog(context.gitLog)).toBe("");
  });

  it("stops when more than one tarball is present", () => {
    const context = createContext();
    writeTarball(context);
    writeTarball(context, "twofold-ui-0.1.0-copy.tgz");

    const result = runToStop(baseEnvironment(context));

    expect(result.status).toBe(1);
    expect(result.output).toContain("expected exactly one .tgz file");
    expect(result.output).toContain("found 2");
    expect(readLog(context.npmLog)).not.toContain("publish");
    expect(readLog(context.gitLog)).toBe("");
  });

  it("stops when the tarball checksum does not match the release record", () => {
    const context = createContext();
    writeTarball(context);
    writeReleaseRecord(context, { checksum: "0".repeat(64) });

    const result = runToStop(baseEnvironment(context));

    expect(result.status).toBe(1);
    expect(result.output).toContain(
      "the .tgz checksum does not match the last release record",
    );
    expect(readLog(context.npmLog)).not.toContain("publish");
    expect(readLog(context.gitLog)).toBe("");
  });

  it("stops when a published file or build file changed after packing", () => {
    const context = createContext();
    const tarball = writeTarball(context);
    writeReleaseRecord(context, { checksum: checksum(tarball) });
    const environment = {
      ...baseEnvironment(context),
      FAKE_GIT_DIFF:
        "src/index.ts\nscripts/release-pack.mjs\nREADME.md\ndocs/notes.md\n",
    };

    const result = runToStop(environment);

    expect(result.status).toBe(1);
    expect(result.output).toContain("src/index.ts");
    expect(result.output).toContain("scripts/release-pack.mjs");
    expect(result.output).toContain("README.md");
    expect(result.output).not.toContain("docs/notes.md");
    expect(result.output).toContain(
      "Run pnpm release:pack and Step 8.2 again.",
    );
    expect(readLog(context.npmLog)).not.toContain("publish");
  });

  it("stops when git cannot compare the packed commit with HEAD", () => {
    const context = createContext();
    const tarball = writeTarball(context);
    writeReleaseRecord(context, { checksum: checksum(tarball) });
    const environment = {
      ...baseEnvironment(context),
      FAKE_GIT_FAIL: "yes",
    };

    const result = runToStop(environment);

    expect(result.status).toBe(1);
    expect(result.output).toContain(
      "Run pnpm release:pack and Step 8.2 again.",
    );
    expect(readLog(context.npmLog)).not.toContain("publish");
  });

  it("throws away a stale yes, stops on a fresh no, and never publishes", async () => {
    const context = createContext();
    const tarball = writeTarball(context);
    writeReleaseRecord(context, { checksum: checksum(tarball) });
    const session = startInteractive(baseEnvironment(context));

    session.child.stdin.write("yes\n");
    await session.waitForOutput('Type "yes" to publish:');
    session.child.stdin.write("no\n");

    const exit = await session.exited;
    const output = session.output();

    expect(exit.code).toBe(1);
    expect(output).toContain('You typed: "no". Nothing was published.');
    expect(output).not.toContain('You typed: "yes"');
    expect(readLog(context.npmLog)).not.toContain("publish");
  });

  it("publishes the exact tarball, polls npm and confirms the new version", async () => {
    const context = createContext();
    const tarball = writeTarball(context);
    writeReleaseRecord(context, { checksum: checksum(tarball) });
    const environment = {
      ...baseEnvironment(context),
      FAKE_NPM_VIEW_SEQUENCE: "missing,missing,0.1.0",
      FAKE_NPM_REQUIRE_TARBALL: "yes",
    };
    const session = startInteractive(environment);

    await session.waitForOutput('Type "yes" to publish:');
    session.child.stdin.write("yes\n");

    const exit = await session.exited;
    const output = session.output();
    const npmLog = readLog(context.npmLog);

    expect(exit.code).toBe(0);
    expect(output).toContain("twofold-ui@0.1.0");
    expect(output).toContain(tarball);
    expect(output).toContain(checksum(tarball));
    expect(output).toContain("Confirmed: twofold-ui@0.1.0 is on npm.");
    expect(npmLog).toContain(`publish ${tarball}`);
    expect(readLog(context.viewCount).trim()).toBe("3");
    expect(output).not.toContain(token);
  });

  it("stops after five minutes worth of polling when the version never appears", async () => {
    const context = createContext();
    const tarball = writeTarball(context);
    writeReleaseRecord(context, { checksum: checksum(tarball) });
    const environment = {
      ...baseEnvironment(context),
      TWOFOLD_PUBLISH_TIMEOUT_MS: "120",
      FAKE_NPM_VIEW_SEQUENCE: "missing",
    };
    const session = startInteractive(environment);

    await session.waitForOutput('Type "yes" to publish:');
    session.child.stdin.write("yes\n");

    const exit = await session.exited;
    const output = session.output();

    expect(exit.code).toBe(1);
    expect(output).toContain("did not appear on npm within 5 minutes");
    expect(Number(readLog(context.viewCount).trim())).toBeGreaterThan(1);
    expect(output).not.toContain(token);
  });

  it("stops when npm publish fails", async () => {
    const context = createContext();
    const tarball = writeTarball(context);
    writeReleaseRecord(context, { checksum: checksum(tarball) });
    const environment = {
      ...baseEnvironment(context),
      FAKE_NPM_PUBLISH_EXIT: "1",
      FAKE_NPM_PUBLISH_MESSAGE: "the registry refused the upload",
    };
    const session = startInteractive(environment);

    await session.waitForOutput('Type "yes" to publish:');
    session.child.stdin.write("yes\n");

    const exit = await session.exited;
    const output = session.output();

    expect(exit.code).toBe(1);
    expect(output).toContain("npm publish failed");
    expect(output).not.toContain(token);
  });
});
