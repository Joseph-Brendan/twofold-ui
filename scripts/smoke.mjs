#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import { chromium, expect } from "@playwright/test";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const installScriptNames = [
  "preinstall",
  "install",
  "postinstall",
  "prepare",
  "publish",
  "prepublishOnly",
];
const toolNames = [
  "twofold_get_component_guide",
  "twofold_get_replacement_steps",
  "twofold_get_setup",
  "twofold_list_components",
];

let temporaryRoot;
let appDirectory;
let previewProcess;
let browser;
let mcpProcess;
let failure;
let currentStep = "a";

function quoteWindowsArgument(value) {
  if (/^[A-Za-z0-9_./:=@+-]+$/.test(value)) {
    return value;
  }
  return `"${value}"`;
}

function launch(commandName, args) {
  if (process.platform !== "win32" || commandName === "node") {
    return { file: commandName, args };
  }

  const line = [`${commandName}.cmd`, ...args.map(quoteWindowsArgument)].join(
    " ",
  );
  return { file: "cmd.exe", args: ["/d", "/s", "/c", line] };
}

function pass(label, detail) {
  console.log(
    detail === undefined ? `PASS ${label}` : `PASS ${label}: ${detail}`,
  );
}

function fail(label, message) {
  console.log(`FAIL ${label}: ${message}`);
}

function plainMessage(error) {
  if (error instanceof Error) {
    return error.message.replace(/\s+/g, " ").trim();
  }
  return String(error);
}

function tail(value, lineCount = 8) {
  const text = value.trim();
  if (text.length === 0) {
    return "the command printed no reason";
  }
  return text.split("\n").slice(-lineCount).join(" | ");
}

function run(commandName, args, options = {}) {
  const target = launch(commandName, args);
  const result = spawnSync(target.file, target.args, {
    cwd: options.cwd ?? repoRoot,
    encoding: "utf8",
    timeout: options.timeout ?? 120000,
    maxBuffer: 30 * 1024 * 1024,
    env: {
      ...process.env,
      CI: "1",
      NO_COLOR: "1",
      npm_config_yes: "false",
    },
  });

  if (result.error !== undefined) {
    throw new Error(`${commandName} could not run. ${result.error.message}`);
  }

  if (result.status !== 0) {
    throw new Error(
      `${commandName} failed with code ${String(result.status)}. ${tail(
        `${result.stdout ?? ""}\n${result.stderr ?? ""}`,
      )}`,
    );
  }

  return {
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function stopProcess(child) {
  if (child === undefined || child.exitCode !== null) {
    return;
  }

  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
    return;
  }

  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

async function waitFor(predicate, timeout, label) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await predicate();
    if (value !== undefined && value !== false) {
      return value;
    }
    await sleep(100);
  }
  throw new Error(
    `${label} did not finish within ${String(timeout / 1000)} seconds`,
  );
}

function completeLines(text) {
  const lines = text.split("\n");
  lines.pop();
  return lines.filter((line) => line.trim().length > 0);
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        server.close();
        reject(new Error("no free port was found"));
        return;
      }
      server.close(() => resolve(address.port));
    });
  });
}

async function walk(directory, found = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(fullPath, found);
    } else {
      found.push(fullPath);
    }
  }
  return found;
}

function appSource() {
  return {
    "index.html": `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Twofold UI smoke app</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
    "tsconfig.json": `{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vite/client"]
  },
  "include": ["src"]
}
`,
    "vite.config.ts": `import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: {
    sourcemap: false,
  },
});
`,
    "src/vite-env.d.ts": `/// <reference types="vite/client" />
`,
    "src/main.tsx": `import { createRoot } from "react-dom/client";
import "twofold-ui/theme.css";
import { App } from "./App";

const rootElement = document.getElementById("root");

if (rootElement === null) {
  throw new Error("The page is missing its root element.");
}

