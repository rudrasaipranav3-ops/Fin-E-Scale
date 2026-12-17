#!/usr/bin/env node

import {
  assert,
  assertHeaderEquals,
  assertHeaderIncludes,
  assertStatus,
  defineCheck,
  DEFAULT_TIMEOUT_MS,
  joinUrl,
  normalizeBaseUrl,
  parseArgs,
  parseBooleanFlag,
  parsePositiveInteger,
  printResults,
  request,
  runChecks,
} from "./http.mjs";

const HELP = `Usage: node scripts/ops/smoke-test.mjs [options]

Options:
  --base-url <url>   Deployment to check (default: SMOKE_BASE_URL or
                     https://fin-e-scale.vercel.app)
  --timeout <ms>     Per-request timeout in milliseconds (default: 10000)
  --skip-auth        Skip the optional authenticated flow even when
                     SMOKE_EMAIL and SMOKE_PASSWORD are set
  --json             Print machine-readable JSON instead of a report
  --help             Show this help

Environment:
  SMOKE_BASE_URL, SMOKE_TIMEOUT_MS
  SMOKE_EMAIL, SMOKE_PASSWORD   Enable login -> /auth/me -> dashboard -> logout
  SMOKE_REQUIRE_HSTS            Override HSTS expectation (defaults to true for
                                https base URLs and false for http)

The smoke test is read-only. It never prints credentials, cookies, or tokens.`;

function getSetCookies(headers) {
  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie();
  }

  const single = headers.get("set-cookie");

  return single ? [single] : [];
}

function findAuthCookie(headers, { requireClear = false } = {}) {
  const cookies = getSetCookies(headers);
  const authCookie = cookies.find((cookie) =>
    cookie.toLowerCase().startsWith("auth_token=")
  );

  assert(authCookie, "auth_token cookie was not set");

  const [cookiePair, ...attributes] = authCookie
    .split(";")
    .map((part) => part.trim());
  const value = cookiePair.slice("auth_token=".length);

  if (requireClear) {
    const isCleared =
      value === "" ||
      attributes.some((attribute) => /^max-age=0$/i.test(attribute)) ||
      attributes.some((attribute) =>
        /^expires=thu, 01 jan 1970/i.test(attribute)
      );

    assert(isCleared, "auth_token cookie was not cleared by logout");
  } else {
    assert(value.length > 0, "auth_token cookie value is empty");
  }

  return {
    cookie: cookiePair,
    value,
    attributes,
    cookies,
  };
}

