import { normalizeRole, ROLES } from "../lib/roles.js";
import logger from "../lib/logger.js";

/* =========================================================
   ROLE-BASED ACCESS CONTROL MIDDLEWARE

   Must run after `authenticate`, which loads the current
   user (including role) from PostgreSQL. The role claim in
   the JWT is informational only and is never trusted for
   authorization decisions.
========================================================= */

export function requireRole(...allowedRoles) {
  const allowed = new Set(
    allowedRoles.map((role) => normalizeRole(role))
  );

  return function authorizeRole(req, res, next) {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        authenticated: false,
        message: "Authentication required.",
      });
    }

    const currentRole = normalizeRole(req.user.role) || ROLES.USER;

    if (!allowed.has(currentRole)) {
      logger.warn(
        {
          userId: req.user.id,
          role: currentRole,
          method: req.method,
          path: req.originalUrl,
          requestId: req.id,
        },
        "Role authorization denied"
      );

      return res.status(403).json({
        success: false,
        message: "Admin access required.",
      });
    }

    return next();
  };
}

export function requireAdmin(req, res, next) {
  return requireRole(ROLES.ADMIN)(req, res, next);
}
