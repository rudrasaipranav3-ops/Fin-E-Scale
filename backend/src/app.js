import "dotenv/config";

import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import pinoHttp from "pino-http";

import analyticsRoutes from "./routes/analytics.routes.js";
import prisma from "./lib/prisma.js";
import logger from "./lib/logger.js";
import { getRelease } from "./lib/release.js";
import { checkMlReadiness } from "./lib/ml-readiness.js";
import { captureException } from "./lib/error-tracking.js";
import notificationRoutes from "./routes/notification.routes.js";
import authRoutes from "./routes/auth.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import datasetRoutes from "./routes/dataset.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import monitoringRoutes from "./routes/monitoring.routes.js";
import { apiRateLimiter } from "./middleware/rate-limit.middleware.js";

/* =========================================================
   APPLICATION
========================================================= */

const app = express();

/*
 * Needed when the host (Render, Railway, etc.) terminates HTTPS in front of
 * Express, so that "secure" cookies and client IP addresses are correct.
 */

app.set("trust proxy", 1);

const NODE_ENV = process.env.NODE_ENV || "development";

const ML_SERVICE_URL =
  process.env.ML_SERVICE_URL || "http://127.0.0.1:8000";

/*
 * The ML service is a separate serverless deployment that cold-starts slowly.
 * ML readiness retries within a bounded 25 second budget so a cold start does
 * not produce a false NOT_READY result for uptime/smoke monitoring; see
 * lib/ml-readiness.js. Keep this below the backend function maxDuration in
 * vercel.json and the ops-script request timeout.
 */

/* =========================================================
   SECURITY HEADERS
========================================================= */

/*
 * This service only returns JSON, so the CSP is locked down to disallow
 * documents, framing, form submissions, and plugins. All other Helmet
 * defaults (X-Content-Type-Options, X-Frame-Options, HSTS, Referrer-Policy,
 * ...) are applied as-is.
 */

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    frameguard: { action: "deny" },
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

app.use((req, res, next) => {
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
  );
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");

  next();
});

/* =========================================================
   CORS CONFIGURATION
========================================================= */

/*
 * Origins never contain a trailing slash, so any trailing slashes in
 * FRONTEND_URL are stripped before comparing.
 */

const allowedOrigins = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3001",
  "http://localhost:3100",
  "http://127.0.0.1:3100",
  "https://fin-e-scale.vercel.app",
  process.env.FRONTEND_URL,
]
  .filter(Boolean)
  .map((url) => url.replace(/\/+$/, ""));

/*
 * Vercel assigns every deployment its own URL, for example:
 *
 *   https://fin-e-scale-e6x978q1r-rsp4.vercel.app
 *   https://fin-e-scale-git-main-rsp4.vercel.app
 *
 * Those hostnames are generated at deploy time and cannot be listed ahead of
 * time. They are matched by pattern instead.
 *
 * The pattern is deliberately scoped to this project name AND this Vercel team
 * slug ("rsp4"), so unrelated vercel.app sites cannot make credentialed
 * requests to this API.
 */

const allowedOriginPatterns = [
  /^https:\/\/fin-e-scale(?:-[a-z0-9-]+)?-rsp4\.vercel\.app$/i,
];

function isAllowedOrigin(origin) {
  return (
    allowedOrigins.includes(origin) ||
    allowedOriginPatterns.some((pattern) => pattern.test(origin))
  );
}

const corsOptions = {
  origin(origin, callback) {
    /*
     * Requests from tools such as PowerShell, curl, or Postman may not contain
     * an Origin header.
     */

    if (!origin) {
      return callback(null, true);
    }

    if (isAllowedOrigin(origin)) {
      return callback(null, true);
    }

    logger.warn({ origin }, "CORS blocked request");

    const error = new Error(
      `CORS policy does not allow origin: ${origin}`
    );

    error.statusCode = 403;

    return callback(error);
  },

  /*
   * Required because authentication uses the auth_token HttpOnly cookie.
   */

  credentials: true,

  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],

  allowedHeaders: ["Content-Type", "Authorization"],

  /*
   * Allow the browser download client to read the server-provided attachment
   * filename for the account data export.
   */
  exposedHeaders: ["Content-Disposition"],
};

/*
 * Defense-in-depth CSRF origin check for state-changing requests.
 *
 * The CORS middleware already rejects disallowed Origin headers. This guard
 * also checks Referer when a browser omits Origin, while still allowing
 * non-browser clients (monitoring scripts, CLI tools, tests) that send
 * neither header. Authentication cookies are HttpOnly and scoped by the
 * allowlisted origins above.
 */
function getRequestOrigin(req) {
  const origin = req.headers.origin;

  if (typeof origin === "string" && origin.trim()) {
    return origin.trim();
  }

  const referer = req.headers.referer;

  if (typeof referer === "string" && referer.trim()) {
    try {
      return new URL(referer).origin;
    } catch {
      return "null";
    }
  }

  return null;
}

