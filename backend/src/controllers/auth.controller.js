import bcrypt from "bcryptjs";
import crypto from "crypto";
import { sendPasswordResetOtp } from "../lib/email.js";
import logger from "../lib/logger.js";
import prisma from "../lib/prisma.js";
import { normalizeRole, ROLES } from "../lib/roles.js";
import {
  clearAuthCookie,
  createSessionToken,
  setAuthCookie,
} from "../lib/auth-session.js";
import {
  DEFAULT_THEME_PREFERENCE,
  clearThemeCookie,
  setThemeCookie,
} from "../lib/theme-cookie.js";
import { getUserThemePreference } from "../services/settings.service.js";
import { deleteUserAccount } from "../services/user-account.service.js";
import {
  buildAccountExport,
  buildAccountExportFilename,
} from "../services/account-export.service.js";

/* =========================================================
   PASSWORD POLICY
========================================================= */

const MAX_PASSWORD_LENGTH = 128;

function clearSessionCookies(res) {
  clearAuthCookie(res);
  clearThemeCookie(res);
}

/* =========================================================
   PUBLIC USER OBJECT
========================================================= */

/**
 * Never expose passwordHash to the frontend.
 */
function sanitizeUser(user) {
  return {
    id: user.id,

    name: user.name,

    email: user.email,

    role: normalizeRole(user.role) || ROLES.USER,

    isVerified:
      user.isVerified,

    createdAt:
      user.createdAt,
  };
}

/* =========================================================
   EMAIL NORMALIZATION
========================================================= */

function normalizeEmail(email) {
  return email
    .trim()
    .toLowerCase();
}

/* =========================================================
   EMAIL VALIDATION
========================================================= */

function isValidEmail(email) {
  if (typeof email !== "string" || email.length > 254) {
    return false;
  }

  const atIndex = email.indexOf("@");

  if (
    atIndex <= 0 ||
    atIndex !== email.lastIndexOf("@") ||
    atIndex === email.length - 1
  ) {
    return false;
  }

  const localPart = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);

  if (
    !localPart ||
    !domain ||
    /\s/.test(localPart) ||
    /\s/.test(domain) ||
    domain.startsWith(".") ||
    domain.endsWith(".") ||
    !domain.includes(".")
  ) {
    return false;
  }

  return true;
}

/* =========================================================
   REGISTER

   POST /api/auth/register
========================================================= */

export const register = async (
  req,
  res
) => {
  try {
    /* =====================================================
       READ REQUEST
    ===================================================== */

    const {
      name,
      email,
      password,
    } = req.body || {};

    /* =====================================================
       REQUIRED FIELDS
    ===================================================== */

    if (
      !name ||
      !email ||
      !password
    ) {
      return res.status(400).json({
        success: false,

        authenticated: false,

        message:
          "Name, email and password are required.",
      });
    }

    /* =====================================================
       TYPE VALIDATION
    ===================================================== */

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        success: false,

        authenticated: false,

        message:
          "Invalid registration data.",
      });
    }

    /* =====================================================
       NORMALIZE INPUT
    ===================================================== */

    const normalizedName =
      name.trim();

    const normalizedEmail =
      normalizeEmail(email);

    /* =====================================================
       NAME VALIDATION
    ===================================================== */

    if (
      normalizedName.length < 2
    ) {
      return res.status(400).json({
        success: false,

        authenticated: false,

        message:
          "Name must contain at least 2 characters.",
      });
    }

    /* =====================================================
       EMAIL VALIDATION
    ===================================================== */

    if (
      !isValidEmail(
        normalizedEmail
      )
    ) {
      return res.status(400).json({
        success: false,

        authenticated: false,

        message:
          "Please enter a valid email address.",
      });
    }

    /* =====================================================
       PASSWORD VALIDATION
    ===================================================== */

    if (
      password.length < 8
    ) {
      return res.status(400).json({
        success: false,

        authenticated: false,

        message:
          "Password must contain at least 8 characters.",
      });
    }

    if (
      password.length > MAX_PASSWORD_LENGTH
    ) {
      return res.status(400).json({
        success: false,

        authenticated: false,

        message:
          "Password must contain 128 characters or fewer.",
      });
    }

    /* =====================================================
       CHECK EXISTING USER
    ===================================================== */

    const existingUser =
      await prisma.user.findUnique({
        where: {
          email:
            normalizedEmail,
        },

        select: {
          id: true,
        },
      });

    if (existingUser) {
      return res.status(409).json({
        success: false,

        authenticated: false,

        message:
          "An account with this email already exists.",
      });
    }

    /* =====================================================
       HASH PASSWORD
    ===================================================== */

    const passwordHash =
      await bcrypt.hash(
        password,
        12
      );

    /* =====================================================
       CREATE USER
    ===================================================== */

    const user =
      await prisma.user.create({
        data: {
          name:
            normalizedName,

          email:
            normalizedEmail,

          passwordHash,

          /*
           * Email/OTP verification has not
           * been implemented yet.
           *
           * Change this to false when
           * verification is added.
           */
          isVerified: true,

          role: ROLES.USER,
        },

        select: {
          id: true,

          name: true,

          email: true,

          role: true,

          isVerified: true,

          createdAt: true,
        },
      });

    /* =====================================================
       CREATE SESSION TOKEN
    ===================================================== */

    const token =
      createSessionToken({
        ...user,
        passwordHash,
      });

    /* =====================================================
       SET HTTPONLY COOKIE
    ===================================================== */

    setAuthCookie(res, token);
    setThemeCookie(res, DEFAULT_THEME_PREFERENCE);

    /* =====================================================
       RESPONSE
    ===================================================== */

    return res.status(201).json({
      success: true,

      authenticated: true,

      message:
        "Account created successfully.",

      user:
        sanitizeUser(user),
    });
  } catch (error) {
    console.error(
      "Registration error:",
      error
    );

    /* =====================================================
       PRISMA UNIQUE CONSTRAINT

       Handles simultaneous registration
       requests for the same email.
    ===================================================== */

    if (
      error?.code === "P2002"
    ) {
      return res.status(409).json({
        success: false,

        authenticated: false,

        message:
          "An account with this email already exists.",
      });
    }

    return res.status(500).json({
      success: false,

      authenticated: false,

      message:
        "Unable to create account.",
    });
  }
};

