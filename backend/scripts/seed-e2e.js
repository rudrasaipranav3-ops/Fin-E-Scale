import "dotenv/config";

import { pathToFileURL } from "node:url";

import bcrypt from "bcryptjs";
import { createPrismaClient } from "../src/lib/prisma-client.js";

/*
 * Deterministic account and fixture data used by the authenticated backend
 * tests and the full-stack Playwright suite.
 *
 * The seed is idempotent: the E2E user is deleted first (cascading to every
 * owned record) and then recreated. It only ever touches this one account, so
 * it is safe to run against a shared development database.
 */

export const E2E_USER = {
  id: "e2e-analyst",
  name: "E2E Analyst",
  email: "e2e@fin-e-scale.test",
  password: "E2ePassword!2345",
};

export const E2E_ADMIN = {
  id: "e2e-admin",
  name: "E2E Admin",
  email: "e2e-admin@fin-e-scale.test",
  password: "E2eAdminPassword!2345",
};

const DATASET_ID = "e2e-dataset";

const CUSTOMER_IDS = {
  alice: "e2e-customer-alice",
  bob: "e2e-customer-bob",
  carol: "e2e-customer-carol",
  david: "e2e-customer-david",
};

const PRODUCT_IDS = {
  headphones: "e2e-product-headphones",
  keyboard: "e2e-product-keyboard",
  coffeeMaker: "e2e-product-coffee-maker",
  yogaMat: "e2e-product-yoga-mat",
};

const CUSTOMERS = [
  {
    id: CUSTOMER_IDS.alice,
    externalId: "E2E-C-001",
    name: "Alice Johnson",
    email: "alice.johnson@example.com",
    phone: "+91-90000-00001",
    country: "India",
    city: "Mumbai",
    age: 34,
    gender: "Female",
    totalOrders: 3,
    totalSpent: 828.94,
    averageOrderValue: 276.31,
    lastPurchaseAt: new Date("2026-12-03T09:30:00.000Z"),
  },
  {
    id: CUSTOMER_IDS.bob,
    externalId: "E2E-C-002",
    name: "Bob Smith",
    email: "bob.smith@example.com",
    phone: "+91-90000-00002",
    country: "India",
    city: "Bengaluru",
    age: 41,
    gender: "Male",
    totalOrders: 2,
    totalSpent: 369.97,
    averageOrderValue: 184.99,
    lastPurchaseAt: new Date("2026-11-25T14:15:00.000Z"),
  },
  {
    id: CUSTOMER_IDS.carol,
    externalId: "E2E-C-003",
    name: "Carol Williams",
    email: "carol.williams@example.com",
    phone: "+91-90000-00003",
    country: "India",
    city: "New Delhi",
    age: 29,
    gender: "Female",
    totalOrders: 1,
    totalSpent: 129.49,
    averageOrderValue: 129.49,
    lastPurchaseAt: new Date("2026-10-22T11:45:00.000Z"),
  },
  {
    id: CUSTOMER_IDS.david,
    externalId: "E2E-C-004",
    name: "David Brown",
    email: "david.brown@example.com",
    phone: "+91-90000-00004",
    country: "India",
    city: "Pune",
    age: 52,
    gender: "Male",
    totalOrders: 0,
    totalSpent: 0,
    averageOrderValue: 0,
    lastPurchaseAt: null,
  },
];

const PRODUCTS = [
  {
    id: PRODUCT_IDS.headphones,
    externalId: "E2E-P-001",
    name: "Wireless Headphones",
    category: "Electronics",
    subCategory: "Audio",
    description: "Over-ear noise cancelling headphones.",
    price: 199.99,
    cost: 120,
    stock: 42,
    brand: "Aurora",
  },
  {
    id: PRODUCT_IDS.keyboard,
    externalId: "E2E-P-002",
    name: "Mechanical Keyboard",
    category: "Electronics",
    subCategory: "Accessories",
    description: "Hot-swappable mechanical keyboard.",
    price: 129.99,
    cost: 78,
    stock: 65,
    brand: "Aurora",
  },
  {
    id: PRODUCT_IDS.coffeeMaker,
    externalId: "E2E-P-003",
    name: "Coffee Maker",
    category: "Home",
    subCategory: "Kitchen",
    description: "Programmable drip coffee maker.",
    price: 89.5,
    cost: 51,
    stock: 18,
    brand: "Hearth",
  },
  {
    id: PRODUCT_IDS.yogaMat,
    externalId: "E2E-P-004",
    name: "Yoga Mat",
    category: "Fitness",
    subCategory: "Accessories",
    description: "Non-slip 6 mm yoga mat.",
    price: 39.99,
    cost: 17,
    stock: 120,
    brand: "Stride",
  },
];

