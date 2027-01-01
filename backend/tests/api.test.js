import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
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
const { E2E_ADMIN, E2E_USER, deleteE2EData, seedE2EData } = await import(
  "../scripts/seed-e2e.js"
);
const { updateUserRole } = await import(
  "../src/services/user-role.service.js"
);
const { deleteUserAccount } = await import(
  "../src/services/user-account.service.js"
);
const { buildAccountExport } = await import(
  "../src/services/account-export.service.js"
);
const { createSafeFileName } = await import(
  "../src/middleware/upload.middleware.js"
);
const {
  calculateRevenueDrift,
  MONITORING_THRESHOLDS,
} = await import("../src/services/model-monitoring.service.js");
const {
  checkMlReadiness,
  ML_READINESS_ATTEMPT_TIMEOUT_MS,
  ML_READINESS_MAX_ATTEMPTS,
  ML_READINESS_TOTAL_BUDGET_MS,
} = await import("../src/lib/ml-readiness.js");
const { generateForecastNotifications } = await import(
  "../src/services/notification.service.js"
);
const { createCredentialVersion } = await import(
  "../src/lib/auth-session.js"
);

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
    assert.equal(
      response.body.endpoints.admin.users,
      "GET /api/admin/users"
    );
    assert.equal(
      response.body.endpoints.monitoring.overview,
      "GET /api/monitoring/overview"
    );
    assert.equal(
      response.body.endpoints.monitoring.alerts,
      "POST /api/monitoring/alerts"
    );
    assert.equal(
      response.body.endpoints.notifications.list,
      "GET /api/notifications"
    );
    assert.equal(
      response.body.endpoints.notifications.clearRead,
      "DELETE /api/notifications/read"
    );
    assert.equal(
      response.body.endpoints.admin.monitoringOverview,
      "GET /api/admin/monitoring/overview"
    );
    assert.equal(
      response.body.endpoints.admin.deleteUser,
      "DELETE /api/admin/users/:id"
    );
    assert.equal(
      response.body.endpoints.authentication.changePassword,
      "POST /api/auth/change-password"
    );
    assert.equal(
      response.body.endpoints.authentication.deleteAccount,
      "DELETE /api/auth/account"
    );
    assert.equal(
      response.body.endpoints.authentication.exportAccountData,
      "GET /api/auth/account/export"
    );
    assert.equal(
      response.body.endpoints.authentication.resetPassword,
      "POST /api/auth/reset-password"
    );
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
    await request(app).delete("/api/notifications/read").expect(401);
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

  it("rejects an overlong registration password", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Test User",
        email: "long-password@example.com",
        password: "a".repeat(129),
      })
      .expect(400);

    assert.match(response.body.message, /128 characters or fewer/i);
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

  function cookieHeaderFor(response, name) {
    const setCookie = response.headers["set-cookie"];
    const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];

    return cookies.find((cookie) =>
      cookie?.toLowerCase().startsWith(`${name.toLowerCase()}=`)
    );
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

    const themeCookie = cookieHeaderFor(response, "theme_preference");
    assert.ok(themeCookie, "expected a theme preference cookie");
    assert.match(themeCookie, /^theme_preference=dark;/);
    assert.match(themeCookie, /SameSite=Lax/i);
    assert.match(themeCookie, /Path=\//i);
    assert.doesNotMatch(themeCookie, /HttpOnly/i);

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

      const themeCookie = cookieHeaderFor(response, "theme_preference");
      assert.ok(themeCookie, "expected a theme preference cookie");
      assert.match(themeCookie, /^theme_preference=dark;/);
      assert.match(themeCookie, /Secure/i);
      assert.match(themeCookie, /SameSite=Lax/i);
      assert.doesNotMatch(themeCookie, /HttpOnly/i);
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

  it("filters, paginates, and clears read notifications", async () => {
    assert.ok(sessionCookie, "login must run first");

    const prefix = `notification-filter-${Date.now()}`;
    const createdIds = [];
    let adminNotificationId = null;

    try {
      const baseline = await request(app)
        .get("/api/notifications?limit=100")
        .set("Cookie", sessionCookie)
        .expect(200);

      const baselineCounts = baseline.body.data.counts;
      assert.equal(baselineCounts.total, baselineCounts.unread + baselineCounts.read);

      const fixtures = [
        { type: "forecast", read: false, title: `${prefix}-forecast-1`, day: 1 },
        { type: "forecast", read: false, title: `${prefix}-forecast-2`, day: 2 },
        { type: "forecast", read: true, title: `${prefix}-forecast-3`, day: 3 },
        { type: "risk", read: false, title: `${prefix}-risk-1`, day: 4 },
        { type: "risk", read: true, title: `${prefix}-risk-2`, day: 5 },
      ];

      for (const fixture of fixtures) {
        const row = await prisma.notification.create({
          data: {
            userId: E2E_USER.id,
            type: fixture.type,
            priority: "medium",
            title: fixture.title,
            message: `${fixture.title} message`,
            read: fixture.read,
            createdAt: new Date(Date.UTC(2099, 0, fixture.day)),
          },
        });
        createdIds.push(row.id);
      }

      const adminNotification = await prisma.notification.create({
        data: {
          userId: E2E_ADMIN.id,
          type: "forecast",
          priority: "low",
          title: `${prefix}-admin-read`,
          message: "Admin fixture notification",
          read: true,
        },
      });
      adminNotificationId = adminNotification.id;

      const all = await request(app)
        .get("/api/notifications")
        .set("Cookie", sessionCookie)
        .expect(200);

      assert.equal(all.body.success, true);
      assert.equal(all.body.data.counts.total, baselineCounts.total + 5);
      assert.equal(all.body.data.counts.unread, baselineCounts.unread + 3);
      assert.equal(all.body.data.counts.read, baselineCounts.read + 2);
      assert.equal(all.body.data.unreadCount, baselineCounts.unread + 3);
      assert.equal(all.body.data.pagination.total, baselineCounts.total + 5);
      assert.equal(all.body.data.pagination.limit, 20);
      assert.equal(all.body.data.pagination.offset, 0);
      assert.equal(all.body.data.pagination.hasMore, false);

      const firstPage = await request(app)
        .get("/api/notifications?type=forecast&status=unread&limit=1&offset=0")
        .set("Cookie", sessionCookie)
        .expect(200);

      assert.equal(firstPage.body.data.notifications.length, 1);
      assert.equal(firstPage.body.data.notifications[0].title, `${prefix}-forecast-2`);
      assert.equal(firstPage.body.data.pagination.total, 2);
      assert.equal(firstPage.body.data.pagination.hasMore, true);
      assert.equal(firstPage.body.data.pagination.limit, 1);
      assert.equal(firstPage.body.data.pagination.offset, 0);
      assert.equal(firstPage.body.data.counts.total, baselineCounts.total + 5);
      assert.equal(firstPage.body.data.unreadCount, baselineCounts.unread + 3);

      const secondPage = await request(app)
        .get("/api/notifications?type=forecast&status=unread&limit=1&offset=1")
        .set("Cookie", sessionCookie)
        .expect(200);

      assert.equal(secondPage.body.data.notifications.length, 1);
      assert.equal(secondPage.body.data.notifications[0].title, `${prefix}-forecast-1`);
      assert.equal(secondPage.body.data.pagination.total, 2);
      assert.equal(secondPage.body.data.pagination.hasMore, false);

      const readRisk = await request(app)
        .get("/api/notifications?type=RISK&status=read&limit=100")
        .set("Cookie", sessionCookie)
        .expect(200);

      assert.equal(readRisk.body.data.pagination.total, 1);
      assert.equal(readRisk.body.data.notifications[0].title, `${prefix}-risk-2`);
      assert.ok(
        readRisk.body.data.notifications.every(
          (notification) => notification.type === "risk" && notification.read
        )
      );

      const invalidQueries = [
        ["limit=0", /limit must be an integer between 1 and 100/i],
        ["limit=101", /limit must be an integer between 1 and 100/i],
        ["limit=abc", /limit must be an integer between 1 and 100/i],
        ["offset=-1", /offset must be a non-negative integer/i],
        ["offset=1.5", /offset must be a non-negative integer/i],
        ["type=unknown", /type must be one of/i],
        ["status=archived", /status must be one of/i],
        ["type=risk&type=forecast", /type must be one of/i],
      ];

      for (const [query, pattern] of invalidQueries) {
        const invalid = await request(app)
          .get(`/api/notifications?${query}`)
          .set("Cookie", sessionCookie)
          .expect(400);

        assert.equal(invalid.body.success, false);
        assert.match(invalid.body.message, pattern);
      }

      const cleared = await request(app)
        .delete("/api/notifications/read")
        .set("Cookie", sessionCookie)
        .expect(200);

      assert.equal(cleared.body.success, true);
      assert.equal(
        cleared.body.data.deletedCount,
        baselineCounts.read + 2
      );
      assert.equal(
        await prisma.notification.count({
          where: { userId: E2E_USER.id, read: true },
        }),
        0
      );
      assert.equal(
        await prisma.notification.count({
          where: { userId: E2E_USER.id, read: false },
        }),
        baselineCounts.unread + 3
      );
      assert.ok(
        await prisma.notification.findUnique({
          where: { id: adminNotificationId },
        }),
        "clear read must not delete another user's notifications"
      );

      const afterClear = await request(app)
        .get("/api/notifications?limit=100")
        .set("Cookie", sessionCookie)
        .expect(200);

      assert.equal(afterClear.body.data.counts.read, 0);
      assert.equal(afterClear.body.data.counts.unread, baselineCounts.unread + 3);
    } finally {
      if (createdIds.length > 0) {
        await prisma.notification.deleteMany({
          where: { id: { in: createdIds } },
        });
      }

      if (adminNotificationId) {
        await prisma.notification.deleteMany({
          where: { id: adminNotificationId },
        });
      }
    }
  });

  it("clears read notifications older than a retention window", async () => {
    assert.ok(sessionCookie, "login must run first");

    const prefix = `notification-retention-${Date.now()}`;
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const createdIds = [];

    const createFixture = async ({ userId, title, read, daysAgo }) => {
      const row = await prisma.notification.create({
        data: {
          userId,
          type: "forecast",
          priority: "low",
          title: `${prefix}-${title}`,
          message: `${prefix} retention fixture`,
          read,
          createdAt: new Date(now - daysAgo * dayMs),
        },
      });

      createdIds.push(row.id);

      return row;
    };

    try {
      const oldRead = await createFixture({
        userId: E2E_USER.id,
        title: "old-read",
        read: true,
        daysAgo: 40,
      });
      const recentRead = await createFixture({
        userId: E2E_USER.id,
        title: "recent-read",
        read: true,
        daysAgo: 5,
      });
      const oldUnread = await createFixture({
        userId: E2E_USER.id,
        title: "old-unread",
        read: false,
        daysAgo: 40,
      });
      const foreignOldRead = await createFixture({
        userId: E2E_ADMIN.id,
        title: "foreign-old-read",
        read: true,
        daysAgo: 40,
      });

      const invalidQueries = [
        "olderThanDays=0",
        "olderThanDays=-1",
        "olderThanDays=abc",
        "olderThanDays=1.5",
        "olderThanDays=3651",
        "olderThanDays=30&olderThanDays=60",
      ];

      for (const query of invalidQueries) {
        const invalid = await request(app)
          .delete(`/api/notifications/read?${query}`)
          .set("Cookie", sessionCookie)
          .expect(400);

        assert.equal(invalid.body.success, false);
        assert.match(
          invalid.body.message,
          /olderThanDays must be an integer between 1 and 3650/i
        );
      }

      const cleared = await request(app)
        .delete("/api/notifications/read?olderThanDays=30")
        .set("Cookie", sessionCookie)
        .expect(200);

      assert.equal(cleared.body.success, true);
      assert.ok(
        cleared.body.data.deletedCount >= 1,
        "expected the old read fixture to be deleted"
      );
      assert.equal(
        await prisma.notification.findUnique({ where: { id: oldRead.id } }),
        null
      );
      assert.ok(
        await prisma.notification.findUnique({
          where: { id: recentRead.id },
        }),
        "recent read notifications must be preserved"
      );
      assert.ok(
        await prisma.notification.findUnique({
          where: { id: oldUnread.id },
        }),
        "old unread notifications must be preserved"
      );
      assert.ok(
        await prisma.notification.findUnique({
          where: { id: foreignOldRead.id },
        }),
        "another user's old read notification must be preserved"
      );
    } finally {
      if (createdIds.length > 0) {
        await prisma.notification.deleteMany({
          where: { id: { in: createdIds } },
        });
      }
    }
  });

  it("searches, sorts, and cursor-paginates notifications", async () => {
    assert.ok(sessionCookie, "login must run first");

    const prefix = `notification-query-${Date.now()}`;
    const messageToken = `message-token-${Date.now()}`;
    const metricToken = `metric-token-${Date.now()}`;
    const createdIds = [];
    let foreignNotificationId = null;

    const queryNotifications = (params) =>
      request(app)
        .get(`/api/notifications?${new URLSearchParams(params).toString()}`)
        .set("Cookie", sessionCookie);

    try {
      const fixtures = [
        {
          type: "forecast",
          read: false,
          title: `${prefix}-item-1`,
          message: `${prefix} first body`,
          relatedMetric: "forecastHorizon",
          day: 1,
        },
        {
          type: "forecast",
          read: true,
          title: `${prefix}-item-2`,
          message: `${prefix} ${messageToken}`,
          relatedMetric: "forecastHorizon",
          day: 2,
        },
        {
          type: "risk",
          read: false,
          title: `${prefix}-item-3`,
          message: "risk body",
          relatedMetric: metricToken,
          day: 3,
        },
        {
          type: "risk",
          read: true,
          title: `${prefix}-item-4`,
          message: "risk read body",
          relatedMetric: "churnRate",
          day: 4,
        },
        {
          type: "recommendation",
          read: false,
          title: `${prefix}-item-5`,
          message: "recommendation body",
          relatedMetric: null,
          day: 5,
        },
      ];

      for (const fixture of fixtures) {
        const row = await prisma.notification.create({
          data: {
            userId: E2E_USER.id,
            type: fixture.type,
            priority: "medium",
            title: fixture.title,
            message: fixture.message,
            read: fixture.read,
            relatedMetric: fixture.relatedMetric,
            createdAt: new Date(Date.UTC(2097, 0, fixture.day)),
          },
        });
        createdIds.push(row.id);
      }

      const foreign = await prisma.notification.create({
        data: {
          userId: E2E_ADMIN.id,
          type: "forecast",
          priority: "low",
          title: `${prefix}-foreign`,
          message: "Foreign notification for cursor isolation",
          read: false,
          createdAt: new Date(Date.UTC(2097, 0, 6)),
        },
      });
      foreignNotificationId = foreign.id;

      const allBySearch = await queryNotifications({
        q: prefix.toUpperCase(),
        limit: "100",
      }).expect(200);

      assert.equal(allBySearch.body.success, true);
      assert.equal(allBySearch.body.data.pagination.total, 5);
      assert.equal(allBySearch.body.data.notifications.length, 5);
      assert.deepEqual(
        allBySearch.body.data.notifications.map((item) => item.title),
        [5, 4, 3, 2, 1].map((index) => `${prefix}-item-${index}`)
      );
      assert.equal(allBySearch.body.data.pagination.mode, "offset");
      assert.equal(allBySearch.body.data.pagination.offset, 0);
      assert.equal(allBySearch.body.data.pagination.hasMore, false);
      assert.equal(allBySearch.body.data.pagination.nextCursor, null);

      const messageSearch = await queryNotifications({
        q: messageToken,
      }).expect(200);
      assert.equal(messageSearch.body.data.pagination.total, 1);
      assert.equal(
        messageSearch.body.data.notifications[0].title,
        `${prefix}-item-2`
      );

      const metricSearch = await queryNotifications({
        q: metricToken,
      }).expect(200);
      assert.equal(metricSearch.body.data.pagination.total, 1);
      assert.equal(
        metricSearch.body.data.notifications[0].title,
        `${prefix}-item-3`
      );

      const oldest = await queryNotifications({
        q: prefix,
        sort: "oldest",
        limit: "100",
      }).expect(200);
      assert.deepEqual(
        oldest.body.data.notifications.map((item) => item.title),
        [1, 2, 3, 4, 5].map((index) => `${prefix}-item-${index}`)
      );

      const filtered = await queryNotifications({
        q: prefix,
        type: "risk",
        status: "unread",
        limit: "100",
      }).expect(200);
      assert.equal(filtered.body.data.pagination.total, 1);
      assert.equal(
        filtered.body.data.notifications[0].title,
        `${prefix}-item-3`
      );

      const newestPageOne = await queryNotifications({
        q: prefix,
        limit: "2",
      }).expect(200);
      assert.deepEqual(
        newestPageOne.body.data.notifications.map((item) => item.title),
        [`${prefix}-item-5`, `${prefix}-item-4`]
      );
      assert.equal(newestPageOne.body.data.pagination.total, 5);
      assert.equal(newestPageOne.body.data.pagination.limit, 2);
      assert.equal(newestPageOne.body.data.pagination.offset, 0);
      assert.equal(newestPageOne.body.data.pagination.mode, "offset");
      assert.equal(newestPageOne.body.data.pagination.hasMore, true);
      const newestCursorOne = newestPageOne.body.data.pagination.nextCursor;
      assert.equal(
        newestCursorOne,
        newestPageOne.body.data.notifications[1].id
      );

      const newestPageTwo = await queryNotifications({
        q: prefix,
        limit: "2",
        cursor: newestCursorOne,
      }).expect(200);
      assert.deepEqual(
        newestPageTwo.body.data.notifications.map((item) => item.title),
        [`${prefix}-item-3`, `${prefix}-item-2`]
      );
      assert.equal(newestPageTwo.body.data.pagination.total, 5);
      assert.equal(newestPageTwo.body.data.pagination.offset, null);
      assert.equal(newestPageTwo.body.data.pagination.mode, "cursor");
      assert.equal(newestPageTwo.body.data.pagination.hasMore, true);
      const newestCursorTwo = newestPageTwo.body.data.pagination.nextCursor;
      assert.equal(
        newestCursorTwo,
        newestPageTwo.body.data.notifications[1].id
      );

      const newestPageThree = await queryNotifications({
        q: prefix,
        limit: "2",
        cursor: newestCursorTwo,
      }).expect(200);
      assert.deepEqual(
        newestPageThree.body.data.notifications.map((item) => item.title),
        [`${prefix}-item-1`]
      );
      assert.equal(newestPageThree.body.data.pagination.total, 5);
      assert.equal(newestPageThree.body.data.pagination.offset, null);
      assert.equal(newestPageThree.body.data.pagination.mode, "cursor");
      assert.equal(newestPageThree.body.data.pagination.hasMore, false);
      assert.equal(newestPageThree.body.data.pagination.nextCursor, null);

      const oldestPageOne = await queryNotifications({
        q: prefix,
        sort: "oldest",
        limit: "2",
      }).expect(200);
      assert.deepEqual(
        oldestPageOne.body.data.notifications.map((item) => item.title),
        [`${prefix}-item-1`, `${prefix}-item-2`]
      );

      const oldestPageTwo = await queryNotifications({
        q: prefix,
        sort: "oldest",
        limit: "2",
        cursor: oldestPageOne.body.data.pagination.nextCursor,
      }).expect(200);
      assert.deepEqual(
        oldestPageTwo.body.data.notifications.map((item) => item.title),
        [`${prefix}-item-3`, `${prefix}-item-4`]
      );

      const oldestPageThree = await queryNotifications({
        q: prefix,
        sort: "oldest",
        limit: "2",
        cursor: oldestPageTwo.body.data.pagination.nextCursor,
      }).expect(200);
      assert.deepEqual(
        oldestPageThree.body.data.notifications.map((item) => item.title),
        [`${prefix}-item-5`]
      );
      assert.equal(oldestPageThree.body.data.pagination.hasMore, false);
      assert.equal(oldestPageThree.body.data.pagination.nextCursor, null);

      const invalidQueries = [
        ["q=a&q=b", /q must be a single search string/i],
        [`q=${"a".repeat(101)}`, /q must be at most 100 characters/i],
        ["sort=priority", /sort must be one of: newest, oldest/i],
        ["sort=newest&sort=oldest", /sort must be one of: newest, oldest/i],
        ["cursor=", /cursor must be a valid notification id/i],
        ["cursor=bad%20id", /cursor must be a valid notification id/i],
        [`cursor=${"a".repeat(101)}`, /cursor must be a valid notification id/i],
        [
          "cursor=missing-cursor-id",
          /cursor is not valid for this notification list/i,
        ],
        [
          `cursor=${createdIds[4]}&offset=0`,
          /cursor cannot be combined with offset/i,
        ],
        [
          `cursor=${foreignNotificationId}`,
          /cursor is not valid for this notification list/i,
        ],
      ];

      for (const [query, pattern] of invalidQueries) {
        const invalid = await request(app)
          .get(`/api/notifications?${query}`)
          .set("Cookie", sessionCookie)
          .expect(400);

        assert.equal(invalid.body.success, false);
        assert.match(invalid.body.message, pattern);
      }
    } finally {
      const ids = foreignNotificationId
        ? [...createdIds, foreignNotificationId]
        : createdIds;

      if (ids.length > 0) {
        await prisma.notification.deleteMany({
          where: { id: { in: ids } },
        });
      }
    }
  });

  it("filters notifications by priority and inclusive date range", async () => {
    assert.ok(sessionCookie, "login must run first");

    const prefix = `notification-range-${Date.now()}`;
    const createdIds = [];
    let foreignNotificationId = null;

    const queryNotifications = (params) =>
      request(app)
        .get(`/api/notifications?${new URLSearchParams(params).toString()}`)
        .set("Cookie", sessionCookie);

    try {
      const fixtures = [
        {
          type: "risk",
          priority: "low",
          read: false,
          title: `${prefix}-low`,
          message: "low priority fixture",
          day: 1,
        },
        {
          type: "forecast",
          priority: "medium",
          read: false,
          title: `${prefix}-medium-1`,
          message: "medium priority fixture",
          day: 2,
        },
        {
          type: "forecast",
          priority: "high",
          read: true,
          title: `${prefix}-high-1`,
          message: "high priority fixture",
          day: 3,
        },
        {
          type: "recommendation",
          priority: "high",
          read: false,
          title: `${prefix}-high-2`,
          message: "high priority fixture",
          day: 4,
        },
        {
          type: "risk",
          priority: "medium",
          read: true,
          title: `${prefix}-medium-2`,
          message: "medium priority fixture",
          day: 5,
        },
      ];

      for (const fixture of fixtures) {
        const row = await prisma.notification.create({
          data: {
            userId: E2E_USER.id,
            type: fixture.type,
            priority: fixture.priority,
            title: fixture.title,
            message: fixture.message,
            read: fixture.read,
            createdAt: new Date(Date.UTC(2097, 2, fixture.day)),
          },
        });
        createdIds.push(row.id);
      }

      const foreign = await prisma.notification.create({
        data: {
          userId: E2E_ADMIN.id,
          type: "risk",
          priority: "high",
          title: `${prefix}-foreign`,
          message: "Foreign notification for priority/date isolation",
          read: false,
          createdAt: new Date(Date.UTC(2097, 2, 3)),
        },
      });
      foreignNotificationId = foreign.id;

      const lowPriority = await queryNotifications({
        q: prefix,
        priority: "LOW",
        limit: "100",
      }).expect(200);

      assert.equal(lowPriority.body.data.pagination.total, 1);
      assert.deepEqual(
        lowPriority.body.data.notifications.map((item) => item.title),
        [`${prefix}-low`]
      );

      const highPageOne = await queryNotifications({
        q: prefix,
        priority: "high",
        sort: "oldest",
        limit: "1",
      }).expect(200);

      assert.equal(highPageOne.body.data.pagination.total, 2);
      assert.equal(highPageOne.body.data.pagination.mode, "offset");
      assert.equal(highPageOne.body.data.pagination.hasMore, true);
      assert.deepEqual(
        highPageOne.body.data.notifications.map((item) => item.title),
        [`${prefix}-high-1`]
      );

      const highPageTwo = await queryNotifications({
        q: prefix,
        priority: "high",
        sort: "oldest",
        limit: "1",
        cursor: highPageOne.body.data.pagination.nextCursor,
      }).expect(200);

      assert.equal(highPageTwo.body.data.pagination.total, 2);
      assert.equal(highPageTwo.body.data.pagination.mode, "cursor");
      assert.equal(highPageTwo.body.data.pagination.hasMore, false);
      assert.equal(highPageTwo.body.data.pagination.nextCursor, null);
      assert.deepEqual(
        highPageTwo.body.data.notifications.map((item) => item.title),
        [`${prefix}-high-2`]
      );

      const inclusiveRange = await queryNotifications({
        q: prefix,
        from: "2097-03-02",
        to: "2097-03-04",
        limit: "100",
      }).expect(200);

      assert.equal(inclusiveRange.body.data.pagination.total, 3);
      assert.deepEqual(
        inclusiveRange.body.data.notifications.map((item) => item.title),
        [
          `${prefix}-high-2`,
          `${prefix}-high-1`,
          `${prefix}-medium-1`,
        ]
      );

      const fromOnly = await queryNotifications({
        q: prefix,
        from: "2097-03-03",
        limit: "100",
      }).expect(200);

      assert.deepEqual(
        fromOnly.body.data.notifications.map((item) => item.title),
        [
          `${prefix}-medium-2`,
          `${prefix}-high-2`,
          `${prefix}-high-1`,
        ]
      );

      const toOnly = await queryNotifications({
        q: prefix,
        to: "2097-03-02",
        sort: "oldest",
        limit: "100",
      }).expect(200);

      assert.deepEqual(
        toOnly.body.data.notifications.map((item) => item.title),
        [`${prefix}-low`, `${prefix}-medium-1`]
      );

      const singleDay = await queryNotifications({
        q: prefix,
        from: "2097-03-03",
        to: "2097-03-03",
      }).expect(200);

      assert.equal(singleDay.body.data.pagination.total, 1);
      assert.deepEqual(
        singleDay.body.data.notifications.map((item) => item.title),
        [`${prefix}-high-1`]
      );

      const combined = await queryNotifications({
        q: prefix,
        type: "recommendation",
        status: "unread",
        priority: "high",
        from: "2097-03-03",
        to: "2097-03-04",
      }).expect(200);

      assert.equal(combined.body.data.pagination.total, 1);
      assert.deepEqual(
        combined.body.data.notifications.map((item) => item.title),
        [`${prefix}-high-2`]
      );

      const invalidQueries = [
        ["priority=urgent", /priority must be one of: low, medium, high/i],
        [
          "priority=high&priority=low",
          /priority must be one of: low, medium, high/i,
        ],
        ["priority=", /priority must be one of: low, medium, high/i],
        ["from=2097-3-1", /from must be a valid date in YYYY-MM-DD format/i],
        [
          "from=2097-03-01&from=2097-03-02",
          /from must be a single date in YYYY-MM-DD format/i,
        ],
        ["to=2097-02-30", /to must be a valid date in YYYY-MM-DD format/i],
        [
          "from=2097-03-05&to=2097-03-01",
          /from cannot be after to/i,
        ],
      ];

      for (const [query, pattern] of invalidQueries) {
        const invalid = await request(app)
          .get(`/api/notifications?${query}`)
          .set("Cookie", sessionCookie)
          .expect(400);

        assert.equal(invalid.body.success, false);
        assert.match(invalid.body.message, pattern);
      }
    } finally {
      const ids = foreignNotificationId
        ? [...createdIds, foreignNotificationId]
        : createdIds;

      if (ids.length > 0) {
        await prisma.notification.deleteMany({
          where: { id: { in: ids } },
        });
      }
    }
  });

  it("loads and persists user settings", async () => {
    assert.ok(sessionCookie, "login must run first");

    const initial = await request(app)
      .get("/api/settings")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(initial.body.success, true);
    assert.equal(initial.body.settings.theme, "dark");
    assert.equal(initial.body.settings.dashboardDensity, "comfortable");
    assert.equal(initial.body.settings.defaultForecastHorizon, 30);
    assert.equal(initial.body.settings.defaultDateRange, "30d");

    const updated = await request(app)
      .patch("/api/settings")
      .set("Cookie", sessionCookie)
      .send({
        theme: "light",
        dashboardDensity: "compact",
        defaultForecastHorizon: 60,
        defaultDateRange: "180d",
        emailNotifications: false,
      })
      .expect(200);

    assert.equal(updated.body.success, true);
    assert.equal(updated.body.settings.theme, "light");
    assert.equal(updated.body.settings.dashboardDensity, "compact");
    assert.equal(updated.body.settings.defaultForecastHorizon, 60);
    assert.equal(updated.body.settings.defaultDateRange, "180d");
    assert.equal(updated.body.settings.emailNotifications, false);

    const updatedThemeCookie = cookieHeaderFor(updated, "theme_preference");
    assert.ok(updatedThemeCookie, "expected theme cookie on settings update");
    assert.match(updatedThemeCookie, /^theme_preference=light;/);
    assert.doesNotMatch(updatedThemeCookie, /HttpOnly/i);

    const persisted = await request(app)
      .get("/api/settings")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(persisted.body.settings.theme, "light");
    assert.equal(persisted.body.settings.dashboardDensity, "compact");
    assert.equal(persisted.body.settings.defaultForecastHorizon, 60);
    assert.equal(persisted.body.settings.defaultDateRange, "180d");
    assert.equal(persisted.body.settings.emailNotifications, false);

    const systemUpdated = await request(app)
      .patch("/api/settings")
      .set("Cookie", sessionCookie)
      .send({ theme: "system" })
      .expect(200);

    assert.equal(systemUpdated.body.success, true);
    assert.equal(systemUpdated.body.settings.theme, "system");

    const systemThemeCookie = cookieHeaderFor(
      systemUpdated,
      "theme_preference"
    );
    assert.ok(systemThemeCookie, "expected theme cookie on system update");
    assert.match(systemThemeCookie, /^theme_preference=system;/);

    const relogin = await request(app)
      .post("/api/auth/login")
      .send({
        email: E2E_USER.email,
        password: E2E_USER.password,
      })
      .expect(200);

    const reloginThemeCookie = cookieHeaderFor(relogin, "theme_preference");
    assert.ok(reloginThemeCookie, "expected saved theme cookie on login");
    assert.match(reloginThemeCookie, /^theme_preference=system;/);

    const systemPersisted = await request(app)
      .get("/api/settings")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.equal(systemPersisted.body.settings.theme, "system");

    const invalidPreferences = [
      [{ theme: "auto" }, /theme must be one of/i],
      [{ theme: 1 }, /theme must be one of/i],
      [{ defaultForecastHorizon: 45 }, /defaultForecastHorizon must be one of/i],
      [{ defaultDateRange: "60d" }, /defaultDateRange must be one of/i],
      [{ dashboardDensity: "cozy" }, /dashboardDensity must be one of/i],
    ];

    for (const [payload, pattern] of invalidPreferences) {
      const invalid = await request(app)
        .patch("/api/settings")
        .set("Cookie", sessionCookie)
        .send(payload)
        .expect(400);

      assert.equal(invalid.body.success, false);
      assert.match(invalid.body.message, pattern);
      assert.equal(
        cookieHeaderFor(invalid, "theme_preference"),
        undefined,
        "invalid settings must not rewrite the theme cookie"
      );
    }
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

    const clearedThemeCookie = cookieHeaderFor(response, "theme_preference");
    assert.ok(clearedThemeCookie, "expected theme cookie to be cleared");
    assert.match(clearedThemeCookie, /^theme_preference=;/);
    assert.match(clearedThemeCookie, /Expires=Thu, 01 Jan 1970/i);

    await request(app).get("/api/auth/me").expect(401);
  });
});

