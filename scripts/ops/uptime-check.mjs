#!/usr/bin/env node

import {
  assert,
  assertStatus,
  DEFAULT_TIMEOUT_MS,
  defineCheck,
  joinUrl,
  normalizeBaseUrl,
  parseArgs,
  parsePositiveInteger,
  printResults,
  request,
  runChecks,
} from "./http.mjs";

const HELP = `Usage: node scripts/ops/uptime-check.mjs [options]

Options:
  --base-url <url>   Deployment to check (default: UPTIME_BASE_URL or
                     https://fin-e-scale.vercel.app)
  --ml-url <url>     Optional direct ML service URL to probe at /health
  --timeout <ms>     Per-request timeout in milliseconds (default: 40000)
  --json             Print machine-readable JSON instead of a report
  --help             Show this help

Environment:
  UPTIME_BASE_URL, UPTIME_ML_URL, UPTIME_TIMEOUT_MS

This check is intentionally lighter than the smoke test so it can run every
15 minutes. It verifies the landing page, database-backed /api/health, and
/api/ready (which in turn verifies the ML service).`;

function buildChecks({ baseUrl, mlUrl, timeoutMs }) {
  const checks = [
    defineCheck("frontend", async () => {
      const result = await request(joinUrl(baseUrl, "/"), { timeoutMs });
      assertStatus(result, 200, "Frontend");
      assert(
        result.text.includes("Fin E-Scale"),
        "Frontend response is missing the Fin E-Scale marker"
      );

      return "HTTP 200";
    }),

    defineCheck("API health", async () => {
      const result = await request(joinUrl(baseUrl, "/api/health"), {
        timeoutMs,
      });
      assertStatus(result, 200, "API health");
      assert(result.json, "API health did not return JSON");
      assert(result.json.success === true, "API health success is not true");
      assert(result.json.status === "OK", `API health status is ${result.json.status}`);
      assert(
        result.json.databaseStatus === "connected",
        `API health databaseStatus is ${result.json.databaseStatus}`
      );

      return result.json.release
        ? `database=connected release=${result.json.release}`
        : "database=connected";
    }),

    defineCheck("API readiness (database + ML)", async () => {
      const result = await request(joinUrl(baseUrl, "/api/ready"), {
        timeoutMs,
      });
      assertStatus(result, 200, "API readiness");
      assert(result.json, "API readiness did not return JSON");
      assert(result.json.success === true, "API readiness success is not true");
      assert(result.json.status === "READY", `API readiness status is ${result.json.status}`);
      assert(result.json.checks?.database === true, "database check is not true");
      assert(result.json.checks?.mlService === true, "ML service check is not true");

      return "database=true mlService=true";
    }),
  ];

  if (mlUrl) {
    checks.push(
      defineCheck("ML service direct health", async () => {
        const result = await request(joinUrl(mlUrl, "/health"), { timeoutMs });
        assertStatus(result, 200, "ML service health");
        assert(result.json?.success === true, "ML health success is not true");
        assert(result.json?.status === "OK", `ML health status is ${result.json?.status}`);

        return `service=${result.json.service || "ml-service"}`;
      })
    );
  }

  return checks;
}

async function main() {
  let parsed;

  try {
    parsed = parseArgs(process.argv.slice(2), {
      valueFlags: ["base-url", "ml-url", "timeout"],
      booleanFlags: ["json", "help"],
    });
  } catch (error) {
    console.error(error.message);
    console.error("\nRun with --help for usage.");
    process.exitCode = 2;
    return;
  }

  if (parsed.flags.has("help")) {
    console.log(HELP);
    return;
  }

  let baseUrl;
  let mlUrl;
  let timeoutMs;

  try {
    baseUrl = normalizeBaseUrl(
      parsed.values["base-url"] || process.env.UPTIME_BASE_URL,
      "https://fin-e-scale.vercel.app"
    );
    const rawMlUrl = parsed.values["ml-url"] || process.env.UPTIME_ML_URL;
    mlUrl = rawMlUrl ? normalizeBaseUrl(rawMlUrl) : null;
    timeoutMs = parsePositiveInteger(
      parsed.values.timeout || process.env.UPTIME_TIMEOUT_MS,
      DEFAULT_TIMEOUT_MS,
      "timeout"
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
    return;
  }

  const checks = buildChecks({ baseUrl, mlUrl, timeoutMs });
  const results = await runChecks(checks);
  const skipped = mlUrl
    ? []
    : ["direct ML probe (set UPTIME_ML_URL or pass --ml-url to enable)"];
  const ok = printResults({
    title: "Uptime check",
    baseUrl,
    results,
    skipped,
    json: parsed.flags.has("json"),
  });

  process.exitCode = ok ? 0 : 1;
}

await main();
