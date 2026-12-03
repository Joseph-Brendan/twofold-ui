#!/usr/bin/env node
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";

const args = process.argv.slice(2);
const logPath = process.env.FAKE_NPM_LOG;

if (logPath !== undefined) {
  appendFileSync(logPath, `${args.join(" ")}\n`, "utf8");
}

function exitWith(code, message) {
  if (message !== undefined) {
    const stream = code === 0 ? process.stdout : process.stderr;
    stream.write(`${message}\n`);
  }

  process.exit(code);
}

const command = args[0];

if (command === "whoami") {
  if (process.env.FAKE_NPM_WHOAMI === "fail") {
    exitWith(1, "not signed in");
  }

  exitWith(0, process.env.FAKE_NPM_USER ?? "release-tester");
}

if (command === "view") {
  const countPath = process.env.FAKE_NPM_VIEW_COUNT;
  let count = 0;

  if (countPath !== undefined && existsSync(countPath)) {
    count = Number(readFileSync(countPath, "utf8")) || 0;
  }

  count += 1;

  if (countPath !== undefined) {
    writeFileSync(countPath, String(count), "utf8");
  }

  const sequence = (process.env.FAKE_NPM_VIEW_SEQUENCE ?? "missing")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  const value = sequence[Math.min(count - 1, sequence.length - 1)];

  if (value === "missing") {
    exitWith(1, "npm error code E404\nnpm error 404 Not Found");
  }

  if (value === "error") {
    exitWith(1, "npm error network request failed");
  }

  exitWith(0, JSON.stringify(value));
}

if (command === "publish") {
  const tarball = args[1] ?? "";

  if (
    process.env.FAKE_NPM_REQUIRE_TARBALL === "yes" &&
    !tarball.endsWith(".tgz")
  ) {
    exitWith(1, "npm error a tarball path is required");
  }

  const failure = process.env.FAKE_NPM_PUBLISH_EXIT;

  if (failure !== undefined) {
    exitWith(
      Number(failure),
      process.env.FAKE_NPM_PUBLISH_MESSAGE ?? "publish failed",
    );
  }

  exitWith(0, `+ twofold-ui@0.1.0 ${tarball}`);
}

exitWith(1, `fake npm: unsupported command ${String(command)}`);
