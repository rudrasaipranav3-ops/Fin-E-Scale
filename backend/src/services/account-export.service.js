import { normalizeRole, ROLES } from "../lib/roles.js";

/*
 * Self-service account data export.
 *
 * Every query is scoped to the authenticated user's id, and every select
 * lists only portable, non-credential fields. Password hashes and password
 * reset OTP records are never selected, so they cannot be serialized into
 * the downloaded JSON.
 */

export const ACCOUNT_EXPORT_FORMAT_VERSION = 1;

const USER_SELECT = Object.freeze({
  id: true,
  name: true,
  email: true,
  role: true,
  isVerified: true,
  createdAt: true,
  updatedAt: true,
});

const SETTINGS_SELECT = Object.freeze({
  id: true,
  forecastAlerts: true,
  riskAlerts: true,
  recommendationAlerts: true,
  emailNotifications: true,
  theme: true,
  dashboardDensity: true,
  defaultForecastHorizon: true,
  defaultDateRange: true,
  createdAt: true,
  updatedAt: true,
});

const DATASET_SELECT = Object.freeze({
  id: true,
  name: true,
  originalName: true,
  description: true,
  fileName: true,
  rowCount: true,
  status: true,
  uploadedAt: true,
  updatedAt: true,
});

const CUSTOMER_SELECT = Object.freeze({
  id: true,
  externalId: true,
  name: true,
  email: true,
  phone: true,
  country: true,
  city: true,
  age: true,
  gender: true,
  totalOrders: true,
  totalSpent: true,
  averageOrderValue: true,
  lastPurchaseAt: true,
  createdAt: true,
  updatedAt: true,
  datasetId: true,
});

const PRODUCT_SELECT = Object.freeze({
  id: true,
  externalId: true,
  name: true,
  category: true,
  subCategory: true,
  description: true,
  price: true,
  cost: true,
  stock: true,
  brand: true,
  createdAt: true,
  updatedAt: true,
  datasetId: true,
});