const ORDERS = [
  {
    id: "e2e-order-1001",
    externalId: "ORD-E2E-1001",
    orderDate: new Date("2026-09-15T10:00:00.000Z"),
    customerId: CUSTOMER_IDS.alice,
    totalAmount: 279.97,
    paymentMethod: "card",
    channel: "online",
    items: [
      {
        id: "e2e-item-1001-a",
        productId: PRODUCT_IDS.headphones,
        quantity: 1,
        unitPrice: 199.99,
        totalPrice: 199.99,
      },
      {
        id: "e2e-item-1001-b",
        productId: PRODUCT_IDS.yogaMat,
        quantity: 2,
        unitPrice: 39.99,
        totalPrice: 79.98,
      },
    ],
  },
  {
    id: "e2e-order-1002",
    externalId: "ORD-E2E-1002",
    orderDate: new Date("2026-10-05T12:20:00.000Z"),
    customerId: CUSTOMER_IDS.bob,
    totalAmount: 169.98,
    paymentMethod: "upi",
    channel: "online",
    items: [
      {
        id: "e2e-item-1002-a",
        productId: PRODUCT_IDS.keyboard,
        quantity: 1,
        unitPrice: 129.99,
        totalPrice: 129.99,
      },
      {
        id: "e2e-item-1002-b",
        productId: PRODUCT_IDS.yogaMat,
        quantity: 1,
        unitPrice: 39.99,
        totalPrice: 39.99,
      },
    ],
  },
  {
    id: "e2e-order-1003",
    externalId: "ORD-E2E-1003",
    orderDate: new Date("2026-10-22T11:45:00.000Z"),
    customerId: CUSTOMER_IDS.carol,
    totalAmount: 129.49,
    paymentMethod: "card",
    channel: "mobile",
    items: [
      {
        id: "e2e-item-1003-a",
        productId: PRODUCT_IDS.coffeeMaker,
        quantity: 1,
        unitPrice: 89.5,
        totalPrice: 89.5,
      },
      {
        id: "e2e-item-1003-b",
        productId: PRODUCT_IDS.yogaMat,
        quantity: 1,
        unitPrice: 39.99,
        totalPrice: 39.99,
      },
    ],
  },
  {
    id: "e2e-order-1004",
    externalId: "ORD-E2E-1004",
    orderDate: new Date("2026-11-08T16:05:00.000Z"),
    customerId: CUSTOMER_IDS.alice,
    totalAmount: 329.98,
    paymentMethod: "card",
    channel: "online",
    items: [
      {
        id: "e2e-item-1004-a",
        productId: PRODUCT_IDS.keyboard,
        quantity: 1,
        unitPrice: 129.99,
        totalPrice: 129.99,
      },
      {
        id: "e2e-item-1004-b",
        productId: PRODUCT_IDS.headphones,
        quantity: 1,
        unitPrice: 199.99,
        totalPrice: 199.99,
      },
    ],
  },
  {
    id: "e2e-order-1005",
    externalId: "ORD-E2E-1005",
    orderDate: new Date("2026-11-25T14:15:00.000Z"),
    customerId: CUSTOMER_IDS.bob,
    totalAmount: 199.99,
    paymentMethod: "netbanking",
    channel: "online",
    items: [
      {
        id: "e2e-item-1005-a",
        productId: PRODUCT_IDS.headphones,
        quantity: 1,
        unitPrice: 199.99,
        totalPrice: 199.99,
      },
    ],
  },
  {
    id: "e2e-order-1006",
    externalId: "ORD-E2E-1006",
    orderDate: new Date("2026-12-03T09:30:00.000Z"),
    customerId: CUSTOMER_IDS.alice,
    totalAmount: 218.99,
    paymentMethod: "card",
    channel: "mobile",
    items: [
      {
        id: "e2e-item-1006-a",
        productId: PRODUCT_IDS.coffeeMaker,
        quantity: 2,
        unitPrice: 89.5,
        totalPrice: 179,
      },
      {
        id: "e2e-item-1006-b",
        productId: PRODUCT_IDS.yogaMat,
        quantity: 1,
        unitPrice: 39.99,
        totalPrice: 39.99,
      },
    ],
  },
];

