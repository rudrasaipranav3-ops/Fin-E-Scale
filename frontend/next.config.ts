import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const isDev = process.env.NODE_ENV !== "production";

/*
 * Release identifier used by Sentry, response headers, and page metadata.
 * Vercel provides VERCEL_GIT_COMMIT_SHA; CI and self-hosted deployments can
 * pass APP_RELEASE or SENTRY_RELEASE explicitly.
 */
const release =
  process.env.SENTRY_RELEASE ||
  process.env.APP_RELEASE ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.GITHUB_SHA ||
  "development";

function resolveOrigin(value: string | undefined) {
  if (!value) {
    return "";
  }

  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
}

const apiOrigin = resolveOrigin(process.env.NEXT_PUBLIC_API_URL);
const sentryDsnOrigin = resolveOrigin(process.env.NEXT_PUBLIC_SENTRY_DSN);

/*
 * Source map uploads are strictly opt-in and require all three server-side
 * Sentry build credentials. Without them, no browser source maps are emitted
 * (so .next/static never exposes readable source) and no upload is attempted.
 * Fail fast on a partial configuration instead of silently skipping uploads.
 */
const sentryOrg = process.env.SENTRY_ORG?.trim() || "";
const sentryProject = process.env.SENTRY_PROJECT?.trim() || "";
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN?.trim() || "";
const sentryBuildValues = [sentryOrg, sentryProject, sentryAuthToken];
const sentrySourceMapsEnabled = sentryBuildValues.every(Boolean);

if (sentryBuildValues.some(Boolean) && !sentrySourceMapsEnabled) {
  const missing = [
    !sentryOrg && "SENTRY_ORG",
    !sentryProject && "SENTRY_PROJECT",
    !sentryAuthToken && "SENTRY_AUTH_TOKEN",
  ].filter(Boolean);

  throw new Error(
    `Sentry source map upload is partially configured; set ${missing.join(
      ", "
    )} or unset all of SENTRY_ORG, SENTRY_PROJECT, and SENTRY_AUTH_TOKEN.`
  );
}

/*
 * Next.js statically renders these pages and injects inline hydration
 * scripts, so a nonce-based strict CSP would force dynamic rendering for
 * every route. The policy below blocks external scripts, plugins, framing,
 * and arbitrary network destinations while allowing Next's inline scripts and
 * styles. Development additionally permits eval and HMR WebSockets.
 */
const connectSources = [
  "'self'",
  apiOrigin,
  sentryDsnOrigin,
  ...(isDev ? ["ws:", "http://localhost:*", "http://127.0.0.1:*"] : []),
].filter(Boolean);

const scriptSources = [
  "'self'",
  "'unsafe-inline'",
  ...(isDev ? ["'unsafe-eval'"] : []),
];

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src ${scriptSources.join(" ")}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src ${connectSources.join(" ")}`,
  "worker-src 'self' blob:",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(process.env.VERCEL === "1" ||
  process.env.ENABLE_UPGRADE_INSECURE_REQUESTS === "true"
    ? ["upgrade-insecure-requests"]
    : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "X-Release", value: release },
  ...(process.env.VERCEL === "1" || process.env.ENABLE_HSTS === "true"
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_RELEASE: release,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

/*
 * withSentryConfig handles server/edge instrumentation and opt-in source map
 * uploads. When SENTRY_ORG/SENTRY_PROJECT/SENTRY_AUTH_TOKEN are absent it does
 * not generate or upload browser source maps, and telemetry is disabled so
 * builds without Sentry configuration make no Sentry network calls.
 */
export default withSentryConfig(nextConfig, {
  org: sentryOrg || undefined,
  project: sentryProject || undefined,
  authToken: sentryAuthToken || undefined,
  telemetry: false,
  silent: !sentrySourceMapsEnabled,
  sourcemaps: {
    delete: true,
  },
  release: {
    name: release,
    create: sentrySourceMapsEnabled,
    finalize: sentrySourceMapsEnabled,
    setCommits: false,
    deploy: false,
  },
});