createRoot(rootElement).render(<App />);
`,
    "src/App.tsx": `import {
  BookingForm,
  CheckoutButton,
  ConfirmAction,
  OptionPicker,
  SearchBox,
  SignupForm,
} from "twofold-ui";

const services = [
  {
    id: "box-braids",
    label: "Box braids",
    description: "A simple braid style.",
  },
];

const lengths = [
  { value: "shoulder", label: "Shoulder length" },
  {
    value: "waist",
    label: "Waist length",
    available: false,
    unavailableReason: "Not available this week.",
  },
];

function futureDate(): string {
  const day = new Date();
  day.setDate(day.getDate() + 3);
  return day.toISOString().slice(0, 10);
}

export function App() {
  return (
    <main>
      <h1>Twofold UI smoke app</h1>

      <section>
        <h2>Booking</h2>
        <BookingForm
          label="Book a braid"
          services={services}
          defaultService="box-braids"
          defaultDate={futureDate()}
          getSlots={() => [
            { time: "09:00", available: true },
            { time: "11:00", available: false },
          ]}
          onBook={() => ({ reference: "SMOKE-1001" })}
        />
      </section>

      <section>
        <h2>Payment</h2>
        <CheckoutButton
          amount={500000}
          currency="NGN"
          itemLabel="Smoke deposit"
          buttonLabel="Pay deposit"
          onPay={() => ({ reference: "PAY-1001" })}
        />
      </section>

      <section>
        <h2>Choice</h2>
        <OptionPicker
          label="Choose length"
          options={lengths}
          defaultValue="shoulder"
        />
      </section>

      <section>
        <h2>Search</h2>
        <SearchBox
          label="Find a style"
          onSearch={() => [
            {
              id: "box-braids",
              title: "Box braids",
              summary: "A simple braid style.",
              url: "https://example.com/box-braids",
            },
          ]}
        />
      </section>

      <section>
        <h2>Sign up</h2>
        <SignupForm
          label="Join the list"
          submitLabel="Send"
          fields={[
            { name: "name", type: "name", label: "Your name", required: true },
            {
              name: "email",
              type: "email",
              label: "Email address",
              required: true,
            },
          ]}
          onSubmit={() => ({ message: "Thank you from the smoke test." })}
        />
      </section>

      <section>
        <h2>Cancel</h2>
        <ConfirmAction
          actionName="cancel_smoke_booking"
          buttonLabel="Cancel booking"
          consequence="This cancels the smoke test booking."
          onConfirm={() => ({ message: "Cancelled by the smoke test." })}
        />
      </section>
    </main>
  );
}
`,
    "src/ssr.tsx": `import { renderToStaticMarkup } from "react-dom/server";
import { App } from "./App";

const html = renderToStaticMarkup(<App />);
const expected = [
  ["BookingForm", "tf-booking-form", "Book a braid"],
  ["CheckoutButton", "tf-checkout", "Pay deposit"],
  ["OptionPicker", "tf-option-picker", "Choose length"],
  ["SearchBox", "tf-search", "Find a style"],
  ["SignupForm", "tf-signup-form", "Join the list"],
  ["ConfirmAction", "tf-confirm-action", "Cancel booking"],
];