function requireTrustedOrigin(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return next();
  }

  const origin = getRequestOrigin(req);

  if (!origin || isAllowedOrigin(origin)) {
    return next();
  }

  logger.warn(
    { origin, method: req.method, path: req.originalUrl },
    "Blocked state-changing request from untrusted origin"
  );

  return res.status(403).json({
    success: false,
    message: "Request origin is not allowed.",
  });
}

/* =========================================================
   REQUEST LOGGING
========================================================= */

app.use(
  pinoHttp({
    logger,

    /*
     * Health and readiness probes run constantly; keep them out of the logs to
     * avoid flooding the platform's log drain.
     */

    autoLogging: {
      ignore: (req) =>
        req.url === "/api/health" || req.url === "/api/ready",
    },
  })
);

/* =========================================================
   GLOBAL MIDDLEWARE
========================================================= */

app.use(cors(corsOptions));

/*
 * Parse JSON requests. CSV uploads are handled separately by Multer, which
 * enforces its own file-size limit.
 */

app.use(
  express.json({
    limit: "10mb",
  })
);

app.use(
  express.urlencoded({
    extended: true,
    limit: "10mb",
  })
);

/*
 * Required for req.cookies.auth_token.
 */

app.use(cookieParser());

app.use(requireTrustedOrigin);

/*
 * Broad API rate limit. Applied after CORS so blocked origins still receive a
 * useful error.
 */

app.use("/api", apiRateLimiter);

/* =========================================================
   HEALTH CHECK

   GET /api/health

   Performs a real PostgreSQL connectivity check.
========================================================= */

