import {
  isValidRole,
  normalizeRole,
  ROLES,
  VALID_ROLES,
} from "../lib/roles.js";

/*
 * Only non-sensitive profile fields are selected and returned by admin
 * endpoints. passwordHash and password-reset OTP data must never leave the
 * backend.
 */
export const ADMIN_USER_SELECT = Object.freeze({
  id: true,
  name: true,
  email: true,
  role: true,
  isVerified: true,
  createdAt: true,
  updatedAt: true,
});

export function sanitizeManagedUser(user) {
  if (!user) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: normalizeRole(user.role) || ROLES.USER,
    isVerified: user.isVerified,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/*
 * Change a user's role inside a serializable transaction.
 *
 * Returns a structured outcome so HTTP controllers and the operator CLI share
 * the same last-admin protection without throwing for expected states.
 */
export async function updateUserRole(
  prisma,
  {
    targetUserId,
    newRole,
    actorId = null,
    preventSelfChange = false,
  }
) {
  const normalizedRole = normalizeRole(newRole);

  if (!isValidRole(normalizedRole)) {
    return { outcome: "invalid_role" };
  }

  if (
    preventSelfChange &&
    actorId &&
    String(actorId) === String(targetUserId)
  ) {
    return { outcome: "self_change" };
  }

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

      const previousRole = normalizeRole(target.role) || ROLES.USER;

      if (previousRole === normalizedRole) {
        return {
          outcome: "unchanged",
          previousRole,
          user: sanitizeManagedUser(target),
        };
      }

      if (
        previousRole === ROLES.ADMIN &&
        normalizedRole !== ROLES.ADMIN
      ) {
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
            previousRole,
            user: sanitizeManagedUser(target),
          };
        }
      }

      const updated = await tx.user.update({
        where: {
          id: targetUserId,
        },
        data: {
          role: normalizedRole,
        },
        select: ADMIN_USER_SELECT,
      });

      return {
        outcome: "updated",
        previousRole,
        user: sanitizeManagedUser(updated),
      };
    },
    {
      isolationLevel: "Serializable",
    }
  );
}
