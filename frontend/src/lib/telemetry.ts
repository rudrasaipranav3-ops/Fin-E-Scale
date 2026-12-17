type ReportContext = {
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
};

/*
 * Report a client-side exception without bundling Sentry unless a DSN is
 * configured. Reporting failures are swallowed so the error boundary still
 * renders normally.
 */
export async function reportClientException(
  error: unknown,
  context: ReportContext = {}
) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) {
    return;
  }

  try {
    const Sentry = await import("@sentry/nextjs");

    Sentry.withScope((scope) => {
      if (context.tags) {
        for (const [key, value] of Object.entries(context.tags)) {
          scope.setTag(key, value);
        }
      }

      if (context.extra) {
        scope.setExtras(context.extra);
      }

      Sentry.captureException(error);
    });
  } catch {
    // Error reporting must never break the fallback UI.
  }
}
