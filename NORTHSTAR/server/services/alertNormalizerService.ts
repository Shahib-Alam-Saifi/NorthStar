/**
 * alertNormalizerService.ts
 *
 * Pure functions that convert external alert payloads into the internal
 * NormalizedAlert shape. No I/O, no side effects — easy to test.
 *
 * Supported sources:
 *   - Prometheus Alertmanager v4 webhook
 *   - Generic key-value payload (fallback)
 */

import crypto from "crypto";
import { AlertmanagerWebhookPayload, NormalizedAlert, SeverityLevel } from "../types.js";
import { sanitizeMetadataText } from "../utils/security.js";

// ─── Severity mapping ─────────────────────────────────────────────────────────

/**
 * Maps Alertmanager/generic severity label values to our internal SeverityLevel.
 * Labels checked (in order): severity, priority, criticality.
 */
export function deriveSeverity(labels: Record<string, string>): SeverityLevel {
  const raw = (
    labels["severity"] ??
    labels["priority"] ??
    labels["criticality"] ??
    ""
  ).toLowerCase();

  if (raw === "critical" || raw === "page" || raw === "p0") return "Critical";
  if (raw === "high" || raw === "warning" || raw === "p1") return "High";
  if (raw === "medium" || raw === "moderate" || raw === "p2") return "Medium";
  return "Low";
}

// ─── Fingerprint derivation ───────────────────────────────────────────────────

/**
 * Derives a stable dedup fingerprint from alert fields.
 * Used when the source does not supply its own fingerprint (e.g. generic payloads).
 */