describe("credential-change session revocation", () => {
  const EMAIL = "phase21-session@fin-e-scale.test";
  const OLD_PASSWORD = "Phase21OldPassword!2345";
  const NEW_PASSWORD = "Phase21NewPassword!6789";

  let userId;

  function cookieFrom(response) {
    const setCookie = response.headers["set-cookie"];
    const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;

    assert.ok(first, "expected a Set-Cookie header");
    return first.split(";")[0];
  }

  function login(password) {
    return request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password });
  }

  beforeEach(async () => {
    await prisma.user.deleteMany({ where: { email: EMAIL } });

    const passwordHash = await bcrypt.hash(OLD_PASSWORD, 4);
    const user = await prisma.user.create({
      data: {
        name: "Phase 21 Session User",
        email: EMAIL,
        passwordHash,
        role: "user",
        isVerified: true,
      },
      select: { id: true },
    });

    userId = user.id;
  });

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { email: EMAIL } });
  });

  it("rejects signed tokens without a current credential binding", async () => {
    const unboundToken = jwt.sign(
      {
        userId,
        email: EMAIL,
        role: "user",
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    const unbound = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `auth_token=${unboundToken}`)
      .expect(401);

    assert.equal(unbound.body.success, false);
    assert.equal(unbound.body.authenticated, false);
    assert.match(unbound.body.message, /session is no longer valid/i);

    const unboundCookie = unbound.headers["set-cookie"];
    const serializedUnboundCookie = Array.isArray(unboundCookie)
      ? unboundCookie.join(";")
      : unboundCookie;

    assert.match(serializedUnboundCookie, /auth_token=;/);
    assert.match(serializedUnboundCookie, /theme_preference=;/);

    const wrongCredentialToken = jwt.sign(
      {
        userId,
        email: EMAIL,
        role: "user",
        credentialVersion: "not-the-credential-version",
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    const wrongCredential = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `auth_token=${wrongCredentialToken}`)
      .expect(401);

    assert.equal(wrongCredential.body.success, false);
    assert.match(wrongCredential.body.message, /session is no longer valid/i);
  });

  it("revokes other sessions after a password change and reissues the current session", async () => {
    const loginA = await login(OLD_PASSWORD).expect(200);
    const loginB = await login(OLD_PASSWORD).expect(200);

    const cookieA = cookieFrom(loginA);
    const cookieB = cookieFrom(loginB);

    await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieA)
      .expect(200);
    await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieB)
      .expect(200);

    const invalidPayloads = [
      [{}, "Current password and new password are required."],
      [{ currentPassword: OLD_PASSWORD }, "Current password and new password are required."],
      [{ currentPassword: 12345, newPassword: NEW_PASSWORD }, "Invalid password data."],
      [{ currentPassword: OLD_PASSWORD, newPassword: 12345678 }, "Invalid password data."],
      [{ currentPassword: OLD_PASSWORD, newPassword: "short" }, "New password must be at least 8 characters."],
      [{ currentPassword: OLD_PASSWORD, newPassword: "a".repeat(129) }, "New password must contain 128 characters or fewer."],
      [{ currentPassword: OLD_PASSWORD, newPassword: OLD_PASSWORD }, "New password must be different from your current password."],
      [{ currentPassword: "WrongPassword!1", newPassword: NEW_PASSWORD }, "Current password is incorrect."],
    ];

    for (const [payload, expectedMessage] of invalidPayloads) {
      const invalid = await request(app)
        .post("/api/auth/change-password")
        .set("Cookie", cookieA)
        .send(payload)
        .expect(400);

      assert.equal(invalid.body.success, false);
      assert.equal(invalid.body.message, expectedMessage);
    }

    const pendingOtp = await prisma.passwordResetOtp.create({
      data: {
        userId,
        otpHash: "phase21-pending-otp",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        attempts: 0,
        verified: false,
        used: false,
      },
      select: { id: true },
    });

    const unchangedSession = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieB)
      .expect(200);

    assert.equal(unchangedSession.body.user.email, EMAIL);

    const changed = await request(app)
      .post("/api/auth/change-password")
      .set("Cookie", cookieA)
      .send({
        currentPassword: OLD_PASSWORD,
        newPassword: NEW_PASSWORD,
      })
      .expect(200);

    assert.equal(changed.body.success, true);
    assert.match(changed.body.message, /other sessions have been signed out/i);
    assert.equal(changed.body.user, undefined);
    assert.equal(changed.body.passwordHash, undefined);

    const setCookie = changed.headers["set-cookie"];
    const serialized = Array.isArray(setCookie) ? setCookie.join(";") : setCookie;

    assert.match(serialized, /auth_token=/);
    assert.match(serialized, /HttpOnly/i);
    assert.match(serialized, /SameSite=Lax/i);

    const newCookie = cookieFrom(changed);
    assert.notEqual(newCookie, cookieA);

    const pendingOtpAfterChange = await prisma.passwordResetOtp.findUnique({
      where: { id: pendingOtp.id },
      select: { used: true },
    });

    assert.equal(pendingOtpAfterChange.used, true);

    for (const staleCookie of [cookieA, cookieB]) {
      const stale = await request(app)
        .get("/api/auth/me")
        .set("Cookie", staleCookie)
        .expect(401);

      assert.equal(stale.body.success, false);
      assert.equal(stale.body.authenticated, false);
      assert.match(stale.body.message, /session is no longer valid/i);

      const staleSetCookie = stale.headers["set-cookie"];
      const serializedStale = Array.isArray(staleSetCookie)
        ? staleSetCookie.join(";")
        : staleSetCookie;

      assert.match(serializedStale, /auth_token=;/);
      assert.match(serializedStale, /theme_preference=;/);
      assert.match(serializedStale, /Expires=Thu, 01 Jan 1970/i);
    }

    const currentSession = await request(app)
      .get("/api/auth/me")
      .set("Cookie", newCookie)
      .expect(200);

    assert.equal(currentSession.body.user.email, EMAIL);
    assert.equal(currentSession.body.user.passwordHash, undefined);

    await login(OLD_PASSWORD).expect(401);
    const newLogin = await login(NEW_PASSWORD).expect(200);
    assert.equal(newLogin.body.user.email, EMAIL);
    assert.equal(newLogin.body.user.passwordHash, undefined);
  });

  it("revokes existing sessions after password reset and invalidates used and pending OTPs", async () => {
    const oldLogin = await login(OLD_PASSWORD).expect(200);
    const oldCookie = cookieFrom(oldLogin);
    const otp = "246810";
    const otpHash = crypto
      .createHash("sha256")
      .update(otp)
      .digest("hex");

    const resetRow = await prisma.passwordResetOtp.create({
      data: {
        userId,
        otpHash,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        attempts: 0,
        verified: false,
        used: false,
      },
      select: { id: true },
    });

    const verified = await request(app)
      .post("/api/auth/verify-reset-otp")
      .send({ email: EMAIL, otp })
      .expect(200);

    assert.equal(verified.body.success, true);

    const invalidPayloads = [
      [{}, "Email, OTP and new password are required."],
      [{ email: EMAIL, otp, newPassword: 12345678 }, "Invalid password reset data."],
      [{ email: EMAIL, otp: 246810, newPassword: NEW_PASSWORD }, "Invalid password reset data."],
      [{ email: EMAIL, otp, newPassword: "short" }, "Password must be at least 8 characters."],
      [{ email: EMAIL, otp, newPassword: "a".repeat(129) }, "Password must contain 128 characters or fewer."],
      [{ email: EMAIL, otp: "000000", newPassword: NEW_PASSWORD }, "Invalid password reset request."],
    ];

    for (const [payload, expectedMessage] of invalidPayloads) {
      const invalid = await request(app)
        .post("/api/auth/reset-password")
        .send(payload)
        .expect(400);

      assert.equal(invalid.body.success, false);
      assert.equal(invalid.body.message, expectedMessage);
    }

    const stillValid = await request(app)
      .get("/api/auth/me")
      .set("Cookie", oldCookie)
      .expect(200);

    assert.equal(stillValid.body.user.email, EMAIL);

    const reset = await request(app)
      .post("/api/auth/reset-password")
      .send({
        email: EMAIL,
        otp,
        newPassword: NEW_PASSWORD,
      })
      .expect(200);

    assert.equal(reset.body.success, true);
    assert.match(reset.body.message, /sessions have been signed out/i);

    const otpAfterReset = await prisma.passwordResetOtp.findUnique({
      where: { id: resetRow.id },
      select: { used: true },
    });

    assert.equal(otpAfterReset.used, true);

    const stale = await request(app)
      .get("/api/auth/me")
      .set("Cookie", oldCookie)
      .expect(401);

    assert.equal(stale.body.success, false);
    assert.match(stale.body.message, /session is no longer valid/i);

    await request(app)
      .post("/api/auth/reset-password")
      .send({
        email: EMAIL,
        otp,
        newPassword: "AnotherPassword!99",
      })
      .expect(400);

    await login(OLD_PASSWORD).expect(401);
    const newLogin = await login(NEW_PASSWORD).expect(200);
    assert.equal(newLogin.body.user.email, EMAIL);
  });
});

