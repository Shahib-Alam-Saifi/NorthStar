import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveFingerprint,
  deriveSeverity,
  normalizeAlertmanagerPayload,
  normalizeGenericPayload,
} from "../server/services/alertNormalizerService.ts";
import type { AlertmanagerWebhookPayload } from "../server/types.ts";

test("deriveSeverity maps Alertmanager labels accurately", () => {
  assert.equal(deriveSeverity({ severity: "critical" }), "Critical");
  assert.equal(deriveSeverity({ severity: "page" }), "Critical");
  assert.equal(deriveSeverity({ severity: "warning" }), "High");
  assert.equal(deriveSeverity({ severity: "high" }), "High");
  assert.equal(deriveSeverity({ severity: "medium" }), "Medium");
  assert.equal(deriveSeverity({ severity: "info" }), "Low");
  assert.equal(deriveSeverity({}), "Low");
});

test("deriveFingerprint is deterministic and distinct for different inputs", () => {
  const fp1 = deriveFingerprint({ title: "DB Down", service: "api", labels: { env: "prod" } });
  const fp2 = deriveFingerprint({ title: "DB Down", service: "api", labels: { env: "prod" } });
  const fp3 = deriveFingerprint({ title: "DB Down", service: "worker", labels: { env: "prod" } });
  assert.equal(fp1, fp2);
  assert.notEqual(fp1, fp3);
});

test("normalizeAlertmanagerPayload handles multiple alerts and merges common labels", () => {
  const payload: AlertmanagerWebhookPayload = {
    version: "4",
    groupKey: "grp-1",
    receiver: "northstar",
    status: "firing",
    groupLabels: { alertname: "PoolExhausted" },
    commonLabels: { job: "payment-service" },
    commonAnnotations: { runbook: "https://runbooks.local/db" },
    externalURL: "http://alertmanager:9093",
    alerts: [
      {
        status: "firing",
        labels: { alertname: "PoolExhausted", severity: "critical" },
        annotations: { summary: "DB pool exhausted", description: "Max connections reached" },
        fingerprint: "am-fp-1",
        startsAt: "2026-11-29T10:00:00Z",
        endsAt: "0001-01-01T00:00:00Z",
      },
      {
        status: "resolved",
        labels: { alertname: "HighLatency", severity: "warning" },
        annotations: { summary: "Latency recovered" },
        fingerprint: "am-fp-2",
        startsAt: "2026-11-29T09:50:00Z",
        endsAt: "2026-11-29T10:05:00Z",
      },
    ],
  };

  const normalized = normalizeAlertmanagerPayload(payload);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].fingerprint, "am-fp-1");
  assert.equal(normalized[0].serviceName, "payment-service");
  assert.equal(normalized[0].severity, "Critical");
  assert.equal(normalized[0].status, "firing");
  assert.equal(normalized[1].status, "resolved");
  assert.equal(normalized[1].severity, "High");
});

test("normalizeGenericPayload extracts flexible field names", () => {
  const normalized = normalizeGenericPayload({
    title: "Redis OOM",
    serviceName: "cache-cluster",
    severity: "critical",
    message: "Redis memory limit 100% reached",
  });
  assert.equal(normalized.title, "Redis OOM");
  assert.equal(normalized.serviceName, "cache-cluster");
  assert.equal(normalized.severity, "Critical");
  assert.equal(normalized.status, "firing");
  assert.ok(normalized.fingerprint.length > 0);
});
