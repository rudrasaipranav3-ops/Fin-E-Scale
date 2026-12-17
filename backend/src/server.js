import app from "./app.js";
import prisma from "./lib/prisma.js";
import logger from "./lib/logger.js";
import { getRelease } from "./lib/release.js";
import {
  captureException,
  flushErrorTracking,
  initErrorTracking,
} from "./lib/error-tracking.js";
import { verifyEmailTransporter } from "./lib/email.js";

/* =========================================================
   START SERVER
========================================================= */

const PORT = Number(process.env.PORT) || 5001;

const NODE_ENV = process.env.NODE_ENV || "development";

await initErrorTracking();

const server = app.listen(PORT, () => {
  logger.info(
    {
      port: PORT,
      environment: NODE_ENV,
      release: getRelease(),
    },
    "E-Commerce Analytics Backend listening"
  );

  logger.info(
    {
      api: `http://localhost:${PORT}/api`,
      health: `http://localhost:${PORT}/api/health`,
      readiness: `http://localhost:${PORT}/api/ready`,
    },
    "Service endpoints"
  );

  verifyEmailTransporter();
});

/* =========================================================
   GRACEFUL SHUTDOWN
========================================================= */

let isShuttingDown = false;

async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  logger.info({ signal }, "Shutting down");

  /*
   * Never let a stuck connection keep the process alive forever.
   */

  const forceExit = setTimeout(() => {
    logger.error("Shutdown timed out; forcing exit");
    process.exit(1);
  }, 10_000);

  forceExit.unref();

  server.close(async (error) => {
    try {
      await prisma.$disconnect();

      logger.info("PostgreSQL connection closed");
    } catch (disconnectError) {
      logger.error(
        { err: disconnectError },
        "Error closing PostgreSQL connection"
      );
    } finally {
      await flushErrorTracking();
      clearTimeout(forceExit);

      if (error) {
        logger.error({ err: error }, "Error closing HTTP server");
      }

      logger.info("Server stopped successfully");

      process.exit(error ? 1 : exitCode);
    }
  });
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

/*
 * Fail loudly but cleanly. The process exits after closing the server so
 * orchestrators can restart it with a fresh instance.
 */

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");

  captureException(reason, {
    tags: { source: "unhandledRejection" },
  });

  void shutdown("unhandledRejection", 1);
});

process.on("uncaughtException", (error) => {
  logger.error({ err: error }, "Uncaught exception");

  captureException(error, {
    tags: { source: "uncaughtException" },
  });

  void shutdown("uncaughtException", 1);
});
