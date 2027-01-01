import express from "express";

import {
  register,
  login,
  me,
  logout,
  forgotPassword,
  verifyResetOtp,
  resetPassword,
  changePassword,
  deleteOwnAccount,
  exportOwnAccount,
} from "../controllers/auth.controller.js";

import {
  authenticate,
} from "../middleware/auth.middleware.js";

import {
  authRateLimiter,
  loginRateLimiter,
} from "../middleware/rate-limit.middleware.js";

const router = express.Router();

/* =========================================================
   PUBLIC AUTHENTICATION ROUTES
========================================================= */

router.post(
  "/register",
  authRateLimiter,
  register
);

router.post(
  "/login",
  loginRateLimiter,
  login
);

/* =========================================================
   PASSWORD RESET ROUTES
========================================================= */

router.post(
  "/forgot-password",
  authRateLimiter,
  forgotPassword
);

router.post(
  "/verify-reset-otp",
  authRateLimiter,
  verifyResetOtp
);

router.post(
  "/reset-password",
  authRateLimiter,
  resetPassword
);

/* =========================================================
   PROTECTED AUTHENTICATION ROUTES
========================================================= */

router.get(
  "/me",
  authenticate,
  me
);

router.post(
  "/change-password",
  authenticate,
  authRateLimiter,
  changePassword
);

router.get(
  "/account/export",
  authenticate,
  authRateLimiter,
  exportOwnAccount
);

router.delete(
  "/account",
  authenticate,
  authRateLimiter,
  deleteOwnAccount
);

/* =========================================================
   LOGOUT
========================================================= */

router.post(
  "/logout",
  logout
);

export default router;