/**
 * =========================================================
 * PRODUCT RECOMMENDATION CONTROLLER
 * =========================================================
 *
 * This module is the public entry point for product
 * recommendations.
 *
 * The recommendation pipeline itself lives in
 * analytics.controller.js because it shares the Prisma
 * client, the ML-service client, dataset resolution and
 * validation helpers with the other analytics pipelines
 * (segmentation, churn, CLV, market basket, forecasting).
 *
 * Keeping the implementation in one place avoids two
 * diverging copies of the pipeline. Earlier revisions of
 * this file contained a standalone copy that:
 *
 *   - read Prisma from req.app.locals.prisma (never set
 *     by server.js, so it always returned a 500)
 *   - used fields that do not exist on the Prisma models
 *     (customerId, customerName, order.productId, ...)
 *   - required axios, which is not a backend dependency
 *   - used CommonJS require/module.exports in an ESM
 *     project ("type": "module")
 *   - was not scoped by authenticated userId
 *
 * All of those issues are resolved by delegating to the
 * tested implementation below.
 *
 * Route:
 *   POST /api/analytics/recommendations/run
 */

export { runProductRecommendations } from "./analytics.controller.js";
