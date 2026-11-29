/**
 * notificationService.ts
 *
 * Sends incident notifications to Slack (or console fallback).
 * Features: retry with exponential backoff, per-incident cooldown,
 * severity filter, and notification recording on the incident.
 *
 * NEVER includes: raw log content, API keys, internal file paths,
 * stack traces, or unredacted user data.
 */

import { IncidentRecord, NotificationRecord } from "../types.js";
import { recordNotification } from "./incidentService.js";

// ─── Configuration ────────────────────────────────────────────────────────────

function getSlackWebhookUrl(): string {
  return process.env.SLACK_WEBHOOK_URL?.trim() || "";
}
function getEmailWebhookUrl(): string {
  return process.env.EMAIL_WEBHOOK_URL?.trim() || "";
}
function getOncallEmailTo(): string {
  return process.env.ONCALL_EMAIL_TO?.trim() || "";
}

const COOLDOWN_MS = Number(process.env.NOTIFICATION_COOLDOWN_MS) || 5 * 60 * 1000; // 5 min
const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = Number(process.env.NOTIFICATION_BACKOFF_MS) || 1000;

// Minimum severity to send notifications (default: High and above)
const MIN_SEVERITY_ENV = process.env.SLACK_NOTIFICATION_MIN_SEVERITY?.trim() || "High";
const SEVERITY_ORDER: Record<string, number> = {
  Critical: 4, High: 3, Medium: 2, Low: 1,
};
const MIN_SEVERITY_RANK = SEVERITY_ORDER[MIN_SEVERITY_ENV] ?? 3;

// ─── Cooldown tracking ────────────────────────────────────────────────────────

// Key: `${incidentId}:${event}` → timestamp of last send
const cooldownMap = new Map<string, number>();

function isCoolingDown(incidentId: string, event: NotificationRecord["event"]): boolean {
  const key = `${incidentId}:${event}`;
  const last = cooldownMap.get(key);
  if (!last) return false;
  return Date.now() - last < COOLDOWN_MS;
}

function markSent(incidentId: string, event: NotificationRecord["event"]): void {
  cooldownMap.set(`${incidentId}:${event}`, Date.now());
}

// ─── Slack message formatting ─────────────────────────────────────────────────

function severityEmoji(severity: string): string {
  if (severity === "Critical") return "🔴";
  if (severity === "High") return "🟠";
  if (severity === "Medium") return "🟡";
  return "🟢";
}

function statusLabel(status: string): string {
  if (status === "open") return "OPEN";
  if (status === "investigating") return "INVESTIGATING";
  if (status === "resolved") return "RESOLVED ✅";
  return status.toUpperCase();
}

function buildSlackPayload(params: {
  incident: IncidentRecord;
  event: NotificationRecord["event"];
  investigationSummary?: string;
}): object {
  const { incident, event, investigationSummary } = params;
  const emoji = severityEmoji(incident.severity);
  const lines: string[] = [];

  const eventLabel: Record<NotificationRecord["event"], string> = {
    opened: "New Incident",
    escalated: "Escalated Incident",
    investigating: "AI Investigation Started",
    resolved: "Incident Resolved",
  };

  lines.push(`${emoji} *[${incident.severity.toUpperCase()}] ${eventLabel[event]}*`);
  lines.push(`*Title:* ${incident.title}`);
  lines.push(`*Service:* ${incident.serviceName}  |  *Status:* ${statusLabel(incident.status)}`);
  if (incident.escalated) lines.push("*⚠️ Escalated*");
  if (incident.context) {
    lines.push(`*Context:* ${incident.context.slice(0, 200)}`);
  }
  if (investigationSummary) {
    lines.push(`*AI Summary:* ${investigationSummary.slice(0, 400)}`);
  }
  lines.push(`*Incident ID:* \`${incident.id}\``);
  lines.push(`*Opened:* ${incident.openedAt}`);

  return {
    text: lines.join("\n"),
    blocks: [
      {
        type: "section",
        text: { type: "mrkdwn", text: lines.join("\n") },
      },
    ],
  };
}

function formatConsoleMessage(params: {
  incident: IncidentRecord;
  event: NotificationRecord["event"];
  investigationSummary?: string;
}): string {
  const { incident, event, investigationSummary } = params;
  const parts = [
    `[NORTHSTAR NOTIFICATION] event=${event}`,
    `id=${incident.id}`,
    `severity=${incident.severity}`,
    `status=${incident.status}`,
    `title="${incident.title}"`,
    `service=${incident.serviceName}`,
  ];
  if (investigationSummary) {
    parts.push(`summary="${investigationSummary.slice(0, 200)}"`);
  }
  return parts.join(" | ");
}

