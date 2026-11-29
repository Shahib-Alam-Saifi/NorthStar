import test from "node:test";
import assert from "node:assert/strict";
import {
  clearDeployments,
  correlateDeployments,
  formatDeploymentContextForPrompt,
  listDeployments,
  recordDeployment,
} from "../server/services/deploymentCorrelator.ts";

test("correlateDeployments matches deployments within lookback window and ignores stale ones", () => {
  clearDeployments();
  const incidentTime = new Date("2026-11-29T15:00:00Z");

  // 12 minutes before incident on exact service
  const recent = recordDeployment({
    serviceName: "payment-service",
    version: "v2.14.0",
    commitSha: "abc1234",
    summary: "Updated connection pool config",
    deployedAt: new Date(incidentTime.getTime() - 12 * 60_000).toISOString(),
  });

  // 4 hours before incident (outside 60m default lookback)
  recordDeployment({
    serviceName: "payment-service",
    version: "v2.13.9",
    summary: "Old deploy",
    deployedAt: new Date(incidentTime.getTime() - 240 * 60_000).toISOString(),
  });

  // Unrelated service within window
  recordDeployment({
    serviceName: "billing-pdf",
    version: "v1.0.2",
    summary: "Unrelated deploy",
    deployedAt: new Date(incidentTime.getTime() - 5 * 60_000).toISOString(),
  });

  assert.equal(listDeployments("payment-service").length, 2);

  const correlated = correlateDeployments({
    affectedServices: ["payment-service"],
    incidentTimestamp: incidentTime.toISOString(),
  });

  assert.equal(correlated.length, 1);
  assert.equal(correlated[0].deployment.id, recent.id);
  assert.equal(correlated[0].minutesBeforeIncident, 12);
  assert.equal(correlated[0].serviceMatch, "exact");

  const promptText = formatDeploymentContextForPrompt(correlated);
  assert.match(promptText, /v2\.14\.0/);
  assert.match(promptText, /12m before incident/);
});
