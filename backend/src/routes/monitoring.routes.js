import express from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { getMonitoringOverview } from "../controllers/monitoring.controller.js";

/* =========================================================
   MODEL MONITORING ROUTER

   Base:
   /api/monitoring

   Every route requires a valid session and is scoped to
   the authenticated user's own datasets and model outputs.
========================================================= */

const router = express.Router();

router.use(authenticate);

router.get("/overview", getMonitoringOverview);

export default router;
