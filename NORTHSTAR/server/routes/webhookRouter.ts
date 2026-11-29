/**
 * webhookRouter.ts
 *
 * Webhook ingestion routes for NORTHSTAR B3.
 * Mounted at /api/webhooks by server.ts.
 *
 * Routes:
 *   POST /api/webhooks/alertmanager  — Prometheus Alertmanager v4
 *   POST /api/webhooks/generic       — Generic key-value alert payload
 *
 * Security:
 *   - Optional HMAC-SHA256 signature verification (X-Hub-Signature-256) OR
 *     shared-secret header (X-Webhook-Secret)
 *   - Timing-safe comparison
 *   - Dedicated rate limiter (60/min per IP)
 *   - 64KB body cap
 *   - All string fields sanitized before use
 */

import crypto from "crypto";
import { Router } from "express";
import type { Request, Response } from "express";
import { AlertmanagerWebhookPayload } from "../types.js";
import {
  normalizeAlertmanagerPayload,
  normalizeGenericPayload,
} from "../services/alertNormalizerService.js";
import {
  createIncident,
  getIncidentById,
  isDuplicateFingerprint,
  listIncidents,
  transitionIncident,
} from "../services/incidentService.js";
import {
  shouldAutoInvestigate,
  triggerInvestigationAsync,
} from "../services/alertPipelineTrigger.js";
import { sendNotification } from "../services/notificationService.js";
import { createRateLimiter } from "../utils/security.js";
import { sendError, sendSuccess, ValidationError } from "../utils/errors.js";

const MAX_WEBHOOK_BODY_BYTES = 64 * 1024; // 64 KB

// Dedicated limiter — more lenient than AI limiter (automated senders)
const webhookRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });

function getWebhookSecret(): string {
  return process.env.WEBHOOK_SECRET?.trim() || "";
}

// ─── Authentication ───────────────────────────────────────────────────────────

/**
 * Verifies the incoming request against WEBHOOK_SECRET.
 * Supports two methods:
 *   1. X-Hub-Signature-256: sha256=<hmac> (GitHub/Alertmanager style)
 *   2. X-Webhook-Secret: <raw secret> (simple shared secret)
 * In production (NODE_ENV=production), WEBHOOK_SECRET is REQUIRED (fail-closed).
 * In non-production dev mode, auth is skipped when WEBHOOK_SECRET is unset.
 */
function verifyWebhookAuth(req: Request, rawBody: Buffer): boolean {
  const secret = getWebhookSecret();
  if (!secret) {
    return process.env.NODE_ENV !== "production";
  }

  const hmacHeader = req.headers["x-hub-signature-256"];
  const secretHeader = req.headers["x-webhook-secret"];

  if (typeof hmacHeader === "string" && hmacHeader.startsWith("sha256=")) {
    // HMAC-SHA256 verification
    const expected = crypto
      .createHmac("sha256", secret)
      .update(rawBody)
      .digest("hex");
    const received = hmacHeader.slice(7); // strip "sha256="
    try {
      return crypto.timingSafeEqual(
        Buffer.from(expected, "hex"),
        Buffer.from(received.padEnd(expected.length, "0").slice(0, expected.length), "hex")
      );
    } catch {
      return false;
    }
  }

  if (typeof secretHeader === "string") {
    // Simple shared secret comparison
    try {
      const secretBuf = Buffer.from(secret);
      const receivedBuf = Buffer.from(secretHeader);
      if (secretBuf.length !== receivedBuf.length) return false;
      return crypto.timingSafeEqual(secretBuf, receivedBuf);
    } catch {
      return false;
    }
  }

  // No recognized auth header present
  return false;
}

// ─── Raw body reader ──────────────────────────────────────────────────────────

function readRawBody(req: Request): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > MAX_WEBHOOK_BODY_BYTES) {
        fail(new ValidationError(
          `Webhook payload exceeds the ${MAX_WEBHOOK_BODY_BYTES / 1024}KB limit.`,
          "PAYLOAD_TOO_LARGE"
        ));
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    req.on("close", () => {
      if (!settled) fail(new ValidationError("Connection closed before payload completed.", "REQUEST_ABORTED"));
    });

    req.on("error", (err) => fail(err));
  });
}

// ─── Shared handler logic ─────────────────────────────────────────────────────