describe("self-service account deletion", () => {
  const EMAIL = "phase25-self-delete@fin-e-scale.test";
  const PASSWORD = "Phase25DeletePassword!2345";

  let userId;

  function cookieFrom(response) {
    const setCookie = response.headers["set-cookie"];
    const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;

    assert.ok(first, "expected a Set-Cookie header");
    return first.split(";")[0];
  }

  function cookieHeaderFor(response, name) {
    const setCookie = response.headers["set-cookie"];
    const cookies = Array.isArray(setCookie)
      ? setCookie
      : setCookie
        ? [setCookie]
        : [];

    return cookies.find(
      (cookie) => cookie?.split(";")[0] === `${name}=`
    );
  }

  function login(password = PASSWORD) {
    return request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password });
  }

  beforeEach(async () => {
    await prisma.user.deleteMany({ where: { email: EMAIL } });

    const passwordHash = await bcrypt.hash(PASSWORD, 4);
    const user = await prisma.user.create({
      data: {
        name: "Phase 25 Self Delete User",
        email: EMAIL,
        passwordHash,
        role: "user",
        isVerified: true,
      },
      select: { id: true },
    });

    userId = user.id;

    await prisma.dataset.create({
      data: {
        name: "Phase 25 deletion fixture dataset",
        userId,
      },
    });
    await prisma.customer.create({
      data: {
        externalId: "PHASE25-DEL-001",
        name: "Phase 25 Deletion Customer",
        userId,
      },
    });
    await prisma.notification.create({
      data: {
        userId,
        type: "forecast",
        priority: "low",
        title: "Phase 25 deletion fixture notification",
        message: "Fixture row owned by the self-deleted account.",
      },
    });
    await prisma.userSettings.create({
      data: {
        userId,
      },
    });
    await prisma.passwordResetOtp.create({
      data: {
        userId,
        otpHash: "phase25-pending-otp",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
  });

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { email: EMAIL } });
  });

  it("requires authentication, password re-auth, and email confirmation before cascade deletion", async () => {
    await request(app)
      .delete("/api/auth/account")
      .send({ currentPassword: PASSWORD, confirmEmail: EMAIL })
      .expect(401);

    const loginResponse = await login().expect(200);
    const sessionCookie = cookieFrom(loginResponse);

    const invalidPayloads = [
      [{}, "Current password and confirmation email are required."],
      [{ currentPassword: PASSWORD }, "Current password and confirmation email are required."],
      [{ confirmEmail: EMAIL }, "Current password and confirmation email are required."],
      [
        { currentPassword: 12345, confirmEmail: EMAIL },
        "Invalid account deletion data.",
      ],
      [
        { currentPassword: PASSWORD, confirmEmail: 12345 },
        "Invalid account deletion data.",
      ],
      [
        { currentPassword: "x".repeat(129), confirmEmail: EMAIL },
        "Current password must contain 128 characters or fewer.",
      ],
      [
        { currentPassword: PASSWORD, confirmEmail: "   " },
        "confirmEmail is required and must match your account email.",
      ],
      [
        { currentPassword: PASSWORD, confirmEmail: "x".repeat(255) },
        "confirmEmail is required and must match your account email.",
      ],
      [
        { currentPassword: "WrongPassword!1", confirmEmail: EMAIL },
        "Current password is incorrect.",
      ],
      [
        {
          currentPassword: PASSWORD,
          confirmEmail: "other@fin-e-scale.test",
        },
        "Confirmation email does not match your account email.",
      ],
    ];

    for (const [payload, expectedMessage] of invalidPayloads) {
      const invalid = await request(app)
        .delete("/api/auth/account")
        .set("Cookie", sessionCookie)
        .send(payload)
        .expect(400);

      assert.equal(invalid.body.success, false);
      assert.equal(invalid.body.message, expectedMessage);
    }

    assert.ok(
      await prisma.user.findUnique({ where: { id: userId } }),
      "rejected self-deletions must not remove the account"
    );

    const deleted = await request(app)
      .delete("/api/auth/account")
      .set("Cookie", sessionCookie)
      .send({
        currentPassword: PASSWORD,
        confirmEmail: `  ${EMAIL.toUpperCase()}  `,
      })
      .expect(200);

    assert.equal(deleted.body.success, true);
    assert.equal(deleted.body.authenticated, false);
    assert.equal(deleted.body.message, "Account deleted successfully.");
    assert.equal(deleted.body.data, undefined);
    assert.equal(deleted.body.passwordHash, undefined);

    const clearedAuth = cookieHeaderFor(deleted, "auth_token");
    const clearedTheme = cookieHeaderFor(deleted, "theme_preference");

    assert.ok(clearedAuth, "expected auth cookie to be cleared");
    assert.ok(clearedTheme, "expected theme cookie to be cleared");
    assert.match(clearedAuth, /Expires=Thu, 01 Jan 1970/i);
    assert.match(clearedTheme, /Expires=Thu, 01 Jan 1970/i);

    assert.equal(
      await prisma.user.findUnique({ where: { id: userId } }),
      null
    );
    assert.equal(
      await prisma.dataset.count({ where: { userId } }),
      0
    );
    assert.equal(
      await prisma.customer.count({ where: { userId } }),
      0
    );
    assert.equal(
      await prisma.notification.count({ where: { userId } }),
      0
    );
    assert.equal(
      await prisma.userSettings.count({ where: { userId } }),
      0
    );
    assert.equal(
      await prisma.passwordResetOtp.count({ where: { userId } }),
      0
    );

    await request(app)
      .get("/api/auth/me")
      .set("Cookie", sessionCookie)
      .expect(401);
    await login().expect(401);
  });

  it("refuses self-deletion of the last remaining admin", async () => {
    await seedE2EData(prisma);

    const loginResponse = await request(app)
      .post("/api/auth/login")
      .send({
        email: E2E_ADMIN.email,
        password: E2E_ADMIN.password,
      })
      .expect(200);

    const adminCookie = cookieFrom(loginResponse);

    const blocked = await request(app)
      .delete("/api/auth/account")
      .set("Cookie", adminCookie)
      .send({
        currentPassword: E2E_ADMIN.password,
        confirmEmail: E2E_ADMIN.email,
      })
      .expect(409);

    assert.equal(blocked.body.success, false);
    assert.equal(
      blocked.body.message,
      "At least one admin account is required."
    );
    assert.ok(
      await prisma.user.findUnique({ where: { id: E2E_ADMIN.id } }),
      "the last admin account must remain"
    );

    const stillSignedIn = await request(app)
      .get("/api/auth/me")
      .set("Cookie", adminCookie)
      .expect(200);

    assert.equal(stillSignedIn.body.user.email, E2E_ADMIN.email);
  });
});

