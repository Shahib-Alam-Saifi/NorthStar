import test from "node:test";
import assert from "node:assert/strict";
import { buildCorrelatedLogStream } from "../server/services/multiServiceCorrelator.ts";

test("buildCorrelatedLogStream merges services chronologically, redacts secrets, and tracks propagation", () => {
  const result = buildCorrelatedLogStream([
    {
      serviceName: "api-gateway",
      logs: [
        "2026-11-29T10:00:02Z ERROR 503 upstream timeout Authorization: Bearer secret-jwt-token",
        "2026-11-29T10:00:03Z WARN retrying checkout request",
      ].join("\n"),
    },
    {
      serviceName: "database",
      logs: "2026-11-29T10:00:01Z FATAL connection pool exhausted max_connections=100",
    },
  ]);

  assert.equal(result.serviceStats.length, 2);
  assert.equal(result.earliestTimestamp, "2026-11-29T10:00:01Z");
  // Database failed at 10:00:01Z before api-gateway at 10:00:02Z
  assert.deepEqual(result.propagationOrder, ["database", "api-gateway"]);
  // Secret redacted before merging
  assert.doesNotMatch(result.mergedLogs, /secret-jwt-token/);
  assert.match(result.mergedLogs, /\[REDACTED/);
  // Lines tagged with service names
  assert.match(result.mergedLogs, /\[database\]/);
  assert.match(result.mergedLogs, /\[api-gateway\]/);
});

test("buildCorrelatedLogStream rejects empty or >5 services", () => {
  assert.throws(() => buildCorrelatedLogStream([]), /At least one/);
  assert.throws(
    () =>
      buildCorrelatedLogStream(
        Array.from({ length: 6 }, (_, i) => ({
          serviceName: `svc-${i}`,
          logs: "2026-11-29T10:00:00Z INFO healthy check",
        }))
      ),
    /maximum of 5/
  );
});
