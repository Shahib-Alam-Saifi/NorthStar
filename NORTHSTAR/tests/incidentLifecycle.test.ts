import test from "node:test";
import assert from "node:assert/strict";
import {
  createIncident,
  escalateIncident,
  getIncidentById,
  isDuplicateFingerprint,
  linkInvestigationToIncident,
  listIncidents,
  reopenIncident,
  transitionIncident,
} from "../server/services/incidentService.ts";
import type { NormalizedAlert } from "../server/types.ts";

function makeAlert(overrides: Partial<NormalizedAlert> = {}): NormalizedAlert {
  return {
    fingerprint: `fp-${Math.random().toString(36).slice(2, 10)}`,
    title: "High 5xx Rate on Payment Service",
    serviceName: "payment-service",
    severity: "Critical",
    status: "firing",
    description: "Error rate exceeded 15% over 5m",
    labels: { severity: "critical", job: "payment-service" },
    annotations: { summary: "High 5xx Rate" },
    sourcePayload: { test: true },
    receivedAt: new Date().toISOString(),
    ...overrides,
  };
}

test("incident lifecycle: create -> investigating -> resolved -> reopen", () => {
  const alert = makeAlert();
  const inc = createIncident(alert);

  assert.ok(inc.id.startsWith("inc-"));
  assert.equal(inc.status, "open");
  assert.equal(inc.escalated, false);
  assert.equal(getIncidentById(inc.id)?.id, inc.id);

  // open -> investigating
  const investigating = transitionIncident(inc.id, "investigating");
  assert.equal(investigating.status, "investigating");

  // investigating -> resolved
  const resolved = transitionIncident(inc.id, "resolved");
  assert.equal(resolved.status, "resolved");
  assert.ok(resolved.resolvedAt);

  // resolved -> open (reopen)
  const reopened = reopenIncident(inc.id, "Recurrence detected");
  assert.equal(reopened.status, "open");
  assert.equal(reopened.resolvedAt, undefined);
  assert.match(reopened.context || "", /Recurrence detected/);
});

test("incident lifecycle: invalid transitions and missing reason throw", () => {
  const inc = createIncident(makeAlert());

  // open -> resolved without reason throws
  assert.throws(() => transitionIncident(inc.id, "resolved"), /reason is required/i);

  // open -> resolved WITH reason succeeds
  const resolved = transitionIncident(inc.id, "resolved", "False alarm verified");
  assert.equal(resolved.status, "resolved");

  // resolved -> investigating is invalid
  assert.throws(() => transitionIncident(inc.id, "investigating"), /Invalid incident transition/);

  // escalating resolved incident throws
  assert.throws(() => escalateIncident(inc.id), /Cannot escalate a resolved incident/);
});

test("incident escalation is idempotent and linkInvestigationToIncident tracks unique IDs", () => {
  const inc = createIncident(makeAlert());
  const esc1 = escalateIncident(inc.id);
  assert.equal(esc1.escalated, true);
  assert.ok(esc1.escalatedAt);

  const esc2 = escalateIncident(inc.id);
  assert.equal(esc2.escalatedAt, esc1.escalatedAt);

  const linked1 = linkInvestigationToIncident(inc.id, "inv-111");
  const linked2 = linkInvestigationToIncident(inc.id, "inv-111");
  assert.deepEqual(linked2.linkedInvestigationIds, ["inv-111"]);
  assert.equal(linked1.latestInvestigationId, "inv-111");
});

test("duplicate fingerprint detection tracks seen fingerprints", () => {
  const fp = `unique-fp-${Date.now()}`;
  assert.equal(isDuplicateFingerprint(fp), false);
  createIncident(makeAlert({ fingerprint: fp }));
  assert.equal(isDuplicateFingerprint(fp), true);
  assert.ok(listIncidents().some((i) => i.fingerprint === fp));
});