function buildChecks({
  baseUrl,
  timeoutMs,
  requireHsts,
  allowDevelopmentRelease,
  auth,
}) {
  const releaseErrors = [];

  function validateRelease(release, label) {
    assert(
      typeof release === "string" && release.trim().length > 0,
      `${label} is missing a release identifier`
    );

    if (!allowDevelopmentRelease) {
      assert(
        release !== "development",
        `${label} is "development"; set APP_RELEASE/SENTRY_RELEASE or deploy from Vercel/CI`
      );
    }
  }

  const checks = [
    defineCheck("frontend landing page", async () => {
      const result = await request(joinUrl(baseUrl, "/"), { timeoutMs });
      assertStatus(result, 200, "Landing page");
      assertHeaderIncludes(result.headers, "content-type", "text/html");
      assert(
        result.text.includes("Fin E-Scale Business"),
        "Landing page HTML is missing the Fin E-Scale Business marker"
      );
      assert(
        /<meta[^>]+name=["']app-release["'][^>]+content=["'][^"']+["']/i.test(
          result.text
        ),
        'Landing page is missing <meta name="app-release">'
      );

      return `release=${result.headers.get("x-release") || "unknown"}`;
    }),

    defineCheck("frontend security headers", async () => {
      const result = await request(joinUrl(baseUrl, "/"), { timeoutMs });
      assertStatus(result, 200, "Landing page");

      const csp = assertHeaderIncludes(
        result.headers,
        "content-security-policy",
        "default-src 'self'"
      );

      for (const directive of [
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ]) {
        assert(
          csp.includes(directive),
          `Frontend CSP is missing directive: ${directive}`
        );
      }

      assert(
        !csp.includes("'unsafe-eval'"),
        "Frontend production CSP must not allow 'unsafe-eval'"
      );
      assertHeaderEquals(result.headers, "x-content-type-options", "nosniff");
      assertHeaderEquals(result.headers, "x-frame-options", "DENY");
      assertHeaderEquals(
        result.headers,
        "referrer-policy",
        "strict-origin-when-cross-origin"
      );
      assertHeaderIncludes(
        result.headers,
        "permissions-policy",
        "camera=()"
      );
      assertHeaderEquals(
        result.headers,
        "x-permitted-cross-domain-policies",
        "none"
      );
      assert(
        !result.headers.get("x-powered-by"),
        "X-Powered-By header should be disabled"
      );

      const release = result.headers.get("x-release");
      validateRelease(release, "X-Release header");
      assert(
        result.text.includes(`content="${release}"`) ||
          result.text.includes(`content='${release}'`),
        "X-Release header does not match the app-release meta tag"
      );

      if (requireHsts) {
        const hsts = assertHeaderIncludes(
          result.headers,
          "strict-transport-security",
          "max-age=63072000"
        );
        assert(
          hsts.includes("includeSubDomains"),
          "HSTS header should include includeSubDomains"
        );
      }

      return requireHsts ? "CSP + hardening + HSTS present" : "CSP + hardening present";
    }),

    defineCheck("frontend auth page", async () => {
      const result = await request(joinUrl(baseUrl, "/auth"), { timeoutMs });
      assertStatus(result, 200, "Auth page");
      assertHeaderIncludes(result.headers, "content-type", "text/html");
      assert(
        result.text.includes("Welcome back"),
        "Auth page HTML is missing the login form heading"
      );
      assert(
        result.text.includes('type="password"'),
        "Auth page HTML is missing the password input"
      );

      return "login form rendered";
    }),

    defineCheck("frontend explore page", async () => {
      const result = await request(joinUrl(baseUrl, "/explore"), { timeoutMs });
      assertStatus(result, 200, "Explore page");
      assertHeaderIncludes(result.headers, "content-type", "text/html");
      assert(
        result.text.includes("Explore the Intelligence"),
        "Explore page HTML is missing its heading"
      );

      return "analytics modules rendered";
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
      validateRelease(result.json.release, "API health release");

      const csp = assertHeaderIncludes(
        result.headers,
        "content-security-policy",
        "default-src 'none'"
      );
      assert(
        csp.includes("frame-ancestors 'none'"),
        "API CSP is missing frame-ancestors 'none'"
      );
      assertHeaderEquals(result.headers, "x-content-type-options", "nosniff");
      assertHeaderEquals(result.headers, "x-frame-options", "DENY");
      assertHeaderIncludes(result.headers, "permissions-policy", "camera=()");
      assertHeaderEquals(
        result.headers,
        "x-permitted-cross-domain-policies",
        "none"
      );
      assert(
        !result.headers.get("x-powered-by"),
        "API X-Powered-By header should be disabled"
      );

      return `database=connected release=${result.json.release}`;
    }),

    defineCheck("API readiness (database + ML)", async () => {
      const [health, ready] = await Promise.all([
        request(joinUrl(baseUrl, "/api/health"), { timeoutMs }),
        request(joinUrl(baseUrl, "/api/ready"), { timeoutMs }),
      ]);
      assertStatus(ready, 200, "API readiness");
      assert(ready.json, "API readiness did not return JSON");
      assert(ready.json.success === true, "API readiness success is not true");
      assert(ready.json.status === "READY", `API readiness status is ${ready.json.status}`);
      assert(
        ready.json.checks?.database === true,
        "API readiness database check is not true"
      );
      assert(
        ready.json.checks?.mlService === true,
        "API readiness ML service check is not true"
      );
      validateRelease(ready.json.release, "API readiness release");

      if (health.json?.release && ready.json.release !== health.json.release) {
        releaseErrors.push(
          `health release (${health.json.release}) != readiness release (${ready.json.release})`
        );
      }

      return `database=true mlService=true release=${ready.json.release}`;
    }),
  ];

  if (auth) {
    let sessionCookie = null;

    checks.push(
      defineCheck("authenticated login", async () => {
        const result = await request(joinUrl(baseUrl, "/api/auth/login"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            email: auth.email,
            password: auth.password,
          }),
          timeoutMs,
        });
        assertStatus(result, 200, "Login");
        assert(result.json?.success === true, "Login success is not true");
        assert(
          result.json?.authenticated === true,
          "Login did not return authenticated=true"
        );
        assert(result.json?.user?.email, "Login response is missing the user");

        const { cookie, attributes } = findAuthCookie(result.headers);
        sessionCookie = cookie;

        assert(
          attributes.some((attribute) => /^httponly$/i.test(attribute)),
          "auth_token cookie is missing HttpOnly"
        );
        assert(
          attributes.some((attribute) => /^samesite=(lax|strict|none)$/i.test(attribute)),
          "auth_token cookie is missing SameSite"
        );

        if (baseUrl.startsWith("https://")) {
          assert(
            attributes.some((attribute) => /^secure$/i.test(attribute)),
            "auth_token cookie is missing Secure on an HTTPS deployment"
          );

          if (attributes.some((attribute) => /^samesite=none$/i.test(attribute))) {
            assert(
              attributes.some((attribute) => /^secure$/i.test(attribute)),
              "SameSite=None requires Secure"
            );
          }
        }

        return "session cookie set with HttpOnly/SameSite" +
          (baseUrl.startsWith("https://") ? "/Secure" : "");
      }),

      defineCheck("authenticated /api/auth/me", async () => {
        assert(sessionCookie, "No session cookie available from login");
        const result = await request(joinUrl(baseUrl, "/api/auth/me"), {
          headers: { cookie: sessionCookie },
          timeoutMs,
        });
        assertStatus(result, 200, "Current user");
        assert(result.json?.success === true, "Current user success is not true");
        assert(
          result.json?.authenticated === true,
          "Current user authenticated is not true"
        );
        assert(
          result.json?.user?.email?.toLowerCase() === auth.email.toLowerCase(),
          "Current user email does not match SMOKE_EMAIL"
        );
        assert(
          !("passwordHash" in (result.json?.user || {})),
          "Current user response exposed passwordHash"
        );

        return "session verified";
      }),

      defineCheck("authenticated dashboard summary", async () => {
        assert(sessionCookie, "No session cookie available from login");
        const result = await request(
          joinUrl(baseUrl, "/api/dashboard/summary"),
          {
            headers: { cookie: sessionCookie },
            timeoutMs,
          }
        );
        assertStatus(result, 200, "Dashboard summary");
        assert(
          result.json?.success === true,
          "Dashboard summary success is not true"
        );
        assert(
          result.json?.data && typeof result.json.data === "object",
          "Dashboard summary is missing data"
        );

        return `customers=${result.json.data.totalCustomers} orders=${result.json.data.totalOrders}`;
      }),

      defineCheck("authenticated logout", async () => {
        assert(sessionCookie, "No session cookie available from login");
        const result = await request(joinUrl(baseUrl, "/api/auth/logout"), {
          method: "POST",
          headers: { cookie: sessionCookie },
          timeoutMs,
        });
        assertStatus(result, 200, "Logout");
        assert(result.json?.success === true, "Logout success is not true");
        assert(
          result.json?.authenticated === false,
          "Logout authenticated flag is not false"
        );
        findAuthCookie(result.headers, { requireClear: true });

        return "session cookie cleared";
      })
    );
  }

  return { checks, releaseErrors };
}