export function deriveFingerprint(fields: {
  title: string;
  service: string;
  labels?: Record<string, string>;
}): string {
  const labelStr = fields.labels
    ? Object.entries(fields.labels)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join(",")
    : "";
  const raw = `${fields.title}:${fields.service}:${labelStr}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

// ─── Service name extraction ──────────────────────────────────────────────────

function extractServiceName(labels: Record<string, string>, fallback: string): string {
  const candidate =
    labels["job"] ??
    labels["service"] ??
    labels["app"] ??
    labels["service_name"] ??
    labels["kubernetes_name"] ??
    "";
  const cleaned = sanitizeMetadataText(candidate, 80, "");
  return cleaned || sanitizeMetadataText(fallback, 80, "unspecified-service");
}

// ─── Title extraction ─────────────────────────────────────────────────────────

function extractTitle(
  labels: Record<string, string>,
  annotations: Record<string, string>,
  fallback: string
): string {
  const candidate =
    annotations["summary"] ??
    annotations["title"] ??
    labels["alertname"] ??
    labels["alert_name"] ??
    "";
  const cleaned = sanitizeMetadataText(candidate, 140, "");
  return cleaned || sanitizeMetadataText(fallback, 140, "Untitled Alert");
}

// ─── Alertmanager v4 normalizer ───────────────────────────────────────────────

/**
 * Normalizes a Prometheus Alertmanager v4 webhook payload.
 * Returns one NormalizedAlert per alert in the payload.
 * Resolved alerts are included with status "resolved".
 */
export function normalizeAlertmanagerPayload(
  body: AlertmanagerWebhookPayload
): NormalizedAlert[] {
  const receivedAt = new Date().toISOString();
  const results: NormalizedAlert[] = [];

  for (const alert of body.alerts) {
    // Merge common labels/annotations with per-alert values (per-alert takes precedence)
    const labels: Record<string, string> = {
      ...body.commonLabels,
      ...alert.labels,
    };
    const annotations: Record<string, string> = {
      ...body.commonAnnotations,
      ...alert.annotations,
    };

    const title = extractTitle(labels, annotations, labels["alertname"] ?? "Alert");
    const serviceName = extractServiceName(labels, body.receiver ?? "unknown");
    const severity = deriveSeverity(labels);
    const description = sanitizeMetadataText(
      annotations["description"] ?? annotations["message"] ?? annotations["summary"] ?? "",
      500,
      title
    );

    // Sanitize labels and annotations before storing
    const safeLabels: Record<string, string> = {};
    for (const [k, v] of Object.entries(labels)) {
      safeLabels[sanitizeMetadataText(k, 60, "")] = sanitizeMetadataText(v, 200, "");
    }
    const safeAnnotations: Record<string, string> = {};
    for (const [k, v] of Object.entries(annotations)) {
      safeAnnotations[sanitizeMetadataText(k, 60, "")] = sanitizeMetadataText(v, 500, "");
    }

    // Use Alertmanager's own fingerprint; it is a stable hash of the alert's labels.
    const fingerprint = sanitizeMetadataText(alert.fingerprint, 64, "") ||
      deriveFingerprint({ title, service: serviceName, labels });

    const suppliedLogs =
      typeof annotations["logs"] === "string" && annotations["logs"].trim().length >= 10
        ? annotations["logs"].slice(0, 250 * 1024)
        : undefined;

    results.push({
      fingerprint,
      title,
      serviceName,
      severity,
      status: alert.status === "resolved" ? "resolved" : "firing",
      description,
      labels: safeLabels,
      annotations: safeAnnotations,
      sourcePayload: {
        // Keep a sanitized copy of the original alert for debugging.
        // Never store the full raw body — it may contain sensitive annotation values.
        alertFingerprint: alert.fingerprint,
        alertStatus: alert.status,
        startsAt: alert.startsAt,
        endsAt: alert.endsAt,
        receiver: body.receiver,
        groupKey: sanitizeMetadataText(body.groupKey, 120, ""),
      },
      receivedAt,
      ...(suppliedLogs ? { attachedLogs: suppliedLogs } : {}),
    });
  }

  return results;
}

// ─── Generic payload normalizer ───────────────────────────────────────────────

/**
 * Normalizes a generic webhook payload with flexible field names.
 * Accepts any flat JSON object and best-effort extracts incident metadata.
 *
 * Recognized fields (case-insensitive): title, alertname, name, service,
 * serviceName, severity, status, description, message, summary, fingerprint.
 */
export function normalizeGenericPayload(
  body: Record<string, unknown>
): NormalizedAlert {
  const receivedAt = new Date().toISOString();

  const getStr = (...keys: string[]): string => {
    for (const k of keys) {
      const v = body[k] ?? body[k.toLowerCase()] ?? body[k.toUpperCase()];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return "";
  };

  const rawLabels = typeof body["labels"] === "object" && body["labels"] !== null
    ? body["labels"] as Record<string, string>
    : {};
  const rawAnnotations = typeof body["annotations"] === "object" && body["annotations"] !== null
    ? body["annotations"] as Record<string, string>
    : {};

  const title = sanitizeMetadataText(
    getStr("title", "alertname", "name", "summary") || "Untitled Alert",
    140,
    "Untitled Alert"
  );
  const serviceName = sanitizeMetadataText(
    getStr("service", "serviceName", "service_name", "job", "app") || "unspecified-service",
    80,
    "unspecified-service"
  );
  const rawSeverity = getStr("severity", "priority", "level");
  const severity = deriveSeverity({ severity: rawSeverity });
  const rawStatus = getStr("status", "state");
  const status: "firing" | "resolved" =
    rawStatus.toLowerCase() === "resolved" ? "resolved" : "firing";
  const description = sanitizeMetadataText(
    getStr("description", "message", "summary", "details") || title,
    500,
    title
  );

  const suppliedFingerprint = sanitizeMetadataText(getStr("fingerprint", "id"), 64, "");
  const fingerprint = suppliedFingerprint ||
    deriveFingerprint({ title, service: serviceName, labels: rawLabels });

  const suppliedLogs =
    typeof body["logs"] === "string" && body["logs"].trim().length >= 10
      ? body["logs"].slice(0, 250 * 1024)
      : typeof body["logContent"] === "string" && body["logContent"].trim().length >= 10
      ? body["logContent"].slice(0, 250 * 1024)
      : undefined;

  return {
    fingerprint,
    title,
    serviceName,
    severity,
    status,
    description,
    labels: rawLabels,
    annotations: rawAnnotations,
    sourcePayload: {
      // Sanitized subset only — never reflect full body back to storage
      title,
      serviceName,
      severity,
      status,
    },
    receivedAt,
    ...(suppliedLogs ? { attachedLogs: suppliedLogs } : {}),
  };
}
