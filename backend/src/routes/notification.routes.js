import express from "express";

import {
  getNotifications,
  NotificationQueryError,
  parseNotificationListQuery,
  parseNotificationRetentionQuery,
  createNotification,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  clearReadNotifications,
  deleteNotification,
} from "../controllers/notification.controller.js";

import {
  authenticate,
} from "../middleware/auth.middleware.js";

const router = express.Router();

/* =========================================================
   AUTHENTICATION
========================================================= */

router.use(authenticate);

/* =========================================================
   GET NOTIFICATIONS
   GET /api/notifications
========================================================= */

router.get(
  "/",
  async (req, res, next) => {
    try {
      const parsedQuery =
        parseNotificationListQuery(
          req.query
        );

      if (!parsedQuery.ok) {
        return res.status(400).json({
          success: false,
          message: parsedQuery.message,
        });
      }

      const result =
        await getNotifications(
          req.user.id,
          parsedQuery.options
        );

      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      if (error instanceof NotificationQueryError) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      next(error);
    }
  }
);

/* =========================================================
   CREATE NOTIFICATION
   POST /api/notifications
========================================================= */

router.post(
  "/",
  async (req, res, next) => {
    try {
      const {
        type,
        priority,
        title,
        message,
        relatedDate,
        relatedMetric,
      } = req.body;

      const notification =
        await createNotification({
          userId: req.user.id,
          type,
          priority,
          title,
          message,
          relatedDate,
          relatedMetric,
        });

      return res.status(201).json({
        success: true,
        data: notification,
      });
    } catch (error) {
      next(error);
    }
  }
);

/* =========================================================
   MARK ALL AS READ
   PATCH /api/notifications/read-all
========================================================= */

router.patch(
  "/read-all",
  async (req, res, next) => {
    try {
      const result =
        await markAllNotificationsAsRead(
          req.user.id
        );

      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

/* =========================================================
   MARK ONE AS READ
   PATCH /api/notifications/:id/read
========================================================= */

router.patch(
  "/:id/read",
  async (req, res, next) => {
    try {
      const notification =
        await markNotificationAsRead(
          req.user.id,
          req.params.id
        );

      return res.status(200).json({
        success: true,
        data: notification,
      });
    } catch (error) {
      next(error);
    }
  }
);

/* =========================================================
   DELETE READ NOTIFICATIONS
   DELETE /api/notifications/read

   Defined before /:id so "read" is not treated as a
   notification identifier.
========================================================= */

router.delete(
  "/read",
  async (req, res, next) => {
    try {
      const parsedRetentionQuery =
        parseNotificationRetentionQuery(
          req.query
        );

      if (!parsedRetentionQuery.ok) {
        return res.status(400).json({
          success: false,
          message: parsedRetentionQuery.message,
        });
      }

      const result =
        await clearReadNotifications(
          req.user.id,
          parsedRetentionQuery.options
        );

      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      if (error instanceof NotificationQueryError) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      next(error);
    }
  }
);

/* =========================================================
   DELETE NOTIFICATION
   DELETE /api/notifications/:id
========================================================= */

router.delete(
  "/:id",
  async (req, res, next) => {
    try {
      const result =
        await deleteNotification(
          req.user.id,
          req.params.id
        );

      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;