async function main() {
  let parsed;

  try {
    parsed = parseArgs(process.argv.slice(2), {
      valueFlags: ["base-url", "timeout"],
      booleanFlags: ["json", "help", "skip-auth"],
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
  let timeoutMs;

  try {
    baseUrl = normalizeBaseUrl(
      parsed.values["base-url"] || process.env.SMOKE_BASE_URL,
      "https://fin-e-scale.vercel.app"
    );
    timeoutMs = parsePositiveInteger(
      parsed.values.timeout || process.env.SMOKE_TIMEOUT_MS,
      DEFAULT_TIMEOUT_MS,
      "timeout"
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
    return;
  }

  const requireHsts = parseBooleanFlag(
    process.env.SMOKE_REQUIRE_HSTS,
    baseUrl.startsWith("https://")
  );
  const allowDevelopmentRelease = parseBooleanFlag(
    process.env.SMOKE_ALLOW_DEVELOPMENT_RELEASE,
    false
  );
  const skipAuth = parsed.flags.has("skip-auth");
  const email = process.env.SMOKE_EMAIL?.trim();
  const password = process.env.SMOKE_PASSWORD;
  const hasAnyAuthConfig = Boolean(email || password);
  const auth =
    !skipAuth && email && password ? { email, password } : null;

  if (hasAnyAuthConfig && !skipAuth && (!email || !password)) {
    console.error(
      "SMOKE_EMAIL and SMOKE_PASSWORD must be provided together."
    );
    process.exitCode = 2;
    return;
  }

  const { checks, releaseErrors } = buildChecks({
    baseUrl,
    timeoutMs,
    requireHsts,
    allowDevelopmentRelease,
    auth,
  });
  const results = await runChecks(checks);

  const releaseCheck = results.find((result) => result.name === "API readiness (database + ML)");

  if (releaseCheck?.ok && releaseErrors.length > 0) {
    releaseCheck.ok = false;
    releaseCheck.detail = releaseErrors.join("; ");
  }

  const skipped = [];

  if (!auth) {
    skipped.push(
      skipAuth
        ? "authenticated flow (--skip-auth)"
        : "authenticated flow (set SMOKE_EMAIL and SMOKE_PASSWORD to enable)"
    );
  }

  const ok = printResults({
    title: "Production smoke test",
    baseUrl,
    results,
    skipped,
    json: parsed.flags.has("json"),
  });

  process.exitCode = ok ? 0 : 1;
}

await main();
