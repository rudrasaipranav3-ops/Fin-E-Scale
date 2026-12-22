import prisma from "../lib/prisma.js";

const NOTIFICATION_TYPES = ["risk", "forecast", "recommendation", "monitoring"];
const NOTIFICATION_STATUSES = ["all", "unread", "read"];
const NOTIFICATION_SORTS = ["newest", "oldest"];
const NOTIFICATION_PAGE_DEFAULT = 20;
const NOTIFICATION_PAGE_MAX = 100;
const NOTIFICATION_SEARCH_MAX = 100;
const NOTIFICATION_CURSOR_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

export class NotificationQueryError extends Error {
  constructor(message) {
    super(message);

    this.name = "NotificationQueryError";
    this.statusCode = 400;
  }
}

/* =========================================================
   NORMALIZATION
========================================================= */

function normalizeNotification(notification) {
  if (!notification) {
    return null;
  }

  return {
    id: notification.id,
    type: notification.type,
    priority: notification.priority,
    title: notification.title,
    message: notification.message,
    read: notification.read,

    relatedDate: notification.relatedDate
      ? notification.relatedDate
          .toISOString()
          .slice(0, 10)
      : null,

    relatedMetric:
      notification.relatedMetric,

    createdAt:
      notification.createdAt.toISOString(),

    updatedAt:
      notification.updatedAt.toISOString(),
  };
}

function parseIntegerQuery(value, fallback, { min, max }) {
  if (value === undefined) {
    return fallback;
  }

  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }

  const parsed = Number(value);

  if (
    !Number.isSafeInteger(parsed) ||
    parsed < min ||
    (max !== undefined && parsed > max)
  ) {
    return null;
  }

  return parsed;
}

function invalidNotificationTypeMessage() {
  return `type must be one of: ${NOTIFICATION_TYPES.join(", ")}.`;
}

function invalidNotificationStatusMessage() {
  return `status must be one of: ${NOTIFICATION_STATUSES.join(", ")}.`;
}

function invalidNotificationSortMessage() {
  return `sort must be one of: ${NOTIFICATION_SORTS.join(", ")}.`;
}

function invalidNotificationCursorMessage() {
  return "cursor must be a valid notification id.";
}

export function parseNotificationListQuery(query = {}) {
  const limit = parseIntegerQuery(
    query.limit,
    NOTIFICATION_PAGE_DEFAULT,
    {
      min: 1,
      max: NOTIFICATION_PAGE_MAX,
    }
  );

  if (limit === null) {
    return {
      ok: false,
      message: `limit must be an integer between 1 and ${NOTIFICATION_PAGE_MAX}.`,
    };
  }

  const offset = parseIntegerQuery(query.offset, 0, {
    min: 0,
  });

  if (offset === null) {
    return {
      ok: false,
      message: "offset must be a non-negative integer.",
    };
  }

  let type = null;

  if (query.type !== undefined) {
    if (typeof query.type !== "string") {
      return {
        ok: false,
        message: invalidNotificationTypeMessage(),
      };
    }

    const normalizedType = query.type.trim().toLowerCase();

    if (!NOTIFICATION_TYPES.includes(normalizedType)) {
      return {
        ok: false,
        message: invalidNotificationTypeMessage(),
      };
    }

    type = normalizedType;
  }

  let status = "all";

  if (query.status !== undefined) {
    if (typeof query.status !== "string") {
      return {
        ok: false,
        message: invalidNotificationStatusMessage(),
      };
    }

    const normalizedStatus = query.status.trim().toLowerCase();

    if (!NOTIFICATION_STATUSES.includes(normalizedStatus)) {
      return {
        ok: false,
        message: invalidNotificationStatusMessage(),
      };
    }

    status = normalizedStatus;
  }

  let search = null;

  if (query.q !== undefined) {
    if (typeof query.q !== "string") {
      return {
        ok: false,
        message: "q must be a single search string.",
      };
    }

    const normalizedSearch = query.q.trim();

    if (normalizedSearch.length > NOTIFICATION_SEARCH_MAX) {
      return {
        ok: false,
        message: `q must be at most ${NOTIFICATION_SEARCH_MAX} characters.`,
      };
    }

    if (normalizedSearch.length > 0) {
      search = normalizedSearch;
    }
  }

  let sort = "newest";

  if (query.sort !== undefined) {
    if (typeof query.sort !== "string") {
      return {
        ok: false,
        message: invalidNotificationSortMessage(),
      };
    }

    const normalizedSort = query.sort.trim().toLowerCase();

    if (!NOTIFICATION_SORTS.includes(normalizedSort)) {
      return {
        ok: false,
        message: invalidNotificationSortMessage(),
      };
    }

    sort = normalizedSort;
  }

  let cursor = null;

  if (query.cursor !== undefined) {
    if (
      typeof query.cursor !== "string" ||
      !NOTIFICATION_CURSOR_PATTERN.test(query.cursor.trim())
    ) {
      return {
        ok: false,
        message: invalidNotificationCursorMessage(),
      };
    }

    cursor = query.cursor.trim();
  }

  if (cursor !== null && query.offset !== undefined) {
    return {
      ok: false,
      message: "cursor cannot be combined with offset.",
    };
  }

  return {
    ok: true,
    options: {
      limit,
      offset,
      type,
      status,
      search,
      sort,
      cursor,
    },
  };
}