app.get("/api/health", async (req, res) => {
  try {
    /*
     * Lightweight PostgreSQL query.
     */

    await prisma.$queryRaw`SELECT 1`;

    return res.status(200).json({
      success: true,

      status: "OK",

      server: "online",

      database: "PostgreSQL",

      databaseStatus: "connected",

      environment: NODE_ENV,

      release: getRelease(),

      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error({ err: error }, "Health check database error");

    return res.status(503).json({
      success: false,

      status: "ERROR",

      server: "online",

      database: "PostgreSQL",

      databaseStatus: "disconnected",

      environment: NODE_ENV,

      release: getRelease(),

      timestamp: new Date().toISOString(),

      message: "Database connection unavailable.",
    });
  }
});

/* =========================================================
   READINESS CHECK

   GET /api/ready

   Verifies both the database and the ML service before traffic is routed to
   this instance. Kept separate from /api/health so existing uptime monitors
   keep their original contract.
========================================================= */

app.get("/api/ready", async (req, res) => {
  const checks = {
    database: false,
    mlService: false,
  };

  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = true;
  } catch (error) {
    logger.error({ err: error }, "Readiness database check failed");
  }

  try {
    const mlReadiness = await checkMlReadiness({
      mlServiceUrl: ML_SERVICE_URL,
    });

    checks.mlService = mlReadiness.ready;

    if (!mlReadiness.ready) {
      logger.warn(
        {
          err: mlReadiness.error,
          attempts: mlReadiness.attempts,
        },
        "Readiness ML service check failed"
      );
    }
  } catch (error) {
    logger.warn({ err: error }, "Readiness ML service check failed");
  }

  const ready = checks.database && checks.mlService;

  return res.status(ready ? 200 : 503).json({
    success: ready,

    status: ready ? "READY" : "NOT_READY",

    checks,

    environment: NODE_ENV,

    release: getRelease(),

    timestamp: new Date().toISOString(),
  });
});

/* =========================================================
   AUTHENTICATION ROUTES

   Base:
   /api/auth
========================================================= */

/*
 * POST /api/auth/register
 *
 * POST /api/auth/login
 *
 * GET  /api/auth/me
 *
 * POST /api/auth/logout
 */

app.use("/api/auth", authRoutes);

/* =========================================================
   DATASET ROUTES

   Base:
   /api/datasets
========================================================= */

app.use("/api/datasets", datasetRoutes);

/* =========================================================
   DASHBOARD ROUTES

   Base:
   /api/dashboard
========================================================= */

app.use("/api/dashboard", dashboardRoutes);

app.use("/api/analytics", analyticsRoutes);

app.use("/api/notifications", notificationRoutes);

app.use("/api/settings", settingsRoutes);

/* =========================================================
   MODEL MONITORING ROUTES

   Base:
   /api/monitoring

   Read-only, user-scoped model health and drift signals
   computed from persisted ML outputs and active data.
========================================================= */

app.use("/api/monitoring", monitoringRoutes);

/* =========================================================
   ADMIN ROUTES

   Base:
   /api/admin

   Requires a valid session and an admin role loaded
   from the current database user.
========================================================= */

app.use("/api/admin", adminRoutes);

/* =========================================================
   API ROOT

   GET /api
========================================================= */

app.get("/api", (req, res) => {
  return res.status(200).json({
    success: true,

    name: "E-Commerce Customer Analytics API",

    version: "1.0.0",

    environment: NODE_ENV,

    release: getRelease(),

    endpoints: {
      health: "/api/health",

      readiness: "/api/ready",

      authentication: {
        register: "POST /api/auth/register",

        login: "POST /api/auth/login",

        currentUser: "GET /api/auth/me",

        logout: "POST /api/auth/logout",

        changePassword: "POST /api/auth/change-password",

        exportAccountData: "GET /api/auth/account/export",

        deleteAccount: "DELETE /api/auth/account",

        forgotPassword: "POST /api/auth/forgot-password",

        verifyResetOtp: "POST /api/auth/verify-reset-otp",

        resetPassword: "POST /api/auth/reset-password",
      },

      datasets: {
        list: "GET /api/datasets",

        upload: "POST /api/datasets/upload",
      },

      dashboard: {
        summary: "GET /api/dashboard/summary",

        revenue: "GET /api/dashboard/revenue",

        products: "GET /api/dashboard/products",

        orders: "GET /api/dashboard/orders",

        customerDistribution: "GET /api/dashboard/customer-distribution",

        activity: "GET /api/dashboard/activity",
      },

      monitoring: {
        overview: "GET /api/monitoring/overview",
        alerts: "POST /api/monitoring/alerts",
      },

      notifications: {
        list: "GET /api/notifications",
        create: "POST /api/notifications",
        markAllRead: "PATCH /api/notifications/read-all",
        markRead: "PATCH /api/notifications/:id/read",
        clearRead: "DELETE /api/notifications/read",
        delete: "DELETE /api/notifications/:id",
      },

      admin: {
        summary: "GET /api/admin/summary",

        users: "GET /api/admin/users",

        user: "GET /api/admin/users/:id",

        updateUserRole: "PATCH /api/admin/users/:id/role",

        deleteUser: "DELETE /api/admin/users/:id",

        monitoringOverview: "GET /api/admin/monitoring/overview",
      },
    },
  });
});

/* =========================================================
   404 HANDLER
========================================================= */

app.use((req, res) => {
  return res.status(404).json({
    success: false,

    message: "API route not found.",

    method: req.method,

    path: req.originalUrl,
  });
});

/* =========================================================
   GLOBAL ERROR HANDLER

   Express requires all four arguments for error-handling middleware.
========================================================= */

app.use((error, req, res, next) => {
  logger.error(
    {
      err: error,
      method: req.method,
      path: req.originalUrl,
      requestId: req.id,
    },
    "Unhandled server error"
  );

  /* =====================================================
     CORS ERROR
  ===================================================== */

  if (
    error.statusCode === 403 ||
    error.message?.includes("CORS policy")
  ) {
    return res.status(403).json({
      success: false,

      message: error.message || "Request blocked by CORS policy.",
    });
  }

  /* =====================================================
     MULTER FILE SIZE ERROR
  ===================================================== */

  if (error.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      success: false,

      message: "Uploaded file exceeds the allowed size limit.",
    });
  }

  /* =====================================================
     MULTER UNEXPECTED FILE
  ===================================================== */

  if (error.code === "LIMIT_UNEXPECTED_FILE") {
    return res.status(400).json({
      success: false,

      message: "Unexpected upload field. Use 'file' for CSV uploads.",
    });
  }

  /* =====================================================
     REQUEST BODY TOO LARGE
  ===================================================== */

  if (error.type === "entity.too.large" || error.status === 413) {
    return res.status(413).json({
      success: false,

      message: "Request body is too large.",
    });
  }

  /* =====================================================
     INVALID JSON
  ===================================================== */

  if (
    error instanceof SyntaxError &&
    error.status === 400 &&
    "body" in error
  ) {
    return res.status(400).json({
      success: false,

      message: "Invalid JSON request body.",
    });
  }

  /* =====================================================
     PRISMA ERRORS
  ===================================================== */

  if (error.code === "P2002") {
    return res.status(409).json({
      success: false,

      message: "A record with these values already exists.",
    });
  }

  if (error.code === "P2025") {
    return res.status(404).json({
      success: false,

      message: "The requested record was not found.",
    });
  }

  /* =====================================================
     DEFAULT ERROR
  ===================================================== */

  const statusCode = error.statusCode || 500;

  if (statusCode >= 500) {
    captureException(error, {
      tags: { component: "api" },
      extra: {
        method: req.method,
        path: req.originalUrl,
        requestId: req.id,
        release: getRelease(),
      },
    });
  }

  return res.status(statusCode).json({
    success: false,

    message:
      NODE_ENV === "production"
        ? "Internal server error."
        : error.message || "Internal server error.",
  });
});

export default app;