async function handleAlertIngestion(
  req: Request,
  res: Response,
  source: "alertmanager" | "generic"
): Promise<Response> {
  // 1. Read raw body (before JSON parsing — needed for HMAC verification)
  let rawBody: Buffer;
  try {
    rawBody = await readRawBody(req);
  } catch (err) {
    return sendError(res, err);
  }

  // 2. Auth check
  if (!verifyWebhookAuth(req, rawBody)) {
    return res.status(401).json({
      success: false,
      data: null,
      error: { code: "UNAUTHORIZED", message: "Webhook authentication failed." },
    });
  }

  // 3. Parse JSON
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new SyntaxError("Body must be a JSON object.");
    }
  } catch {
    return sendError(res, new ValidationError("Webhook body must be a valid JSON object.", "MALFORMED_JSON"));
  }

  // 4. Normalize alerts
  let accepted = 0;
  let skipped = 0;
  let resolved = 0;
  const errors: string[] = [];

  if (source === "alertmanager") {
    // Validate Alertmanager structure
    if (!Array.isArray(body["alerts"])) {
      return sendError(res, new ValidationError(
        'Alertmanager payload must include an "alerts" array.',
        "INVALID_ALERTMANAGER_PAYLOAD"
      ));
    }

    const payload = body as unknown as AlertmanagerWebhookPayload;
    let normalized;
    try {
      normalized = normalizeAlertmanagerPayload(payload);
    } catch (err) {
      return sendError(res, new ValidationError(
        `Failed to normalize Alertmanager payload: ${err instanceof Error ? err.message : String(err)}`,
        "NORMALIZATION_FAILED"
      ));
    }

    for (const alert of normalized) {
      try {
        if (alert.status === "resolved") {
          // Find the matching open incident and resolve it
          const existing = listIncidents({ status: "open" }).find(
            (i) => i.fingerprint === alert.fingerprint
          ) ?? listIncidents({ status: "investigating" }).find(
            (i) => i.fingerprint === alert.fingerprint
          );
          if (existing) {
            transitionIncident(existing.id, "resolved", "Alert resolved by Alertmanager");
            void sendNotification({ incident: existing, event: "resolved" });
            resolved++;
          } else {
            skipped++; // No matching open incident to resolve
          }
          continue;
        }

        if (isDuplicateFingerprint(alert.fingerprint)) {
          skipped++;
          continue;
        }

        const incident = createIncident(alert);
        void sendNotification({ incident, event: "opened" });

        if (shouldAutoInvestigate(incident)) {
          triggerInvestigationAsync(incident);
        }
        accepted++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(msg.slice(0, 120));
      }
    }
  } else {
    // Generic payload — single alert per request
    let alert;
    try {
      alert = normalizeGenericPayload(body);
    } catch (err) {
      return sendError(res, new ValidationError(
        `Failed to normalize generic payload: ${err instanceof Error ? err.message : String(err)}`,
        "NORMALIZATION_FAILED"
      ));
    }

    if (alert.status === "resolved") {
      const existing = listIncidents({ status: "open" }).find(
        (i) => i.fingerprint === alert.fingerprint
      ) ?? listIncidents({ status: "investigating" }).find(
        (i) => i.fingerprint === alert.fingerprint
      );
      if (existing) {
        transitionIncident(existing.id, "resolved", "Alert resolved via generic webhook");
        void sendNotification({ incident: existing, event: "resolved" });
        resolved++;
      } else {
        skipped++;
      }
    } else if (isDuplicateFingerprint(alert.fingerprint)) {
      skipped++;
    } else {
      const incident = createIncident(alert);
      void sendNotification({ incident, event: "opened" });
      if (shouldAutoInvestigate(incident)) {
        triggerInvestigationAsync(incident);
      }
      accepted++;
    }
  }

  // Return 200 always (Alertmanager retries on non-200)
  return sendSuccess(res, {
    accepted,
    skipped,
    resolved,
    ...(errors.length > 0 ? { errors } : {}),
  });
}

// ─── Router ───────────────────────────────────────────────────────────────────

export function createWebhookRouter(): Router {
  const router = Router();

  // Webhook routes use their own raw body reader — skip express.json()
  // (server.ts already skips json parsing for multipart; we also bypass here)
  router.use(webhookRateLimiter);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    next();
  });

  router.post("/alertmanager", (req, res) =>
    handleAlertIngestion(req, res, "alertmanager")
  );

  router.post("/generic", (req, res) =>
    handleAlertIngestion(req, res, "generic")
  );

  router.use((req: Request, res: Response) => {
    return sendError(res, new ValidationError(
      `Webhook endpoint ${req.method} ${req.originalUrl} not found.`,
      "NOT_FOUND"
    ));
  });

  return router;
}