for (const [name, className, text] of expected) {
  if (!html.includes(className)) {
    throw new Error(\`\${name} did not render on the server.\`);
  }
  if (!html.includes(text)) {
    throw new Error(\`\${name} lost its visible text on the server.\`);
  }
  console.log(\`Rendered \${name} on the server.\`);
}

console.log(\`The server rendered \${String(html.length)} characters.\`);
`,
  };
}

async function createApplication(tarballName) {
  await mkdir(join(appDirectory, "src"), { recursive: true });

  const packageJson = {
    name: "twofold-ui-smoke-app",
    private: true,
    version: "0.0.0",
    type: "module",
    scripts: {
      build: "vite build",
      typecheck: "tsc --noEmit",
    },
    dependencies: {
      react: "^19.3.1",
      "react-dom": "^19.3.1",
      "twofold-ui": `file:../${tarballName}`,
    },
    devDependencies: {
      "@types/react": "^19.3.3",
      "@types/react-dom": "^19.3.0",
      "@vitejs/plugin-react": "^6.3.0",
      typescript: "^6.0.3",
      vite: "^8.4.0",
    },
  };

  await writeFile(
    join(appDirectory, "package.json"),
    `${JSON.stringify(packageJson, null, 2)}\n`,
    "utf8",
  );

  for (const [path, content] of Object.entries(appSource())) {
    await writeFile(join(appDirectory, path), content, "utf8");
  }
}

function checkBuildWarnings(output) {
  const packageWarnings = output
    .split(/\r?\n/)
    .filter((line) => /warn/i.test(line) && /twofold/i.test(line));

  if (packageWarnings.length > 0) {
    throw new Error(
      `the build warned about the package: ${packageWarnings.join(" | ")}`,
    );
  }
}

async function serveAndCheck() {
  const port = await getFreePort();
  const url = `http://127.0.0.1:${String(port)}/`;
  const previewTarget = launch("pnpm", [
    "exec",
    "vite",
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--strictPort",
  ]);
  previewProcess = spawn(previewTarget.file, previewTarget.args, {
    cwd: appDirectory,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
    env: { ...process.env, NO_COLOR: "1" },
  });

  let previewError = "";
  previewProcess.stderr?.setEncoding("utf8");
  previewProcess.stderr?.on("data", (chunk) => {
    previewError += chunk;
  });

  await waitFor(
    async () => {
      if (previewProcess !== undefined && previewProcess.exitCode !== null) {
        throw new Error(`the preview server stopped. ${tail(previewError)}`);
      }
      try {
        const response = await fetch(url);
        return response.ok;
      } catch {
        return false;
      }
    },
    30000,
    "the preview server",
  );

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const consoleErrors = [];

  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    consoleErrors.push(error.message);
  });

  await page.goto(url, { waitUntil: "load", timeout: 15000 });

  const selectors = [
    ".tf-booking-form",
    ".tf-checkout",
    ".tf-option-picker",
    ".tf-search",
    ".tf-signup-form",
    ".tf-confirm-action",
  ];
  for (const selector of selectors) {
    await expect(page.locator(selector).first()).toBeVisible({
      timeout: 10000,
    });
  }

  const booking = page.locator(".tf-booking-form");
  await expect(booking.getByRole("radio", { name: "09:00" })).toBeVisible({
    timeout: 10000,
  });
  await booking.getByRole("radio", { name: "09:00" }).check();
  await booking
    .getByRole("textbox", { name: "Your name" })
    .fill("Smoke Person");
  await booking
    .getByRole("textbox", { name: "Email address" })
    .fill("smoke@example.com");
  await booking.getByRole("button", { name: "Book appointment" }).click();
  await expect(booking.getByRole("status")).toContainText(
    "Reference: SMOKE-1001.",
    { timeout: 10000 },
  );

  if (consoleErrors.length > 0) {
    throw new Error(
      `the browser console showed ${String(consoleErrors.length)} errors: ${tail(
        consoleErrors.slice(0, 3).join("\n"),
        3,
      )}`,
    );
  }
}

async function checkInstalledPackage() {
  const installedPackage = join(appDirectory, "node_modules", "twofold-ui");
  const files = await walk(installedPackage);
  const nativeFiles = files.filter((file) =>
    /(?:\.node|binding\.gyp)$/.test(file),
  );

  if (nativeFiles.length > 0) {
    throw new Error(
      `the installed package has native files: ${nativeFiles.join(", ")}`,
    );
  }

  const installedJson = JSON.parse(
    await readFile(join(installedPackage, "package.json"), "utf8"),
  );
  const scripts =
    installedJson.scripts === undefined ? {} : installedJson.scripts;
  const installScripts = installScriptNames.filter(
    (name) => scripts[name] !== undefined,
  );

  if (installScripts.length > 0) {
    throw new Error(
      `the installed package has install scripts: ${installScripts.join(", ")}`,
    );
  }
}