/* =========================================================
   LOGIN

   POST /api/auth/login
========================================================= */

export const login = async (
  req,
  res
) => {
  try {
    /* =====================================================
       READ REQUEST
    ===================================================== */

    const {
      email,
      password,
    } = req.body || {};

    /* =====================================================
       REQUIRED FIELDS
    ===================================================== */

    if (
      !email ||
      !password
    ) {
      return res.status(400).json({
        success: false,

        authenticated: false,

        message:
          "Email and password are required.",
      });
    }

    /* =====================================================
       TYPE VALIDATION
    ===================================================== */

    if (
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        success: false,

        authenticated: false,

        message:
          "Invalid login data.",
      });
    }

    /* =====================================================
       NORMALIZE EMAIL
    ===================================================== */

    const normalizedEmail =
      normalizeEmail(email);

    /* =====================================================
       FIND USER
    ===================================================== */

    const user =
      await prisma.user.findUnique({
        where: {
          email:
            normalizedEmail,
        },
      });

    /*
     * Keep the same error message for
     * unknown email and wrong password.
     *
     * This reduces account enumeration.
     */

    if (!user) {
      return res.status(401).json({
        success: false,

        authenticated: false,

        message:
          "Invalid email or password.",
      });
    }

    /* =====================================================
       VERIFY PASSWORD
    ===================================================== */

    const validPassword =
      await bcrypt.compare(
        password,
        user.passwordHash
      );

    if (!validPassword) {
      return res.status(401).json({
        success: false,

        authenticated: false,

        message:
          "Invalid email or password.",
      });
    }

    /* =====================================================
       VERIFY ACCOUNT
    ===================================================== */

    if (!user.isVerified) {
      return res.status(403).json({
        success: false,

        authenticated: false,

        message:
          "Please verify your account before logging in.",
      });
    }

    /* =====================================================
       CREATE JWT
    ===================================================== */

    const token =
      createSessionToken(user);

    const themePreference = await getUserThemePreference(user.id);

    /* =====================================================
       STORE JWT IN HTTPONLY COOKIE
    ===================================================== */

    setAuthCookie(res, token);
    setThemeCookie(res, themePreference);

    /* =====================================================
       RESPONSE
    ===================================================== */

    return res.status(200).json({
      success: true,

      authenticated: true,

      message:
        "Login successful.",

      user:
        sanitizeUser(user),
    });
  } catch (error) {
    console.error(
      "Login error:",
      error
    );

    return res.status(500).json({
      success: false,

      authenticated: false,

      message:
        "Unable to login.",
    });
  }
};

/* =========================================================
   CURRENT AUTHENTICATED USER

   GET /api/auth/me
========================================================= */