const ORDER_SELECT = Object.freeze({
  id: true,
  externalId: true,
  orderDate: true,
  status: true,
  totalAmount: true,
  discount: true,
  shippingCost: true,
  paymentMethod: true,
  channel: true,
  createdAt: true,
  updatedAt: true,
  customerId: true,
  datasetId: true,
  items: {
    select: {
      id: true,
      quantity: true,
      unitPrice: true,
      discount: true,
      totalPrice: true,
      createdAt: true,
      productId: true,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
});

const SEGMENT_SELECT = Object.freeze({
  id: true,
  segmentName: true,
  clusterNumber: true,
  description: true,
  score: true,
  createdAt: true,
  updatedAt: true,
  customerId: true,
  datasetId: true,
});

const CHURN_SELECT = Object.freeze({
  id: true,
  churnProbability: true,
  riskLevel: true,
  predictedChurn: true,
  modelVersion: true,
  predictionDate: true,
  customerId: true,
  datasetId: true,
});

const CLV_SELECT = Object.freeze({
  id: true,
  predictedValue: true,
  confidenceScore: true,
  modelVersion: true,
  predictionDate: true,
  customerId: true,
  datasetId: true,
});

const RECOMMENDATION_SELECT = Object.freeze({
  id: true,
  score: true,
  algorithm: true,
  reason: true,
  generatedAt: true,
  customerId: true,
  productId: true,
  datasetId: true,
});

const MARKET_BASKET_SELECT = Object.freeze({
  id: true,
  algorithm: true,
  modelVersion: true,
  transactionCount: true,
  uniqueProductCount: true,
  frequentItemsetCount: true,
  associationRuleCount: true,
  averageConfidence: true,
  maximumLift: true,
  strongestRule: true,
  frequentItemsets: true,
  generatedAt: true,
  datasetId: true,
  rules: {
    select: {
      id: true,
      antecedent: true,
      consequent: true,
      support: true,
      confidence: true,
      lift: true,
    },
    orderBy: { id: "asc" },
  },
});

const FORECAST_SELECT = Object.freeze({
  id: true,
  forecastDate: true,
  predictedRevenue: true,
  expectedOrders: true,
  predictedOrders: true,
  predictedAOV: true,
  lowerBound: true,
  upperBound: true,
  mae: true,
  rmse: true,
  mape: true,
  wape: true,
  smape: true,
  evaluationDays: true,
  algorithm: true,
  modelVersion: true,
  generatedAt: true,
  datasetId: true,
});

const NOTIFICATION_SELECT = Object.freeze({
  id: true,
  type: true,
  priority: true,
  title: true,
  message: true,
  read: true,
  relatedDate: true,
  relatedMetric: true,
  createdAt: true,
  updatedAt: true,
});

/*
 * Build the portable filename used in the Content-Disposition header. The
 * caller supplies the server timestamp so the filename and exportedAt always
 * describe the same snapshot.
 */
export function buildAccountExportFilename(exportedAt = new Date()) {
  const date = exportedAt instanceof Date ? exportedAt : new Date(exportedAt);
  const stamp = Number.isNaN(date.getTime())
    ? new Date().toISOString().slice(0, 10)
    : date.toISOString().slice(0, 10);

  return `fin-e-scale-account-export-${stamp}.json`;
}

/*
 * Return the complete export document for one user, or null when the account
 * no longer exists. All reads run in one transaction so the export reflects a
 * consistent snapshot of the user's owned records.
 */
export async function buildAccountExport(
  prisma,
  userId,
  { exportedAt = new Date() } = {}
) {
  if (typeof userId !== "string" || userId.length === 0) {
    return null;
  }

  const [
    account,
    settings,
    datasets,
    customers,
    products,
    orders,
    segments,
    churnPredictions,
    clvPredictions,
    recommendations,
    marketBasketAnalyses,
    salesForecasts,
    notifications,
  ] = await prisma.$transaction([
    prisma.user.findUnique({
      where: { id: userId },
      select: USER_SELECT,
    }),
    prisma.userSettings.findUnique({
      where: { userId },
      select: SETTINGS_SELECT,
    }),
    prisma.dataset.findMany({
      where: { userId },
      select: DATASET_SELECT,
      orderBy: [{ uploadedAt: "asc" }, { id: "asc" }],
    }),
    prisma.customer.findMany({
      where: { userId },
      select: CUSTOMER_SELECT,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.product.findMany({
      where: { userId },
      select: PRODUCT_SELECT,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.order.findMany({
      where: { userId },
      select: ORDER_SELECT,
      orderBy: [{ orderDate: "asc" }, { id: "asc" }],
    }),
    prisma.customerSegment.findMany({
      where: { userId },
      select: SEGMENT_SELECT,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.churnPrediction.findMany({
      where: { userId },
      select: CHURN_SELECT,
      orderBy: [{ predictionDate: "asc" }, { id: "asc" }],
    }),
    prisma.cLVPrediction.findMany({
      where: { userId },
      select: CLV_SELECT,
      orderBy: [{ predictionDate: "asc" }, { id: "asc" }],
    }),
    prisma.productRecommendation.findMany({
      where: { userId },
      select: RECOMMENDATION_SELECT,
      orderBy: [{ generatedAt: "asc" }, { id: "asc" }],
    }),
    prisma.marketBasketAnalysis.findMany({
      where: { userId },
      select: MARKET_BASKET_SELECT,
      orderBy: [{ generatedAt: "asc" }, { id: "asc" }],
    }),
    prisma.salesForecast.findMany({
      where: { userId },
      select: FORECAST_SELECT,
      orderBy: [{ forecastDate: "asc" }, { id: "asc" }],
    }),
    prisma.notification.findMany({
      where: { userId },
      select: NOTIFICATION_SELECT,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ], {
    isolationLevel: "RepeatableRead",
  });

  if (!account) {
    return null;
  }

  const timestamp =
    exportedAt instanceof Date ? exportedAt : new Date(exportedAt);

  return {
    formatVersion: ACCOUNT_EXPORT_FORMAT_VERSION,
    exportedAt: (Number.isNaN(timestamp.getTime())
      ? new Date()
      : timestamp
    ).toISOString(),
    account: {
      id: account.id,
      name: account.name,
      email: account.email,
      role: normalizeRole(account.role) || ROLES.USER,
      isVerified: account.isVerified,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    },
    settings: settings ? { ...settings } : null,
    datasets,
    customers,
    products,
    orders,
    analytics: {
      segments,
      churnPredictions,
      clvPredictions,
      recommendations,
      marketBasketAnalyses,
      salesForecasts,
    },
    notifications,
  };
}
