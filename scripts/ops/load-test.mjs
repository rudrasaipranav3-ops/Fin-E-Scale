#!/usr/bin/env node

/*
 * Lightweight read-only load baseline for production health/readiness and
 * landing-page endpoints. Intended for short manual runs, not CI load testing.
 */

import {
  joinUrl,
  normalizeBaseUrl,
  parseArgs,
  parsePositiveInteger,
} from "./http.mjs";

const HELP = `Usage: node scripts/ops/load-test.mjs [options]

Options:
  --base-url <url>       Deployment to test (default: LOAD_BASE_URL or
                         https://fin-e-scale.vercel.app)
  --duration <seconds>   Test duration in seconds (default: LOAD_DURATION_SECONDS or 15)
  --concurrency <n>      Parallel workers (default: LOAD_CONCURRENCY or 5)
  --timeout <ms>         Per-request timeout (default: LOAD_TIMEOUT_MS or 10000)
  --max-error-rate <pct> Fail if total error rate exceeds this percentage
                         (default: LOAD_MAX_ERROR_RATE_PERCENT or 5)
  --json                 Print machine-readable JSON
  --help                 Show this help

Targets (read-only GET):
  /             frontend landing page
  /api/health   liveness + PostgreSQL
  /api/ready    readiness (PostgreSQL + ML)

The script never authenticates, sends credentials, or writes data.`;

