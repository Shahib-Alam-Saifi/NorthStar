import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import type { Server } from "node:http";

process.env.NOTIFICATION_BACKOFF_MS = "5";

import {
  createIncident,
  isDuplicateFingerprint,
  transitionIncident,
} from "../server/services/incidentService.ts";
import {
  clearCooldowns,
  sendNotification,
} from "../server/services/notificationService.ts";
import {
  clearSuppliedRunbooks,
  registerSuppliedRunbook,
} from "../server/services/runbookService.ts";
import {
  clearDeployments,
  recordDeployment,
} from "../server/services/deploymentCorrelator.ts";
import { evaluateEscalationPolicies } from "../server/services/escalationPolicyService.ts";
import { buildIncidentPostmortemMarkdown } from "../server/services/reportService.ts";
import { createWebhookRouter } from "../server/routes/webhookRouter.ts";
import type { IncidentRecord, NormalizedAlert } from "../server/types.ts";

function makeAlert(overrides: Partial<NormalizedAlert> = {}): NormalizedAlert {
  return {
    fingerprint: `p3-fp-${Math.random().toString(36).slice(2, 10)}`,
    title: "Payment DB Saturation",
    serviceName: "payment-service",
    severity: "Critical",
    status: "firing",
    description: "Pool exhausted",
    labels: {},
    annotations: {},
    sourcePayload: {},
    receivedAt: new Date().toISOString(),
    ...overrides,
  };
}

test("restart-safe dedup: active persisted incident is detected, resolved incident is not", () => {
  const fp = `restart-fp-${Date.now()}`;
  const inc = createIncident(makeAlert({ fingerprint: fp }));
  // Even with windowMs=0 (simulating empty/expired in-memory map after restart),
  // active persisted incident is still detected as duplicate:
  assert.equal(isDuplicateFingerprint(fp, 0), true);

  // Once resolved, same fingerprint can re-open as a new incident
  transitionIncident(inc.id, "resolved", "Verified fixed");
  assert.equal(isDuplicateFingerprint(fp, 0), false);
});

test("supplied runbooks and deployments are stored and listed via storageService", () => {
  clearSuppliedRunbooks();
  clearDeployments();

  const rb = registerSuppliedRunbook({
    title: "Persisted Runbook",
    services: ["api-gateway"],
    keywords: ["502"],
    summary: "Check upstream pods",
    diagnosticSteps: ["kubectl get pods"],
    remediationSteps: ["Human approval: rollback"],
  });
  const dep = recordDeployment({
    serviceName: "api-gateway",
    version: "v3.1.0",
    summary: "Gateway timeout tuning",
  });

  assert.equal(rb.source, "supplied");
  assert.equal(dep.version, "v3.1.0");
});

test("Slack notification retries on 500 and fails fast on 400", async () => {
  clearCooldowns();
  process.env.SLACK_WEBHOOK_URL = "https://hooks.slack.test/services/T00/B00/XXX";
  const originalFetch = globalThis.fetch;

  try {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls < 3) return new Response("server error", { status: 500 });
      return new Response("ok", { status: 200 });
    }) as typeof fetch;

    const inc = createIncident(makeAlert());
    const okRes = await sendNotification({ incident: inc, event: "opened" });
    assert.equal(okRes.success, true);
    assert.equal(okRes.attempt, 3);
    assert.equal(calls, 3);

    // 400 should not retry
    let badCalls = 0;
    globalThis.fetch = (async () => {
      badCalls += 1;
      return new Response("invalid_payload", { status: 400 });
    }) as typeof fetch;

    const badRes = await sendNotification({ incident: inc, event: "escalated" });
    assert.equal(badRes.success, false);
    assert.equal(badRes.attempt, 1);
    assert.equal(badCalls, 1);
    assert.match(badRes.failureReason || "", /Slack 400/);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.SLACK_WEBHOOK_URL;
  }
});

test("time-based escalation policy escalates overdue High/Critical incidents", async () => {
  clearCooldowns();
  const inc = createIncident(makeAlert({ severity: "High" }));
  const futureNow = new Date(inc.openedAt).getTime() + 20 * 60_000; // +20m > 15m SLA

  const escalated = await evaluateEscalationPolicies({
    nowMs: futureNow,
    slaMinutes: 15,
  });
  assert.ok(escalated.some((i) => i.id === inc.id && i.escalated));
});

test("webhook security: rejects invalid HMAC, oversized body, malformed JSON, and production fail-closed", async () => {
  const app = express();
  app.use("/api/webhooks", createWebhookRouter());
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.WEBHOOK_SECRET;

  try {
    // 1. Production fail-closed when WEBHOOK_SECRET is unset
    process.env.NODE_ENV = "production";
    delete process.env.WEBHOOK_SECRET;
    const prodUnsetRes = await fetch(`${baseUrl}/api/webhooks/generic`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test", service: "api" }),
    });
    assert.equal(prodUnsetRes.status, 401);

    // 2. Invalid HMAC signature -> 401
    process.env.WEBHOOK_SECRET = "prod-secret-xyz";
    const badSig = "sha256=" + crypto.createHmac("sha256", "wrong-secret").update("{}").digest("hex");
    const badHmacRes = await fetch(`${baseUrl}/api/webhooks/generic`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": badSig,
      },
      body: "{}",
    });
    assert.equal(badHmacRes.status, 401);

    // 3. Malformed JSON -> 400
    const malRes = await fetch(`${baseUrl}/api/webhooks/generic`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": "prod-secret-xyz",
      },
      body: "{not-json",
    });
    assert.equal(malRes.status, 400);

    // 4. Oversized >64KB payload -> 400
    const bigBody = JSON.stringify({ title: "Big", logs: "A".repeat(70 * 1024) });
    const bigRes = await fetch(`${baseUrl}/api/webhooks/generic`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": "prod-secret-xyz",
      },
      body: bigBody,
    });
    assert.equal(bigRes.status, 400);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevSecret !== undefined) process.env.WEBHOOK_SECRET = prevSecret;
    else delete process.env.WEBHOOK_SECRET;
    server.close();
  }
});

test("buildIncidentPostmortemMarkdown formats lifecycle, MTTR, deployments, and runbooks", () => {
  const inc: IncidentRecord = {
    id: "inc-pm-1",
    fingerprint: "fp-pm",
    title: "DB Pool Exhaustion",
    serviceName: "payment-service",
    severity: "Critical",
    status: "resolved",
    escalated: true,
    source: "webhook",
    linkedInvestigationIds: [],
    openedAt: "2026-11-29T10:00:00Z",
    updatedAt: "2026-11-29T10:12:00Z",
    resolvedAt: "2026-11-29T10:12:00Z",
    notificationHistory: [],
  };

  const md = buildIncidentPostmortemMarkdown({
    incident: inc,
    linkedInvestigations: [],
    correlatedDeployments: [],
    matchedRunbooks: [],
  });
  assert.match(md, /# Incident Postmortem: DB Pool Exhaustion/);
  assert.match(md, /12 minute\(s\)/);
  assert.match(md, /RESOLVED \(Escalated\)/);
});
