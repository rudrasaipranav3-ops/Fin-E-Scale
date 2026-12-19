import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import request from "supertest";

/*
 * Configure the environment before importing the app so that dotenv does not
 * override the test values.
 */
process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= "test-only-jwt-secret";
process.env.LOG_LEVEL ||= "silent";
process.env.APP_RELEASE ||= "test-release";

const { default: app } = await import("../src/app.js");
const { default: prisma } = await import("../src/lib/prisma.js");
const { E2E_USER, deleteE2EData, seedE2EData } = await import(
  "../scripts/seed-e2e.js"
);
const { createSafeFileName } = await import(
  "../src/middleware/upload.middleware.js"
);
const {
  checkMlReadiness,
  ML_READINESS_ATTEMPT_TIMEOUT_MS,
  ML_READINESS_MAX_ATTEMPTS,
  ML_READINESS_TOTAL_BUDGET_MS,
} = await import("../src/lib/ml-readiness.js");

after(async () => {
  await deleteE2EData(prisma);
  await prisma.$disconnect();
});

describe("api metadata", () => {
  it("returns the API index", async () => {
    const response = await request(app).get("/api").expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.name, "E-Commerce Customer Analytics API");
    assert.equal(response.body.endpoints.health, "/api/health");
    assert.equal(response.body.endpoints.readiness, "/api/ready");
  });

  it("returns a 404 JSON body for unknown routes", async () => {
    const response = await request(app)
      .get("/api/does-not-exist")
      .expect(404);

    assert.equal(response.body.success, false);
    assert.equal(response.body.message, "API route not found.");
  });
});

describe("security middleware", () => {
  it("sets helmet security headers and hides x-powered-by", async () => {
    const response = await request(app).get("/api").expect(200);

    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["x-frame-options"], "DENY");
    assert.equal(response.headers["x-powered-by"], undefined);
    assert.equal(response.headers["x-permitted-cross-domain-policies"], "none");
    assert.match(response.headers["referrer-policy"], /no-referrer|strict-origin/);
    assert.match(
      response.headers["content-security-policy"],
      /default-src 'none'/
    );
    assert.match(
      response.headers["content-security-policy"],
      /frame-ancestors 'none'/
    );
    assert.match(response.headers["permissions-policy"], /camera=\(\)/);
    assert.equal(response.body.release, "test-release");
  });

  it("blocks disallowed CORS origins", async () => {
    const response = await request(app)
      .get("/api")
      .set("Origin", "https://evil.example")
      .expect(403);

    assert.equal(response.body.success, false);
  });

  it("allows the production frontend origin", async () => {
    const response = await request(app)
      .get("/api")
      .set("Origin", "https://fin-e-scale.vercel.app")
      .expect(200);

    assert.equal(
      response.headers["access-control-allow-origin"],
      "https://fin-e-scale.vercel.app"
    );
    assert.equal(response.headers["access-control-allow-credentials"], "true");
  });

  it("blocks state-changing requests from untrusted origins", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://evil.example")
      .send({
        email: "nobody@example.com",
        password: "Password123",
      })
      .expect(403);

    assert.equal(response.body.success, false);
  });

  it("blocks state-changing requests with an untrusted Referer", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("Referer", "https://evil.example/attack")
      .send({
        email: "nobody@example.com",
        password: "Password123",
      })
      .expect(403);

    assert.equal(response.body.success, false);
  });
});

describe("upload filename sanitization", () => {
  it("sanitizes long adversarial file names without regex backtracking", () => {
    const generated = createSafeFileName(
      `${"-".repeat(5000)}Report ${"x".repeat(500)}.csv`
    );

    assert.match(
      generated,
      /^\d+-[a-f0-9]{8}-[A-Za-z0-9_-]+\.csv$/
    );
    assert.ok(generated.length < 180);
    assert.ok(generated.endsWith("-dataset.csv"));
  });

  it("normalizes whitespace, underscores, and punctuation", () => {
    const generated = createSafeFileName("  My  Sales__Report (final).csv");

    assert.match(generated, /-My_Sales_Report_final\.csv$/);
  });
});

