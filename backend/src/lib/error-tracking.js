import logger from "./logger.js";
import { getRelease } from "./release.js";

/*
 * Optional Sentry error tracking. When SENTRY_DSN is not configured the
 * helper is a no-op, so local development and tests make no network calls.
 */
let sentry = null;

function parseTraceRate(value) {
  const rate = Number(value);

  if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
    return 0;
  }

  return rate;
}

/*
 * Disable collection of cookies, headers, bodies, and user identifiers so
 * production error reports contain stack traces and explicit tags only.
 */
const privacyOptions = {
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
  },
};

export function isErrorTrackingEnabled() {
  return Boolean(sentry);
}

export async function initErrorTracking() {
  if (sentry) {
    return true;
  }

  const dsn = process.env.SENTRY_DSN;

  if (!dsn) {
    return false;
  }

  try {
    const Sentry = await import("@sentry/node");

    Sentry.init({
      dsn,
      environment:
        process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || "development",
      release: getRelease(),
      tracesSampleRate: parseTraceRate(process.env.SENTRY_TRACES_SAMPLE_RATE),
      ...privacyOptions,
    });

    sentry = Sentry;

    logger.info({ release: getRelease() }, "Sentry error tracking enabled");

    return true;
  } catch (error) {
    logger.warn({ err: error }, "Sentry error tracking failed to initialize");

    return false;
  }
}

/*
 * Capture only safe, explicit context. Request headers, cookies, and bodies
 * are intentionally never forwarded to the error tracker.
 */
export function captureException(error, context = {}) {
  if (!sentry) {
    return;
  }

  try {
    sentry.withScope((scope) => {
      if (context.tags) {
        scope.setTags(context.tags);
      }

      if (context.extra) {
        scope.setExtras(context.extra);
      }

      sentry.captureException(error);
    });
  } catch (trackingError) {
    logger.warn({ err: trackingError }, "Sentry capture failed");
  }
}

export async function flushErrorTracking(timeout = 2000) {
  if (!sentry) {
    return true;
  }

  try {
    return await sentry.flush(timeout);
  } catch (error) {
    logger.warn({ err: error }, "Sentry flush failed");

    return false;
  }
}
