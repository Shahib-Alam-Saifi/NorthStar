import test from "node:test";
import assert from "node:assert/strict";
import { clusterLogAlerts, detectSeverity, parseLogs } from "../src/utils/logParser.ts";

test("parseLogs preserves original source line numbers across blank lines", () => {
  const parsed = parseLogs("2026-11-22T10:00:00Z INFO boot complete\n\n2026-11-22T10:00:02Z ERROR database timeout");
  assert.deepEqual(parsed.map((entry) => entry.lineNumber), [1, 3]);
  assert.equal(parsed[1].severity, "ERROR");
});

test("detectSeverity classifies common incident signals", () => {
  assert.equal(detectSeverity("FATAL process crashed"), "FATAL");
  assert.equal(detectSeverity("ERROR connection refused"), "ERROR");
  assert.equal(detectSeverity("WARN retrying request"), "WARN");
  assert.equal(detectSeverity("DEBUG cache hit"), "DEBUG");
  assert.equal(detectSeverity("service started"), "INFO");
});

test("clusterLogAlerts groups repeated normalized error patterns", () => {
  const entries = parseLogs([
    "2026-11-22T10:00:00Z ERROR [api-service] request failed after 120ms",
    "2026-11-22T10:00:01Z ERROR [api-service] request failed after 240ms",
  ].join("\n"));
  const clusters = clusterLogAlerts(entries);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].count, 2);
  assert.deepEqual(clusters[0].sampleLineNumbers, [1, 2]);
});
