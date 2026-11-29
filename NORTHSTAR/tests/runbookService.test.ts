import test from "node:test";
import assert from "node:assert/strict";
import {
  clearSuppliedRunbooks,
  listRunbooks,
  matchRunbooks,
  registerSuppliedRunbook,
} from "../server/services/runbookService.ts";

test("matchRunbooks ranks relevant built-in runbook for DB pool exhaustion", () => {
  clearSuppliedRunbooks();
  const matches = matchRunbooks({
    title: "Database Connection Pool Exhausted",
    serviceName: "payment-service",
    textCorpus: "ERROR max_connections reached, acquire timeout after 30000ms",
  });
  assert.ok(matches.length >= 1);
  assert.equal(matches[0].runbook.id, "rb-db-pool-exhaustion");
  assert.equal(matches[0].runbook.requiresHumanApproval, true);
  assert.ok(matches[0].matchedSignals.length >= 2);
});

test("registerSuppliedRunbook adds custom runbook and matches against it", () => {
  clearSuppliedRunbooks();
  const custom = registerSuppliedRunbook({
    title: "Kafka Consumer Lag Runbook",
    services: ["order-worker"],
    keywords: ["consumer lag", "offset commit failed", "rebalance"],
    summary: "Handle Kafka partition rebalance storms.",
    diagnosticSteps: ["Check consumer group lag (read-only)."],
    remediationSteps: ["Requires human approval: Scale consumer replicas."],
  });

  assert.equal(custom.source, "supplied");
  assert.ok(listRunbooks().some((r) => r.id === custom.id));

  const matches = matchRunbooks({
    title: "Consumer lag spike",
    serviceName: "order-worker",
    textCorpus: "WARN offset commit failed during rebalance",
  });
  assert.equal(matches[0].runbook.id, custom.id);
});
