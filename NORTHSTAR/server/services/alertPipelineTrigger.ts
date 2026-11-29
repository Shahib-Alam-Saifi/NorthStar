/**
 * alertPipelineTrigger.ts
 *
 * Bridges an IncidentRecord to the existing investigation pipeline.
 * The pipeline (investigationService.ts) is called WITHOUT modification.
 *
 * When no real log source is available, synthetic log lines are generated
 * from the alert metadata. All synthetic lines are prefixed [NORTHSTAR-AUTO]
 * so they are clearly identifiable in the UI and in Gemini prompts.
 */

import { IncidentRecord, SeverityLevel } from "../types.js";
import { executeInvestigationPipeline } from "./investigationService.js";
import {
  escalateIncident,
  isSeverityAtLeast,
  linkInvestigationToIncident,
  transitionIncident,
} from "./incidentService.js";
import {
  correlateDeployments,
  formatDeploymentContextForPrompt,
} from "./deploymentCorrelator.js";
import { sendNotification } from "./notificationService.js";

// ─── Configuration ────────────────────────────────────────────────────────────

const AUTO_INVESTIGATE = process.env.ALERT_AUTO_INVESTIGATE !== "false"; // default on
const MIN_SEVERITY_ENV = (process.env.ALERT_MIN_SEVERITY_INVESTIGATE?.trim() || "High") as SeverityLevel;
const AUTO_ESCALATE_SEVERITY = "Critical" as SeverityLevel;
const SYNTHETIC_PREFIX = "[NORTHSTAR-AUTO]";

// ─── Eligibility check ────────────────────────────────────────────────────────

/**
 * Returns true if the incident should trigger an automatic investigation.
 * Checks: master switch, severity threshold, status (must be open),
 * and that no investigation has been linked yet.
 */
export function shouldAutoInvestigate(incident: IncidentRecord): boolean {
  if (!AUTO_INVESTIGATE) return false;
  if (incident.status !== "open") return false;
  if (incident.linkedInvestigationIds.length > 0) return false;
  if (!isSeverityAtLeast(incident.severity, MIN_SEVERITY_ENV)) return false;
  return true;
}

// ─── Synthetic log builder ────────────────────────────────────────────────────

/**
 * Converts alert metadata into synthetic log lines that Gemini can reason over.
 * Every line is prefixed with [NORTHSTAR-AUTO] to signal it is derived data,
 * not a real log stream.
 */
export function buildSyntheticLogs(incident: IncidentRecord): string {
  const lines: string[] = [];
  const ts = incident.openedAt;

  lines.push(`${ts} ${SYNTHETIC_PREFIX} ALERT FIRED: ${incident.title}`);
  lines.push(`${ts} ${SYNTHETIC_PREFIX} Severity: ${incident.severity}  Source: ${incident.source}`);
  lines.push(`${ts} ${SYNTHETIC_PREFIX} Service: ${incident.serviceName}`);

  if (incident.labels && Object.keys(incident.labels).length > 0) {
    const labelStr = Object.entries(incident.labels)
      .map(([k, v]) => `${k}="${v}"`)
      .join("  ");
    lines.push(`${ts} ${SYNTHETIC_PREFIX} Labels: ${labelStr}`);
  }

  if (incident.annotations && Object.keys(incident.annotations).length > 0) {
    for (const [k, v] of Object.entries(incident.annotations)) {
      lines.push(`${ts} ${SYNTHETIC_PREFIX} Annotation[${k}]: ${v.slice(0, 300)}`);
    }
  }

  if (incident.context) {
    lines.push(`${ts} ${SYNTHETIC_PREFIX} Description: ${incident.context.slice(0, 400)}`);
  }

  lines.push(
    `${ts} ${SYNTHETIC_PREFIX} NOTE: These log lines are synthesized from alert metadata. ` +
    `No real application log stream was available at time of ingestion. ` +
    `Confidence will be lower than with real logs.`
  );

  return lines.join("\n");
}

// ─── Trigger (fire-and-forget) ────────────────────────────────────────────────

/**
 * Asynchronously triggers the investigation pipeline for an incident.
 * Returns immediately — the investigation runs in the background.
 * All errors are caught; a failure resets the incident to "open" for retry.
 */
export function triggerInvestigationAsync(incident: IncidentRecord): void {
  // Run as a detached microtask — webhook handler returns immediately
  Promise.resolve().then(() => runPipeline(incident)).catch((err) => {
    // Should never reach here because runPipeline catches internally
    console.error("[NORTHSTAR][AlertPipeline] Unexpected unhandled error:", err);
  });
}

async function runPipeline(incident: IncidentRecord): Promise<void> {
  try {
    // Transition to investigating
    transitionIncident(incident.id, "investigating");

    const hasRealLogs = Boolean(incident.attachedLogs && incident.attachedLogs.trim().length >= 10);
    const logs = hasRealLogs ? incident.attachedLogs! : buildSyntheticLogs(incident);

    const correlatedDeployments = correlateDeployments({
      affectedServices: [incident.serviceName],
      incidentTimestamp: incident.openedAt,
    });
    const deploymentContext = formatDeploymentContextForPrompt(correlatedDeployments);

    const contextParts = [
      hasRealLogs
        ? "[Auto-triggered by webhook alert with attached application logs]"
        : "[Auto-triggered by webhook alert with synthetic metadata logs]",
      incident.context || incident.title,
      deploymentContext,
    ].filter(Boolean);

    const record = await executeInvestigationPipeline({
      title: incident.title,
      serviceName: incident.serviceName,
      logs,
      context: contextParts.join(" "),
      explanationMode: "developer",
      isSimulated: false,
      autoRedact: true,
    });

    // Link investigation back to incident
    linkInvestigationToIncident(incident.id, record.id);

    // Notify: investigation complete
    void sendNotification({
      incident: { ...incident, status: "investigating", latestInvestigationId: record.id },
      event: "investigating",
      investigationSummary: record.analysis.executiveSummaryDeveloper,
    });

    // Auto-escalate Critical incidents after analysis
    if (isSeverityAtLeast(incident.severity, AUTO_ESCALATE_SEVERITY)) {
      try {
        const escalated = escalateIncident(incident.id);
        void sendNotification({ incident: escalated, event: "escalated" });
      } catch {
        // Escalation failure is non-critical
      }
    }

    console.log(
      `[NORTHSTAR][AlertPipeline] Investigation ${record.id} linked to incident ${incident.id}`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(
      `[NORTHSTAR][AlertPipeline] Investigation failed for incident ${incident.id}: ${msg.slice(0, 300)}`
    );
    // Reset to open so the incident can be manually re-investigated
    try {
      transitionIncident(incident.id, "open");
    } catch {
      // If transition fails (e.g. already resolved), ignore
    }
  }
}
