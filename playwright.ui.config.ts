import { defineConfig, devices } from "@playwright/test";

const BASE_URL = "http://localhost:4173";

export default defineConfig({
  testDir: "./tests/ui",
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  timeout: 30000,
  expect: {
    timeout: 5000,
  },
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    ...devices["Desktop Chrome"],
    actionTimeout: 5000,
    navigationTimeout: 15000,
    trace: "off",
    video: "off",
    screenshot: "off",
  },
  webServer: {
    command:
      "pnpm example:build && pnpm --filter twofold-ui-salon-example preview",
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 120000,
  },
});