export const me = async (
  req,
  res
) => {
  try {
    /* =====================================================
       AUTH MIDDLEWARE CHECK
    ===================================================== */

    if (!req.user) {
      return res.status(401).json({
        success: false,

        authenticated: false,

        user: null,

        message:
          "Authentication required.",
      });
    }

    /*
     * Supports:
     *
     * req.user.userId
     *
     * and
     *
     * req.user.id
     */

    const userId =
      req.user.userId ||
      req.user.id;

    if (!userId) {
      return res.status(401).json({
        success: false,

        authenticated: false,

        user: null,

        message:
          "Invalid authentication session.",
      });
    }

    /* =====================================================
       LOAD CURRENT USER
    ===================================================== */

    const user =
      await prisma.user.findUnique({
        where: {
          id: userId,
        },

        select: {
          id: true,

          name: true,

          email: true,

          role: true,

          isVerified: true,

          createdAt: true,
        },
      });

    /* =====================================================
       USER DELETED / SESSION STALE
    ===================================================== */

    if (!user) {
      clearAuthCookie(res);
      clearThemeCookie(res);

      return res.status(401).json({
        success: false,

        authenticated: false,

        user: null,

        message:
          "User account no longer exists.",
      });
    }

    /* =====================================================
       ACCOUNT VERIFICATION
    ===================================================== */

    if (!user.isVerified) {
      return res.status(403).json({
        success: false,

        authenticated: false,

        user: null,

        message:
          "Account verification required.",
      });
    }

    /* =====================================================
       SESSION VALID
    ===================================================== */

    return res.status(200).json({
      success: true,

      authenticated: true,

      user:
        sanitizeUser(user),
    });
  } catch (error) {
    console.error(
      "Get current user error:",
      error
    );

    return res.status(500).json({
      success: false,

      authenticated: false,

      user: null,

      message:
        "Unable to retrieve authenticated user.",
    });
  }
};

/* =========================================================
   LOGOUT

   POST /api/auth/logout
========================================================= */

export const logout = async (
  req,
  res
) => {
  try {
    /* =====================================================
       CLEAR AUTHENTICATION COOKIE
    ===================================================== */

    clearAuthCookie(res);
    clearThemeCookie(res);

    return res.status(200).json({
      success: true,

      authenticated: false,

      message:
        "Logged out successfully.",
    });
  } catch (error) {
    console.error(
      "Logout error:",
      error
    );

    return res.status(500).json({
      success: false,

      authenticated: false,

      message:
        "Unable to logout.",
    });
  }
};

export async function forgotPassword(req, res) {
  try {
    const { email } = req.body;

    if (!email || typeof email !== "string") {
      return res.status(400).json({
        success: false,
        message: "Email is required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: {
        email: normalizedEmail,
      },
    });

    // Do not reveal whether an account exists.
    if (!user) {
      return res.status(200).json({
        success: true,
        message:
          "If an account exists with this email, an OTP has been sent.",
      });
    }

    // Invalidate previous unused OTPs.
    await prisma.passwordResetOtp.updateMany({
      where: {
        userId: user.id,
        used: false,
      },
      data: {
        used: true,
      },
    });

    const otp = crypto
      .randomInt(100000, 1000000)
      .toString();

    const otpHash = crypto
      .createHash("sha256")
      .update(otp)
      .digest("hex");

    await prisma.passwordResetOtp.create({
      data: {
        userId: user.id,
        otpHash,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        attempts: 0,
        verified: false,
        used: false,
      },
    });

    await sendPasswordResetOtp({
      email: normalizedEmail,
      otp,
    });

    return res.status(200).json({
      success: true,
      message: "Password reset OTP sent to your email.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to send password reset OTP.",
    });
  }
}