// ─── HTTP POST to Slack (with retry) ─────────────────────────────────────────

async function postToWebhook(url: string, payload: object, label: string): Promise<{ ok: boolean; attempts: number; error?: string }> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      let res: Response;
      try {
        res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      if (res.ok) return { ok: true, attempts: attempt };
      // 4xx errors are not retryable
      if (res.status >= 400 && res.status < 500) {
        const body = await res.text().catch(() => "");
        return { ok: false, attempts: attempt, error: `${label} ${res.status}: ${body.slice(0, 100)}` };
      }
      // 5xx — retry
      if (attempt < MAX_ATTEMPTS) {
        await sleep(BASE_BACKOFF_MS * Math.pow(2, attempt - 1));
        continue;
      }
      return { ok: false, attempts: attempt, error: `${label} ${res.status} after ${MAX_ATTEMPTS} attempts` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt < MAX_ATTEMPTS) {
        await sleep(BASE_BACKOFF_MS * Math.pow(2, attempt - 1));
        continue;
      }
      return { ok: false, attempts: attempt, error: `Network error: ${msg.slice(0, 100)}` };
    }
  }
  return { ok: false, attempts: MAX_ATTEMPTS, error: "Max retry attempts reached" };
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── Public API ───────────────────────────────────────────────────────────────

export interface NotificationParams {
  incident: IncidentRecord;
  event: NotificationRecord["event"];
  investigationSummary?: string;
}

/**
 * Sends a notification for an incident event.
 * - Checks severity threshold and cooldown before sending.
 * - Falls back to console.log if SLACK_WEBHOOK_URL is not configured.
 * - Records the attempt on the incident regardless of success.
 * - Never throws — notification failures are logged but do not crash the caller.
 */
export async function sendNotification(params: NotificationParams): Promise<NotificationRecord> {
  const { incident, event, investigationSummary } = params;
  const slackUrl = getSlackWebhookUrl();
  const emailUrl = getEmailWebhookUrl();
  const emailTo = getOncallEmailTo();
  const channel: NotificationRecord["channel"] = slackUrl ? "slack" : "console";
  const sentAt = new Date().toISOString();

  // Severity gate
  const rank = SEVERITY_ORDER[incident.severity] ?? 1;
  if (rank < MIN_SEVERITY_RANK) {
    // Silently skip — below threshold
    const skipped: NotificationRecord = {
      channel,
      event,
      sentAt,
      success: false,
      attempt: 0,
      failureReason: `severity ${incident.severity} below threshold ${MIN_SEVERITY_ENV}`,
    };
    return skipped;
  }

  // Cooldown gate
  if (isCoolingDown(incident.id, event)) {
    const skipped: NotificationRecord = {
      channel,
      event,
      sentAt,
      success: false,
      attempt: 0,
      failureReason: "cooldown active",
    };
    return skipped;
  }

  let success = false;
  let attempt = 1;
  let failureReason: string | undefined;

  if (!slackUrl) {
    // Console fallback
    console.log(formatConsoleMessage({ incident, event, investigationSummary }));
    success = true;
  } else {
    const payload = buildSlackPayload({ incident, event, investigationSummary });
    const result = await postToWebhook(slackUrl, payload, "Slack");
    success = result.ok;
    attempt = result.attempts;
    if (!result.ok) {
      failureReason = result.error;
      console.warn(`[NORTHSTAR][Notification] Slack delivery failed: ${failureReason}`);
    }
  }

  // Optional Email relay webhook (best-effort, only when both URL and recipient are configured)
  if (emailUrl && emailTo) {
    const emailPayload = {
      to: emailTo,
      subject: `[NORTHSTAR][${incident.severity.toUpperCase()}] ${event.toUpperCase()}: ${incident.title}`,
      text: formatConsoleMessage({ incident, event, investigationSummary }),
    };
    const emailResult = await postToWebhook(emailUrl, emailPayload, "Email");
    if (!emailResult.ok) {
      console.warn(`[NORTHSTAR][Notification] Email delivery failed: ${emailResult.error}`);
    }
  }

  if (success) markSent(incident.id, event);

  const record: NotificationRecord = {
    channel,
    event,
    sentAt,
    success,
    attempt,
    ...(failureReason ? { failureReason } : {}),
  };

  // Record on the incident (best-effort — ignore if incident no longer in store)
  try {
    recordNotification(incident.id, record);
  } catch {
    // Non-critical
  }

  return record;
}

/** Clears cooldown state — used in tests. */
export function clearCooldowns(): void {
  cooldownMap.clear();
}