function parsePositiveNumber(value, fallback, label) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive number.`);
  }

  return parsed;
}

function percentile(sorted, fraction) {
  if (sorted.length === 0) {
    return 0;
  }

  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(fraction * sorted.length) - 1)
  );

  return sorted[index];
}

function summarize(durations, errors, statusCodes, elapsedSeconds) {
  const sorted = [...durations].sort((a, b) => a - b);
  const requests = durations.length + errors;
  const errorRate = requests === 0 ? 0 : (errors / requests) * 100;

  return {
    requests,
    errors,
    errorRatePercent: Number(errorRate.toFixed(2)),
    requestsPerSecond: elapsedSeconds > 0 ? Number((requests / elapsedSeconds).toFixed(2)) : 0,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
    maxMs: sorted.length ? sorted[sorted.length - 1] : 0,
    statusCodes: Object.fromEntries(
      Object.entries(statusCodes).sort(([a], [b]) => Number(a) - Number(b))
    ),
  };
}

async function main() {
  const { values, flags } = parseArgs(process.argv.slice(2), {
    valueFlags: ["base-url", "duration", "concurrency", "timeout", "max-error-rate"],
    booleanFlags: ["help", "json"],
  });

  if (flags.has("help")) {
    console.log(HELP);
    return;
  }

  const baseUrl = normalizeBaseUrl(
    values["base-url"] || process.env.LOAD_BASE_URL,
    "https://fin-e-scale.vercel.app"
  );
  const durationSeconds = parsePositiveNumber(
    values.duration || process.env.LOAD_DURATION_SECONDS,
    15,
    "duration"
  );
  const concurrency = parsePositiveInteger(
    values.concurrency || process.env.LOAD_CONCURRENCY,
    5,
    "concurrency"
  );
  const timeoutMs = parsePositiveInteger(
    values.timeout || process.env.LOAD_TIMEOUT_MS,
    10_000,
    "timeout"
  );
  const maxErrorRatePercent = parsePositiveNumber(
    values["max-error-rate"] || process.env.LOAD_MAX_ERROR_RATE_PERCENT,
    5,
    "max-error-rate"
  );
  const json = flags.has("json");

  const targets = [
    { name: "frontend", path: "/" },
    { name: "API health", path: "/api/health" },
    { name: "API readiness", path: "/api/ready" },
  ].map((target) => ({
    ...target,
    url: joinUrl(baseUrl, target.path),
    durations: [],
    errors: 0,
    statusCodes: {},
    errorSamples: [],
  }));

  let cursor = 0;
  let release = null;
  const startedAt = new Date();
  const endAt = Date.now() + durationSeconds * 1000;

  async function worker() {
    while (Date.now() < endAt) {
      const target = targets[cursor % targets.length];
      cursor += 1;
      const requestStartedAt = Date.now();

      try {
        const response = await fetch(target.url, {
          method: "GET",
          redirect: "manual",
          headers: { "user-agent": "fin-e-scale-load-baseline/1.0" },
          signal: AbortSignal.timeout(timeoutMs),
        });

        await response.arrayBuffer();
        const durationMs = Date.now() - requestStartedAt;
        const statusKey = String(response.status);
        target.statusCodes[statusKey] = (target.statusCodes[statusKey] || 0) + 1;
        if (!release) {
          release = response.headers.get("x-release");
        }

        if (response.status !== 200) {
          target.errors += 1;
          if (target.errorSamples.length < 5) {
            target.errorSamples.push(`HTTP ${response.status}`);
          }
        } else {
          target.durations.push(durationMs);
        }
      } catch (error) {
        target.errors += 1;
        target.statusCodes.error = (target.statusCodes.error || 0) + 1;
        if (target.errorSamples.length < 5) {
          const reason =
            error?.name === "TimeoutError" || error?.name === "AbortError"
              ? `timeout after ${timeoutMs} ms`
              : error?.cause?.code || error?.message || String(error);
          target.errorSamples.push(String(reason));
        }
      }
    }
  }

  const durationStarted = Date.now();
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const elapsedSeconds = (Date.now() - durationStarted) / 1000;

  let allDurations = [];
  let totalErrors = 0;
  const targetSummaries = targets.map((target) => {
    allDurations = allDurations.concat(target.durations);
    totalErrors += target.errors;
    return {
      name: target.name,
      path: target.path,
      ...summarize(target.durations, target.errors, target.statusCodes, elapsedSeconds),
      errorSamples: target.errorSamples,
    };
  });

  const total = summarize(
    allDurations,
    totalErrors,
    targets.reduce((acc, target) => {
      for (const [status, count] of Object.entries(target.statusCodes)) {
        acc[status] = (acc[status] || 0) + count;
      }
      return acc;
    }, {}),
    elapsedSeconds
  );
  const ok = total.errorRatePercent <= maxErrorRatePercent;
  const report = {
    title: "Fin E-Scale load baseline",
    baseUrl,
    release,
    ok,
    startedAt: startedAt.toISOString(),
    durationSeconds: Number(elapsedSeconds.toFixed(2)),
    concurrency,
    timeoutMs,
    maxErrorRatePercent,
    total,
    targets: targetSummaries,
  };

  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Load baseline: ${baseUrl}`);
    console.log(
      `Duration: ${report.durationSeconds}s, concurrency: ${concurrency}, release: ${
        release || "unknown"
      }`
    );
    console.log("Target             Req    Err   RPS    p50    p95    p99    max");
    for (const target of targetSummaries) {
      const label = target.name.padEnd(18);
      console.log(
        `${label} ${String(target.requests).padStart(5)}  ${String(target.errors).padStart(4)}  ${String(
          target.requestsPerSecond
        ).padStart(6)}  ${String(target.p50Ms).padStart(5)}  ${String(target.p95Ms).padStart(
          5
        )}  ${String(target.p99Ms).padStart(5)}  ${String(target.maxMs).padStart(5)}`
      );
      if (target.errorSamples.length) {
        console.log(`  errors: ${target.errorSamples.join(", ")}`);
      }
    }
    console.log(
      `Total: ${total.requests} requests, ${total.errors} errors (${total.errorRatePercent}%), ${total.requestsPerSecond} req/s, p95=${total.p95Ms} ms, p99=${total.p99Ms} ms`
    );
    console.log(
      `Result: ${ok ? "PASS" : "FAIL"} (max error rate ${maxErrorRatePercent}%)`
    );
  }

  if (!ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error?.message || String(error));
  process.exitCode = 1;
});
