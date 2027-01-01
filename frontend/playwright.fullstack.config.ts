import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

const FRONTEND_PORT = 3100;
const BACKEND_PORT = 5001;
const ML_PORT = 5050;

const baseURL = `http://localhost:${FRONTEND_PORT}`;
const backendURL = `http://127.0.0.1:${BACKEND_PORT}`;
const mlURL = `http://127.0.0.1:${ML_PORT}`;

const backendDirectory = path.resolve(__dirname, "../backend");

/*
 * Authenticated end-to-end coverage runs against the real Express API, a
 * PostgreSQL database seeded with deterministic fixtures, and a small ML stub.
 * It lives in its own config so the fast public suite stays isolated and can
 * keep running without a database.
 */
export default defineConfig({
  testDir: "./e2e-fullstack",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI
    ? [
        ["list"],
        ["html", { open: "never", outputFolder: "playwright-report-fullstack" }],
      ]
    : [["list"]],
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chrome",
      },
    },
  ],
  webServer: [
    {
      command: "node e2e-fullstack/support/ml-stub.mjs",
      url: `${mlURL}/health`,
      env: {
        PORT: String(ML_PORT),
      },
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: "npm run seed:e2e && npm start",
      cwd: backendDirectory,
      url: `${backendURL}/api/health`,
      env: {
        PORT: String(BACKEND_PORT),
        ML_SERVICE_URL: mlURL,
        LOG_LEVEL: "warn",
        JWT_SECRET:
          process.env.JWT_SECRET || "fullstack-e2e-only-jwt-secret",
        /*
         * Every spec shares the loopback IP, so a full run can exceed the
         * production API limit. Raise the test-server limits so the suite
         * stays deterministic; production defaults are unchanged.
         */
        API_RATE_LIMIT: "10000",
        AUTH_RATE_LIMIT: "10000",
        LOGIN_RATE_LIMIT: "10000",
      },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: process.env.CI
        ? `npm run start -- -p ${FRONTEND_PORT}`
        : `npm run dev -- -p ${FRONTEND_PORT}`,
      url: baseURL,
      env: {
        NEXT_PUBLIC_API_URL: `http://localhost:${BACKEND_PORT}`,
      },
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
});