describe("health and readiness", () => {
  it("reports a connected database", async () => {
    const response = await request(app).get("/api/health").expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.status, "OK");
    assert.equal(response.body.databaseStatus, "connected");
    assert.equal(response.body.release, "test-release");
  });

  it("reports readiness checks", async () => {
    const response = await request(app).get("/api/ready");

    assert.ok([200, 503].includes(response.status));
    assert.equal(typeof response.body.checks.database, "boolean");
    assert.equal(response.body.checks.database, true);
    assert.equal(typeof response.body.checks.mlService, "boolean");
    assert.equal(response.body.success, response.status === 200);
    assert.equal(response.body.release, "test-release");
  });
});

describe("ML readiness cold-start handling", () => {
  it("allows three 10 second attempts within a 25 second budget", () => {
    assert.equal(ML_READINESS_ATTEMPT_TIMEOUT_MS, 10_000);
    assert.equal(ML_READINESS_MAX_ATTEMPTS, 3);
    assert.equal(ML_READINESS_TOTAL_BUDGET_MS, 25_000);
  });

  it("retries after a failed first attempt", async () => {
    let calls = 0;
    const result = await checkMlReadiness({
      mlServiceUrl: "http://ml.test",
      attemptTimeoutMs: 100,
      totalBudgetMs: 500,
      fetchImpl: async () => {
        calls += 1;

        if (calls === 1) {
          return new Response("not ready", { status: 503 });
        }

        return new Response("{}", { status: 200 });
      },
    });

    assert.equal(result.ready, true);
    assert.equal(result.attempts, 2);
    assert.equal(calls, 2);
  });

  it("times out a cold attempt and succeeds on retry within the budget", async () => {
    let calls = 0;
    const result = await checkMlReadiness({
      mlServiceUrl: "http://ml.test",
      attemptTimeoutMs: 25,
      totalBudgetMs: 500,
      fetchImpl: async (_url, { signal }) => {
        calls += 1;

        if (calls === 1) {
          return new Promise((_resolve, reject) => {
            signal.addEventListener(
              "abort",
              () => reject(new Error("attempt timed out")),
              { once: true }
            );
          });
        }

        return new Response("{}", { status: 200 });
      },
    });

    assert.equal(result.ready, true);
    assert.equal(result.attempts, 2);
    assert.equal(calls, 2);
  });

  it("succeeds on the third attempt after two cold timeouts", async () => {
    let calls = 0;
    const result = await checkMlReadiness({
      mlServiceUrl: "http://ml.test",
      attemptTimeoutMs: 20,
      totalBudgetMs: 500,
      fetchImpl: async (_url, { signal }) => {
        calls += 1;

        if (calls < 3) {
          return new Promise((_resolve, reject) => {
            signal.addEventListener(
              "abort",
              () => reject(new Error("attempt timed out")),
              { once: true }
            );
          });
        }

        return new Response("{}", { status: 200 });
      },
    });

    assert.equal(result.ready, true);
    assert.equal(result.attempts, 3);
    assert.equal(calls, 3);
  });

  it("reports not ready after exhausting attempts", async () => {
    let calls = 0;
    const result = await checkMlReadiness({
      mlServiceUrl: "http://ml.test",
      attemptTimeoutMs: 20,
      maxAttempts: 3,
      totalBudgetMs: 200,
      fetchImpl: async (_url, { signal }) => {
        calls += 1;

        return new Promise((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new Error("attempt timed out")),
            { once: true }
          );
        });
      },
    });

    assert.equal(result.ready, false);
    assert.equal(result.attempts, 3);
    assert.equal(calls, 3);
    assert.ok(result.error);
  });
});

