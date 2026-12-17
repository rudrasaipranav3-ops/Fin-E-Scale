import pino from "pino";

import { getRelease } from "./release.js";

/*
 * Structured JSON logger. In production the output is JSON on stdout so a
 * platform such as Render can collect and index it. Tests stay silent unless
 * LOG_LEVEL is set explicitly.
 */
const isTest = process.env.NODE_ENV === "test";

const logger = pino({
  level: process.env.LOG_LEVEL || (isTest ? "silent" : "info"),

  base: {
    service: "ecommerce-analytics-backend",
    release: getRelease(),
  },

  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers.set-cookie",
      "res.headers['set-cookie']",
    ],
    censor: "[redacted]",
  },
});

export default logger;