async function checkCommandLine() {
  const help = run("npx", ["twofold-ui", "--help"], {
    cwd: appDirectory,
    timeout: 60000,
  });
  if (
    !help.stdout.includes("Usage:") ||
    !help.stdout.includes("twofold-ui mcp")
  ) {
    throw new Error("npx twofold-ui --help did not print the command help");
  }

  const prompts = run("npx", ["twofold-ui", "prompts"], {
    cwd: appDirectory,
    timeout: 60000,
  });
  if (
    !prompts.stdout.includes("Twofold UI prompt pack") ||
    !prompts.stdout.includes("BookingForm")
  ) {
    throw new Error("npx twofold-ui prompts did not print the prompt pack");
  }

  let stdout = "";
  let stderr = "";
  const mcpTarget = launch("npx", ["twofold-ui", "mcp"]);
  mcpProcess = spawn(mcpTarget.file, mcpTarget.args, {
    cwd: appDirectory,
    stdio: ["pipe", "pipe", "pipe"],
    detached: process.platform !== "win32",
    env: {
      ...process.env,
      CI: "1",
      NO_COLOR: "1",
      npm_config_yes: "false",
    },
  });
  mcpProcess.stdout?.setEncoding("utf8");
  mcpProcess.stderr?.setEncoding("utf8");
  mcpProcess.stdout?.on("data", (chunk) => {
    stdout += chunk;
  });
  mcpProcess.stderr?.on("data", (chunk) => {
    stderr += chunk;
  });

  mcpProcess.stdin.write(
    `${JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: LATEST_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "twofold-smoke", version: "1.0.0" },
      },
    })}\n`,
  );

  await waitFor(
    () => {
      for (const line of completeLines(stdout)) {
        const message = JSON.parse(line);
        if (message.jsonrpc !== "2.0") {
          throw new Error("the MCP server printed a line that is not MCP");
        }
        if (message.id === 1) {
          return true;
        }
      }
      return false;
    },
    15000,
    "the MCP initialize reply",
  );

  mcpProcess.stdin.write(
    `${JSON.stringify({
      jsonrpc: "2.0",
      method: "notifications/initialized",
    })}\n`,
  );

  mcpProcess.stdin.write(
    `${JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    })}\n`,
  );

  await waitFor(
    () => {
      for (const line of completeLines(stdout)) {
        const message = JSON.parse(line);
        if (message.id === 2) {
          const tools = message.result?.tools;
          if (!Array.isArray(tools)) {
            throw new Error("the MCP server did not list its tools");
          }
          const names = tools.map((tool) => String(tool.name)).sort();
          if (JSON.stringify(names) !== JSON.stringify(toolNames)) {
            throw new Error(
              `the MCP server listed the wrong tools: ${names.join(", ")}`,
            );
          }
          return true;
        }
      }
      return false;
    },
    15000,
    "the MCP tool list",
  );

  await sleep(2000);
  mcpProcess.stdin.end();

  try {
    await waitFor(
      () => (mcpProcess === undefined ? true : mcpProcess.exitCode !== null),
      5000,
      "the MCP server stop",
    );
  } finally {
    stopProcess(mcpProcess);
  }

  if (mcpProcess.exitCode !== 0) {
    throw new Error(
      `the MCP server stopped with code ${String(mcpProcess.exitCode)}. ${tail(stderr)}`,
    );
  }

  const lines = stdout.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) {
    throw new Error("the MCP server printed too few messages");
  }

  for (const line of lines) {
    const message = JSON.parse(line);
    if (
      message === null ||
      typeof message !== "object" ||
      message.jsonrpc !== "2.0" ||
      (message.id === undefined &&
        message.method === undefined &&
        message.result === undefined &&
        message.error === undefined)
    ) {
      throw new Error("the MCP server printed a line that is not MCP");
    }
  }
}

