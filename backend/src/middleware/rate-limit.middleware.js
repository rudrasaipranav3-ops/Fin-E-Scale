import { rateLimit } from "express-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/*
 * Tests must be deterministic and should never hit the limiter, so the
 * middleware is disabled when NODE_ENV=test. Limits can still be tuned per
 * environment through API_RATE_LIMIT and AUTH_RATE_LIMIT.
 */
function shouldSkip() {
  return process.env.NODE_ENV === "test";
}

function limitMessage(message) {
  return {
    success: false,
    message,
  };
}

/*
 * Broad protection for the whole API surface. This catches abusive clients
 * without getting in the way of normal dashboard polling.
 */
export const apiRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: Number(process.env.API_RATE_LIMIT) || 600,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: shouldSkip,
  message: limitMessage(
    "Too many requests. Please try again in a few minutes."
  ),
});

/*
 * Authentication endpoints are the most attractive brute-force target.
 * Successful requests are not counted, so real users are unaffected.
 */
export const authRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: Number(process.env.AUTH_RATE_LIMIT) || 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: shouldSkip,
  skipSuccessfulRequests: true,
  message: limitMessage(
    "Too many authentication attempts. Please try again later."
  ),
});

/*
 * Login is stricter than registration or password reset because it is the
 * most frequently attacked endpoint.
 */
export const loginRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: Number(process.env.LOGIN_RATE_LIMIT) || 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: shouldSkip,
  skipSuccessfulRequests: true,
  message: limitMessage(
    "Too many login attempts. Please wait before trying again."
  ),
});
