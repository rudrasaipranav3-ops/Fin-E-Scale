import crypto from "node:crypto";

import jwt from "jsonwebtoken";

import { normalizeRole, ROLES } from "./roles.js";

/* =========================================================
   AUTH SESSION HELPERS

   Sessions are stateless HttpOnly JWT cookies. Every token
   includes a credentialVersion derived from the current
   password hash so password changes and password resets
   invalidate previously issued cookies without a schema
   migration or server-side session store.
========================================================= */

export const AUTH_COOKIE_NAME = "auth_token";

export const AUTH_COOKIE_MAX_AGE =
  24 * 60 * 60 * 1000; // 24 hours

export const AUTH_JWT_EXPIRES_IN = "24h";

/* =========================================================
   COOKIE OPTIONS
========================================================= */

/**
 * Cookie configuration used when creating
 * the authentication session.
 */
export function getCookieOptions() {
  const isProduction =
    process.env.NODE_ENV === "production";

  return {
    /*
     * Prevent JavaScript running in the browser
     * from accessing the authentication token.
     */
    httpOnly: true,

    /*
     * Production cookies require HTTPS.
     */
    secure: isProduction,

    /*
     * Production is served same-origin through Vercel /api rewrites, so
     * SameSite=Lax works in every environment. Lax prevents cross-site
     * state-changing requests from carrying the session cookie, adding
     * browser-level CSRF protection on top of the Origin/Referer guard.
     */
    sameSite: "lax",

    /*
     * Session lifetime: 24 hours.
     */
    maxAge: AUTH_COOKIE_MAX_AGE,

    /*
     * Cookie is available across all
     * backend API routes.
     */
    path: "/",
  };
}

/**
 * clearCookie should use the same cookie
 * scope/security configuration used when
 * creating the cookie. maxAge is omitted.
 */
export function getClearCookieOptions() {
  const {
    maxAge,
    ...options
  } = getCookieOptions();

  return options;
}

/* =========================================================
   JWT SECRET
========================================================= */

export function getJwtSecret() {
  const secret =
    process.env.JWT_SECRET;

  if (!secret) {
    throw new Error(
      "JWT_SECRET is not configured."
    );
  }

  return secret;
}

/* =========================================================
   CREDENTIAL VERSION
========================================================= */

/**
 * Derive a stable, non-reversible fingerprint from the current password hash.
 * Any password change or reset produces a different hash and therefore a
 * different fingerprint, invalidating all already-issued session tokens.
 */
export function createCredentialVersion(passwordHash) {
  if (
    typeof passwordHash !== "string" ||
    passwordHash.length === 0
  ) {
    throw new Error(
      "Cannot derive a session credential version without a password hash."
    );
  }

  return crypto
    .createHmac("sha256", getJwtSecret())
    .update(passwordHash)
    .digest("hex");
}

export function isValidCredentialVersion(
  tokenCredentialVersion,
  passwordHash
) {
  if (
    typeof tokenCredentialVersion !== "string" ||
    tokenCredentialVersion.length === 0 ||
    typeof passwordHash !== "string" ||
    passwordHash.length === 0
  ) {
    return false;
  }

  let expected;

  try {
    expected = createCredentialVersion(passwordHash);
  } catch {
    return false;
  }

  const actualBuffer = Buffer.from(
    tokenCredentialVersion,
    "utf8"
  );

  const expectedBuffer = Buffer.from(
    expected,
    "utf8"
  );

  if (actualBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(
    actualBuffer,
    expectedBuffer
  );
}

/* =========================================================
   CREATE JWT
========================================================= */

export function createSessionToken(user) {
  if (!user?.id || !user?.passwordHash) {
    throw new Error(
      "Cannot create a session token without user credentials."
    );
  }

  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      role: normalizeRole(user.role) || ROLES.USER,
      credentialVersion: createCredentialVersion(
        user.passwordHash
      ),
    },

    getJwtSecret(),

    {
      expiresIn:
        AUTH_JWT_EXPIRES_IN,
    }
  );
}

/* =========================================================
   COOKIE WRITERS
========================================================= */

export function setAuthCookie(res, token) {
  res.cookie(
    AUTH_COOKIE_NAME,
    token,
    getCookieOptions()
  );
}

export function clearAuthCookie(res) {
  res.clearCookie(
    AUTH_COOKIE_NAME,
    getClearCookieOptions()
  );
}
