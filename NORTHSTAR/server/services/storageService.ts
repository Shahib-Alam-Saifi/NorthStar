import crypto from "crypto";
import fs from "node:fs";
import path from "node:path";
import {
  ActiveSimulation,
  DeploymentEvent,
  IncidentRecord,
  IncidentStatus,
  RunbookEntry,
  ServiceEdgeData,
  ServiceNodeData,
  StoredInvestigation,
} from "../types.js";
import { BASE_EDGES, BASE_SERVICES, DEMO_INCIDENTS, DEMO_SCENARIOS } from "../data/demoScenarios.js";

const MAX_STORED_INVESTIGATIONS = 50;
const MAX_STORED_SIMULATIONS = 25;
const MAX_STORED_INCIDENTS = 200;
const MAX_STORED_RUNBOOKS = 50;
const MAX_STORED_DEPLOYMENTS = 200;
const MAX_STORAGE_FILE_BYTES = 25 * 1024 * 1024;

// Memory is the safe default. Set STORAGE_MODE=file to retain redacted investigations
// across restarts on a persistent server filesystem. Never store unredacted input logs.
const investigationsStore = new Map<string, StoredInvestigation>();
const simulationsStore = new Map<string, ActiveSimulation>();
// B3: live incident records, user-supplied runbooks, and deployment events
const incidentsStore = new Map<string, IncidentRecord>();
const runbooksStore = new Map<string, RunbookEntry>();
const deploymentsStore = new Map<string, DeploymentEvent>();

const storageMode = process.env.STORAGE_MODE === "file" ? "file-json" : "ephemeral-memory";
const storageDirectory = path.resolve(process.env.STORAGE_DIR || "./data");
const storageFile = path.join(storageDirectory, "northstar-store.json");
let storageWarning: string | null = null;
let initialized = false;

// schemaVersion 2 adds incidents, runbooks, and deployments; version 1 loads them empty
interface PersistedState {
  schemaVersion: 2;
  investigations: StoredInvestigation[];
  simulations: ActiveSimulation[];
  incidents: IncidentRecord[];
  runbooks?: RunbookEntry[];
  deployments?: DeploymentEvent[];
}

