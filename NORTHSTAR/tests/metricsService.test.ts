import test from "node:test";
import assert from "node:assert/strict";
import { createIncident, transitionIncident } from "../server/services/incidentService.ts";
import { computeIncidentMetrics } from "../server/services/metricsService.ts";
import type { NormalizedAlert } from "../server/types.ts";

function makeAlert(title: string, serviceName: string, severity: NormalizedAlert["severity"]): NormalizedAlert {
  return {
    fingerprint: `metrics-fp-${Math.random().toString(36).slice(2, 10)}`,
    title,
    serviceName,
    severity,
    status: "firing",
    description: title,
    labels: {},
    annotations: {},
    sourcePayload: {},
    receivedAt: new Date().toISOString(),
  };
}

test("computeIncidentMetrics aggregates real stored incident counts and MTTR", () => {
  const before = computeIncidentMetrics();

  const openInc = createIncident(makeAlert("Cache Miss Spike", "cache", "High"));
  const resolvedInc = createIncident(makeAlert("DB Timeout", "database", "Critical"));
  transitionIncident(resolvedInc.id, "resolved", "Verified fixed");

  const after = computeIncidentMetrics();
  assert.equal(after.totalIncidents, before.totalIncidents + 2);
  assert.equal(after.openIncidents, before.openIncidents + 1);
  assert.equal(after.resolvedIncidents, before.resolvedIncidents + 1);
  assert.ok(after.mttrMinutes !== null && after.mttrMinutes >= 0);
  assert.ok(after.byService.some((s) => s.serviceName === "cache" && s.open >= 1));
  assert.ok(openInc.id !== resolvedInc.id);
});
