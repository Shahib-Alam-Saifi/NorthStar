import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSyntheticLogs,
  shouldAutoInvestigate,
} from "../server/services/alertPipelineTrigger.ts";
import type { IncidentRecord } from "../server/types.ts";

function makeIncident(overrides: Partial<IncidentRecord> = {}): IncidentRecord {
  const now = new Date().toISOString();
  return {
    id: "inc-trigger-test",
    fingerprint: "fp-trigger",
    title: "API Gateway Timeout",
    serviceName: "api-gateway",
    severity: "Critical",
    status: "open",
    escalated: false,
    source: "webhook",
    context: "Upstream 504 errors on /checkout",
    linkedInvestigationIds: [],
    openedAt: now,
    updatedAt: now,
    notificationHistory: [],
    labels: { env: "prod", job: "api-gateway" },
    annotations: { summary: "Gateway 504" },
    ...overrides,
  };
}

test("shouldAutoInvestigate gates on status, linked investigations, and severity", () => {
  assert.equal(shouldAutoInvestigate(makeIncident()), true);
  assert.equal(shouldAutoInvestigate(makeIncident({ status: "investigating" })), false);
  assert.equal(shouldAutoInvestigate(makeIncident({ status: "resolved" })), false);
  assert.equal(shouldAutoInvestigate(makeIncident({ linkedInvestigationIds: ["inv-1"] })), false);
  assert.equal(shouldAutoInvestigate(makeIncident({ severity: "Low" })), false);
});

test("buildSyntheticLogs marks all lines with [NORTHSTAR-AUTO] and includes alert metadata", () => {
  const inc = makeIncident();
  const logs = buildSyntheticLogs(inc);
  const lines = logs.split("\n");
  assert.ok(lines.length >= 5);
  for (const line of lines) {
    assert.ok(line.includes("[NORTHSTAR-AUTO]"), `Missing prefix in line: ${line}`);
  }
  assert.match(logs, /API Gateway Timeout/);
  assert.match(logs, /api-gateway/);
  assert.match(logs, /Upstream 504 errors/);
});
