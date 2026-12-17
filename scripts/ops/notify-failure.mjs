#!/usr/bin/env node

/*
 * Sends an optional alert when the scheduled uptime workflow fails.
 * Configure ALERT_WEBHOOK_URL (and optionally ALERT_WEBHOOK_FORMAT) as
 * repository secret/variable. When no webhook is configured the script exits
 * successfully without making any network request.
 */

const HELP = `Usage: node scripts/ops/notify-failure.mjs [--help]

Environment:
  ALERT_WEBHOOK_URL       Slack/Discord/generic incoming webhook URL. Unset disables alerts.
  ALERT_WEBHOOK_FORMAT    auto (default), slack, discord, or generic
  UPTIME_BASE_URL         Target checked by the workflow (included in the message)
  UPTIME_ML_URL           Optional direct ML service URL (included in context)
  RUN_URL                 URL of the failed workflow run
  GITHUB_REPOSITORY, GITHUB_REF_NAME, GITHUB_SHA, GITHUB_WORKFLOW
  ALERT_TIMEOUT_MS        Request timeout in milliseconds (default: 10000)

The webhook URL is treated as a secret and is never printed.`;

const VALID_FORMATS = new Set(["auto", "slack", "discord", "generic"]);

function parseFormat(value) {
  const format = (value || "auto").trim().toLowerCase();

  if (!VALID_FORMATS.has(format)) {
    throw new Error(
      `ALERT_WEBHOOK_FORMAT must be one of auto, slack, discord, generic (received "${value}").`
    );
  }

  return format;
}

function detectFormat(url, configuredFormat) {
  if (configuredFormat !== "auto") {
    return configuredFormat;
  }

  const hostname = new URL(url).hostname.toLowerCase();

  if (
    hostname === "hooks.slack.com" ||
    hostname.endsWith(".slack.com") ||
    hostname.endsWith(".slack-gov.com")
  ) {
    return "slack";
  }

  if (
    hostname === "discord.com" ||
    hostname === "discordapp.com" ||
    hostname.endsWith(".discord.com") ||
    hostname.endsWith(".discordapp.com")
  ) {
    return "discord";
  }

  return "generic";
}

function buildContext() {
  return {
    baseUrl: (process.env.UPTIME_BASE_URL || "https://fin-e-scale.vercel.app").trim(),
    mlUrl: (process.env.UPTIME_ML_URL || "").trim() || null,
    runUrl: (process.env.RUN_URL || "").trim() || null,
    repository: process.env.GITHUB_REPOSITORY || null,
    ref: process.env.GITHUB_REF_NAME || null,
    sha: process.env.GITHUB_SHA || null,
    workflow: process.env.GITHUB_WORKFLOW || "Uptime monitoring",
    githubEvent: process.env.GITHUB_EVENT_NAME || null,
    checkedAt: new Date().toISOString(),
  };
}

function buildMessage(context) {
  const lines = [
    "Fin E-Scale uptime check FAILED",
    `Target: ${context.baseUrl}`,
  ];

  if (context.mlUrl) {
    lines.push(`Direct ML probe: ${context.mlUrl}`);
  }

  if (context.runUrl) {
    lines.push(`Workflow run: ${context.runUrl}`);
  }

  if (context.sha) {
    lines.push(`Release: ${context.sha.slice(0, 7)}`);
  }

  lines.push(
    "Checks: frontend /, /api/health, /api/ready (database + ML)."
  );
  lines.push("Run `node scripts/ops/uptime-check.mjs` locally for details.");

  return lines.join("\n");
}

function buildPayload(format, message, context) {
  if (format === "slack") {
    return { text: message };
  }

  if (format === "discord") {
    return {
      content: message,
      allowed_mentions: { parse: [] },
    };
  }

  return {
    event: "uptime_failure",
    text: message,
    ...context,
  };
}

async function main() {
  if (process.argv.includes("--help")) {
    console.log(HELP);
    return;
  }

  const webhookUrl = (process.env.ALERT_WEBHOOK_URL || "").trim();

  if (!webhookUrl) {
    console.log(
      "ALERT_WEBHOOK_URL is not configured; skipping failure notification."
    );
    return;
  }

  let parsedUrl;

  try {
    parsedUrl = new URL(webhookUrl);
  } catch {
    throw new Error("ALERT_WEBHOOK_URL is not a valid URL.");
  }

  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    throw new Error("ALERT_WEBHOOK_URL must use http or https.");
  }

  const configuredFormat = parseFormat(process.env.ALERT_WEBHOOK_FORMAT);
  const format = detectFormat(webhookUrl, configuredFormat);
  const timeoutMs = Number(process.env.ALERT_TIMEOUT_MS || 10000);

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error("ALERT_TIMEOUT_MS must be a positive number.");
  }

  const context = buildContext();
  const message = buildMessage(context);
  const payload = buildPayload(format, message, context);

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": "fin-e-scale-ops/1.0",
    },
    body: JSON.stringify(payload),
    redirect: "manual",
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const body = (await response.text().catch(() => ""))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);

    throw new Error(
      `Alert webhook returned HTTP ${response.status}${body ? `: ${body}` : ""}`
    );
  }

  console.log(`Failure notification sent (${format}, HTTP ${response.status}).`);
}

main().catch((error) => {
  console.error(error?.message || String(error));
  process.exitCode = 1;
});