describe("authentication protection", () => {
  it("rejects a protected dashboard route without a session", async () => {
    const response = await request(app)
      .get("/api/dashboard/summary")
      .expect(401);

    assert.equal(response.body.success, false);
    assert.equal(response.body.authenticated, false);
  });

  it("rejects protected notifications without a session", async () => {
    await request(app).get("/api/notifications").expect(401);
  });

  it("rejects an invalid auth token", async () => {
    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", "auth_token=not-a-real-token")
      .expect(401);

    assert.equal(response.body.authenticated, false);
  });
});

describe("authentication validation", () => {
  it("requires email and password to log in", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({})
      .expect(400);

    assert.equal(response.body.message, "Email and password are required.");
  });

  it("rejects an unknown email without revealing which field failed", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email: "nobody@example.com",
        password: "Password123",
      })
      .expect(401);

    assert.equal(response.body.message, "Invalid email or password.");
  });

  it("rejects an invalid email address during registration", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Test User",
        email: "not-an-email",
        password: "Password123",
      })
      .expect(400);

    assert.match(response.body.message, /valid email address/i);
  });

  it("rejects malformed JSON bodies", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{ not-valid-json")
      .expect(400);

    assert.equal(response.body.message, "Invalid JSON request body.");
  });

  it("rejects a short registration password", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Test User",
        email: "short-password@example.com",
        password: "short",
      })
      .expect(400);

    assert.match(response.body.message, /at least 8 characters/i);
  });
});

