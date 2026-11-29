/**
 * escalationPolicyService.ts
 *
 * Time-based SLA escalation policy for unacknowledged / unresolved incidents.
 * Runs periodically in the background and escalates High/Critical incidents
 * that remain open or investigating beyond ESCALATION_SLA_MINUTES.
 */

import type { IncidentRecord, SeverityLevel } from "../types.js";
import { escalateIncident, isSeverityAtLeast, listIncidents } from "./incidentService.js";
import { sendNotification } from "./notificationService.js";

const DEFAULT_SLA_MINUTES = 15;

export function getEscalationSlaMinutes(): number {
  const parsed = Number(process.env.ESCALATION_SLA_MINUTES);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SLA_MINUTES;
}

export async function evaluateEscalationPolicies(opts?: {
  nowMs?: number;
  slaMinutes?: number;
  minSeverity?: SeverityLevel;
}): Promise<IncidentRecord[]> {
  const nowMs = opts?.nowMs ?? Date.now();
  const slaMs = (opts?.slaMinutes ?? getEscalationSlaMinutes()) * 60_000;
  const minSeverity = opts?.minSeverity ?? "High";

  const candidates = listIncidents().filter(
    (inc) =>
      inc.status !== "resolved" &&
      !inc.escalated &&
      isSeverityAtLeast(inc.severity, minSeverity)
  );

  const escalatedList: IncidentRecord[] = [];
  for (const inc of candidates) {
    const openedMs = new Date(inc.openedAt).getTime();
    if (Number.isNaN(openedMs)) continue;
    if (nowMs - openedMs >= slaMs) {
      const updated = escalateIncident(inc.id);
      escalatedList.push(updated);
      await sendNotification({ incident: updated, event: "escalated" });
    }
  }

  return escalatedList;
}

export function startEscalationScheduler(intervalMs = 60_000): NodeJS.Timeout {
  const timer = setInterval(() => {
    void evaluateEscalationPolicies().catch((err) => {
      console.error("[NORTHSTAR][EscalationScheduler] Evaluation failed:", err);
    });
  }, intervalMs);
  timer.unref?.();
  return timer;
}
