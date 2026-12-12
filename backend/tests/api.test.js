import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import request from "supertest";

/*
 * Configure the environment before importing the app so that dotenv does not
 * override the test values.
 */
process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= "test-only-jwt-secret";
process.env.LOG_LEVEL ||= "silent";

const { default: app } = await import("../src/app.js");
const { default: prisma } = await import("../src/lib/prisma.js");

after(async () => {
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
    assert.equal(response.headers["x-frame-options"], "SAMEORIGIN");
    assert.equal(response.headers["x-powered-by"], undefined);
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
});

describe("health and readiness", () => {
  it("reports a connected database", async () => {
    const response = await request(app).get("/api/health").expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.status, "OK");
    assert.equal(response.body.databaseStatus, "connected");
  });

  it("reports readiness checks", async () => {
    const response = await request(app).get("/api/ready");

    assert.ok([200, 503].includes(response.status));
    assert.equal(typeof response.body.checks.database, "boolean");
    assert.equal(response.body.checks.database, true);
    assert.equal(typeof response.body.checks.mlService, "boolean");
    assert.equal(response.body.success, response.status === 200);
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