/* =========================================================
   GET NOTIFICATIONS
========================================================= */

export async function getNotifications(
  userId,
  options = {}
) {
  const limit = Math.min(
    Math.max(
      Number(options.limit) || NOTIFICATION_PAGE_DEFAULT,
      1
    ),
    NOTIFICATION_PAGE_MAX
  );

  const offset = Math.max(Number(options.offset) || 0, 0);
  const type =
    typeof options.type === "string" && options.type
      ? options.type.toLowerCase()
      : null;
  const status =
    typeof options.status === "string"
      ? options.status.toLowerCase()
      : "all";
  const search =
    typeof options.search === "string" && options.search.trim()
      ? options.search.trim()
      : null;
  const sort = options.sort === "oldest" ? "oldest" : "newest";
  const cursor =
    typeof options.cursor === "string" && options.cursor.trim()
      ? options.cursor.trim()
      : null;

  const where = {
    userId,
  };

  if (type) {
    where.type = {
      equals: type,
      mode: "insensitive",
    };
  }

  if (status === "unread") {
    where.read = false;
  } else if (status === "read") {
    where.read = true;
  }

  if (search) {
    where.OR = [
      {
        title: {
          contains: search,
          mode: "insensitive",
        },
      },
      {
        message: {
          contains: search,
          mode: "insensitive",
        },
      },
      {
        relatedMetric: {
          contains: search,
          mode: "insensitive",
        },
      },
    ];
  }

  const orderBy =
    sort === "oldest"
      ? [
          {
            createdAt: "asc",
          },
          {
            id: "asc",
          },
        ]
      : [
          {
            createdAt: "desc",
          },
          {
            id: "desc",
          },
        ];

  let cursorNotification = null;

  if (cursor) {
    cursorNotification = await prisma.notification.findFirst({
      where: {
        id: cursor,
        userId,
      },
      select: {
        id: true,
        createdAt: true,
      },
    });

    if (!cursorNotification) {
      throw new NotificationQueryError(
        "cursor is not valid for this notification list."
      );
    }
  }

  const pageWhere = cursorNotification
    ? {
        AND: [
          where,
          {
            OR:
              sort === "oldest"
                ? [
                    {
                      createdAt: {
                        gt: cursorNotification.createdAt,
                      },
                    },
                    {
                      createdAt: cursorNotification.createdAt,
                      id: {
                        gt: cursorNotification.id,
                      },
                    },
                  ]
                : [
                    {
                      createdAt: {
                        lt: cursorNotification.createdAt,
                      },
                    },
                    {
                      createdAt: cursorNotification.createdAt,
                      id: {
                        lt: cursorNotification.id,
                      },
                    },
                  ],
          },
        ],
      }
    : where;

  const [
    fetchedNotifications,
    filteredTotal,
    unreadCount,
    readCount,
  ] = await Promise.all([
    prisma.notification.findMany({
      where: pageWhere,
      orderBy,

      ...(cursorNotification
        ? {
            take: limit + 1,
          }
        : {
            take: limit,
            skip: offset,
          }),
    }),

    prisma.notification.count({
      where,
    }),

    prisma.notification.count({
      where: {
        userId,
        read: false,
      },
    }),

    prisma.notification.count({
      where: {
        userId,
        read: true,
      },
    }),
  ]);

  const hasMore = cursorNotification
    ? fetchedNotifications.length > limit
    : offset + fetchedNotifications.length < filteredTotal;
  const notifications = cursorNotification
    ? fetchedNotifications.slice(0, limit)
    : fetchedNotifications;
  const nextCursor =
    hasMore && notifications.length > 0
      ? notifications[notifications.length - 1].id
      : null;

  return {
    notifications:
      notifications.map(
        normalizeNotification
      ),

    unreadCount,

    counts: {
      total: unreadCount + readCount,
      unread: unreadCount,
      read: readCount,
    },

    pagination: {
      total: filteredTotal,
      limit,
      offset: cursorNotification ? null : offset,
      hasMore,
      mode: cursorNotification ? "cursor" : "offset",
      nextCursor,
    },
  };
}

