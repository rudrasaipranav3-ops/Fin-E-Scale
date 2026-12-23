import { normalizeRole, ROLES } from "../lib/roles.js";
import {
  ADMIN_USER_SELECT,
  sanitizeManagedUser,
} from "./user-role.service.js";

/*
 * Normalize an email typed by an administrator for destructive confirmation.
 * Comparison is case-insensitive and whitespace-tolerant, matching how user
 * emails are matched elsewhere in the admin surface.
 */
export function normalizeConfirmationEmail(value) {
  return typeof value === "string"
    ? value.trim().toLowerCase()
    : "";
}

/*
 * Permanently delete a user account inside a serializable transaction.
 *
 * Returns a structured outcome so the HTTP controller can map expected states
 * to safe responses without relying on thrown errors. Cascade deletes remove
 * the account's owned datasets, customers, products, orders, analytics,
 * notifications, settings, and reset OTP records via the existing schema
 * relations; no schema migration is required.
 */
export async function deleteUserAccount(
  prisma,
  {
    targetUserId,
    actorId = null,
    confirmEmail,
    preventSelfDelete = false,
  }
) {
  if (
    preventSelfDelete &&
    actorId &&
    String(actorId) === String(targetUserId)
  ) {
    return { outcome: "self_delete" };
  }

  const normalizedConfirmation = normalizeConfirmationEmail(confirmEmail);

  return prisma.$transaction(
    async (tx) => {
      const target = await tx.user.findUnique({
        where: {
          id: targetUserId,
        },
        select: ADMIN_USER_SELECT,
      });

      if (!target) {
        return { outcome: "not_found" };
      }

      const targetRole = normalizeRole(target.role) || ROLES.USER;

      if (
        !normalizedConfirmation ||
        normalizedConfirmation !== normalizeConfirmationEmail(target.email)
      ) {
        return {
          outcome: "confirmation_mismatch",
          previousRole: targetRole,
          user: sanitizeManagedUser(target),
        };
      }

      if (targetRole === ROLES.ADMIN) {
        const adminCount = await tx.user.count({
          where: {
            role: {
              equals: ROLES.ADMIN,
              mode: "insensitive",
            },
          },
        });

        if (adminCount <= 1) {
          return {
            outcome: "last_admin",
            previousRole: targetRole,
            user: sanitizeManagedUser(target),
          };
        }
      }

      await tx.user.delete({
        where: {
          id: targetUserId,
        },
      });

      return {
        outcome: "deleted",
        previousRole: targetRole,
        user: sanitizeManagedUser(target),
      };
    },
    {
      isolationLevel: "Serializable",
    }
  );
}