try {
  currentStep = "a";
  run("pnpm", ["build"], { timeout: 300000 });

  temporaryRoot = await mkdtemp(join(tmpdir(), "twofold smoke é-"));
  if (!temporaryRoot.includes(" ") || !temporaryRoot.includes("é")) {
    throw new Error("the temporary folder path is missing a space or é");
  }
  appDirectory = join(temporaryRoot, "app");

  const packOutput = run(
    "pnpm",
    ["pack", "--pack-destination", temporaryRoot, "--json"],
    { timeout: 180000 },
  ).stdout;
  const start = packOutput.indexOf("{");
  const end = packOutput.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("pnpm pack did not return the packed file name");
  }
  const packReport = JSON.parse(packOutput.slice(start, end + 1));
  const tarballName = basename(String(packReport.filename));
  const tarballPath = join(temporaryRoot, tarballName);
  await stat(tarballPath);
  pass("a", "built and packed the package");

  currentStep = "b";
  pass("b", "created a fresh folder with a space and a non-English letter");

  currentStep = "c";
  await createApplication(tarballName);
  run("pnpm", ["install", "--ignore-scripts", "--reporter=append-only"], {
    cwd: appDirectory,
    timeout: 300000,
  });
  const installedManifest = JSON.parse(
    await readFile(
      join(appDirectory, "node_modules", "twofold-ui", "package.json"),
      "utf8",
    ),
  );
  if (installedManifest.name !== "twofold-ui") {
    throw new Error("the packed package was not installed from the tarball");
  }
  pass("c", "created a Vite React app and installed the packed file");

  currentStep = "d";
  run("pnpm", ["exec", "tsc", "--noEmit"], {
    cwd: appDirectory,
    timeout: 180000,
  });
  pass(
    "d",
    "wrote an app with the theme and all six components, and its types compiled",
  );

  currentStep = "e";
  const build = run("pnpm", ["exec", "vite", "build"], {
    cwd: appDirectory,
    timeout: 180000,
  });
  checkBuildWarnings(`${build.stdout}\n${build.stderr}`);
  pass("e", "the app built with no warning about the package");

  currentStep = "f";
  run(
    "pnpm",
    ["exec", "vite", "build", "--ssr", "src/ssr.tsx", "--outDir", "dist-ssr"],
    { cwd: appDirectory, timeout: 180000 },
  );
  const ssr = run("node", ["dist-ssr/ssr.js"], {
    cwd: appDirectory,
    timeout: 60000,
  });
  if (!ssr.stdout.includes("The server rendered")) {
    throw new Error("the server render did not finish");
  }
  pass("f", "rendered every component to a string on the server");

  currentStep = "g";
  await serveAndCheck();
  pass(
    "g",
    "the browser showed every component and completed a booking with no console errors",
  );

  currentStep = "h";
  await checkCommandLine();
  pass(
    "h",
    "npx help and prompts worked, and MCP stdout carried only MCP messages",
  );

  currentStep = "i";
  await checkInstalledPackage();
  pass("i", "the installed package has no native files and no install scripts");
} catch (error) {
  failure = error;
  console.log(`FAIL ${currentStep}: ${plainMessage(error)}`);
} finally {
  if (browser !== undefined) {
    try {
      await browser.close();
    } catch {
      // The browser is already gone.
    }
  }
  stopProcess(previewProcess);
  stopProcess(mcpProcess);

  currentStep = "j";
  try {
    if (temporaryRoot !== undefined) {
      await rm(temporaryRoot, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 200,
      });
    }
    pass("j", "removed the temporary folder");
  } catch (error) {
    fail("j", plainMessage(error));
    failure = failure ?? error;
  }
}

if (failure === undefined) {
  pass("k", "printed one plain PASS line for every step");
  console.log("PASS smoke test");
} else {
  console.log("FAIL k: a step did not pass");
  console.log("FAIL smoke test");
  process.exitCode = 1;
}