/* =========================================================
   CREATE NOTIFICATION
========================================================= */

export async function createNotification({
  userId,
  type,
  priority = "medium",
  title,
  message,
  relatedDate = null,
  relatedMetric = null,
}) {
  if (!userId) {
    throw new Error(
      "userId is required."
    );
  }

  if (!type) {
    throw new Error(
      "Notification type is required."
    );
  }

  if (!title) {
    throw new Error(
      "Notification title is required."
    );
  }

  if (!message) {
    throw new Error(
      "Notification message is required."
    );
  }

  const notification =
    await prisma.notification.create({
      data: {
        userId,
        type,
        priority,
        title,
        message,

        relatedDate: relatedDate
          ? new Date(relatedDate)
          : null,

        relatedMetric,
      },
    });

  return normalizeNotification(
    notification
  );
}

/* =========================================================
   FORECAST NOTIFICATION DEDUPLICATION
========================================================= */

/**
 * Create a notification only when an equivalent
 * notification does not already exist for the
 * same user, metric, title and related date.
 */
async function createForecastNotificationIfNew({
  userId,
  type,
  priority,
  title,
  message,
  relatedDate = null,
  relatedMetric = null,
}) {
  const existing =
    await prisma.notification.findFirst({
      where: {
        userId,
        type,
        title,
        relatedMetric,

        relatedDate: relatedDate
          ? new Date(relatedDate)
          : null,
      },

      orderBy: {
        createdAt: "desc",
      },
    });

  if (existing) {
    return {
      created: false,
      notification:
        normalizeNotification(existing),
    };
  }

  const notification =
    await createNotification({
      userId,
      type,
      priority,
      title,
      message,
      relatedDate,
      relatedMetric,
    });

  return {
    created: true,
    notification,
  };
}

/* =========================================================
   FORECAST NOTIFICATIONS
========================================================= */

/**
 * Convert existing forecast business intelligence
 * into persistent notifications.
 *
 * IMPORTANT:
 * This function only consumes the already-generated
 * V4.1 interpretation layer.
 *
 * It does NOT modify:
 * - forecast values
 * - orders
 * - AOV
 * - revenue predictions
 * - model evaluation
 * - WAPE
 * - MAE
 * - RMSE
 * - MAPE
 * - sMAPE
 */
