import { performance } from "node:perf_hooks";

export const DEFAULT_TIMEOUT_MS = 15_000;

export class RequestFailure extends Error {
  constructor(message, durationMs) {
    super(message);
    this.name = "RequestFailure";
    this.durationMs = durationMs;
  }
}

export function parseArgs(argv, { valueFlags = [], booleanFlags = [] } = {}) {
  const values = {};
  const flags = new Set();

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (!argument.startsWith("--")) {
      throw new Error(`Unexpected argument: ${argument}`);
    }

    const equalsIndex = argument.indexOf("=");
    const name = argument.slice(2, equalsIndex === -1 ? undefined : equalsIndex);
    const inlineValue =
      equalsIndex === -1 ? undefined : argument.slice(equalsIndex + 1);

    if (booleanFlags.includes(name)) {
      if (inlineValue !== undefined) {
        throw new Error(`Option --${name} does not take a value.`);
      }

      flags.add(name);
      continue;
    }

    if (!valueFlags.includes(name)) {
      throw new Error(`Unknown option: --${name}`);
    }

    const value = inlineValue !== undefined ? inlineValue : argv[++index];

    if (
      value === undefined ||
      (inlineValue === undefined && value.startsWith("--"))
    ) {
      throw new Error(`Option --${name} requires a value.`);
    }

    values[name] = value;
  }

  return { values, flags };
}

export function normalizeBaseUrl(value, fallback) {
  const raw = (value || fallback || "").trim();

  if (!raw) {
    throw new Error("A base URL is required.");
  }

  let parsed;

  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid base URL: ${raw}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Base URL must use http or https: ${raw}`);
  }

  parsed.search = "";
  parsed.hash = "";
  parsed.pathname = parsed.pathname.replace(/\/+$/, "");

  return parsed.toString().replace(/\/+$/, "");
}

export function joinUrl(baseUrl, path) {
  return `${baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

export function parsePositiveInteger(value, fallback, label = "value") {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive integer.`);
  }

  return parsed;
}

export function parseBooleanFlag(value, fallback) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

export async function request(
  url,
  {
    method = "GET",
    headers = {},
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    redirect = "manual",
  } = {}
) {
  const startedAt = performance.now();

  try {
    const response = await fetch(url, {
      method,
      headers: {
        "user-agent": "fin-e-scale-ops/1.0",
        ...headers,
      },
      body,
      redirect,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const text = await response.text();
    let json = null;

    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        // HTML responses and plain-text error bodies are expected here.
      }
    }

    return {
      response,
      status: response.status,
      headers: response.headers,
      text,
      json,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } catch (error) {
    const durationMs = Math.round(performance.now() - startedAt);
    const isTimeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    const reason = isTimeout
      ? `timed out after ${timeoutMs} ms`
      : error?.cause?.code || error?.cause?.message || error?.message || String(error);

    throw new RequestFailure(
      `${method} ${url} failed: ${reason}`,
      durationMs
    );
  }
}

export function assertStatus(result, expectedStatus, label) {
  if (result.status !== expectedStatus) {
    const snippet = result.text
      ?.replace(/\s+/g, " ")
      .trim()
      .slice(0, 180);

    throw new Error(
      `${label} returned HTTP ${result.status} (expected ${expectedStatus})${
        snippet ? `: ${snippet}` : ""
      }`
    );
  }
}

export function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

export function assertHeaderIncludes(headers, name, expected, label = name) {
  const value = headers.get(name) || "";

  assert(
    value.toLowerCase().includes(expected.toLowerCase()),
    `${label} is missing "${expected}" (received "${value || "<missing>"}")`
  );

  return value;
}

export function assertHeaderEquals(headers, name, expected) {
  const value = headers.get(name);

  assert(
    (value || "").toLowerCase() === expected.toLowerCase(),
    `${name} is "${value || "<missing>"}" (expected "${expected}")`
  );

  return value;
}

export function defineCheck(name, run) {
  return { name, run };
}

export async function runChecks(checks) {
  const results = [];

  for (const check of checks) {
    const startedAt = performance.now();

    try {
      const detail = await check.run();

      results.push({
        name: check.name,
        ok: true,
        durationMs: Math.round(performance.now() - startedAt),
        detail: typeof detail === "string" ? detail : "",
      });
    } catch (error) {
      const durationMs = Number.isFinite(error?.durationMs)
        ? error.durationMs
        : Math.round(performance.now() - startedAt);

      results.push({
        name: check.name,
        ok: false,
        durationMs,
        detail: error?.message || String(error),
      });
    }
  }

  return results;
}

export function printResults({
  title,
  baseUrl,
  results,
  skipped = [],
  json = false,
}) {
  const failed = results.filter((result) => !result.ok);
  const passed = results.length - failed.length;

  if (json) {
    console.log(
      JSON.stringify(
        {
          title,
          baseUrl,
          ok: failed.length === 0,
          timestamp: new Date().toISOString(),
          summary: {
            total: results.length,
            passed,
            failed: failed.length,
            skipped: skipped.length,
          },
          skipped,
          checks: results,
        },
        null,
        2
      )
    );
  } else {
    console.log(`${title}: ${baseUrl}`);

    for (const result of results) {
      const marker = result.ok ? "PASS" : "FAIL";
      const detail = result.detail ? ` - ${result.detail}` : "";

      console.log(
        `[${marker}] ${result.name} (${result.durationMs} ms)${detail}`
      );
    }

    for (const item of skipped) {
      console.log(`[SKIP] ${item}`);
    }

    console.log(
      `Summary: ${passed}/${results.length} checks passed, ${failed.length} failed, ${skipped.length} skipped`
    );
  }

  return failed.length === 0;
}