describe("authenticated API flows", () => {
  let sessionCookie;

  function cookieFrom(response) {
    const setCookie = response.headers["set-cookie"];
    const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;

    assert.ok(first, "expected a Set-Cookie header");
    return first.split(";")[0];
  }

  before(async () => {
    await seedE2EData(prisma);
  });

  it("logs in a seeded user and issues an HttpOnly session cookie", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email: E2E_USER.email,
        password: E2E_USER.password,
      })
      .expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.authenticated, true);
    assert.equal(response.body.user.email, E2E_USER.email);
    assert.equal(response.body.user.passwordHash, undefined);

    const setCookie = response.headers["set-cookie"];
    const serialized = Array.isArray(setCookie) ? setCookie.join(";") : setCookie;

    assert.match(serialized, /auth_token=/);
    assert.match(serialized, /HttpOnly/i);
    assert.match(serialized, /SameSite=Lax/i);

    sessionCookie = cookieFrom(response);
  });

  it("issues Secure, SameSite=Lax cookies in production", async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";

    try {
      const response = await request(app)
        .post("/api/auth/login")
        .send({
          email: E2E_USER.email,
          password: E2E_USER.password,
        })
        .expect(200);

      const setCookie = response.headers["set-cookie"];
      const serialized = Array.isArray(setCookie)
        ? setCookie.join(";")
        : setCookie;

      assert.match(serialized, /HttpOnly/i);
      assert.match(serialized, /Secure/i);
      assert.match(serialized, /SameSite=Lax/i);
      assert.doesNotMatch(serialized, /SameSite=None/i);
    } finally {
      if (previousNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = previousNodeEnv;
      }
    }
  });

  it("returns the authenticated user for the session cookie", async () => {
    assert.ok(sessionCookie, "login must run first");

    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.authenticated, true);
    assert.equal(response.body.user.email, E2E_USER.email);
  });

  it("serves the seeded dashboard summary to the authenticated user", async () => {
    assert.ok(sessionCookie, "login must run first");

    const response = await request(app)
      .get("/api/dashboard/summary")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.data.totalCustomers, 4);
    assert.equal(response.body.data.totalProducts, 4);
    assert.equal(response.body.data.totalOrders, 6);
    assert.ok(Math.abs(response.body.data.totalRevenue - 1328.4) < 0.01);
    assert.equal(response.body.data.highRiskCustomers, 2);
    assert.ok(Math.abs(response.body.data.churnRate - 50) < 0.01);
  });

  it("searches customers and returns a complete 360 profile", async () => {
    assert.ok(sessionCookie, "login must run first");

    const search = await request(app)
      .get("/api/dashboard/customers?q=Alice&limit=5")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(search.body.success, true);
    assert.ok(Array.isArray(search.body.data));

    const alice = search.body.data.find((item) => item.name === "Alice Johnson");
    assert.ok(alice, "expected Alice Johnson in the search results");

    const profile = await request(app)
      .get(`/api/dashboard/customers/${alice.id}`)
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(profile.body.success, true);
    assert.equal(profile.body.data.customer.name, "Alice Johnson");
    assert.equal(profile.body.data.metrics.totalOrders, 3);
    assert.ok(
      Math.abs(profile.body.data.metrics.totalSpent - 828.94) < 0.01
    );
    assert.equal(profile.body.data.segment.segmentName, "Champions");
    assert.equal(profile.body.data.churn.riskLevel, "low");
    assert.equal(profile.body.data.clv.predictedValue, 2400);
    assert.equal(profile.body.data.orders.length, 3);
    assert.equal(profile.body.data.recommendations.length, 3);
  });

  it("reads and updates notifications for the authenticated user", async () => {
    assert.ok(sessionCookie, "login must run first");

    const list = await request(app)
      .get("/api/notifications")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(list.body.success, true);
    assert.equal(list.body.data.notifications.length, 3);
    assert.equal(list.body.data.unreadCount, 2);

    const unread = list.body.data.notifications.find((item) => !item.read);
    assert.ok(unread, "expected at least one unread notification");

    const marked = await request(app)
      .patch(`/api/notifications/${unread.id}/read`)
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(marked.body.success, true);
    assert.equal(marked.body.data.read, true);

    const afterMark = await request(app)
      .get("/api/notifications")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(afterMark.body.data.unreadCount, 1);
  });

  it("loads and persists user settings", async () => {
    assert.ok(sessionCookie, "login must run first");

    const initial = await request(app)
      .get("/api/settings")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(initial.body.success, true);
    assert.equal(initial.body.settings.dashboardDensity, "comfortable");

    const updated = await request(app)
      .patch("/api/settings")
      .set("Cookie", sessionCookie)
      .send({
        dashboardDensity: "compact",
        emailNotifications: false,
      })
      .expect(200);

    assert.equal(updated.body.success, true);
    assert.equal(updated.body.settings.dashboardDensity, "compact");
    assert.equal(updated.body.settings.emailNotifications, false);

    const persisted = await request(app)
      .get("/api/settings")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(persisted.body.settings.dashboardDensity, "compact");
    assert.equal(persisted.body.settings.emailNotifications, false);
  });

  it("validates an uploaded CSV dataset in memory", async () => {
    assert.ok(sessionCookie, "login must run first");

    const csv =
      "customer_id,order_id,order_date,product_id,product_name,quantity,unit_price\n" +
      "C-VALIDATE-1,O-VALIDATE-1,2026-01-15,P-VALIDATE-1,Widget,1,9.99\n";

    const response = await request(app)
      .post("/api/datasets/validate")
      .set("Cookie", sessionCookie)
      .attach("file", Buffer.from(csv, "utf8"), {
        filename: "sample.csv",
        contentType: "text/csv",
      })
      .expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.dataset.name, "sample.csv");
    assert.equal(response.body.quality.summary.totalRows, 1);
    assert.equal(response.body.quality.valid, true);
  });

  it("logs out and clears the authentication cookie", async () => {
    assert.ok(sessionCookie, "login must run first");

    const response = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.authenticated, false);

    const setCookie = response.headers["set-cookie"];
    const serialized = Array.isArray(setCookie) ? setCookie.join(";") : setCookie;

    assert.match(serialized, /auth_token=;/);
    assert.match(serialized, /Expires=Thu, 01 Jan 1970/i);

    await request(app).get("/api/auth/me").expect(401);
  });
});