const SEGMENTS = [
  {
    id: "e2e-segment-alice",
    customerId: CUSTOMER_IDS.alice,
    segmentName: "Champions",
    clusterNumber: 0,
    description: "High value, recent and frequent buyers.",
    score: 0.91,
  },
  {
    id: "e2e-segment-bob",
    customerId: CUSTOMER_IDS.bob,
    segmentName: "Loyal Customers",
    clusterNumber: 1,
    description: "Consistent repeat purchasers.",
    score: 0.74,
  },
  {
    id: "e2e-segment-carol",
    customerId: CUSTOMER_IDS.carol,
    segmentName: "At Risk",
    clusterNumber: 2,
    description: "Previously active customers losing momentum.",
    score: 0.55,
  },
  {
    id: "e2e-segment-david",
    customerId: CUSTOMER_IDS.david,
    segmentName: "Hibernating",
    clusterNumber: 3,
    description: "Low recency and low spend.",
    score: 0.32,
  },
];

const CHURN_PREDICTIONS = [
  {
    id: "e2e-churn-alice",
    customerId: CUSTOMER_IDS.alice,
    churnProbability: 0.12,
    riskLevel: "low",
    predictedChurn: false,
    modelVersion: "churn-v1",
  },
  {
    id: "e2e-churn-bob",
    customerId: CUSTOMER_IDS.bob,
    churnProbability: 0.48,
    riskLevel: "medium",
    predictedChurn: false,
    modelVersion: "churn-v1",
  },
  {
    id: "e2e-churn-carol",
    customerId: CUSTOMER_IDS.carol,
    churnProbability: 0.78,
    riskLevel: "high",
    predictedChurn: true,
    modelVersion: "churn-v1",
  },
  {
    id: "e2e-churn-david",
    customerId: CUSTOMER_IDS.david,
    churnProbability: 0.72,
    riskLevel: "high",
    predictedChurn: true,
    modelVersion: "churn-v1",
  },
];

const CLV_PREDICTIONS = [
  {
    id: "e2e-clv-alice",
    customerId: CUSTOMER_IDS.alice,
    predictedValue: 2400,
    confidenceScore: 0.86,
    modelVersion: "clv-v1",
  },
  {
    id: "e2e-clv-bob",
    customerId: CUSTOMER_IDS.bob,
    predictedValue: 1350,
    confidenceScore: 0.72,
    modelVersion: "clv-v1",
  },
  {
    id: "e2e-clv-carol",
    customerId: CUSTOMER_IDS.carol,
    predictedValue: 640,
    confidenceScore: 0.61,
    modelVersion: "clv-v1",
  },
  {
    id: "e2e-clv-david",
    customerId: CUSTOMER_IDS.david,
    predictedValue: 320,
    confidenceScore: 0.48,
    modelVersion: "clv-v1",
  },
];

const RECOMMENDATIONS = [
  {
    id: "e2e-rec-alice-keyboard",
    customerId: CUSTOMER_IDS.alice,
    productId: PRODUCT_IDS.keyboard,
    score: 0.93,
    algorithm: "collaborative_filtering",
    reason: "Frequently bought with Wireless Headphones",
  },
  {
    id: "e2e-rec-alice-coffee",
    customerId: CUSTOMER_IDS.alice,
    productId: PRODUCT_IDS.coffeeMaker,
    score: 0.88,
    algorithm: "collaborative_filtering",
    reason: "Popular with Electronics buyers",
  },
  {
    id: "e2e-rec-alice-yoga",
    customerId: CUSTOMER_IDS.alice,
    productId: PRODUCT_IDS.yogaMat,
    score: 0.81,
    algorithm: "collaborative_filtering",
    reason: "High-margin accessory match",
  },
  {
    id: "e2e-rec-bob-coffee",
    customerId: CUSTOMER_IDS.bob,
    productId: PRODUCT_IDS.coffeeMaker,
    score: 0.77,
    algorithm: "collaborative_filtering",
    reason: "Cross-sell for home category",
  },
];