describe("self-service account data export", () => {
  const EMAIL = "phase26-export@fin-e-scale.test";
  const OTHER_EMAIL = "phase26-other@fin-e-scale.test";
  const PASSWORD = "Phase26ExportPassword!2345";
  const OTP_HASH = "phase26-secret-reset-otp-hash";
  const OTHER_NOTIFICATION_TITLE = "Phase 26 other user notification";
  const NOTIFICATION_TITLE = "Phase 26 export fixture notification";

  const USER_ID = "phase26-export-user";
  const OTHER_USER_ID = "phase26-other-user";
  const DATASET_ID = "phase26-dataset";
  const OTHER_DATASET_ID = "phase26-other-dataset";
  const CUSTOMER_ID = "phase26-customer";
  const OTHER_CUSTOMER_ID = "phase26-other-customer";
  const PRODUCT_ID = "phase26-product";
  const ORDER_ID = "phase26-order";
  const ORDER_ITEM_ID = "phase26-order-item";
  const SEGMENT_ID = "phase26-segment";
  const CHURN_ID = "phase26-churn";
  const CLV_ID = "phase26-clv";
  const RECOMMENDATION_ID = "phase26-recommendation";
  const BASKET_ID = "phase26-market-basket";
  const RULE_ID = "phase26-market-basket-rule";
  const FORECAST_ID = "phase26-forecast";
  const NOTIFICATION_ID = "phase26-notification";
  const OTHER_NOTIFICATION_ID = "phase26-other-notification";

  let passwordHash;
  let otherPasswordHash;

  function cookieFrom(response) {
    const setCookie = response.headers["set-cookie"];
    const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;

    assert.ok(first, "expected a Set-Cookie header");
    return first.split(";")[0];
  }

  function login(email = EMAIL) {
    return request(app)
      .post("/api/auth/login")
      .send({ email, password: PASSWORD });
  }

  beforeEach(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [EMAIL, OTHER_EMAIL] } },
    });

    passwordHash = await bcrypt.hash(PASSWORD, 4);
    otherPasswordHash = await bcrypt.hash(PASSWORD, 4);

    await prisma.user.create({
      data: {
        id: USER_ID,
        name: "Phase 26 Export User",
        email: EMAIL,
        passwordHash,
        role: "user",
        isVerified: true,
      },
    });

    await prisma.user.create({
      data: {
        id: OTHER_USER_ID,
        name: "Phase 26 Other User",
        email: OTHER_EMAIL,
        passwordHash: otherPasswordHash,
        role: "user",
        isVerified: true,
      },
    });

    await prisma.userSettings.create({
      data: {
        userId: USER_ID,
        forecastAlerts: false,
        riskAlerts: true,
        recommendationAlerts: false,
        emailNotifications: true,
        theme: "light",
        dashboardDensity: "compact",
        defaultForecastHorizon: 60,
        defaultDateRange: "90d",
      },
    });

    await prisma.dataset.create({
      data: {
        id: DATASET_ID,
        name: "Phase 26 Export Dataset",
        originalName: "phase26-export.csv",
        description: "Phase 26 export fixture dataset.",
        fileName: "phase26-export.csv",
        rowCount: 1,
        status: "completed",
        userId: USER_ID,
      },
    });

    await prisma.customer.create({
      data: {
        id: CUSTOMER_ID,
        externalId: "PHASE26-CUST-001",
        name: "Phase 26 Export Customer",
        email: "phase26-customer@fin-e-scale.test",
        phone: "555-2600",
        country: "US",
        city: "Testville",
        age: 34,
        gender: "female",
        totalOrders: 1,
        totalSpent: 100,
        averageOrderValue: 100,
        lastPurchaseAt: new Date("2026-11-20T10:00:00.000Z"),
        userId: USER_ID,
        datasetId: DATASET_ID,
      },
    });

    await prisma.product.create({
      data: {
        id: PRODUCT_ID,
        externalId: "PHASE26-PROD-001",
        name: "Phase 26 Export Product",
        category: "Electronics",
        subCategory: "Audio",
        description: "Phase 26 export fixture product.",
        price: 100,
        cost: 60,
        stock: 5,
        brand: "Phase 26",
        userId: USER_ID,
        datasetId: DATASET_ID,
      },
    });

    await prisma.order.create({
      data: {
        id: ORDER_ID,
        externalId: "PHASE26-ORDER-001",
        orderDate: new Date("2026-11-20T10:00:00.000Z"),
        status: "completed",
        totalAmount: 100,
        discount: 5,
        shippingCost: 2,
        paymentMethod: "card",
        channel: "online",
        userId: USER_ID,
        customerId: CUSTOMER_ID,
        datasetId: DATASET_ID,
        items: {
          create: [
            {
              id: ORDER_ITEM_ID,
              quantity: 1,
              unitPrice: 100,
              discount: 0,
              totalPrice: 100,
              productId: PRODUCT_ID,
            },
          ],
        },
      },
    });

    await prisma.customerSegment.create({
      data: {
        id: SEGMENT_ID,
        segmentName: "Phase 26 Loyal",
        clusterNumber: 1,
        description: "Phase 26 segment description.",
        score: 0.91,
        customerId: CUSTOMER_ID,
        userId: USER_ID,
        datasetId: DATASET_ID,
        createdAt: new Date("2026-12-01T08:00:00.000Z"),
      },
    });

    await prisma.churnPrediction.create({
      data: {
        id: CHURN_ID,
        churnProbability: 0.2,
        riskLevel: "low",
        predictedChurn: false,
        modelVersion: "phase26-churn",
        predictionDate: new Date("2026-12-01T09:00:00.000Z"),
        customerId: CUSTOMER_ID,
        userId: USER_ID,
        datasetId: DATASET_ID,
      },
    });

    await prisma.cLVPrediction.create({
      data: {
        id: CLV_ID,
        predictedValue: 123.45,
        confidenceScore: 0.8,
        modelVersion: "phase26-clv",
        predictionDate: new Date("2026-12-01T09:30:00.000Z"),
        customerId: CUSTOMER_ID,
        userId: USER_ID,
        datasetId: DATASET_ID,
      },
    });

    await prisma.productRecommendation.create({
      data: {
        id: RECOMMENDATION_ID,
        score: 0.75,
        algorithm: "phase26-algorithm",
        reason: "Phase 26 recommendation reason.",
        generatedAt: new Date("2026-12-01T10:00:00.000Z"),
        customerId: CUSTOMER_ID,
        productId: PRODUCT_ID,
        userId: USER_ID,
        datasetId: DATASET_ID,
      },
    });

    await prisma.marketBasketAnalysis.create({
      data: {
        id: BASKET_ID,
        algorithm: "apriori",
        modelVersion: "phase26-basket",
        transactionCount: 1,
        uniqueProductCount: 1,
        frequentItemsetCount: 1,
        associationRuleCount: 1,
        averageConfidence: 0.66,
        maximumLift: 1.8,
        strongestRule: {
          antecedents: [PRODUCT_ID],
          consequents: [PRODUCT_ID],
          support: 0.5,
          confidence: 0.66,
          lift: 1.8,
        },
        frequentItemsets: [
          {
            items: [PRODUCT_ID],
            support: 0.5,
            count: 1,
          },
        ],
        generatedAt: new Date("2026-12-01T10:30:00.000Z"),
        userId: USER_ID,
        datasetId: DATASET_ID,
        rules: {
          create: [
            {
              id: RULE_ID,
              antecedent: [PRODUCT_ID],
              consequent: [PRODUCT_ID],
              support: 0.5,
              confidence: 0.66,
              lift: 1.8,
              userId: USER_ID,
            },
          ],
        },
      },
    });

    await prisma.salesForecast.create({
      data: {
        id: FORECAST_ID,
        forecastDate: new Date("2026-12-20T00:00:00.000Z"),
        predictedRevenue: 1234.56,
        expectedOrders: 10,
        predictedOrders: 10,
        predictedAOV: 123.46,
        lowerBound: 1000,
        upperBound: 1400,
        mae: 18.5,
        rmse: 24.2,
        mape: 8.4,
        wape: 7.9,
        smape: 8.1,
        evaluationDays: 30,
        algorithm: "phase26-forecast",
        modelVersion: "phase26-v1",
        generatedAt: new Date("2026-12-12T06:00:00.000Z"),
        userId: USER_ID,
        datasetId: DATASET_ID,
      },
    });

    await prisma.notification.create({
      data: {
        id: NOTIFICATION_ID,
        type: "forecast",
        priority: "high",
        title: NOTIFICATION_TITLE,
        message: "Fixture notification owned by the exporting account.",
        read: false,
        relatedMetric: "revenue",
        userId: USER_ID,
      },
    });

    await prisma.passwordResetOtp.create({
      data: {
        userId: USER_ID,
        otpHash: OTP_HASH,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    await prisma.dataset.create({
      data: {
        id: OTHER_DATASET_ID,
        name: "Phase 26 Other Dataset",
        userId: OTHER_USER_ID,
      },
    });

    await prisma.customer.create({
      data: {
        id: OTHER_CUSTOMER_ID,
        externalId: "PHASE26-OTHER-CUST-001",
        name: "Phase 26 Other Customer",
        userId: OTHER_USER_ID,
        datasetId: OTHER_DATASET_ID,
      },
    });

    await prisma.notification.create({
      data: {
        id: OTHER_NOTIFICATION_ID,
        type: "risk",
        title: OTHER_NOTIFICATION_TITLE,
        message: "Fixture notification owned by another account.",
        userId: OTHER_USER_ID,
      },
    });
  });

  afterEach(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [EMAIL, OTHER_EMAIL] } },
    });
  });

  it("requires authentication and returns null for an unknown account", async () => {
    const unauthenticated = await request(app)
      .get("/api/auth/account/export")
      .expect(401);

    assert.equal(unauthenticated.body.success, false);
    assert.equal(unauthenticated.body.authenticated, false);
    assert.equal(unauthenticated.body.message, "Authentication required.");

    assert.equal(await buildAccountExport(prisma, "phase26-missing"), null);
    assert.equal(await buildAccountExport(prisma, ""), null);
  });

  it("exports only the signed-in user's data without credentials or other users' records", async () => {
    const loginResponse = await login().expect(200);
    const sessionCookie = cookieFrom(loginResponse);

    const response = await request(app)
      .get("/api/auth/account/export")
      .set("Cookie", sessionCookie)
      .expect(200);

    assert.match(
      response.headers["content-type"],
      /^application\/json;\s*charset=utf-8/i
    );
    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(response.headers["pragma"], "no-cache");
    assert.match(
      response.headers["content-disposition"],
      /^attachment; filename="fin-e-scale-account-export-\d{4}-\d{2}-\d{2}\.json"$/
    );

    const data = response.body;

    assert.equal(data.formatVersion, 1);
    assert.match(data.exportedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.equal(
      response.headers["content-disposition"],
      `attachment; filename="fin-e-scale-account-export-${data.exportedAt.slice(0, 10)}.json"`
    );

    assert.equal(data.account.id, USER_ID);
    assert.equal(data.account.name, "Phase 26 Export User");
    assert.equal(data.account.email, EMAIL);
    assert.equal(data.account.role, "user");
    assert.equal(data.account.isVerified, true);
    assert.equal("passwordHash" in data.account, false);

    assert.equal(data.settings.userId, undefined);
    assert.equal(data.settings.forecastAlerts, false);
    assert.equal(data.settings.riskAlerts, true);
    assert.equal(data.settings.recommendationAlerts, false);
    assert.equal(data.settings.emailNotifications, true);
    assert.equal(data.settings.theme, "light");
    assert.equal(data.settings.dashboardDensity, "compact");
    assert.equal(data.settings.defaultForecastHorizon, 60);
    assert.equal(data.settings.defaultDateRange, "90d");

    assert.equal(data.datasets.length, 1);
    assert.equal(data.datasets[0].id, DATASET_ID);
    assert.equal(data.datasets[0].name, "Phase 26 Export Dataset");
    assert.equal(data.datasets[0].userId, undefined);

    assert.equal(data.customers.length, 1);
    assert.equal(data.customers[0].id, CUSTOMER_ID);
    assert.equal(data.customers[0].externalId, "PHASE26-CUST-001");
    assert.equal(data.customers[0].userId, undefined);

    assert.equal(data.products.length, 1);
    assert.equal(data.products[0].id, PRODUCT_ID);
    assert.equal(data.products[0].name, "Phase 26 Export Product");
    assert.equal(data.products[0].userId, undefined);

    assert.equal(data.orders.length, 1);
    assert.equal(data.orders[0].id, ORDER_ID);
    assert.equal(data.orders[0].totalAmount, 100);
    assert.equal(data.orders[0].userId, undefined);
    assert.equal(data.orders[0].items.length, 1);
    assert.equal(data.orders[0].items[0].id, ORDER_ITEM_ID);
    assert.equal(data.orders[0].items[0].productId, PRODUCT_ID);
    assert.equal(data.orders[0].items[0].quantity, 1);
    assert.equal(data.orders[0].items[0].totalPrice, 100);

    assert.equal(data.analytics.segments.length, 1);
    assert.equal(data.analytics.segments[0].id, SEGMENT_ID);
    assert.equal(data.analytics.segments[0].userId, undefined);
    assert.equal(data.analytics.churnPredictions.length, 1);
    assert.equal(data.analytics.churnPredictions[0].id, CHURN_ID);
    assert.equal(data.analytics.churnPredictions[0].churnProbability, 0.2);
    assert.equal(data.analytics.clvPredictions.length, 1);
    assert.equal(data.analytics.clvPredictions[0].id, CLV_ID);
    assert.equal(data.analytics.clvPredictions[0].predictedValue, 123.45);
    assert.equal(data.analytics.recommendations.length, 1);
    assert.equal(data.analytics.recommendations[0].id, RECOMMENDATION_ID);
    assert.equal(data.analytics.recommendations[0].reason, "Phase 26 recommendation reason.");
    assert.equal(data.analytics.marketBasketAnalyses.length, 1);
    assert.equal(data.analytics.marketBasketAnalyses[0].id, BASKET_ID);
    assert.equal(data.analytics.marketBasketAnalyses[0].userId, undefined);
    assert.equal(data.analytics.marketBasketAnalyses[0].rules.length, 1);
    assert.equal(data.analytics.marketBasketAnalyses[0].rules[0].id, RULE_ID);
    assert.equal(data.analytics.marketBasketAnalyses[0].rules[0].lift, 1.8);
    assert.equal(data.analytics.salesForecasts.length, 1);
    assert.equal(data.analytics.salesForecasts[0].id, FORECAST_ID);
    assert.equal(data.analytics.salesForecasts[0].predictedRevenue, 1234.56);

    assert.equal(data.notifications.length, 1);
    assert.equal(data.notifications[0].id, NOTIFICATION_ID);
    assert.equal(data.notifications[0].title, NOTIFICATION_TITLE);
    assert.equal(data.notifications[0].userId, undefined);

    const serialized = JSON.stringify(data);

    assert.equal(serialized.includes("passwordHash"), false);
    assert.equal(serialized.includes("otpHash"), false);
    assert.equal(serialized.includes("resetOtps"), false);
    assert.equal(serialized.includes("passwordReset"), false);
    assert.equal(serialized.includes(passwordHash), false);
    assert.equal(serialized.includes(otherPasswordHash), false);
    assert.equal(serialized.includes(OTP_HASH), false);
    assert.equal(serialized.includes(OTHER_EMAIL), false);
    assert.equal(serialized.includes(OTHER_USER_ID), false);
    assert.equal(serialized.includes(OTHER_DATASET_ID), false);
    assert.equal(serialized.includes(OTHER_CUSTOMER_ID), false);
    assert.equal(serialized.includes(OTHER_NOTIFICATION_ID), false);
    assert.equal(serialized.includes(OTHER_NOTIFICATION_TITLE), false);
  });

  it("isolates another account and returns empty collections when it has no owned data", async () => {
    const loginResponse = await login(OTHER_EMAIL).expect(200);
    const otherCookie = cookieFrom(loginResponse);

    const response = await request(app)
      .get("/api/auth/account/export")
      .set("Cookie", otherCookie)
      .expect(200);

    const data = response.body;

    assert.equal(data.account.id, OTHER_USER_ID);
    assert.equal(data.account.email, OTHER_EMAIL);
    assert.equal(data.settings, null);
    assert.equal(data.datasets.length, 1);
    assert.equal(data.datasets[0].id, OTHER_DATASET_ID);
    assert.equal(data.customers.length, 1);
    assert.equal(data.customers[0].id, OTHER_CUSTOMER_ID);
    assert.deepEqual(data.products, []);
    assert.deepEqual(data.orders, []);
    assert.deepEqual(data.analytics, {
      segments: [],
      churnPredictions: [],
      clvPredictions: [],
      recommendations: [],
      marketBasketAnalyses: [],
      salesForecasts: [],
    });
    assert.equal(data.notifications.length, 1);
    assert.equal(data.notifications[0].id, OTHER_NOTIFICATION_ID);
    assert.equal(data.notifications[0].title, OTHER_NOTIFICATION_TITLE);

    const serialized = JSON.stringify(data);

    assert.equal(serialized.includes(EMAIL), false);
    assert.equal(serialized.includes(USER_ID), false);
    assert.equal(serialized.includes(DATASET_ID), false);
    assert.equal(serialized.includes(CUSTOMER_ID), false);
    assert.equal(serialized.includes(ORDER_ID), false);
    assert.equal(serialized.includes(NOTIFICATION_TITLE), false);
    assert.equal(serialized.includes(OTP_HASH), false);
  });
});

