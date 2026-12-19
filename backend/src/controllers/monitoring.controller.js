import logger from "../lib/logger.js";
import { buildModelMonitoringOverview } from "../services/model-monitoring.service.js";

/* =========================================================
   GET MODEL MONITORING OVERVIEW

   GET /api/monitoring/overview

   Read-only, user-scoped snapshot computed from persisted
   ML outputs, the active dataset, and recent order windows.
========================================================= */

export async function getMonitoringOverview(req, res) {
  const userId = req.user?.id || req.user?.userId;

  if (!userId) {
    return res.status(401).json({
      success: false,
      authenticated: false,
      message: "Authentication required.",
    });
  }

  try {
    const overview = await buildModelMonitoringOverview({ userId });

    return res.status(200).json({
      success: true,
      data: overview,
    });
  } catch (error) {
    logger.error(
      {
        err: error,
        requestId: req.id,
      },
      "Model monitoring overview error"
    );

    return res.status(500).json({
      success: false,
      message: "Unable to load model monitoring overview.",
    });
  }
}
