/*
 * Application role policy.
 *
 * User.role is a free-form string column for backward compatibility with the
 * existing schema, so roles are validated and normalized in the application
 * layer. Only the values in VALID_ROLES may be assigned via the API or the
 * bootstrap CLI.
 */

export const ROLES = Object.freeze({
  USER: "user",
  ADMIN: "admin",
});

export const VALID_ROLES = Object.freeze([
  ROLES.USER,
  ROLES.ADMIN,
]);

export function normalizeRole(role) {
  return typeof role === "string"
    ? role.trim().toLowerCase()
    : "";
}

export function isValidRole(role) {
  return VALID_ROLES.includes(normalizeRole(role));
}
