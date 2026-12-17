/*
 * Release identifier attached to logs, health responses, and error-tracking
 * events. Vercel exposes the deployed commit SHA, while CI jobs can pass
 * APP_RELEASE or SENTRY_RELEASE explicitly.
 */
export function getRelease() {
  return (
    process.env.SENTRY_RELEASE ||
    process.env.APP_RELEASE ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    "development"
  );
}
