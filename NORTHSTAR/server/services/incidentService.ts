/**
 * incidentService.ts
 *
 * Core incident CRUD and lifecycle state machine for NORTHSTAR B3.
 * All incident records are managed through this module.
 * The existing investigation pipeline (investigationService.ts) is NOT imported
 * here — that bridge lives in alertPipelineTrigger.ts.
 */

import crypto from "crypto";
import {
  IncidentRecord,
  IncidentStatus,
  NormalizedAlert,
  NotificationRecord,
  SeverityLevel,
} from "../types.js";
import {
  getIncidentById as storageGet,
  listIncidents as storageList,
  saveIncident,
  updateIncident,
} from "./storageService.js";

// ─── Fingerprint dedup window ────────────────────────────────────────────────

const DEFAULT_DEDUP_WINDOW_MS = 60 * 60 * 1000; // 1 hour
// Map<fingerprint, receivedAt timestamp>
const seenFingerprints = new Map<string, number>();

/**
 * Returns true if the same fingerprint was seen within the dedup window OR
 * if an active (non-resolved) persisted incident with this fingerprint already exists
 * (ensuring deduplication survives server restarts).
 */
export function isDuplicateFingerprint(
  fingerprint: string,
  windowMs = DEFAULT_DEDUP_WINDOW_MS
): boolean {
  const now = Date.now();
  purgeExpiredFingerprints(now, windowMs);
  if (seenFingerprints.has(fingerprint)) {
    return true;
  }
  const activePersisted = storageList().some(
    (inc) => inc.fingerprint === fingerprint && inc.status !== "resolved"
  );
  if (activePersisted) {
    seenFingerprints.set(fingerprint, now);
    return true;
  }
  return false;
}

/** Records a fingerprint as seen right now. */
export function recordFingerprint(fingerprint: string): void {
  seenFingerprints.set(fingerprint, Date.now());
}

function purgeExpiredFingerprints(now: number, windowMs: number): void {
  const cutoff = now - windowMs;
  for (const [fp, ts] of seenFingerprints) {
    if (ts < cutoff) seenFingerprints.delete(fp);
  }
}

// ─── CRUD ────────────────────────────────────────────────────────────────────

export function createIncident(alert: NormalizedAlert): IncidentRecord {
  const now = new Date().toISOString();
  const record: IncidentRecord = {
    id: `inc-${crypto.randomBytes(8).toString("hex")}`,
    fingerprint: alert.fingerprint,
    title: alert.title,
    serviceName: alert.serviceName,
    severity: alert.severity,
    status: "open",
    escalated: false,
    source: "webhook",
    sourcePayload: alert.sourcePayload,
    context: alert.description || undefined,
    linkedInvestigationIds: [],
    openedAt: now,
    updatedAt: now,
    notificationHistory: [],
    labels: alert.labels,
    annotations: alert.annotations,
    ...(alert.attachedLogs ? { attachedLogs: alert.attachedLogs } : {}),
  };
  recordFingerprint(alert.fingerprint);
  return saveIncident(record);
}

export function getIncidentById(id: string): IncidentRecord | null {
  return storageGet(id);
}

export function listIncidents(opts?: {
  status?: IncidentStatus;
  limit?: number;
}): IncidentRecord[] {
  return storageList(opts);
}

// ─── State machine ───────────────────────────────────────────────────────────

/**
 * Valid transitions:
 *   open        → investigating  (auto or manual)
 *   open        → resolved       (manual only, reason required)
 *   investigating → resolved     (after verification)
 *   investigating → open         (investigation failed, allow retry)
 *   resolved    → open           (reopen)
 */
const VALID_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  open: ["investigating", "resolved"],
  investigating: ["resolved", "open"],
  resolved: ["open"],
};

export function transitionIncident(
  id: string,
  newStatus: IncidentStatus,
  reason?: string
): IncidentRecord {
  const incident = requireIncident(id);
  const allowed = VALID_TRANSITIONS[incident.status];

  if (!allowed.includes(newStatus)) {
    throw new Error(
      `Invalid incident transition: ${incident.status} → ${newStatus}. ` +
        `Allowed from ${incident.status}: ${allowed.join(", ")}.`
    );
  }

  if (newStatus === "resolved" && incident.status === "open" && !reason) {
    throw new Error(
      "A reason is required when resolving an incident from open state without an investigation."
    );
  }

  const now = new Date().toISOString();
  const updated: IncidentRecord = {
    ...incident,
    status: newStatus,
    updatedAt: now,
    ...(newStatus === "resolved" ? { resolvedAt: now } : {}),
  };
  if (newStatus === "resolved") {
    seenFingerprints.delete(incident.fingerprint);
  }
  return updateIncident(updated);
}

export function escalateIncident(id: string): IncidentRecord {
  const incident = requireIncident(id);
  if (incident.status === "resolved") {
    throw new Error("Cannot escalate a resolved incident.");
  }
  if (incident.escalated) {
    return incident; // already escalated, idempotent
  }
  const now = new Date().toISOString();
  const updated: IncidentRecord = {
    ...incident,
    escalated: true,
    escalatedAt: now,
    updatedAt: now,
  };
  return updateIncident(updated);
}

export function reopenIncident(id: string, reason?: string): IncidentRecord {
  const incident = requireIncident(id);
  if (incident.status !== "resolved") {
    throw new Error(`Cannot reopen an incident with status "${incident.status}".`);
  }
  const now = new Date().toISOString();
  const updated: IncidentRecord = {
    ...incident,
    status: "open",
    escalated: false,
    resolvedAt: undefined,
    updatedAt: now,
    context: reason
      ? `[Reopened: ${reason}] ${incident.context || ""}`.trim()
      : incident.context,
  };
  // Re-record fingerprint so dedup window resets for the reopened incident
  recordFingerprint(incident.fingerprint);
  return updateIncident(updated);
}

// ─── Investigation linking ───────────────────────────────────────────────────

export function linkInvestigationToIncident(
  incidentId: string,
  investigationId: string
): IncidentRecord {
  const incident = requireIncident(incidentId);
  if (incident.linkedInvestigationIds.includes(investigationId)) {
    return incident; // idempotent
  }
  const updated: IncidentRecord = {
    ...incident,
    linkedInvestigationIds: [...incident.linkedInvestigationIds, investigationId],
    latestInvestigationId: investigationId,
    updatedAt: new Date().toISOString(),
  };
  return updateIncident(updated);
}

// ─── Notification recording ──────────────────────────────────────────────────

export function recordNotification(
  incidentId: string,
  record: NotificationRecord
): void {
  const incident = getIncidentById(incidentId);
  if (!incident) return;
  const updated: IncidentRecord = {
    ...incident,
    notificationHistory: [...incident.notificationHistory, record],
    updatedAt: new Date().toISOString(),
  };
  updateIncident(updated);
}

// ─── Helper ──────────────────────────────────────────────────────────────────

function requireIncident(id: string): IncidentRecord {
  const incident = storageGet(id);
  if (!incident) {
    throw new Error(`Incident "${id}" not found.`);
  }
  return incident;
}

// ─── Severity ordering (for threshold checks) ────────────────────────────────

const SEVERITY_ORDER: Record<SeverityLevel, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

export function isSeverityAtLeast(
  actual: SeverityLevel,
  minimum: SeverityLevel
): boolean {
  return SEVERITY_ORDER[actual] >= SEVERITY_ORDER[minimum];
}
