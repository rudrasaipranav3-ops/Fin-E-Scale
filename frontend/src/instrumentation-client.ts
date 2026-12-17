import {
  parseSentryTraceRate,
  sentryPrivacyOptions,
} from "@/lib/sentry-options";

/*
 * Optional client-side Sentry initialization. The SDK is loaded only when a
 * public DSN is present, keeping the normal bundle and Lighthouse runs free of
 * error-tracking overhead when error reporting is not configured.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  void import("@sentry/nextjs")
    .then((Sentry) => {
      Sentry.init({
        dsn,
        environment:
          process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ||
          process.env.NODE_ENV ||
          "development",
        release: process.env.NEXT_PUBLIC_RELEASE || "development",
        tracesSampleRate: parseSentryTraceRate(
          process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE
        ),
        ...sentryPrivacyOptions,
        enabled:
          process.env.NODE_ENV === "production" ||
          process.env.NEXT_PUBLIC_SENTRY_ENABLED === "true",
      });
    })
    .catch(() => {
      // Error reporting must never break the application.
    });
}

export function onRouterTransitionStart(
  url: string,
  navigationType: "push" | "replace" | "traverse"
) {
  if (!dsn) {
    return;
  }

  void import("@sentry/nextjs")
    .then((Sentry) => {
      Sentry.captureRouterTransitionStart(url, navigationType);
    })
    .catch(() => {
      // Ignore reporting failures.
    });
}
