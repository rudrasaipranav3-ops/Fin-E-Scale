import prisma from "../lib/prisma.js";
import logger from "../lib/logger.js";
import {
  isValidRole,
  normalizeRole,
  ROLES,
  VALID_ROLES,
} from "../lib/roles.js";
import {
  ADMIN_USER_SELECT,
  sanitizeManagedUser,
  updateUserRole as applyUserRoleUpdate,
} from "../services/user-role.service.js";
import { buildAdminMonitoringOverview } from "../services/admin-monitoring.service.js";
import { deleteUserAccount } from "../services/user-account.service.js";

/* =========================================================
   QUERY PARSING HELPERS
========================================================= */

function parseBoundedInteger(value, fallback, { min, max }) {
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

function invalidRoleMessage() {
  return `Role must be one of: ${VALID_ROLES.join(", ")}.`;
}

/* =========================================================
   LIST USERS

   GET /api/admin/users
========================================================= */

export async function listUsers(req, res) {
  try {
    const limit = parseBoundedInteger(
      req.query.limit,
      50,
      {
        min: 1,
        max: 100,
      }
    );

    if (limit === null) {
      return res.status(400).json({
        success: false,
        message: "limit must be an integer between 1 and 100.",
      });
    }

    const offset = parseBoundedInteger(
      req.query.offset,
      0,
      {
        min: 0,
      }
    );

    if (offset === null) {
      return res.status(400).json({
        success: false,
        message: "offset must be a non-negative integer.",
      });
    }

    const where = {};

    if (req.query.role !== undefined) {
      if (
        typeof req.query.role !== "string" ||
        !isValidRole(req.query.role)
      ) {
        return res.status(400).json({
          success: false,
          message: invalidRoleMessage(),
        });
      }

      where.role = {
        equals: normalizeRole(req.query.role),
        mode: "insensitive",
      };
    }

    if (req.query.search !== undefined) {
      if (typeof req.query.search !== "string") {
        return res.status(400).json({
          success: false,
          message: "search must be a string.",
        });
      }

      const search = req.query.search.trim();

      if (search.length > 100) {
        return res.status(400).json({
          success: false,
          message: "search must be 100 characters or fewer.",
        });
      }

      if (search) {
        where.OR = [
          {
            name: {
              contains: search,
              mode: "insensitive",
            },
          },
          {
            email: {
              contains: search,
              mode: "insensitive",
            },
          },
        ];
      }
    }

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: ADMIN_USER_SELECT,
        orderBy: [
          {
            createdAt: "desc",
          },
          {
            id: "asc",
          },
        ],
        take: limit,
        skip: offset,
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        users: users.map(sanitizeManagedUser),
        pagination: {
          total,
          limit,
          offset,
          hasMore: offset + users.length < total,
        },
      },
    });
  } catch (error) {
    logger.error(
      {
        err: error,
        requestId: req.id,
      },
      "Admin list users error"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to list users.",
    });
  }
}

/* =========================================================
   GET SINGLE USER

   GET /api/admin/users/:id
========================================================= */

export async function getUser(req, res) {
  try {
    const user = await prisma.user.findUnique({
      where: {
        id: req.params.id,
      },
      select: ADMIN_USER_SELECT,
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        user: sanitizeManagedUser(user),
      },
    });
  } catch (error) {
    logger.error(
      {
        err: error,
        requestId: req.id,
      },
      "Admin get user error"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to load user.",
    });
  }
}

/* =========================================================
   UPDATE USER ROLE

   PATCH /api/admin/users/:id/role
========================================================= */

export async function updateUserRole(req, res) {
  try {
    const requestedRole = req.body?.role;

    if (typeof requestedRole !== "string" || !isValidRole(requestedRole)) {
      return res.status(400).json({
        success: false,
        message: invalidRoleMessage(),
      });
    }

    const newRole = normalizeRole(requestedRole);

    if (String(req.params.id) === String(req.user.id)) {
      return res.status(400).json({
        success: false,
        message: "You cannot change your own role.",
      });
    }

    const result = await applyUserRoleUpdate(prisma, {
      targetUserId: req.params.id,
      newRole,
      actorId: req.user.id,
      preventSelfChange: true,
    });

    if (result.outcome === "invalid_role") {
      return res.status(400).json({
        success: false,
        message: invalidRoleMessage(),
      });
    }

    if (result.outcome === "self_change") {
      return res.status(400).json({
        success: false,
        message: "You cannot change your own role.",
      });
    }

    if (result.outcome === "not_found") {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    if (result.outcome === "last_admin") {
      return res.status(409).json({
        success: false,
        message: "At least one admin account is required.",
      });
    }

    if (result.outcome === "unchanged") {
      return res.status(200).json({
        success: true,
        message: "User already has this role.",
        data: {
          user: result.user,
        },
      });
    }

    logger.info(
      {
        action: "admin.user.role_updated",
        actorId: req.user.id,
        targetUserId: req.params.id,
        previousRole: result.previousRole,
        newRole,
        requestId: req.id,
      },
      "Admin updated user role"
    );

    return res.status(200).json({
      success: true,
      message: "User role updated successfully.",
      data: {
        user: result.user,
      },
    });
  } catch (error) {
    if (error?.code === "P2034") {
      return res.status(409).json({
        success: false,
        message: "Role update conflicted with another change. Please retry.",
      });
    }

    logger.error(
      {
        err: error,
        requestId: req.id,
      },
      "Admin update user role error"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to update user role.",
    });
  }
}

