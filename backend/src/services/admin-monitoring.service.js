import prisma from "../lib/prisma.js";
import { buildModelMonitoringOverview } from "./model-monitoring.service.js";

const ACCOUNT_STATUS_KEYS = Object.freeze({
  healthy: "healthy",
  warning: "warning",
  critical: "critical",
  no_data: "noData",
});

const MODEL_STATUS_KEYS = Object.freeze({
  healthy: "healthy",
  warning: "warning",
  critical: "critical",
  missing: "missing",
});

const DRIFT_STATUS_KEYS = Object.freeze({
  healthy: "healthy",
  warning: "warning",
  critical: "critical",
  insufficient_data: "insufficientData",
});

function createAggregate() {
  return {
    accounts: {
      total: 0,
      healthy: 0,
      warning: 0,
      critical: 0,
      noData: 0,
    },
    models: {
      total: 0,
      healthy: 0,
      warning: 0,
      critical: 0,
      missing: 0,
    },
    signals: {
      active: 0,
      warning: 0,
      critical: 0,
    },
    revenueDrift: {
      healthy: 0,
      warning: 0,
      critical: 0,
      insufficientData: 0,
    },
    notifications: {
      total: 0,
      unread: 0,
    },
  };
}

function addOverviewToAggregate(aggregate, overview) {
  const accountKey =
    ACCOUNT_STATUS_KEYS[overview.status] || "noData";

  aggregate.accounts[accountKey] += 1;

  for (const model of overview.models || []) {
    aggregate.models.total += 1;

    const modelKey =
      MODEL_STATUS_KEYS[model.status] || "missing";

    aggregate.models[modelKey] += 1;

    for (const signal of model.signals || []) {
      if (signal.severity === "critical") {
        aggregate.signals.critical += 1;
        aggregate.signals.active += 1;
      } else if (signal.severity === "warning") {
        aggregate.signals.warning += 1;
        aggregate.signals.active += 1;
      }
    }
  }

  const driftKey =
    DRIFT_STATUS_KEYS[overview.drift?.status] || "insufficientData";

  aggregate.revenueDrift[driftKey] += 1;
}

/*
 * Build an aggregate-only monitoring snapshot for administrators.
 *
 * Each account's monitoring overview is computed with the same service used
 * by GET /api/monitoring/overview, then reduced immediately to counts. No
 * user identifiers, names, emails, dataset/customer records, signal messages,
 * or per-account rows leave this function.
 */
export async function buildAdminMonitoringOverview({
  now = new Date(),
  db = prisma,
} = {}) {
  const users = await db.user.findMany({
    select: { id: true },
    orderBy: { id: "asc" },
  });

  const aggregate = createAggregate();
  aggregate.accounts.total = users.length;

  // Process in small batches to bound database concurrency on serverless
  // deployments while keeping the aggregate fast for operator dashboards.
  const batchSize = 4;

  for (let index = 0; index < users.length; index += batchSize) {
    const batch = users.slice(index, index + batchSize);

    const overviews = await Promise.all(
      batch.map((user) =>
        buildModelMonitoringOverview({
          userId: user.id,
          now,
          db,
        })
      )
    );

    for (const overview of overviews) {
      addOverviewToAggregate(aggregate, overview);
    }
  }

  const [totalNotifications, unreadNotifications] = await Promise.all([
    db.notification.count({
      where: { type: "monitoring" },
    }),
    db.notification.count({
      where: { type: "monitoring", read: false },
    }),
  ]);

  aggregate.notifications.total = totalNotifications;
  aggregate.notifications.unread = unreadNotifications;

  return {
    generatedAt: now.toISOString(),
    ...aggregate,
  };
}