export async function generateForecastNotifications({
  userId,
  businessInsights,
  forecastExplainability = [],
}) {
  if (!userId) {
    throw new Error(
      "userId is required."
    );
  }

  if (!businessInsights) {
    return {
      created: [],
      skipped: [],
    };
  }

  const created = [];
  const skipped = [];

  /* =======================================================
     1. RISK ALERTS
  ======================================================= */

  const riskAlerts =
    Array.isArray(
      businessInsights.riskAlerts
    )
      ? businessInsights.riskAlerts
      : [];

  for (const risk of riskAlerts) {
    if (!risk) {
      continue;
    }

    const result =
      await createForecastNotificationIfNew({
        userId,

        type: "risk",

        priority:
          risk.level ||
          "medium",

        title:
          risk.title ||
          "Forecast Risk Alert",

        message:
          risk.message ||
          "A forecast risk condition was detected.",

        relatedMetric:
          risk.type || null,
      });

    if (result.created) {
      created.push(
        result.notification
      );
    } else {
      skipped.push(
        result.notification
      );
    }
  }

  /* =======================================================
     2. BUSINESS RECOMMENDATIONS
  ======================================================= */

  const recommendations =
    Array.isArray(
      businessInsights.recommendations
    )
      ? businessInsights.recommendations
      : [];

  for (const recommendation of recommendations) {
    if (!recommendation) {
      continue;
    }

    /*
     * Planning recommendations are intentionally
     * not converted into notifications.
     *
     * Notifications should represent actionable
     * conditions rather than generic planning advice.
     */
    if (
      recommendation.category ===
      "planning"
    ) {
      continue;
    }

    const supportingDates =
      Array.isArray(
        recommendation.supportingDates
      )
        ? recommendation.supportingDates
        : [];

    /*
     * If supporting forecast dates exist,
     * create the notification against the
     * first relevant date.
     */
    const relatedDate =
      supportingDates.length > 0
        ? supportingDates[0]
        : null;

    const result =
      await createForecastNotificationIfNew({
        userId,

        type:
          recommendation.category ===
          "revenue-opportunity"
            ? "forecast"
            : "recommendation",

        priority:
          recommendation.priority ||
          "medium",

        title:
          recommendation.title ||
          "Forecast Recommendation",

        message:
          recommendation.recommendation ||
          "A forecast-based recommendation is available.",

        relatedDate,

        relatedMetric:
          recommendation.metric ||
          null,
      });

    if (result.created) {
      created.push(
        result.notification
      );
    } else {
      skipped.push(
        result.notification
      );
    }
  }

  /* =======================================================
     3. IMPORTANT FORECAST DAYS
  ======================================================= */

  const explanations =
    Array.isArray(
      forecastExplainability
    )
      ? forecastExplainability
      : [];

  /*
   * Only surface strong/weak forecast days.
   *
   * This prevents every single forecast day
   * from becoming a notification.
   */
  for (const explanation of explanations) {
    if (!explanation) {
      continue;
    }

    const position =
      explanation.revenuePosition;

    if (
      position !== "high" &&
      position !== "low"
    ) {
      continue;
    }

    const predictedRevenue =
      Number(
        explanation.predictedRevenue
      );

    if (
      !Number.isFinite(
        predictedRevenue
      )
    ) {
      continue;
    }

    const date =
      explanation.date || null;

    if (!date) {
      continue;
    }

    const formattedRevenue =
      predictedRevenue.toLocaleString(
        "en-IN",
        {
          maximumFractionDigits: 0,
        }
      );

    let title;
    let message;
    let priority;

    if (position === "high") {
      title =
        "Strong Forecast Day";

      priority = "low";

      message =
        `${date} is forecast at ₹${formattedRevenue} revenue. ` +
        `Expected orders: ${Number(
          explanation.expectedOrders || 0
        ).toFixed(2)} and predicted AOV: ₹${Number(
          explanation.predictedAOV || 0
        ).toLocaleString("en-IN", {
          maximumFractionDigits: 0,
        })}.`;
    } else {
      title =
        "Weak Forecast Day";

      priority = "medium";

      message =
        `${date} is forecast at ₹${formattedRevenue} revenue. ` +
        `Consider targeted promotional or retention activity.`;
    }

    const result =
      await createForecastNotificationIfNew({
        userId,

        type: "forecast",

        priority,

        title,

        message,

        relatedDate: date,

        relatedMetric:
          "predictedRevenue",
      });

    if (result.created) {
      created.push(
        result.notification
      );
    } else {
      skipped.push(
        result.notification
      );
    }
  }

  return {
    created,
    skipped,
  };
}

/* =========================================================
   MARK ONE AS READ
========================================================= */

export async function markNotificationAsRead(
  userId,
  notificationId
) {
  const existing =
    await prisma.notification.findFirst({
      where: {
        id: notificationId,
        userId,
      },
    });

  if (!existing) {
    const error = new Error(
      "Notification not found."
    );

    error.statusCode = 404;

    throw error;
  }

  const notification =
    await prisma.notification.update({
      where: {
        id: notificationId,
      },

      data: {
        read: true,
      },
    });

  return normalizeNotification(
    notification
  );
}

/* =========================================================
   MARK ALL AS READ
========================================================= */

export async function markAllNotificationsAsRead(
  userId
) {
  const result =
    await prisma.notification.updateMany({
      where: {
        userId,
        read: false,
      },

      data: {
        read: true,
      },
    });

  return {
    updatedCount:
      result.count,
  };
}

/* =========================================================
   DELETE READ NOTIFICATIONS
========================================================= */

export async function clearReadNotifications(
  userId
) {
  const result =
    await prisma.notification.deleteMany({
      where: {
        userId,
        read: true,
      },
    });

  return {
    deletedCount:
      result.count,
  };
}

/* =========================================================
   DELETE NOTIFICATION
========================================================= */

export async function deleteNotification(
  userId,
  notificationId
) {
  const existing =
    await prisma.notification.findFirst({
      where: {
        id: notificationId,
        userId,
      },
    });

  if (!existing) {
    const error = new Error(
      "Notification not found."
    );

    error.statusCode = 404;

    throw error;
  }

  await prisma.notification.delete({
    where: {
      id: notificationId,
    },
  });

  return {
    deleted: true,
    id: notificationId,
  };
}