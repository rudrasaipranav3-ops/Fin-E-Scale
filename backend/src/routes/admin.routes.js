import express from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { requireAdmin } from "../middleware/rbac.middleware.js";

import {
  deleteUser,
  getAdminMonitoringOverview,
  getAdminSummary,
  getUser,
  listUsers,
  updateUserRole,
} from "../controllers/admin.controller.js";

/* =========================================================
   ADMIN ROUTER

   Base:
   /api/admin

   Every route requires a valid session and an admin role
   loaded from the current database user.
========================================================= */

const router = express.Router();

router.use(authenticate);
router.use(requireAdmin);

router.get("/summary", getAdminSummary);

router.get("/monitoring/overview", getAdminMonitoringOverview);

router.get("/users", listUsers);

router.get("/users/:id", getUser);

router.patch("/users/:id/role", updateUserRole);

router.delete("/users/:id", deleteUser);

export default router;
