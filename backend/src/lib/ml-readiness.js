/*
 * The ML service is a separate serverless deployment with slow cold starts.
 * A single short health request can time out while the instance is still
 * booting, even though the first request triggers the warm-up. Retry within a
 * bounded total budget so readiness reflects availability instead of returning
 * a transient 503 while the ML instance finishes starting.
 */

export const ML_READINESS_ATTEMPT_TIMEOUT_MS = 5_000;
export const ML_READINESS_MAX_ATTEMPTS = 2;
export const ML_READINESS_TOTAL_BUDGET_MS = 8_500;

export async function checkMlReadiness({
  mlServiceUrl,
  fetchImpl = globalThis.fetch,
  attemptTimeoutMs = ML_READINESS_ATTEMPT_TIMEOUT_MS,
  maxAttempts = ML_READINESS_MAX_ATTEMPTS,
  totalBudgetMs = ML_READINESS_TOTAL_BUDGET_MS,
  now = Date.now,
} = {}) {
  if (!mlServiceUrl) {
    return {
      ready: false,
      attempts: 0,
      error: new Error("ML_SERVICE_URL is not configured."),
    };
  }

  const deadline = now() + totalBudgetMs;
  let attempts = 0;
  let lastError = null;

  while (attempts < maxAttempts) {
    const remainingMs = deadline - now();

    if (remainingMs <= 0) {
      break;
    }

    attempts += 1;
    const timeoutMs = Math.min(attemptTimeoutMs, remainingMs);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(`${mlServiceUrl}/health`, {
        signal: controller.signal,
      });

      if (response.ok) {
        return { ready: true, attempts, error: null };
      }

      lastError = new Error(
        `ML service health returned HTTP ${response.status}.`
      );

      if (response.body?.cancel) {
        try {
          await response.body.cancel();
        } catch {
          // The failed response body is already being discarded.
        }
      }
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timeout);
    }
  }

  return { ready: false, attempts, error: lastError };
}