/* =========================================================
   DELETE USER ACCOUNT

   DELETE /api/admin/users/:id

   Requires the request body to repeat the target account
   email as an explicit confirmation. Self-deletion and
   deleting the last remaining admin are refused.
========================================================= */

export async function deleteUser(req, res) {
  try {
    const confirmEmail = req.body?.confirmEmail;

    if (
      typeof confirmEmail !== "string" ||
      !confirmEmail.trim() ||
      confirmEmail.trim().length > 254
    ) {
      return res.status(400).json({
        success: false,
        message: "confirmEmail is required and must match the target account email.",
      });
    }

    if (String(req.params.id) === String(req.user.id)) {
      return res.status(400).json({
        success: false,
        message: "You cannot delete your own account.",
      });
    }

    const result = await deleteUserAccount(prisma, {
      targetUserId: req.params.id,
      actorId: req.user.id,
      confirmEmail,
      preventSelfDelete: true,
    });

    if (result.outcome === "self_delete") {
      return res.status(400).json({
        success: false,
        message: "You cannot delete your own account.",
      });
    }

    if (result.outcome === "not_found") {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    if (result.outcome === "confirmation_mismatch") {
      return res.status(400).json({
        success: false,
        message: "Confirmation email does not match the target account email.",
      });
    }

    if (result.outcome === "last_admin") {
      return res.status(409).json({
        success: false,
        message: "At least one admin account is required.",
      });
    }

    logger.info(
      {
        action: "admin.user.deleted",
        actorId: req.user.id,
        targetUserId: req.params.id,
        targetRole: result.previousRole,
        requestId: req.id,
      },
      "Admin deleted user account"
    );

    return res.status(200).json({
      success: true,
      message: "User account deleted successfully.",
      data: {
        user: result.user,
      },
    });
  } catch (error) {
    if (error?.code === "P2034") {
      return res.status(409).json({
        success: false,
        message: "Account deletion conflicted with another change. Please retry.",
      });
    }

    logger.error(
      {
        err: error,
        requestId: req.id,
      },
      "Admin delete user error"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to delete user account.",
    });
  }
}

/* =========================================================
   ADMIN SUMMARY

   GET /api/admin/summary
========================================================= */

export async function getAdminSummary(req, res) {
  try {
    const [
      totalUsers,
      adminUsers,
      verifiedUsers,
      totalDatasets,
      totalCustomers,
      totalOrders,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({
        where: {
          role: {
            equals: ROLES.ADMIN,
            mode: "insensitive",
          },
        },
      }),
      prisma.user.count({
        where: {
          isVerified: true,
        },
      }),
      prisma.dataset.count(),
      prisma.customer.count(),
      prisma.order.count(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        users: {
          total: totalUsers,
          admins: adminUsers,
          standardUsers: Math.max(0, totalUsers - adminUsers),
          verified: verifiedUsers,
          unverified: Math.max(0, totalUsers - verifiedUsers),
        },
        records: {
          datasets: totalDatasets,
          customers: totalCustomers,
          orders: totalOrders,
        },
      },
    });
  } catch (error) {
    logger.error(
      {
        err: error,
        requestId: req.id,
      },
      "Admin summary error"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to load admin summary.",
    });
  }
}

/* =========================================================
   ADMIN PLATFORM MONITORING OVERVIEW

   GET /api/admin/monitoring/overview

   Aggregate-only model health, drift, and monitoring
   notification counts across accounts. No per-user or
   customer records are returned.
========================================================= */

export async function getAdminMonitoringOverview(req, res) {
  try {
    const overview = await buildAdminMonitoringOverview();

    return res.status(200).json({
      success: true,
      data: overview,
    });
  } catch (error) {
    logger.error(
      {
        err: error,
        requestId: req.id,
      },
      "Admin monitoring overview error"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to load platform monitoring overview.",
    });
  }
}