export async function verifyResetOtp(req, res) {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: "Email and OTP are required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: {
        email: normalizedEmail,
      },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid OTP.",
      });
    }

    const resetOtp = await prisma.passwordResetOtp.findFirst({
      where: {
        userId: user.id,
        used: false,
        expiresAt: {
          gt: new Date(),
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    if (!resetOtp) {
      return res.status(400).json({
        success: false,
        message: "OTP has expired or is invalid.",
      });
    }

    if (resetOtp.attempts >= 5) {
      return res.status(429).json({
        success: false,
        message: "Too many OTP attempts. Request a new OTP.",
      });
    }

    const otpHash = crypto
      .createHash("sha256")
      .update(otp.toString())
      .digest("hex");

    if (otpHash !== resetOtp.otpHash) {
      await prisma.passwordResetOtp.update({
        where: {
          id: resetOtp.id,
        },
        data: {
          attempts: {
            increment: 1,
          },
        },
      });

      return res.status(400).json({
        success: false,
        message: "Invalid OTP.",
      });
    }

    await prisma.passwordResetOtp.update({
      where: {
        id: resetOtp.id,
      },
      data: {
        verified: true,
      },
    });

    return res.status(200).json({
      success: true,
      message: "OTP verified successfully.",
    });
  } catch (error) {
    console.error("Verify reset OTP error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to verify OTP.",
    });
  }
}

export async function resetPassword(req, res) {
  try {
    const {
      email,
      otp,
      newPassword,
    } = req.body || {};

    if (!email || !otp || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Email, OTP and new password are required.",
      });
    }

    if (
      typeof email !== "string" ||
      typeof otp !== "string" ||
      typeof newPassword !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid password reset data.",
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters.",
      });
    }

    if (newPassword.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        message: "Password must contain 128 characters or fewer.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: {
        email: normalizedEmail,
      },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid password reset request.",
      });
    }

    const resetOtp = await prisma.passwordResetOtp.findFirst({
      where: {
        userId: user.id,
        used: false,
        verified: true,
        expiresAt: {
          gt: new Date(),
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    if (!resetOtp) {
      return res.status(400).json({
        success: false,
        message: "OTP verification is required.",
      });
    }

    const otpHash = crypto
      .createHash("sha256")
      .update(otp.toString())
      .digest("hex");

    if (otpHash !== resetOtp.otpHash) {
      return res.status(400).json({
        success: false,
        message: "Invalid password reset request.",
      });
    }

    const passwordHash = await bcrypt.hash(
      newPassword,
      12
    );

    await prisma.$transaction([
      prisma.user.update({
        where: {
          id: user.id,
        },
        data: {
          passwordHash,
        },
      }),

      prisma.passwordResetOtp.updateMany({
        where: {
          userId: user.id,
          used: false,
        },
        data: {
          used: true,
        },
      }),
    ]);

    logger.info(
      {
        action: "auth.password.reset",
        userId: user.id,
        sessionsRevoked: true,
        requestId: req.id,
      },
      "Password reset completed"
    );

    return res.status(200).json({
      success: true,
      message:
        "Password reset successfully. All existing sessions have been signed out. You can now log in.",
    });
  } catch (error) {
    console.error("Reset password error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to reset password.",
    });
  }
}

/* =========================================================
   CHANGE PASSWORD

   POST /api/auth/change-password
========================================================= */

export async function changePassword(req, res) {
  try {
    /* =====================================================
       REQUIRE AUTHENTICATED USER
    ===================================================== */

    const userId =
      req.user.userId ||
      req.user.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication session.",
      });
    }

    /* =====================================================
       READ REQUEST
    ===================================================== */

    const {
      currentPassword,
      newPassword,
    } = req.body || {};

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Current password and new password are required.",
      });
    }

    if (
      typeof currentPassword !== "string" ||
      typeof newPassword !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid password data.",
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 8 characters.",
      });
    }

    if (newPassword.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        message: "New password must contain 128 characters or fewer.",
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message:
          "New password must be different from your current password.",
      });
    }

    /* =====================================================
       LOAD USER
    ===================================================== */

    const user = await prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        passwordHash: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    /* =====================================================
       VERIFY CURRENT PASSWORD
    ===================================================== */

    const currentPasswordValid = await bcrypt.compare(
      currentPassword,
      user.passwordHash
    );

    if (!currentPasswordValid) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect.",
      });
    }

    /* =====================================================
       HASH AND SAVE NEW PASSWORD
    ===================================================== */

    const passwordHash = await bcrypt.hash(
      newPassword,
      12
    );

    await prisma.$transaction([
      prisma.user.update({
        where: {
          id: user.id,
        },
        data: {
          passwordHash,
        },
      }),

      /*
       * Invalidate any pending password-reset OTPs so a previously requested
       * reset code cannot be used after the password has been changed.
       */
      prisma.passwordResetOtp.updateMany({
        where: {
          userId: user.id,
          used: false,
        },
        data: {
          used: true,
        },
      }),
    ]);

    logger.info(
      {
        action: "auth.password.changed",
        userId: user.id,
        sessionsRevoked: true,
        requestId: req.id,
      },
      "Password changed"
    );

    /*
     * The password hash changed, so all previously issued session tokens are
     * now stale. Reissue a fresh session cookie for the current device while
     * other devices are signed out on their next request.
     */
    const token = createSessionToken({
      ...user,
      passwordHash,
    });

    setAuthCookie(res, token);

    return res.status(200).json({
      success: true,
      message:
        "Password changed successfully. Other sessions have been signed out.",
    });
  } catch (error) {
    console.error("Change password error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to change password.",
    });
  }
}

