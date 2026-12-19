/*
 * The ML service is a separate serverless deployment with slow cold starts.
 * A health request can time out while the instance is still booting, even
 * though that first request triggers the warm-up. Production cold starts have
 * been observed taking roughly 10 seconds, so retry within a bounded total
 * budget that is longer than a single serverless boot while staying below the
 * backend function duration and ops-script timeouts.
 */

export const ML_READINESS_ATTEMPT_TIMEOUT_MS = 10_000;
export const ML_READINESS_MAX_ATTEMPTS = 3;
export const ML_READINESS_TOTAL_BUDGET_MS = 25_000;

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
