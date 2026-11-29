import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "northstar-storage-test-"));
process.env.STORAGE_MODE = "file";
process.env.STORAGE_DIR = tempDirectory;

const makeRecord = (id: string, title: string) => ({
  id,
  title,
  serviceName: "api",
  explanationMode: "developer",
  createdAt: new Date().toISOString(),
  source: "gemini",
  isSimulated: false,
  redactedLogs: "L1: ERROR [REDACTED_SECRET] connection refused",
  redaction: { redactedCount: 1, patterns: [], warning: "test" },
  metadata: {},
  analysis: {},
  modelUsed: "test-model",
  evidenceVerification: { submittedCount: 0, verifiedCount: 0, ungroundedDroppedCount: 0 },
  pipelineStages: [],
  notes: "",
});

fs.writeFileSync(
  path.join(tempDirectory, "northstar-store.json"),
  JSON.stringify({ schemaVersion: 1, investigations: [makeRecord("inv-seeded", "Seeded record")], simulations: [] }),
  { mode: 0o600 }
);

const storage = await import("../server/services/storageService.ts");

test("file storage restores existing records and persists new redacted investigations", () => {
  storage.initializeStorage();
  assert.equal(storage.getStorageStatus().persistenceMode, "file-json");
  assert.equal(storage.getInvestigationById("inv-seeded")?.title, "Seeded record");

  const record = makeRecord("inv-storage-test", "Storage persistence test") as any;
  storage.saveInvestigation(record);
  assert.equal(storage.getInvestigationById(record.id)?.title, record.title);

  const filePath = path.join(tempDirectory, "northstar-store.json");
  const saved = JSON.parse(fs.readFileSync(filePath, "utf8"));
  assert.equal(saved.schemaVersion, 2);
  assert.ok(saved.investigations.some((item: { id: string }) => item.id === record.id));
  assert.equal(saved.investigations[1].redactedLogs, record.redactedLogs);
});

test("file storage persists and queries live incident records", () => {
  const now = new Date().toISOString();
  const inc = {
    id: "inc-storage-test",
    fingerprint: "fp-storage-1",
    title: "Persisted Incident",
    serviceName: "api",
    severity: "High" as const,
    status: "open" as const,
    escalated: false,
    source: "webhook" as const,
    linkedInvestigationIds: [],
    openedAt: now,
    updatedAt: now,
    notificationHistory: [],
  };
  storage.saveIncident(inc);
  assert.equal(storage.getIncidentById("inc-storage-test")?.title, "Persisted Incident");

  const filePath = path.join(tempDirectory, "northstar-store.json");
  const saved = JSON.parse(fs.readFileSync(filePath, "utf8"));
  assert.ok(Array.isArray(saved.incidents));
  assert.ok(saved.incidents.some((item: { id: string }) => item.id === "inc-storage-test"));
});