const FORECAST_DAYS = [
  { date: "2027-01-01", revenue: 214.4, orders: 1, lower: 178.2, upper: 250.6 },
  { date: "2027-01-02", revenue: 221.9, orders: 1, lower: 184.5, upper: 259.3 },
  { date: "2027-01-03", revenue: 229.8, orders: 1, lower: 191.1, upper: 268.5 },
  { date: "2027-01-04", revenue: 237.5, orders: 1, lower: 197.4, upper: 277.6 },
  { date: "2027-01-05", revenue: 245.1, orders: 1, lower: 203.7, upper: 286.5 },
  { date: "2027-01-06", revenue: 252.6, orders: 1, lower: 209.9, upper: 295.3 },
  { date: "2027-01-07", revenue: 259.9, orders: 1, lower: 216.0, upper: 303.8 },
];

const NOTIFICATIONS = [
  {
    id: "e2e-notification-risk",
    type: "risk",
    priority: "high",
    title: "High churn risk detected",
    message: "Two customers crossed the high-risk churn threshold.",
    read: false,
    relatedDate: new Date("2026-12-11T00:00:00.000Z"),
    relatedMetric: "churnRate",
    createdAt: new Date("2026-12-11T08:00:00.000Z"),
  },
  {
    id: "e2e-notification-forecast",
    type: "forecast",
    priority: "medium",
    title: "Forecast ready for review",
    message: "The seven-day sales forecast has been refreshed.",
    read: false,
    relatedDate: new Date("2026-12-12T00:00:00.000Z"),
    relatedMetric: "forecastHorizon",
    createdAt: new Date("2026-12-12T08:00:00.000Z"),
  },
  {
    id: "e2e-notification-recommendations",
    type: "recommendation",
    priority: "low",
    title: "Recommendations refreshed",
    message: "Four product recommendations are available.",
    read: true,
    relatedDate: null,
    relatedMetric: null,
    createdAt: new Date("2026-12-10T08:00:00.000Z"),
  },
];

export async function deleteE2EData(prisma) {
  await prisma.user.deleteMany({
    where: {
      email: {
        in: [E2E_USER.email, E2E_ADMIN.email],
      },
    },
  });
}

