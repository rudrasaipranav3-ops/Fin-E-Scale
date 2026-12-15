import http from "node:http";

/*
 * Minimal stand-in for the FastAPI ML service. The dashboard's forecasting tab
 * runs its model on mount, so this stub returns deterministic forecast points
 * (and holdout metrics) instead of loading scikit-learn. Every other analytics
 * view in the suite reads persisted fixtures.
 */
const PORT = Number(process.env.PORT) || 5050;

function readJsonBody(request) {
  return new Promise((resolve) => {
    let raw = "";

    request.on("data", (chunk) => {
      raw += chunk;
    });

    request.on("end", () => {
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch {
        resolve({});
      }
    });
  });
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function buildForecast(horizonDays) {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);

  return Array.from({ length: horizonDays }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + index + 1);

    const predictedOrders = 1;
    const predictedRevenue = round(214.4 + index * 7.5);

    return {
      date: date.toISOString().slice(0, 10),
      predictedRevenue,
      expectedOrders: predictedOrders,
      predictedOrders,
      predictedAOV: predictedRevenue,
      lowerBound: round(predictedRevenue * 0.85),
      upperBound: round(predictedRevenue * 1.15),
    };
  });
}

const server = http.createServer(async (request, response) => {
  response.setHeader("Content-Type", "application/json; charset=utf-8");

  if (request.url === "/health") {
    response.writeHead(200);
    response.end(
      JSON.stringify({
        success: true,
        status: "OK",
        service: "ml-service-stub",
      })
    );
    return;
  }

  if (
    request.method === "POST" &&
    request.url === "/api/ml/forecast/predict"
  ) {
    const body = await readJsonBody(request);
    const requested = Number(body.horizonDays);
    const horizonDays = Number.isFinite(requested)
      ? Math.min(Math.max(requested, 1), 365)
      : 7;

    response.writeHead(200);
    response.end(
      JSON.stringify({
        success: true,
        forecast: buildForecast(horizonDays),
        algorithm: "stub-forecast",
        modelVersion: "stub-forecast-v1",
        mae: 18.5,
        rmse: 24.2,
        mape: 8.4,
        wape: 7.9,
        smape: 8.1,
        evaluationDays: 30,
      })
    );
    return;
  }

  response.writeHead(200);
  response.end(
    JSON.stringify({
      success: true,
      service: "ml-service-stub",
      message: "The full-stack E2E suite uses persisted fixtures.",
    })
  );
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`ML stub listening on http://127.0.0.1:${PORT}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