/* =========================================================
   DELETE OWN ACCOUNT

   DELETE /api/auth/account

   Requires the current password and an exact email
   confirmation. Cascade deletion and last-admin protection
   are shared with the admin deletion service.
========================================================= */

export async function deleteOwnAccount(req, res) {
  try {
    const userId = req.user?.userId || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        authenticated: false,
        message: "Authentication required.",
      });
    }

    const { currentPassword, confirmEmail } = req.body || {};

    if (!currentPassword || !confirmEmail) {
      return res.status(400).json({
        success: false,
        message:
          "Current password and confirmation email are required.",
      });
    }

    if (
      typeof currentPassword !== "string" ||
      typeof confirmEmail !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid account deletion data.",
      });
    }

    if (currentPassword.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        message:
          "Current password must contain 128 characters or fewer.",
      });
    }

    if (!confirmEmail.trim() || confirmEmail.trim().length > 254) {
      return res.status(400).json({
        success: false,
        message:
          "confirmEmail is required and must match your account email.",
      });
    }

    const user = await prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        email: true,
        passwordHash: true,
      },
    });

    if (!user) {
      clearSessionCookies(res);

      return res.status(401).json({
        success: false,
        authenticated: false,
        message: "User account not found.",
      });
    }

    const currentPasswordValid = await bcrypt.compare(
      currentPassword,
      user.passwordHash
    );

    if (!currentPasswordValid) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect.",
      });
    }

    const result = await deleteUserAccount(prisma, {
      targetUserId: user.id,
      actorId: user.id,
      confirmEmail,
    });

    if (result.outcome === "not_found") {
      clearSessionCookies(res);

      return res.status(401).json({
        success: false,
        authenticated: false,
        message: "User account not found.",
      });
    }

    if (result.outcome === "confirmation_mismatch") {
      return res.status(400).json({
        success: false,
        message:
          "Confirmation email does not match your account email.",
      });
    }

    if (result.outcome === "last_admin") {
      return res.status(409).json({
        success: false,
        message: "At least one admin account is required.",
      });
    }

    clearSessionCookies(res);

    logger.info(
      {
        action: "auth.account.deleted",
        userId: user.id,
        targetRole: result.previousRole,
        requestId: req.id,
      },
      "User deleted own account"
    );

    return res.status(200).json({
      success: true,
      authenticated: false,
      message: "Account deleted successfully.",
    });
  } catch (error) {
    if (error?.code === "P2034") {
      return res.status(409).json({
        success: false,
        message:
          "Account deletion conflicted with another change. Please retry.",
      });
    }

    logger.error(
      {
        err: error,
        requestId: req.id,
      },
      "Delete account error"
    );

    return res.status(500).json({
      success: false,
      authenticated: false,
      message: "Unable to delete account.",
    });
  }
}

/* =========================================================
   EXPORT OWN ACCOUNT DATA

   GET /api/auth/account/export

   Returns a downloadable JSON snapshot scoped strictly
   to the signed-in user. Password hashes and reset OTP
   records are never selected or serialized.
========================================================= */

export async function exportOwnAccount(req, res) {
  try {
    const userId = req.user?.userId || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        authenticated: false,
        message: "Authentication required.",
      });
    }

    const exportedAt = new Date();
    const exportData = await buildAccountExport(prisma, userId, {
      exportedAt,
    });

    if (!exportData) {
      clearSessionCookies(res);

      return res.status(401).json({
        success: false,
        authenticated: false,
        message: "Authentication required.",
      });
    }

    const filename = buildAccountExportFilename(exportedAt);

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${filename}"`
    );
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    logger.info(
      {
        action: "auth.account.exported",
        userId,
        requestId: req.id,
      },
      "User exported own account data"
    );

    return res.status(200).send(JSON.stringify(exportData, null, 2));
  } catch (error) {
    logger.error(
      {
        err: error,
        requestId: req.id,
      },
      "Export account data error"
    );

    return res.status(500).json({
      success: false,
      authenticated: false,
      message: "Unable to export account data.",
    });
  }
}
