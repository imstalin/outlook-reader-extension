import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright config used when running tests via `npx playwright test`. The
 * server-driven runner in `automation/src/utils/runner.js` does not require
 * this file — it launches the browser directly via the `playwright` package.
 */
export default defineConfig({
  testDir: "./src/workflows",
  timeout: 5 * 60 * 1000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    headless: false,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 30_000,
    navigationTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
});
