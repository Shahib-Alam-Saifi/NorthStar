import test from "node:test";
import assert from "node:assert/strict";
import { clearCooldowns, sendNotification } from "../server/services/notificationService.ts";
import type { IncidentRecord } from "../server/types.ts";

function makeIncident(overrides: Partial<IncidentRecord> = {}): IncidentRecord {
  const now = new Date().toISOString();
  return {
    id: `inc-notif-${Math.random().toString(36).slice(2, 8)}`,
    fingerprint: "fp-test",
    title: "Checkout 503 Spike",
    serviceName: "checkout-api",
    severity: "Critical",
    status: "open",
    escalated: false,
    source: "webhook",
    linkedInvestigationIds: [],
    openedAt: now,
    updatedAt: now,
    notificationHistory: [],
    ...overrides,
  };
}

test("sendNotification falls back to console when SLACK_WEBHOOK_URL is unset", async () => {
  clearCooldowns();
  const inc = makeIncident();
  const res = await sendNotification({
    incident: inc,
    event: "opened",
    investigationSummary: "Connection pool saturated",
  });
  assert.equal(res.channel, "console");
  assert.equal(res.success, true);
  assert.equal(res.event, "opened");
});

test("sendNotification enforces cooldown for duplicate incident+event", async () => {
  clearCooldowns();
  const inc = makeIncident();
  const first = await sendNotification({ incident: inc, event: "opened" });
  assert.equal(first.success, true);

  const second = await sendNotification({ incident: inc, event: "opened" });
  assert.equal(second.success, false);
  assert.equal(second.failureReason, "cooldown active");

  // Different event for same incident is not blocked by opened cooldown
  const escalated = await sendNotification({ incident: inc, event: "escalated" });
  assert.equal(escalated.success, true);
});

test("sendNotification skips Low severity incidents below threshold", async () => {
  clearCooldowns();
  const inc = makeIncident({ severity: "Low" });
  const res = await sendNotification({ incident: inc, event: "opened" });
  assert.equal(res.success, false);
  assert.match(res.failureReason || "", /below threshold/i);
});
