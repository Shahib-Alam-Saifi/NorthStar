import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import type { Server } from "node:http";

process.env.WEBHOOK_SECRET = "test-webhook-secret-123";
process.env.ALERT_AUTO_INVESTIGATE = "false"; // Keep test deterministic without Gemini API key

const { createWebhookRouter } = await import("../server/routes/webhookRouter.ts");
const { createApiRouter } = await import("../server/routes/api.ts");

function startTestServer(): Promise<{ server: Server; baseUrl: string }> {
  const app = express();
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/webhooks")) return next();
    return express.json({ limit: "320kb" })(req, res, next);
  });
  app.use("/api/webhooks", createWebhookRouter());
  app.use("/api", createApiRouter());

  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("webhook integration: auth, Alertmanager ingestion, dedup, resolve, and live API", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const fp = `webhook-test-${Date.now()}`;
    const payload = JSON.stringify({
      version: "4",
      groupKey: "g1",
      receiver: "northstar",
      status: "firing",
      groupLabels: {},
      commonLabels: { job: "auth-service" },
      commonAnnotations: {},
      externalURL: "http://am:9093",
      alerts: [
        {
          status: "firing",
          labels: { alertname: "JWKSFetchFailed", severity: "critical" },
          annotations: { summary: "JWKS endpoint returning 500" },
          fingerprint: fp,
          startsAt: new Date().toISOString(),
          endsAt: "0001-01-01T00:00:00Z",
        },
      ],
    });

    // 1. Missing auth -> 401
    const unauthRes = await fetch(`${baseUrl}/api/webhooks/alertmanager`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
    assert.equal(unauthRes.status, 401);

    // 2. Valid HMAC-SHA256 auth -> 200 accepted: 1
    const sig = "sha256=" + crypto.createHmac("sha256", "test-webhook-secret-123").update(payload).digest("hex");
    const okRes = await fetch(`${baseUrl}/api/webhooks/alertmanager`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": sig,
      },
      body: payload,
    });
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as { data: { accepted: number; skipped: number } };
    assert.equal(okJson.data.accepted, 1);
    assert.equal(okJson.data.skipped, 0);

    // 3. Duplicate fingerprint -> 200 skipped: 1
    const dupRes = await fetch(`${baseUrl}/api/webhooks/alertmanager`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": "test-webhook-secret-123",
      },
      body: payload,
    });
    assert.equal(dupRes.status, 200);
    const dupJson = (await dupRes.json()) as { data: { accepted: number; skipped: number } };
    assert.equal(dupJson.data.accepted, 0);
    assert.equal(dupJson.data.skipped, 1);

    // 4. Verify live incidents API lists the created incident
    const liveRes = await fetch(`${baseUrl}/api/incidents/live`);
    assert.equal(liveRes.status, 200);
    const liveJson = (await liveRes.json()) as { data: { incidents: Array<{ fingerprint: string; status: string }> } };
    const created = liveJson.data.incidents.find((i) => i.fingerprint === fp);
    assert.ok(created);
    assert.equal(created.status, "open");

    // 5. Resolved Alertmanager webhook transitions incident to resolved
    const resolvedPayload = JSON.stringify({
      version: "4",
      groupKey: "g1",
      receiver: "northstar",
      status: "resolved",
      groupLabels: {},
      commonLabels: { job: "auth-service" },
      commonAnnotations: {},
      externalURL: "http://am:9093",
      alerts: [
        {
          status: "resolved",
          labels: { alertname: "JWKSFetchFailed", severity: "critical" },
          annotations: { summary: "JWKS endpoint recovered" },
          fingerprint: fp,
          startsAt: new Date().toISOString(),
          endsAt: new Date().toISOString(),
        },
      ],
    });
    const resWebhook = await fetch(`${baseUrl}/api/webhooks/alertmanager`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": "test-webhook-secret-123",
      },
      body: resolvedPayload,
    });
    assert.equal(resWebhook.status, 200);
    const resJson = (await resWebhook.json()) as { data: { resolved: number } };
    assert.equal(resJson.data.resolved, 1);
  } finally {
    server.close();
  }
});