describe("sales forecast run", () => {
  const MODEL_LOOKBACK_DAYS = 90;
  const DISPLAY_LOOKBACK_DAYS = 365;
  const WITHIN_CAP_ORDER_ID = "e2e-order-phase18-within-cap";
  const BEYOND_CAP_ORDER_ID = "e2e-order-phase18-beyond-cap";

  let sessionCookie;
  let olderWithinCapDate;
  let olderBeyondCapDate;

  function cookieFrom(response) {
    const setCookie = response.headers["set-cookie"];
    const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;

    assert.ok(first, "expected a Set-Cookie header");
    return first.split(";")[0];
  }

  before(async () => {
    await seedE2EData(prisma);

    const referenceDate = new Date();
    referenceDate.setUTCHours(0, 0, 0, 0);

    olderWithinCapDate = new Date(referenceDate);
    olderWithinCapDate.setUTCDate(olderWithinCapDate.getUTCDate() - 250);
    olderWithinCapDate.setUTCHours(12, 0, 0, 0);

    olderBeyondCapDate = new Date(referenceDate);
    olderBeyondCapDate.setUTCDate(olderBeyondCapDate.getUTCDate() - 400);
    olderBeyondCapDate.setUTCHours(12, 0, 0, 0);

    await prisma.order.createMany({
      data: [
        {
          id: WITHIN_CAP_ORDER_ID,
          externalId: "ORD-E2E-PHASE18-WITHIN-CAP",
          orderDate: olderWithinCapDate,
          status: "completed",
          totalAmount: 77.77,
          paymentMethod: "card",
          channel: "online",
          userId: E2E_USER.id,
          customerId: "e2e-customer-alice",
          datasetId: "e2e-dataset",
        },
        {
          id: BEYOND_CAP_ORDER_ID,
          externalId: "ORD-E2E-PHASE18-BEYOND-CAP",
          orderDate: olderBeyondCapDate,
          status: "completed",
          totalAmount: 999.99,
          paymentMethod: "card",
          channel: "online",
          userId: E2E_USER.id,
          customerId: "e2e-customer-alice",
          datasetId: "e2e-dataset",
        },
      ],
    });

    const login = await request(app)
      .post("/api/auth/login")
      .send({
        email: E2E_USER.email,
        password: E2E_USER.password,
      })
      .expect(200);

    sessionCookie = cookieFrom(login);
  });

  after(async () => {
    await prisma.order.deleteMany({
      where: {
        id: {
          in: [WITHIN_CAP_ORDER_ID, BEYOND_CAP_ORDER_ID],
        },
      },
    });
  });

  it("returns the extended display history while keeping the 90-day model input", async () => {
    assert.ok(sessionCookie, "login must run first");

    const horizonDays = 7;
    const forecastStart = new Date();
    forecastStart.setUTCHours(0, 0, 0, 0);

    const mlForecast = Array.from({ length: horizonDays }, (_, index) => {
      const date = new Date(forecastStart);
      date.setUTCDate(date.getUTCDate() + index + 1);

      const predictedRevenue =
        Math.round((214.4 + index * 7.5) * 100) / 100;

      return {
        date: date.toISOString().slice(0, 10),
        predictedRevenue,
        expectedOrders: 1,
        predictedOrders: 1,
        predictedAOV: predictedRevenue,
        lowerBound: Math.round(predictedRevenue * 0.85 * 100) / 100,
        upperBound: Math.round(predictedRevenue * 1.15 * 100) / 100,
      };
    });

    const originalFetch = globalThis.fetch;
    let capturedUrl = "";
    let capturedPayload = null;

    globalThis.fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedPayload = JSON.parse(init.body);

      return new Response(
        JSON.stringify({
          success: true,
          forecast: mlForecast,
          algorithm: "stub-forecast",
          modelVersion: "stub-forecast-v1",
          mae: 18.5,
          rmse: 24.2,
          mape: 8.4,
          wape: 7.9,
          smape: 8.1,
          evaluationDays: 30,
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    };

    try {
      const response = await request(app)
        .post("/api/analytics/forecasting/run")
        .set("Cookie", sessionCookie)
        .send({ horizon: horizonDays })
        .expect(200);

      assert.equal(response.body.success, true);

      const data = response.body.data;
      assert.equal(data.horizon, horizonDays);
      assert.equal(data.historyPoints, DISPLAY_LOOKBACK_DAYS);
      assert.equal(data.modelHistoryPoints, MODEL_LOOKBACK_DAYS);
      assert.equal(data.forecastCount, horizonDays);
      assert.equal(
        data.points.length,
        data.historyPoints + data.forecastCount
      );

      const historicalPoints = data.points.filter(
        (point) => point.historicalRevenue != null
      );
      const forecastPoints = data.points.filter(
        (point) => point.predictedRevenue != null
      );

      assert.equal(historicalPoints.length, DISPLAY_LOOKBACK_DAYS);
      assert.equal(forecastPoints.length, horizonDays);

      const endDate = new Date();
      endDate.setUTCHours(0, 0, 0, 0);

      const displayStartDate = new Date(endDate);
      displayStartDate.setUTCDate(
        displayStartDate.getUTCDate() - (DISPLAY_LOOKBACK_DAYS - 1)
      );

      const modelStartDate = new Date(endDate);
      modelStartDate.setUTCDate(
        modelStartDate.getUTCDate() - (MODEL_LOOKBACK_DAYS - 1)
      );

      const displayStartKey = displayStartDate.toISOString().slice(0, 10);
      const modelStartKey = modelStartDate.toISOString().slice(0, 10);
      const endKey = endDate.toISOString().slice(0, 10);

      assert.equal(
        historicalPoints[0].period,
        `${displayStartKey}T00:00:00.000Z`
      );
      assert.equal(
        historicalPoints[historicalPoints.length - 1].period,
        `${endKey}T00:00:00.000Z`
      );

      for (let index = 1; index < historicalPoints.length; index += 1) {
        const previous = new Date(historicalPoints[index - 1].period);
        const current = new Date(historicalPoints[index].period);

        assert.equal(
          current.getTime() - previous.getTime(),
          24 * 60 * 60 * 1000
        );
      }

      const expectedOrders = await prisma.order.findMany({
        where: {
          userId: E2E_USER.id,
          status: "completed",
          orderDate: { gte: displayStartDate },
        },
        select: {
          orderDate: true,
          totalAmount: true,
        },
      });

      assert.ok(
        expectedOrders.length > 0,
        "expected seeded completed orders inside the display lookback"
      );

      const expectedRevenueByDate = new Map();

      for (const order of expectedOrders) {
        const key = order.orderDate.toISOString().slice(0, 10);
        const existing = expectedRevenueByDate.get(key) || 0;
        expectedRevenueByDate.set(key, existing + Number(order.totalAmount));
      }

      const withinCapKey = olderWithinCapDate.toISOString().slice(0, 10);
      const beyondCapKey = olderBeyondCapDate.toISOString().slice(0, 10);

      const withinCapPoint = historicalPoints.find(
        (point) => point.period.slice(0, 10) === withinCapKey
      );

      assert.equal(withinCapPoint?.historicalRevenue, 77.77);
      assert.equal(withinCapPoint?.observed, true);
      assert.equal(
        historicalPoints.some(
          (point) => point.period.slice(0, 10) === beyondCapKey
        ),
        false,
        "orders older than the display cap must not appear in the response"
      );
      assert.ok(
        withinCapKey < modelStartKey,
        "test order should sit between the model and display windows"
      );
      assert.ok(
        historicalPoints.some(
          (point) =>
            point.observed === true &&
            point.period.slice(0, 10) < modelStartKey
        ),
        "expected observed historical revenue older than the 90-day model window"
      );

      for (const point of historicalPoints) {
        const key = point.period.slice(0, 10);
        const expected = expectedRevenueByDate.get(key);

        assert.equal(
          point.historicalRevenue,
          Math.round(((expected || 0) + Number.EPSILON) * 100) / 100
        );
        assert.equal(point.observed, expected !== undefined);
        assert.equal(point.predictedRevenue, null);
      }

      for (const [index, point] of forecastPoints.entries()) {
        assert.equal(
          point.period,
          `${mlForecast[index].date}T00:00:00.000Z`
        );
        assert.equal(point.predictedRevenue, mlForecast[index].predictedRevenue);
        assert.equal(point.expectedOrders, 1);
        assert.equal(point.predictedOrders, 1);
        assert.equal(point.historicalRevenue, null);
      }

      assert.match(capturedUrl, /\/api\/ml\/forecast\/predict$/);
      assert.equal(capturedPayload.horizonDays, horizonDays);
      assert.equal(capturedPayload.history.length, MODEL_LOOKBACK_DAYS);
      assert.equal(capturedPayload.history[0].date, modelStartKey);
      assert.equal(
        capturedPayload.history[MODEL_LOOKBACK_DAYS - 1].date,
        endKey
      );
      assert.ok(
        capturedPayload.history.some((point) => point.observed === true)
      );
      assert.equal(
        capturedPayload.history.some(
          (point) => point.date === withinCapKey
        ),
        false,
        "display-only history must not be sent to the ML model"
      );

      const persisted = await prisma.salesForecast.findMany({
        where: { userId: E2E_USER.id },
        orderBy: { forecastDate: "asc" },
      });

      assert.equal(persisted.length, horizonDays);
      assert.equal(persisted[0].modelVersion, "stub-forecast-v1");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("RBAC and admin controls", () => {
  let adminCookie;
  let userCookie;

  function cookieFrom(response) {
    const setCookie = response.headers["set-cookie"];
    const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;

    assert.ok(first, "expected a Set-Cookie header");
    return first.split(";")[0];
  }

  async function loginAs(email, password) {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email, password })
      .expect(200);

    return cookieFrom(response);
  }

  before(async () => {
    await seedE2EData(prisma);
    adminCookie = await loginAs(E2E_ADMIN.email, E2E_ADMIN.password);
    userCookie = await loginAs(E2E_USER.email, E2E_USER.password);
  });

  it("rejects admin routes without a session", async () => {
    const list = await request(app).get("/api/admin/users").expect(401);
    assert.equal(list.body.success, false);
    assert.equal(list.body.authenticated, false);

    await request(app).get("/api/admin/summary").expect(401);

    const monitoring = await request(app)
      .get("/api/admin/monitoring/overview")
      .expect(401);

    assert.equal(monitoring.body.success, false);
    assert.equal(monitoring.body.authenticated, false);

    const update = await request(app)
      .patch(`/api/admin/users/${E2E_USER.id}/role`)
      .send({ role: "admin" })
      .expect(401);

    assert.equal(update.body.success, false);

    const remove = await request(app)
      .delete(`/api/admin/users/${E2E_USER.id}`)
      .send({ confirmEmail: E2E_USER.email })
      .expect(401);

    assert.equal(remove.body.success, false);
    assert.equal(remove.body.authenticated, false);
  });

  it("never lets registration assign an elevated role", async () => {
    const email = "rbac-register@fin-e-scale.test";

    await prisma.user.deleteMany({ where: { email } });

    try {
      const response = await request(app)
        .post("/api/auth/register")
        .send({
          name: "RBAC Register",
          email,
          password: "Password123!",
          role: "admin",
        })
        .expect(201);

      assert.equal(response.body.success, true);
      assert.equal(response.body.user.role, "user");
      assert.equal(response.body.user.passwordHash, undefined);

      const setCookie = response.headers["set-cookie"];
      const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
      const themeCookie = cookies.find((cookie) =>
        cookie?.startsWith("theme_preference=")
      );

      assert.ok(themeCookie, "expected default theme cookie on registration");
      assert.match(themeCookie, /^theme_preference=dark;/);
      assert.doesNotMatch(themeCookie, /HttpOnly/i);

      const stored = await prisma.user.findUnique({
        where: { email },
        select: { role: true },
      });

      assert.equal(stored.role, "user");
    } finally {
      await prisma.user.deleteMany({ where: { email } });
    }
  });

  it("denies admin routes and privilege escalation to standard users", async () => {
    const list = await request(app)
      .get("/api/admin/users")
      .set("Cookie", userCookie)
      .expect(403);

    assert.equal(list.body.success, false);
    assert.equal(list.body.message, "Admin access required.");

    await request(app)
      .get("/api/admin/summary")
      .set("Cookie", userCookie)
      .expect(403);

    const monitoring = await request(app)
      .get("/api/admin/monitoring/overview")
      .set("Cookie", userCookie)
      .expect(403);

    assert.equal(monitoring.body.success, false);
    assert.equal(monitoring.body.message, "Admin access required.");

    const escalation = await request(app)
      .patch(`/api/admin/users/${E2E_USER.id}/role`)
      .set("Cookie", userCookie)
      .send({ role: "admin" })
      .expect(403);

    assert.equal(escalation.body.success, false);

    const deletion = await request(app)
      .delete(`/api/admin/users/${E2E_ADMIN.id}`)
      .set("Cookie", userCookie)
      .send({ confirmEmail: E2E_ADMIN.email })
      .expect(403);

    assert.equal(deletion.body.success, false);
    assert.equal(deletion.body.message, "Admin access required.");

    const stored = await prisma.user.findUnique({
      where: { id: E2E_USER.id },
      select: { role: true },
    });

    assert.equal(stored.role, "user");
  });

  it("authorizes from the database role, not the JWT role claim", async () => {
    const storedUser = await prisma.user.findUnique({
      where: { id: E2E_USER.id },
      select: { passwordHash: true },
    });

    const token = jwt.sign(
      {
        userId: E2E_USER.id,
        email: E2E_USER.email,
        role: "admin",
        credentialVersion: createCredentialVersion(storedUser.passwordHash),
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    const forged = await request(app)
      .get("/api/admin/users")
      .set("Cookie", `auth_token=${token}`)
      .expect(403);

    assert.equal(forged.body.success, false);

    const me = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `auth_token=${token}`)
      .expect(200);

    assert.equal(me.body.user.role, "user");
  });

  it("lets admins list, search, filter, paginate, and inspect users safely", async () => {
    const list = await request(app)
      .get("/api/admin/users")
      .set("Cookie", adminCookie)
      .expect(200);

    assert.equal(list.body.success, true);
    assert.ok(Array.isArray(list.body.data.users));
    assert.ok(list.body.data.users.length >= 2);
    assert.equal(list.body.data.pagination.limit, 50);
    assert.equal(list.body.data.pagination.offset, 0);
    assert.ok(list.body.data.pagination.total >= 2);

    const emails = list.body.data.users.map((user) => user.email);
    assert.ok(emails.includes(E2E_USER.email));
    assert.ok(emails.includes(E2E_ADMIN.email));

    for (const managedUser of list.body.data.users) {
      assert.equal(managedUser.passwordHash, undefined);
      assert.deepEqual(
        Object.keys(managedUser).sort(),
        [
          "createdAt",
          "email",
          "id",
          "isVerified",
          "name",
          "role",
          "updatedAt",
        ]
      );
    }

    const search = await request(app)
      .get("/api/admin/users")
      .query({ search: E2E_USER.email })
      .set("Cookie", adminCookie)
      .expect(200);

    assert.equal(search.body.data.users.length, 1);
    assert.equal(search.body.data.users[0].email, E2E_USER.email);

    const admins = await request(app)
      .get("/api/admin/users")
      .query({ role: "admin" })
      .set("Cookie", adminCookie)
      .expect(200);

    assert.ok(admins.body.data.users.length >= 1);
    assert.ok(
      admins.body.data.users.every((managedUser) => managedUser.role === "admin")
    );

    const page = await request(app)
      .get("/api/admin/users")
      .query({ limit: 1, offset: 0 })
      .set("Cookie", adminCookie)
      .expect(200);

    assert.equal(page.body.data.users.length, 1);
    assert.equal(page.body.data.pagination.hasMore, true);

    for (const query of [
      { limit: "0" },
      { limit: "101" },
      { limit: "abc" },
      { offset: "-1" },
      { role: "superadmin" },
      { search: "x".repeat(101) },
    ]) {
      await request(app)
        .get("/api/admin/users")
        .query(query)
        .set("Cookie", adminCookie)
        .expect(400);
    }

    const single = await request(app)
      .get(`/api/admin/users/${E2E_USER.id}`)
      .set("Cookie", adminCookie)
      .expect(200);

    assert.equal(single.body.success, true);
    assert.equal(single.body.data.user.email, E2E_USER.email);
    assert.equal(single.body.data.user.passwordHash, undefined);

    await request(app)
      .get("/api/admin/users/does-not-exist")
      .set("Cookie", adminCookie)
      .expect(404);
  });

  it("returns admin summary counts", async () => {
    const response = await request(app)
      .get("/api/admin/summary")
      .set("Cookie", adminCookie)
      .expect(200);

    assert.equal(response.body.success, true);
    assert.ok(response.body.data.users.total >= 2);
    assert.ok(response.body.data.users.admins >= 1);
    assert.ok(response.body.data.users.standardUsers >= 1);
    assert.equal(
      response.body.data.users.verified +
        response.body.data.users.unverified,
      response.body.data.users.total
    );
    assert.ok(response.body.data.records.datasets >= 1);
    assert.ok(response.body.data.records.customers >= 4);
    assert.ok(response.body.data.records.orders >= 6);
  });

  it("returns aggregate platform monitoring without exposing account records", async () => {
    const notificationsBefore = await prisma.notification.count({
      where: { type: "monitoring" },
    });

    const response = await request(app)
      .get("/api/admin/monitoring/overview")
      .set("Cookie", adminCookie)
      .expect(200);

    assert.equal(response.body.success, true);

    const data = response.body.data;

    assert.deepEqual(Object.keys(data).sort(), [
      "accounts",
      "generatedAt",
      "models",
      "notifications",
      "revenueDrift",
      "signals",
    ]);
    assert.match(data.generatedAt, /^\d{4}-\d{2}-\d{2}T/);

    assert.ok(data.accounts.total >= 2);
    assert.equal(
      data.accounts.healthy +
        data.accounts.warning +
        data.accounts.critical +
        data.accounts.noData,
      data.accounts.total
    );
    assert.ok(data.accounts.noData >= 1);
    assert.ok(
      data.accounts.healthy +
        data.accounts.warning +
        data.accounts.critical >=
        1
    );

    assert.equal(data.models.total, data.accounts.total * 6);
    assert.equal(
      data.models.healthy +
        data.models.warning +
        data.models.critical +
        data.models.missing,
      data.models.total
    );
    assert.ok(
      data.models.healthy +
        data.models.warning +
        data.models.critical >=
        1
    );
    assert.ok(data.models.missing >= 6);

    assert.equal(
      data.signals.warning + data.signals.critical,
      data.signals.active
    );
    assert.ok(data.signals.active >= 2);

    assert.equal(
      data.revenueDrift.healthy +
        data.revenueDrift.warning +
        data.revenueDrift.critical +
        data.revenueDrift.insufficientData,
      data.accounts.total
    );
    assert.ok(data.revenueDrift.critical >= 1);
    assert.ok(data.revenueDrift.insufficientData >= 1);

    assert.equal(Number.isInteger(data.notifications.total), true);
    assert.equal(Number.isInteger(data.notifications.unread), true);
    assert.ok(data.notifications.total >= 0);
    assert.ok(data.notifications.unread <= data.notifications.total);

    const serialized = JSON.stringify(response.body);

    for (const sensitiveValue of [
      E2E_USER.id,
      E2E_USER.name,
      E2E_USER.email,
      E2E_USER.password,
      E2E_ADMIN.id,
      E2E_ADMIN.name,
      E2E_ADMIN.email,
      "e2e-dataset",
      "E2E Commerce Dataset",
      "Alice Johnson",
    ]) {
      assert.equal(
        serialized.includes(sensitiveValue),
        false,
        `response must not expose ${sensitiveValue}`
      );
    }

    assert.equal(
      await prisma.notification.count({
        where: { type: "monitoring" },
      }),
      notificationsBefore
    );
  });

  it("validates role updates and blocks self changes", async () => {
    for (const body of [{}, { role: "superadmin" }, { role: 123 }]) {
      const response = await request(app)
        .patch(`/api/admin/users/${E2E_USER.id}/role`)
        .set("Cookie", adminCookie)
        .send(body)
        .expect(400);

      assert.equal(response.body.success, false);
      assert.match(response.body.message, /Role must be one of/);
    }

    const selfChange = await request(app)
      .patch(`/api/admin/users/${E2E_ADMIN.id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "user" })
      .expect(400);

    assert.equal(selfChange.body.message, "You cannot change your own role.");

    const stillAdmin = await prisma.user.findUnique({
      where: { id: E2E_ADMIN.id },
      select: { role: true },
    });

    assert.equal(stillAdmin.role, "admin");

    await request(app)
      .patch("/api/admin/users/missing-user/role")
      .set("Cookie", adminCookie)
      .send({ role: "admin" })
      .expect(404);

    const serviceSelf = await updateUserRole(prisma, {
      targetUserId: E2E_ADMIN.id,
      newRole: "user",
      actorId: E2E_ADMIN.id,
      preventSelfChange: true,
    });

    assert.equal(serviceSelf.outcome, "self_change");

    const lastAdmin = await updateUserRole(prisma, {
      targetUserId: E2E_ADMIN.id,
      newRole: "user",
    });

    assert.equal(lastAdmin.outcome, "last_admin");

    const unchanged = await request(app)
      .patch(`/api/admin/users/${E2E_USER.id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "user" })
      .expect(200);

    assert.equal(unchanged.body.success, true);
    assert.equal(unchanged.body.message, "User already has this role.");
  });

  it("deletes a user account with confirmation, safeguards, and cascade cleanup", async () => {
    const email = `admin-delete-${Date.now()}@fin-e-scale.test`;

    const tempUser = await prisma.user.create({
      data: {
        name: "Deletion Fixture",
        email,
        passwordHash: "test-only-password-hash",
        role: "user",
        isVerified: true,
      },
    });

    await prisma.dataset.create({
      data: {
        name: "Deletion fixture dataset",
        userId: tempUser.id,
      },
    });
    await prisma.customer.create({
      data: {
        externalId: "DEL-001",
        name: "Deletion Fixture Customer",
        userId: tempUser.id,
      },
    });
    await prisma.notification.create({
      data: {
        userId: tempUser.id,
        type: "forecast",
        priority: "low",
        title: "Deletion fixture notification",
        message: "Fixture row owned by the account being deleted.",
      },
    });
    await prisma.userSettings.create({
      data: {
        userId: tempUser.id,
      },
    });

    try {
      for (const body of [
        {},
        { confirmEmail: "" },
        { confirmEmail: "   " },
        { confirmEmail: 123 },
        { confirmEmail: "x".repeat(255) },
      ]) {
        const invalid = await request(app)
          .delete(`/api/admin/users/${tempUser.id}`)
          .set("Cookie", adminCookie)
          .send(body)
          .expect(400);

        assert.equal(invalid.body.success, false);
        assert.match(invalid.body.message, /confirmEmail is required/i);
      }

      const mismatch = await request(app)
        .delete(`/api/admin/users/${tempUser.id}`)
        .set("Cookie", adminCookie)
        .send({ confirmEmail: "wrong@fin-e-scale.test" })
        .expect(400);

      assert.equal(mismatch.body.success, false);
      assert.equal(
        mismatch.body.message,
        "Confirmation email does not match the target account email."
      );

      const selfDelete = await request(app)
        .delete(`/api/admin/users/${E2E_ADMIN.id}`)
        .set("Cookie", adminCookie)
        .send({ confirmEmail: E2E_ADMIN.email })
        .expect(400);

      assert.equal(selfDelete.body.success, false);
      assert.equal(
        selfDelete.body.message,
        "You cannot delete your own account."
      );

      await request(app)
        .delete("/api/admin/users/missing-delete-user")
        .set("Cookie", adminCookie)
        .send({ confirmEmail: "missing@fin-e-scale.test" })
        .expect(404);

      const serviceSelf = await deleteUserAccount(prisma, {
        targetUserId: E2E_ADMIN.id,
        actorId: E2E_ADMIN.id,
        confirmEmail: E2E_ADMIN.email,
        preventSelfDelete: true,
      });

      assert.equal(serviceSelf.outcome, "self_delete");

      const serviceLastAdmin = await deleteUserAccount(prisma, {
        targetUserId: E2E_ADMIN.id,
        confirmEmail: E2E_ADMIN.email,
      });

      assert.equal(serviceLastAdmin.outcome, "last_admin");

      const serviceMismatch = await deleteUserAccount(prisma, {
        targetUserId: tempUser.id,
        confirmEmail: "other@fin-e-scale.test",
      });

      assert.equal(serviceMismatch.outcome, "confirmation_mismatch");

      assert.ok(
        await prisma.user.findUnique({ where: { id: tempUser.id } }),
        "rejected deletions must not remove the target account"
      );

      const deleted = await request(app)
        .delete(`/api/admin/users/${tempUser.id}`)
        .set("Cookie", adminCookie)
        .send({ confirmEmail: `  ${email.toUpperCase()}  ` })
        .expect(200);

      assert.equal(deleted.body.success, true);
      assert.equal(deleted.body.message, "User account deleted successfully.");
      assert.equal(deleted.body.data.user.id, tempUser.id);
      assert.equal(deleted.body.data.user.email, email);
      assert.equal(deleted.body.data.user.passwordHash, undefined);

      assert.equal(
        await prisma.user.findUnique({ where: { id: tempUser.id } }),
        null
      );
      assert.equal(
        await prisma.dataset.count({ where: { userId: tempUser.id } }),
        0
      );
      assert.equal(
        await prisma.customer.count({ where: { userId: tempUser.id } }),
        0
      );
      assert.equal(
        await prisma.notification.count({ where: { userId: tempUser.id } }),
        0
      );
      assert.equal(
        await prisma.userSettings.count({ where: { userId: tempUser.id } }),
        0
      );

      const survivingUser = await prisma.user.findUnique({
        where: { id: E2E_USER.id },
        include: {
          _count: {
            select: {
              datasets: true,
              customers: true,
              notifications: true,
            },
          },
        },
      });

      assert.ok(survivingUser, "unrelated accounts must remain");
      assert.ok(survivingUser._count.datasets >= 1);
      assert.ok(survivingUser._count.customers >= 4);
      assert.ok(survivingUser._count.notifications >= 1);
    } finally {
      await prisma.user.deleteMany({ where: { email } });
    }
  });

  it("applies promotions and demotions immediately using database state", async () => {
    const session = await loginAs(E2E_USER.email, E2E_USER.password);

    const promoted = await request(app)
      .patch(`/api/admin/users/${E2E_USER.id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "ADMIN" })
      .expect(200);

    assert.equal(promoted.body.success, true);
    assert.equal(promoted.body.data.user.role, "admin");
    assert.equal(promoted.body.data.user.passwordHash, undefined);

    const summary = await request(app)
      .get("/api/admin/summary")
      .set("Cookie", session)
      .expect(200);

    assert.equal(summary.body.success, true);

    const demoted = await request(app)
      .patch(`/api/admin/users/${E2E_USER.id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "user" })
      .expect(200);

    assert.equal(demoted.body.success, true);
    assert.equal(demoted.body.data.user.role, "user");

    await request(app)
      .get("/api/admin/users")
      .set("Cookie", session)
      .expect(403);

    const stored = await prisma.user.findUnique({
      where: { id: E2E_USER.id },
      select: { role: true },
    });

    assert.equal(stored.role, "user");
  });

  it("supports the audited bootstrap CLI and last-admin guard", () => {
    const backendDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      ".."
    );
    const scriptPath = path.join(backendDirectory, "scripts", "set-role.js");

    function runSetRole(args) {
      return spawnSync(process.execPath, [scriptPath, ...args], {
        cwd: backendDirectory,
        env: process.env,
        encoding: "utf8",
        timeout: 30_000,
      });
    }

    const promote = runSetRole([
      "--email",
      E2E_USER.email,
      "--role",
      "admin",
    ]);

    assert.equal(promote.status, 0, promote.stderr);
    assert.match(promote.stdout, /role user -> admin/);
    assert.doesNotMatch(promote.stdout, /passwordHash/i);

    const demote = runSetRole([
      `--email=${E2E_USER.email}`,
      "--role=user",
    ]);

    assert.equal(demote.status, 0, demote.stderr);
    assert.match(demote.stdout, /role admin -> user/);

    const lastAdmin = runSetRole([
      "--email",
      E2E_ADMIN.email,
      "--role",
      "user",
    ]);

    assert.equal(lastAdmin.status, 1);
    assert.match(lastAdmin.stderr, /last admin/i);
  });
});

describe("model monitoring and drift signals", () => {
  let userCookie;
  let adminCookie;

  function cookieFrom(response) {
    const setCookie = response.headers["set-cookie"];
    const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;

    assert.ok(first, "expected a Set-Cookie header");
    return first.split(";")[0];
  }

  async function loginAs(email, password) {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email, password })
      .expect(200);

    return cookieFrom(response);
  }

  before(async () => {
    await seedE2EData(prisma);
    userCookie = await loginAs(E2E_USER.email, E2E_USER.password);
    adminCookie = await loginAs(E2E_ADMIN.email, E2E_ADMIN.password);
  });

  it("rejects unauthenticated monitoring requests", async () => {
    const overviewResponse = await request(app)
      .get("/api/monitoring/overview")
      .expect(401);

    assert.equal(overviewResponse.body.success, false);
    assert.equal(overviewResponse.body.authenticated, false);

    const alertsResponse = await request(app)
      .post("/api/monitoring/alerts")
      .expect(401);

    assert.equal(alertsResponse.body.success, false);
    assert.equal(alertsResponse.body.authenticated, false);
  });

  it("returns seeded model health, coverage, and revenue drift for the authenticated user", async () => {
    const response = await request(app)
      .get("/api/monitoring/overview")
      .set("Cookie", userCookie)
      .expect(200);

    assert.equal(response.body.success, true);

    const overview = response.body.data;

    assert.match(overview.generatedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.ok(["healthy", "warning", "critical"].includes(overview.status));

    assert.equal(overview.summary.totalModels, 6);
    assert.equal(overview.summary.missingModels, 0);
    assert.equal(
      overview.summary.healthyModels +
        overview.summary.warningModels +
        overview.summary.criticalModels,
      6
    );
    assert.equal(overview.summary.averageCoveragePercent, 87.5);
    assert.ok(overview.summary.activeSignals >= 2);

    assert.equal(overview.dataset.active.id, "e2e-dataset");
    assert.equal(overview.dataset.active.name, "E2E Commerce Dataset");
    assert.equal(overview.dataset.customers, 4);
    assert.equal(overview.dataset.products, 4);
    assert.equal(overview.dataset.orders, 6);
    assert.equal(overview.dataset.completedOrders, 6);
    assert.equal(
      overview.dataset.latestOrderAt,
      "2026-12-03T09:30:00.000Z"
    );

    assert.deepEqual(
      overview.models.map((model) => model.key),
      [
        "segmentation",
        "churn",
        "clv",
        "recommendations",
        "marketBasket",
        "forecasting",
      ]
    );

    const models = Object.fromEntries(
      overview.models.map((model) => [model.key, model])
    );

    assert.equal(models.segmentation.sampleSize, 4);
    assert.equal(models.segmentation.coveragePercent, 100);
    assert.equal(models.segmentation.metrics.clusterCount, 4);
    assert.equal(models.segmentation.metrics.coveredCustomers, 4);
    assert.equal(models.segmentation.metrics.averageScore, 0.63);

    assert.equal(models.churn.sampleSize, 4);
    assert.equal(models.churn.coveragePercent, 100);
    assert.equal(models.churn.modelVersion, "churn-v1");
    assert.equal(models.churn.metrics.averageChurnProbability, 0.525);
    assert.equal(models.churn.metrics.predictedChurnRate, 50);
    assert.equal(models.churn.metrics.highRiskShare, 50);
    assert.equal(models.churn.metrics.highRiskCount, 2);
    assert.equal(models.churn.metrics.mediumRiskCount, 1);
    assert.equal(models.churn.metrics.lowRiskCount, 1);
    assert.ok(
      models.churn.signals.some(
        (signal) => signal.code === "high_churn_risk_concentration"
      )
    );

    assert.equal(models.clv.sampleSize, 4);
    assert.equal(models.clv.coveragePercent, 100);
    assert.equal(models.clv.metrics.totalPredictedValue, 4710);
    assert.equal(models.clv.metrics.averagePredictedValue, 1177.5);
    assert.equal(models.clv.metrics.averageConfidenceScore, 0.6675);

    assert.equal(models.recommendations.sampleSize, 4);
    assert.equal(models.recommendations.coveragePercent, 50);
    assert.equal(models.recommendations.metrics.coveredCustomers, 2);
    assert.equal(models.recommendations.metrics.averageScore, 0.848);
    assert.equal(
      models.recommendations.metrics.primaryAlgorithm,
      "collaborative_filtering"
    );
    assert.ok(
      models.recommendations.signals.some(
        (signal) => signal.code === "partial_customer_coverage"
      )
    );

    assert.equal(models.marketBasket.sampleSize, 6);
    assert.equal(models.marketBasket.coveragePercent, null);
    assert.equal(models.marketBasket.metrics.associationRuleCount, 1);
    assert.equal(models.marketBasket.metrics.uniqueProductCount, 4);
    assert.equal(models.marketBasket.metrics.averageConfidence, 0.66);
    assert.equal(models.marketBasket.metrics.maximumLift, 1.8);

    assert.equal(models.forecasting.sampleSize, 7);
    assert.equal(models.forecasting.modelVersion, "v4.1");
    assert.equal(models.forecasting.metrics.horizonDays, 7);
    assert.equal(models.forecasting.metrics.predictedRevenueTotal, 1661.2);
    assert.equal(models.forecasting.metrics.evaluationDays, 30);
    assert.equal(models.forecasting.metrics.wape, 7.9);
    assert.equal(models.forecasting.metrics.mape, 8.4);
    assert.equal(models.forecasting.metrics.mae, 18.5);
    assert.equal(models.forecasting.metrics.rmse, 24.2);
    assert.equal(
      models.forecasting.metrics.forecastStartDate,
      "2027-01-01"
    );
    assert.equal(models.forecasting.metrics.forecastEndDate, "2027-01-07");
    assert.equal(
      models.forecasting.metrics.algorithm,
      "sales-forecast-v4.1"
    );
    assert.equal(
      models.forecasting.signals.some((signal) =>
        ["forecast_accuracy_degraded", "limited_forecast_evaluation"].includes(
          signal.code
        )
      ),
      false
    );

    assert.equal(overview.drift.windowDays, 28);
    assert.equal(overview.drift.status, "critical");
    assert.equal(overview.drift.direction, "increasing");
    assert.equal(overview.drift.baseline.startDate, "2026-10-09");
    assert.equal(overview.drift.baseline.endDate, "2026-11-05");
    assert.equal(overview.drift.baseline.revenue, 129.49);
    assert.equal(overview.drift.baseline.orders, 1);
    assert.equal(overview.drift.recent.startDate, "2026-11-06");
    assert.equal(overview.drift.recent.endDate, "2026-12-03");
    assert.equal(overview.drift.recent.revenue, 748.96);
    assert.equal(overview.drift.recent.orders, 3);
    assert.equal(overview.drift.revenueChangePercent, 478.4);
    assert.equal(overview.drift.orderChangePercent, 200);

    assert.equal(
      JSON.stringify(overview).includes(E2E_USER.email),
      false
    );
  });

  it("detects churn distribution drift against a previous prediction run", async () => {
    const customers = await prisma.customer.findMany({
      where: { userId: E2E_USER.id },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    const historicalIds = customers.map(
      (_customer, index) => `e2e-churn-history-${index + 1}`
    );

    await prisma.churnPrediction.createMany({
      data: customers.map((customer, index) => ({
        id: historicalIds[index],
        customerId: customer.id,
        userId: E2E_USER.id,
        datasetId: "e2e-dataset",
        churnProbability: 0.1,
        riskLevel: "low",
        predictedChurn: false,
        modelVersion: "churn-v0",
        predictionDate: new Date("2026-11-01T09:00:00.000Z"),
      })),
    });

    try {
      const response = await request(app)
        .get("/api/monitoring/overview")
        .set("Cookie", userCookie)
        .expect(200);

      const churn = response.body.data.models.find(
        (model) => model.key === "churn"
      );

      assert.equal(
        churn.metrics.previousRunAt,
        "2026-11-01T09:00:00.000Z"
      );
      assert.equal(churn.metrics.previousAverageChurnProbability, 0.1);
      assert.equal(churn.metrics.previousHighRiskShare, 0);
      assert.equal(churn.metrics.averageProbabilityChangePoints, 42.5);
      assert.equal(churn.metrics.highRiskShareChangePoints, 50);
      assert.ok(
        churn.signals.some(
          (signal) =>
            signal.code === "churn_distribution_drift" &&
            signal.severity === "critical"
        )
      );
      assert.equal(churn.status, "critical");
    } finally {
      await prisma.churnPrediction.deleteMany({
        where: { id: { in: historicalIds } },
      });
    }
  });

  it("creates deduplicated in-app notifications for active monitoring signals", async () => {
    await prisma.notification.deleteMany({
      where: { userId: E2E_USER.id, type: "monitoring" },
    });

    const first = await request(app)
      .post("/api/monitoring/alerts")
      .set("Cookie", userCookie)
      .expect(200);

    assert.equal(first.body.success, true);

    const result = first.body.data;

    assert.match(result.generatedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.ok(result.evaluatedSignals >= 4);
    assert.ok(result.createdCount >= 2);
    assert.equal(result.createdCount, result.created.length);
    assert.equal(result.skippedCount, 0);
    assert.equal(result.suppressedCount, 0);
    assert.ok(
      result.created.every(
        (notification) =>
          notification.type === "monitoring" &&
          typeof notification.relatedMetric === "string" &&
          notification.relatedMetric.startsWith("monitoring:") &&
          ["medium", "high"].includes(notification.priority) &&
          /^(Warning|Critical): /.test(notification.title)
      )
    );
    assert.ok(
      result.created.some(
        (notification) =>
          notification.relatedMetric.includes("revenue_drift") &&
          notification.priority === "high"
      )
    );
    assert.ok(
      result.created.some((notification) =>
        notification.relatedMetric.includes(":churn:")
      )
    );

    const listed = await request(app)
      .get("/api/notifications?limit=100")
      .set("Cookie", userCookie)
      .expect(200);

    const listedIds = new Set(
      listed.body.data.notifications.map((notification) => notification.id)
    );

    assert.ok(
      result.created.every((notification) => listedIds.has(notification.id))
    );
    assert.equal(
      listed.body.data.notifications.filter(
        (notification) => notification.type === "monitoring"
      ).length,
      result.createdCount
    );

    const second = await request(app)
      .post("/api/monitoring/alerts")
      .set("Cookie", userCookie)
      .expect(200);

    assert.equal(second.body.data.evaluatedSignals, result.evaluatedSignals);
    assert.equal(second.body.data.createdCount, 0);
    assert.equal(second.body.data.created.length, 0);
    assert.equal(
      second.body.data.skippedCount,
      second.body.data.evaluatedSignals
    );

    const storedCount = await prisma.notification.count({
      where: { userId: E2E_USER.id, type: "monitoring" },
    });

    assert.equal(storedCount, result.createdCount);
  });

  it("respects alert preferences and isolates monitoring alerts per user", async () => {
    await prisma.notification.deleteMany({
      where: { userId: E2E_USER.id, type: "monitoring" },
    });

    await prisma.userSettings.update({
      where: { userId: E2E_USER.id },
      data: {
        forecastAlerts: false,
        riskAlerts: false,
        recommendationAlerts: false,
      },
    });

    try {
      const suppressed = await request(app)
        .post("/api/monitoring/alerts")
        .set("Cookie", userCookie)
        .expect(200);

      assert.ok(suppressed.body.data.evaluatedSignals >= 4);
      assert.equal(suppressed.body.data.createdCount, 0);
      assert.equal(suppressed.body.data.skippedCount, 0);
      assert.equal(
        suppressed.body.data.suppressedCount,
        suppressed.body.data.evaluatedSignals
      );
      assert.equal(
        await prisma.notification.count({
          where: { userId: E2E_USER.id, type: "monitoring" },
        }),
        0
      );

      await prisma.userSettings.update({
        where: { userId: E2E_USER.id },
        data: { recommendationAlerts: true },
      });

      const recommendationsOnly = await request(app)
        .post("/api/monitoring/alerts")
        .set("Cookie", userCookie)
        .expect(200);

      assert.ok(recommendationsOnly.body.data.createdCount >= 1);
      assert.ok(recommendationsOnly.body.data.suppressedCount >= 1);
      assert.ok(
        recommendationsOnly.body.data.created.every((notification) =>
          notification.relatedMetric.startsWith("monitoring:recommendations:")
        )
      );
      assert.ok(
        recommendationsOnly.body.data.suppressed.every(
          (entry) => entry.preference === "riskAlerts" || entry.preference === "forecastAlerts"
        )
      );

      const userAlertCount = await prisma.notification.count({
        where: { userId: E2E_USER.id, type: "monitoring" },
      });

      const adminAlerts = await request(app)
        .post("/api/monitoring/alerts")
        .set("Cookie", adminCookie)
        .expect(200);

      assert.equal(adminAlerts.body.data.evaluatedSignals, 0);
      assert.equal(adminAlerts.body.data.createdCount, 0);
      assert.equal(adminAlerts.body.data.skippedCount, 0);
      assert.equal(adminAlerts.body.data.suppressedCount, 0);

      const adminNotifications = await request(app)
        .get("/api/notifications")
        .set("Cookie", adminCookie)
        .expect(200);

      assert.equal(adminNotifications.body.data.notifications.length, 0);
      assert.equal(
        await prisma.notification.count({
          where: { userId: E2E_USER.id, type: "monitoring" },
        }),
        userAlertCount
      );
    } finally {
      await prisma.userSettings.update({
        where: { userId: E2E_USER.id },
        data: {
          forecastAlerts: true,
          riskAlerts: true,
          recommendationAlerts: true,
        },
      });
      await prisma.notification.deleteMany({
        where: { userId: E2E_USER.id, type: "monitoring" },
      });
    }
  });

  it("respects alert preferences when generating forecast notifications", async () => {
    const stamp = Date.now();
    const prefixes = [
      `notification-prefs-${stamp}-a`,
      `notification-prefs-${stamp}-b`,
      `notification-prefs-${stamp}-c`,
    ];
    const forecastDates = [
      "2098-06-15",
      "2098-06-16",
      "2098-06-17",
    ];

    const buildInsights = (prefix) => ({
      riskAlerts: [
        {
          level: "high",
          type: `${prefix}-risk`,
          title: `${prefix} risk alert`,
          message: "Forecast risk body",
        },
      ],
      recommendations: [
        {
          category: "revenue-opportunity",
          priority: "high",
          title: `${prefix} opportunity`,
          recommendation: "Opportunity body",
          metric: `${prefix}-opportunity`,
          supportingDates: ["2098-07-01"],
        },
        {
          category: "revenue-risk",
          priority: "medium",
          title: `${prefix} recommendation`,
          recommendation: "Recommendation body",
          metric: `${prefix}-recommendation`,
          supportingDates: ["2098-07-02"],
        },
        {
          category: "planning",
          priority: "low",
          title: `${prefix} planning`,
          recommendation: "Planning body",
          metric: `${prefix}-planning`,
          supportingDates: [],
        },
      ],
    });

    const buildExplainability = (date) => [
      {
        date,
        revenuePosition: "low",
        predictedRevenue: 900,
        expectedOrders: 12,
        predictedAOV: 75,
      },
      {
        date,
        revenuePosition: "average",
        predictedRevenue: 1000,
        expectedOrders: 13,
        predictedAOV: 77,
      },
    ];

    try {
      await prisma.userSettings.update({
        where: { userId: E2E_USER.id },
        data: {
          forecastAlerts: true,
          riskAlerts: true,
          recommendationAlerts: true,
        },
      });

      const first = await generateForecastNotifications({
        userId: E2E_USER.id,
        businessInsights: buildInsights(prefixes[0]),
        forecastExplainability: buildExplainability(forecastDates[0]),
      });

      assert.equal(first.created.length, 4);
      assert.equal(first.skipped.length, 0);
      assert.equal(first.suppressed.length, 0);
      assert.deepEqual(
        new Set(first.created.map((notification) => notification.type)),
        new Set(["risk", "forecast", "recommendation"])
      );
      assert.ok(
        first.created.some(
          (notification) =>
            notification.title === `${prefixes[0]} opportunity` &&
            notification.type === "forecast"
        )
      );
      assert.ok(
        first.created.some(
          (notification) =>
            notification.title === `${prefixes[0]} recommendation` &&
            notification.type === "recommendation"
        )
      );
      assert.ok(
        first.created.some(
          (notification) =>
            notification.title === "Weak Forecast Day" &&
            notification.relatedDate === forecastDates[0]
        )
      );
      assert.equal(
        await prisma.notification.count({
          where: {
            userId: E2E_USER.id,
            title: `${prefixes[0]} planning`,
          },
        }),
        0
      );

      const second = await generateForecastNotifications({
        userId: E2E_USER.id,
        businessInsights: buildInsights(prefixes[0]),
        forecastExplainability: buildExplainability(forecastDates[0]),
      });

      assert.equal(second.created.length, 0);
      assert.equal(second.skipped.length, 4);
      assert.equal(second.suppressed.length, 0);

      await prisma.userSettings.update({
        where: { userId: E2E_USER.id },
        data: {
          forecastAlerts: false,
          riskAlerts: false,
          recommendationAlerts: true,
        },
      });

      const partial = await generateForecastNotifications({
        userId: E2E_USER.id,
        businessInsights: buildInsights(prefixes[1]),
        forecastExplainability: buildExplainability(forecastDates[1]),
      });

      assert.equal(partial.created.length, 2);
      assert.equal(partial.skipped.length, 0);
      assert.equal(partial.suppressed.length, 2);
      assert.ok(
        partial.created.every(
          (notification) =>
            notification.title === `${prefixes[1]} opportunity` ||
            notification.title === `${prefixes[1]} recommendation`
        )
      );
      assert.deepEqual(
        new Set(
          partial.suppressed.map((entry) => entry.preference)
        ),
        new Set(["riskAlerts", "forecastAlerts"])
      );
      assert.ok(
        partial.suppressed.some(
          (entry) =>
            entry.type === "risk" &&
            entry.title === `${prefixes[1]} risk alert`
        )
      );
      assert.ok(
        partial.suppressed.some(
          (entry) =>
            entry.type === "forecast" &&
            entry.title === "Weak Forecast Day"
        )
      );
      assert.equal(
        await prisma.notification.count({
          where: {
            userId: E2E_USER.id,
            title: `${prefixes[1]} risk alert`,
          },
        }),
        0
      );
      assert.equal(
        await prisma.notification.count({
          where: {
            userId: E2E_USER.id,
            type: "forecast",
            title: "Weak Forecast Day",
            relatedDate: new Date(`${forecastDates[1]}T00:00:00.000Z`),
          },
        }),
        0
      );

      await prisma.userSettings.update({
        where: { userId: E2E_USER.id },
        data: {
          recommendationAlerts: false,
        },
      });

      const none = await generateForecastNotifications({
        userId: E2E_USER.id,
        businessInsights: buildInsights(prefixes[2]),
        forecastExplainability: buildExplainability(forecastDates[2]),
      });

      assert.equal(none.created.length, 0);
      assert.equal(none.skipped.length, 0);
      assert.equal(none.suppressed.length, 4);
      assert.ok(
        none.suppressed.every(
          (entry) =>
            !entry.title.includes(`${prefixes[2]} planning`)
        )
      );
      assert.deepEqual(
        new Set(none.suppressed.map((entry) => entry.preference)),
        new Set([
          "riskAlerts",
          "recommendationAlerts",
          "forecastAlerts",
        ])
      );
      assert.equal(
        await prisma.notification.count({
          where: {
            userId: E2E_USER.id,
            OR: [
              {
                title: {
                  contains: prefixes[2],
                },
              },
              {
                title: "Weak Forecast Day",
                relatedDate: new Date(
                  `${forecastDates[2]}T00:00:00.000Z`
                ),
              },
            ],
          },
        }),
        0
      );
    } finally {
      await prisma.userSettings.update({
        where: { userId: E2E_USER.id },
        data: {
          forecastAlerts: true,
          riskAlerts: true,
          recommendationAlerts: true,
        },
      });
      await prisma.notification.deleteMany({
        where: {
          userId: E2E_USER.id,
          OR: [
            ...prefixes.map((prefix) => ({
              title: {
                contains: prefix,
              },
            })),
            ...forecastDates.map((date) => ({
              title: "Weak Forecast Day",
              relatedDate: new Date(`${date}T00:00:00.000Z`),
            })),
          ],
        },
      });
    }
  });

  it("keeps monitoring data empty and isolated for users without datasets", async () => {
    const response = await request(app)
      .get("/api/monitoring/overview")
      .set("Cookie", adminCookie)
      .expect(200);

    assert.equal(response.body.success, true);

    const overview = response.body.data;

    assert.equal(overview.status, "no_data");
    assert.equal(overview.summary.totalModels, 6);
    assert.equal(overview.summary.missingModels, 6);
    assert.equal(overview.summary.healthyModels, 0);
    assert.equal(overview.summary.warningModels, 0);
    assert.equal(overview.summary.criticalModels, 0);
    assert.equal(overview.summary.activeSignals, 6);
    assert.equal(overview.summary.averageCoveragePercent, null);
    assert.equal(overview.dataset.active, null);
    assert.equal(overview.dataset.customers, 0);
    assert.equal(overview.dataset.products, 0);
    assert.equal(overview.dataset.orders, 0);
    assert.equal(overview.dataset.completedOrders, 0);
    assert.equal(overview.dataset.latestOrderAt, null);
    assert.equal(overview.drift.status, "insufficient_data");
    assert.equal(overview.drift.baseline, null);
    assert.equal(overview.drift.recent, null);
    assert.equal(overview.drift.revenueChangePercent, null);
    assert.ok(
      overview.models.every(
        (model) =>
          model.status === "missing" &&
          model.lastRunAt === null &&
          model.sampleSize === 0 &&
          model.signals[0]?.code === "model_not_run"
      )
    );

    assert.equal(
      JSON.stringify(overview).includes("E2E Commerce Dataset"),
      false
    );
  });

  it("computes revenue drift against anchored 28-day windows", () => {
    const thresholds = MONITORING_THRESHOLDS.revenueDriftWindowDays;
    assert.equal(thresholds, 28);

    const empty = calculateRevenueDrift([]);
    assert.equal(empty.status, "insufficient_data");
    assert.equal(empty.direction, "insufficient_data");
    assert.equal(empty.revenueChangePercent, null);

    const orders = [
      { orderDate: "2026-02-10T10:00:00.000Z", totalAmount: 100 },
      { orderDate: "2026-02-20T10:00:00.000Z", totalAmount: 100 },
      { orderDate: "2026-03-05T10:00:00.000Z", totalAmount: 100 },
      { orderDate: "2026-03-10T10:00:00.000Z", totalAmount: 150 },
      { orderDate: "2026-03-20T10:00:00.000Z", totalAmount: 150 },
    ];

    const spike = calculateRevenueDrift(orders);
    assert.equal(spike.status, "critical");
    assert.equal(spike.direction, "increasing");
    assert.equal(spike.revenueChangePercent, 100);
    assert.equal(spike.orderChangePercent, 50);
    assert.deepEqual(spike.baseline, {
      startDate: "2026-01-24",
      endDate: "2026-02-20",
      revenue: 200,
      orders: 2,
    });
    assert.deepEqual(spike.recent, {
      startDate: "2026-02-21",
      endDate: "2026-03-20",
      revenue: 400,
      orders: 3,
    });
    assert.match(spike.message, /spiked 100%/);

    const stable = calculateRevenueDrift([
      { orderDate: "2026-02-10T10:00:00.000Z", totalAmount: 200 },
      { orderDate: "2026-03-10T10:00:00.000Z", totalAmount: 210 },
    ]);
    assert.equal(stable.status, "healthy");
    assert.equal(stable.direction, "stable");
    assert.equal(stable.revenueChangePercent, 5);

    const drop = calculateRevenueDrift([
      { orderDate: "2026-02-10T10:00:00.000Z", totalAmount: 200 },
      { orderDate: "2026-03-10T10:00:00.000Z", totalAmount: 100 },
    ]);
    assert.equal(drop.status, "warning");
    assert.equal(drop.direction, "decreasing");
    assert.equal(drop.revenueChangePercent, -50);
    assert.match(drop.message, /dropped 50%/);

    const missingBaseline = calculateRevenueDrift([
      { orderDate: "2026-03-10T10:00:00.000Z", totalAmount: 100 },
    ]);
    assert.equal(missingBaseline.status, "insufficient_data");
    assert.equal(missingBaseline.direction, "increasing");
    assert.equal(missingBaseline.revenueChangePercent, null);
    assert.equal(missingBaseline.baseline.orders, 0);
  });
});