export async function seedE2EData(prisma) {
  await deleteE2EData(prisma);

  const [passwordHash, adminPasswordHash] = await Promise.all([
    bcrypt.hash(E2E_USER.password, 10),
    bcrypt.hash(E2E_ADMIN.password, 10),
  ]);

  const user = await prisma.user.create({
    data: {
      id: E2E_USER.id,
      name: E2E_USER.name,
      email: E2E_USER.email,
      passwordHash,
      role: "user",
      isVerified: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
    },
  });

  await prisma.user.create({
    data: {
      id: E2E_ADMIN.id,
      name: E2E_ADMIN.name,
      email: E2E_ADMIN.email,
      passwordHash: adminPasswordHash,
      role: "admin",
      isVerified: true,
    },
  });

  await prisma.userSettings.create({
    data: {
      id: "e2e-admin-settings",
      userId: E2E_ADMIN.id,
    },
  });

  const dataset = await prisma.dataset.create({
    data: {
      id: DATASET_ID,
      name: "E2E Commerce Dataset",
      originalName: "e2e-transactions.csv",
      description: "Deterministic fixture data for full-stack tests.",
      fileName: "e2e-transactions.csv",
      rowCount: ORDERS.length,
      status: "completed",
      uploadedAt: new Date("2026-09-01T08:00:00.000Z"),
      userId: user.id,
    },
  });

  await prisma.userSettings.create({
    data: {
      id: "e2e-settings",
      userId: user.id,
      forecastAlerts: true,
      riskAlerts: true,
      recommendationAlerts: true,
      emailNotifications: true,
      theme: "dark",
      dashboardDensity: "comfortable",
      defaultForecastHorizon: 30,
      defaultDateRange: "30d",
    },
  });

  await prisma.customer.createMany({
    data: CUSTOMERS.map((customer) => ({
      ...customer,
      userId: user.id,
      datasetId: dataset.id,
    })),
  });

  await prisma.product.createMany({
    data: PRODUCTS.map((product) => ({
      ...product,
      userId: user.id,
      datasetId: dataset.id,
    })),
  });

  for (const order of ORDERS) {
    await prisma.order.create({
      data: {
        id: order.id,
        externalId: order.externalId,
        orderDate: order.orderDate,
        status: "completed",
        totalAmount: order.totalAmount,
        discount: 0,
        shippingCost: 0,
        paymentMethod: order.paymentMethod,
        channel: order.channel,
        userId: user.id,
        customerId: order.customerId,
        datasetId: dataset.id,
        items: {
          create: order.items.map((item) => ({
            ...item,
          })),
        },
      },
    });
  }

  await prisma.customerSegment.createMany({
    data: SEGMENTS.map((segment) => ({
      ...segment,
      userId: user.id,
      datasetId: dataset.id,
      createdAt: new Date("2026-12-01T08:00:00.000Z"),
    })),
  });

  await prisma.churnPrediction.createMany({
    data: CHURN_PREDICTIONS.map((prediction) => ({
      ...prediction,
      userId: user.id,
      datasetId: dataset.id,
      predictionDate: new Date("2026-12-01T09:00:00.000Z"),
    })),
  });

  await prisma.cLVPrediction.createMany({
    data: CLV_PREDICTIONS.map((prediction) => ({
      ...prediction,
      userId: user.id,
      datasetId: dataset.id,
      predictionDate: new Date("2026-12-01T09:30:00.000Z"),
    })),
  });

  await prisma.productRecommendation.createMany({
    data: RECOMMENDATIONS.map((recommendation) => ({
      ...recommendation,
      userId: user.id,
      datasetId: dataset.id,
      generatedAt: new Date("2026-12-01T10:00:00.000Z"),
    })),
  });

  await prisma.marketBasketAnalysis.create({
    data: {
      id: "e2e-market-basket",
      algorithm: "apriori",
      modelVersion: "basket-v1",
      transactionCount: ORDERS.length,
      uniqueProductCount: PRODUCTS.length,
      frequentItemsetCount: 2,
      associationRuleCount: 1,
      averageConfidence: 0.66,
      maximumLift: 1.8,
      strongestRule: {
        antecedents: [PRODUCT_IDS.headphones],
        consequents: [PRODUCT_IDS.keyboard],
        support: 0.33,
        confidence: 0.66,
        lift: 1.8,
      },
      frequentItemsets: [
        {
          items: [PRODUCT_IDS.headphones, PRODUCT_IDS.keyboard],
          support: 0.33,
          count: 2,
        },
        {
          items: [PRODUCT_IDS.yogaMat],
          support: 0.66,
          count: 4,
        },
      ],
      generatedAt: new Date("2026-12-01T10:30:00.000Z"),
      userId: user.id,
      datasetId: dataset.id,
      rules: {
        create: [
          {
            id: "e2e-market-basket-rule",
            antecedent: [PRODUCT_IDS.headphones],
            consequent: [PRODUCT_IDS.keyboard],
            support: 0.33,
            confidence: 0.66,
            lift: 1.8,
            userId: user.id,
          },
        ],
      },
    },
  });

  await prisma.salesForecast.createMany({
    data: FORECAST_DAYS.map((day, index) => ({
      id: `e2e-forecast-${index + 1}`,
      forecastDate: new Date(`${day.date}T00:00:00.000Z`),
      predictedRevenue: day.revenue,
      expectedOrders: day.orders,
      predictedOrders: day.orders,
      predictedAOV: Math.round((day.revenue / day.orders) * 100) / 100,
      lowerBound: day.lower,
      upperBound: day.upper,
      mae: 18.5,
      rmse: 24.2,
      mape: 8.4,
      wape: 7.9,
      smape: 8.1,
      evaluationDays: 30,
      algorithm: "sales-forecast-v4.1",
      modelVersion: "v4.1",
      generatedAt: new Date("2026-12-12T06:00:00.000Z"),
      userId: user.id,
      datasetId: dataset.id,
    })),
  });

  await prisma.notification.createMany({
    data: NOTIFICATIONS.map((notification) => ({
      ...notification,
      userId: user.id,
    })),
  });

  return {
    user,
    datasetId: dataset.id,
    customers: CUSTOMERS.length,
    products: PRODUCTS.length,
    orders: ORDERS.length,
    notifications: NOTIFICATIONS.length,
  };
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectRun) {
  const prisma = createPrismaClient();

  try {
    const summary = await seedE2EData(prisma);

    console.log("E2E fixture data seeded.");
    console.log(
      [
        `user: ${summary.user.email}`,
        `customers: ${summary.customers}`,
        `products: ${summary.products}`,
        `orders: ${summary.orders}`,
        `notifications: ${summary.notifications}`,
      ].join(" | ")
    );
  } catch (error) {
    console.error("Failed to seed E2E fixture data:");
    console.error(error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
