import test from "node:test";
import assert from "node:assert/strict";
import { redactSensitiveLogs, sanitizeMetadataText, wrapUntrustedLogsForPrompt } from "../server/utils/security.ts";

test("redactSensitiveLogs removes common credentials while preserving surrounding log text", () => {
  const input = "Authorization: Bearer abc.def.ghi\npassword=supersecret\nservice started";
  const result = redactSensitiveLogs(input);
  assert.match(result.redactedLogs, /\[REDACTED/);
  assert.doesNotMatch(result.redactedLogs, /supersecret|abc\.def\.ghi/);
  assert.match(result.redactedLogs, /service started/);
  assert.ok(result.redaction.redactedCount >= 2);
});

test("sanitizeMetadataText strips control characters and bounds length", () => {
  assert.equal(sanitizeMetadataText("  NORTHSTAR\u0000  incident  ", 12, "fallback"), "NORTHSTAR in");
  assert.equal(sanitizeMetadataText("\u0000  ", 20, "fallback"), "fallback");
});

test("wrapUntrustedLogsForPrompt creates explicit unique data boundaries", () => {
  const first = wrapUntrustedLogsForPrompt("L1: ERROR database unavailable");
  const second = wrapUntrustedLogsForPrompt("L1: ERROR database unavailable");
  assert.notEqual(first.boundaryId, second.boundaryId);
  assert.ok(first.wrappedContent.includes(`<<<NORTHSTAR_UNTRUSTED_LOGS_${first.boundaryId}>>>`));
  assert.ok(first.wrappedContent.includes("L1: ERROR database unavailable"));
  assert.ok(first.wrappedContent.includes(`<<<END_NORTHSTAR_UNTRUSTED_LOGS_${first.boundaryId}>>>`));
});