function persistState(): void {
  if (storageMode !== "file-json") return;
  try {
    fs.mkdirSync(storageDirectory, { recursive: true, mode: 0o700 });
    const state: PersistedState = {
      schemaVersion: 2,
      investigations: Array.from(investigationsStore.values()),
      simulations: Array.from(simulationsStore.values()),
      incidents: Array.from(incidentsStore.values()),
      runbooks: Array.from(runbooksStore.values()),
      deployments: Array.from(deploymentsStore.values()),
    };
    const serialized = JSON.stringify(state);
    if (Buffer.byteLength(serialized, "utf8") > MAX_STORAGE_FILE_BYTES) {
      throw new Error("Persistent storage reached its 25MB safety limit; remove older investigations or use memory mode.");
    }
    const temporaryFile = `${storageFile}.${process.pid}.tmp`;
    fs.writeFileSync(temporaryFile, serialized, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(temporaryFile, storageFile);
    try { fs.chmodSync(storageFile, 0o600); } catch { /* platform may not support POSIX modes */ }
    storageWarning = null;
  } catch (error) {
    storageWarning = error instanceof Error ? error.message : "Persistent storage write failed";
    console.error("NORTHSTAR persistent storage write failed; data remains in process memory.", storageWarning);
  }
}

export function initializeStorage(): void {
  if (initialized) return;
  initialized = true;
  if (storageMode !== "file-json") return;
  try {
    if (!fs.existsSync(storageFile)) return;
    const fileStats = fs.statSync(storageFile);
    if (fileStats.size > MAX_STORAGE_FILE_BYTES) {
      throw new Error("Persistent storage file exceeds the 25MB safety limit.");
    }
    const raw = JSON.parse(fs.readFileSync(storageFile, "utf8")) as Omit<Partial<PersistedState>, "schemaVersion"> & { schemaVersion?: number };
    // Accept both schemaVersion 1 (pre-B3) and 2 (B3+)
    if (!raw.schemaVersion || (raw.schemaVersion !== 1 && raw.schemaVersion !== 2) ||
        !Array.isArray(raw.investigations) || !Array.isArray(raw.simulations)) {
      throw new Error("Unsupported or malformed storage file schema");
    }
    for (const item of raw.investigations.slice(-MAX_STORED_INVESTIGATIONS)) {
      if (item && typeof item.id === "string" && typeof item.redactedLogs === "string") {
        investigationsStore.set(item.id, item as StoredInvestigation);
      }
    }
    for (const item of raw.simulations.slice(-MAX_STORED_SIMULATIONS)) {
      if (item && typeof item.id === "string") simulationsStore.set(item.id, item as ActiveSimulation);
    }
    // Load incidents, supplied runbooks, and deployments (present in schema v2)
    const rawIncidents = Array.isArray(raw.incidents) ? raw.incidents : [];
    for (const item of rawIncidents.slice(-MAX_STORED_INCIDENTS)) {
      if (item && typeof item.id === "string") {
        incidentsStore.set(item.id, item as IncidentRecord);
      }
    }
    const rawRunbooks = Array.isArray(raw.runbooks) ? raw.runbooks : [];
    for (const item of rawRunbooks.slice(-MAX_STORED_RUNBOOKS)) {
      if (item && typeof item.id === "string") {
        runbooksStore.set(item.id, item as RunbookEntry);
      }
    }
    const rawDeployments = Array.isArray(raw.deployments) ? raw.deployments : [];
    for (const item of rawDeployments.slice(-MAX_STORED_DEPLOYMENTS)) {
      if (item && typeof item.id === "string") {
        deploymentsStore.set(item.id, item as DeploymentEvent);
      }
    }
  } catch (error) {
    storageWarning = error instanceof Error ? error.message : "Persistent storage could not be loaded";
    console.error("NORTHSTAR persistent storage could not be loaded; starting with empty memory stores.", storageWarning);
  }
}

export function getStorageStatus() {
  return {
    persistenceMode: storageMode,
    persistenceWarning: storageWarning,
    storedInvestigations: investigationsStore.size,
    storedIncidents: incidentsStore.size,
    storedRunbooks: runbooksStore.size,
    storedDeployments: deploymentsStore.size,
  };
}

// ─── B3: Runbook & Deployment store functions ────────────────────────────────

export function saveSuppliedRunbook(entry: RunbookEntry): RunbookEntry {
  if (runbooksStore.size >= MAX_STORED_RUNBOOKS) {
    const oldestKey = runbooksStore.keys().next().value;
    if (oldestKey) runbooksStore.delete(oldestKey);
  }
  runbooksStore.set(entry.id, entry);
  persistState();
  return entry;
}

export function listSuppliedRunbooks(): RunbookEntry[] {
  return Array.from(runbooksStore.values()).reverse();
}

export function clearStoredRunbooks(): void {
  runbooksStore.clear();
  persistState();
}

export function saveDeployment(event: DeploymentEvent): DeploymentEvent {
  if (deploymentsStore.size >= MAX_STORED_DEPLOYMENTS) {
    const oldestKey = deploymentsStore.keys().next().value;
    if (oldestKey) deploymentsStore.delete(oldestKey);
  }
  deploymentsStore.set(event.id, event);
  persistState();
  return event;
}

export function listStoredDeployments(): DeploymentEvent[] {
  return Array.from(deploymentsStore.values()).sort(
    (a, b) => new Date(b.deployedAt).getTime() - new Date(a.deployedAt).getTime()
  );
}

export function clearStoredDeployments(): void {
  deploymentsStore.clear();
  persistState();
}

// ─── B3: Incident store functions ────────────────────────────────────────────

export function saveIncident(record: IncidentRecord): IncidentRecord {
  if (incidentsStore.size >= MAX_STORED_INCIDENTS) {
    // Evict oldest resolved incident first; then oldest by openedAt
    const all = Array.from(incidentsStore.values()).sort(
      (a, b) => new Date(a.openedAt).getTime() - new Date(b.openedAt).getTime()
    );
    const evict = all.find((i) => i.status === "resolved") ?? all[0];
    if (evict) incidentsStore.delete(evict.id);
  }
  incidentsStore.set(record.id, record);
  persistState();
  return record;
}

export function getIncidentById(id: string): IncidentRecord | null {
  return incidentsStore.get(id) ?? null;
}

export function updateIncident(record: IncidentRecord): IncidentRecord {
  if (!incidentsStore.has(record.id)) {
    throw new Error(`Cannot update: incident "${record.id}" not found in store.`);
  }
  incidentsStore.set(record.id, record);
  persistState();
  return record;
}

export function listIncidents(opts?: {
  status?: IncidentStatus;
  limit?: number;
}): IncidentRecord[] {
  let records = Array.from(incidentsStore.values()).sort(
    (a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime()
  );
  if (opts?.status) {
    records = records.filter((r) => r.status === opts.status);
  }
  if (opts?.limit) {
    records = records.slice(0, opts.limit);
  }
  return records;
}

export function saveInvestigation(record: StoredInvestigation): StoredInvestigation {
  if (investigationsStore.size >= MAX_STORED_INVESTIGATIONS) {
    const oldestKey = investigationsStore.keys().next().value;
    if (oldestKey) investigationsStore.delete(oldestKey);
  }
  investigationsStore.set(record.id, record);
  persistState();
  return record;
}

export function getInvestigationById(id: string): StoredInvestigation | null {
  return investigationsStore.get(id) || null;
}

export function updateInvestigationNotes(id: string, notes: string): StoredInvestigation | null {
  const existing = investigationsStore.get(id);
  if (!existing) return null;
  const updated = { ...existing, notes: notes.slice(0, 8000) };
  investigationsStore.set(id, updated);
  persistState();
  return updated;
}

export function listUserInvestigations(): StoredInvestigation[] {
  return Array.from(investigationsStore.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function startDemoSimulation(scenarioId: string): ActiveSimulation | null {
  const scenario = DEMO_SCENARIOS.find((s) => s.id === scenarioId);
  if (!scenario) return null;

  const services: ServiceNodeData[] = BASE_SERVICES.map((svc) => {
    if (scenario.affectedNodeIds.includes(svc.id)) {
      return {
        ...svc,
        status: "affected",
        latencyMs: svc.latencyMs * 18,
        errorRatePct: Number((svc.errorRatePct + 14.2).toFixed(2)),
      };
    }
    if (scenario.warningNodeIds.includes(svc.id)) {
      return {
        ...svc,
        status: "warning",
        latencyMs: svc.latencyMs * 4,
        errorRatePct: Number((svc.errorRatePct + 2.4).toFixed(2)),
      };
    }
    return { ...svc };
  });

  const edges: ServiceEdgeData[] = BASE_EDGES.map((edge) => ({
    ...edge,
    isPropagationPath: scenario.propagationEdges.some(
      ([from, to]) =>
        (edge.from === from && edge.to === to) || (edge.from === to && edge.to === from)
    ),
  }));

  const sim: ActiveSimulation = {
    id: `sim-${crypto.randomBytes(4).toString("hex")}`,
    scenarioId: scenario.id,
    scenarioTitle: scenario.title,
    isSimulated: true,
    startedAt: new Date().toISOString(),
    status: "active",
    services,
    edges,
    timeline: scenario.recordedReplay,
    expectedSymptoms: scenario.expectedSymptoms,
  };

  if (simulationsStore.size >= MAX_STORED_SIMULATIONS) {
    const oldestKey = simulationsStore.keys().next().value;
    if (oldestKey) simulationsStore.delete(oldestKey);
  }
  simulationsStore.set(sim.id, sim);
  persistState();
  return sim;
}

export function getSimulationById(id: string): ActiveSimulation | null {
  return simulationsStore.get(id) || null;
}

export function getIncidentsDirectory() {
  return {
    persistenceMode: storageMode,
    demoIncidents: DEMO_INCIDENTS,
    userInvestigations: listUserInvestigations().map((inv) => ({
      id: inv.id,
      title: inv.title,
      service: inv.serviceName,
      severity: inv.analysis.incidentSeverity,
      status: "Analyzed",
      createdAt: inv.createdAt,
      summary: inv.analysis.executiveSummaryDeveloper,
      isSimulated: inv.isSimulated,
      scenarioId: inv.scenarioId,
    })),
  };
}

export function getIncidentOrScenarioById(id: string) {
  const userInv = getInvestigationById(id);
  if (userInv) {
    return { kind: "investigation" as const, isSimulated: userInv.isSimulated, record: userInv };
  }
  const demoInc = DEMO_INCIDENTS.find((i) => i.id === id);
  if (demoInc) {
    const scenario = DEMO_SCENARIOS.find((s) => s.id === demoInc.scenarioId) || null;
    return { kind: "demo-incident" as const, isSimulated: true, incident: demoInc, scenario };
  }
  const scenario = DEMO_SCENARIOS.find((s) => s.id === id);
  if (scenario) {
    return { kind: "demo-scenario" as const, isSimulated: true, scenario };
  }
  return null;
}
