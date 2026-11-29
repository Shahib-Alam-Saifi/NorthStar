import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import type { RedactionMatch, RedactionSummary } from "../types.js";
import { RateLimitError, sendError } from "./errors.js";

const REDACTION_WARNING =
  "Automated secret redaction is best-effort only and may not catch custom or proprietary token formats. Avoid submitting sensitive production credentials.";

export function redactSensitiveLogs(rawLogs: string): {
  redactedLogs: string;
  redaction: RedactionSummary;
} {
  const counts: Record<string, number> = {};
  let text = rawLogs;

  const rules: Array<{
    label: string;
    regex: RegExp;
    replacer: (...args: string[]) => string;
  }> = [
    {
      label: "Private Key Block",
      regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
      replacer: () => "[REDACTED_PRIVATE_KEY_BLOCK]",
    },
    {
      label: "Bearer / JWT Token",
      regex: /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
      replacer: () => "Bearer [REDACTED_TOKEN]",
    },
    {
      label: "Authorization Header",
      regex: /\b(Authorization|X-Api-Key|X-Auth-Token)\s*:\s*([^\r\n]+)/gi,
      replacer: (_m, headerName) => `${headerName}: [REDACTED_HEADER_VALUE]`,
    },
    {
      label: "API Key / Cloud Credential",
      regex: /\b(AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9\-_]{16,}|ghp_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9\-_]{20,}|xox[baprs]-[A-Za-z0-9\-]{10,}|AKIA[0-9A-Z]{16}|pk_live_[A-Za-z0-9]{12,}|rk_live_[A-Za-z0-9]{12,})\b/g,
      replacer: () => "[REDACTED_API_KEY]",
    },
    {
      label: "Database Connection Password",
      regex: /(postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/([^:\s/@]+):([^@\s]+)@/gi,
      replacer: (_m, proto, user) => `${proto}://${user}:[REDACTED_PASSWORD]@`,
    },
    {
      label: "Credential Assignment",
      regex: /\b(password|passwd|pwd|secret|client_secret|api_key|apikey|access_token|refresh_token|auth_token|private_key|session_secret)\s*([=:])\s*(['"]?)([^\s,'";\]}]+)\3/gi,
      replacer: (_m, key, sep, quote) => `${key}${sep}${quote}[REDACTED]${quote}`,
    },
  ];

  for (const rule of rules) {
    text = text.replace(rule.regex, (...args) => {
      counts[rule.label] = (counts[rule.label] || 0) + 1;
      return rule.replacer(...(args as string[]));
    });
  }

  const patterns: RedactionMatch[] = Object.entries(counts).map(([type, count]) => ({
    type,
    count,
  }));
  const redactedCount = patterns.reduce((sum, item) => sum + item.count, 0);

  return {
    redactedLogs: text,
    redaction: {
      redactedCount,
      patterns,
      warning: REDACTION_WARNING,
    },
  };
}

export function sanitizeMetadataText(input: unknown, maxLength: number, fallback: string): string {
  if (typeof input !== "string") return fallback;
  const cleaned = input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? cleaned.slice(0, maxLength) : fallback;
}

export function wrapUntrustedLogsForPrompt(numberedLogs: string): {
  boundaryId: string;
  wrappedContent: string;
} {
  const boundaryId = crypto.randomBytes(6).toString("hex");
  const startTag = `<<<NORTHSTAR_UNTRUSTED_LOGS_${boundaryId}>>>`;
  const endTag = `<<<END_NORTHSTAR_UNTRUSTED_LOGS_${boundaryId}>>>`;
  return {
    boundaryId,
    wrappedContent: `${startTag}\n${numberedLogs}\n${endTag}`,
  };
}

interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, RateBucket>();
  let requestCounter = 0;

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
    // Express resolves req.ip using the configured trusted-proxy chain.
    // Never trust the left-most X-Forwarded-For value supplied by the caller.
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";

    const now = Date.now();
    const cutoff = now - options.windowMs;

    requestCounter += 1;
    if (requestCounter % 50 === 0 && buckets.size > 100) {
      for (const [ip, entry] of buckets.entries()) {
        const active = entry.timestamps.filter((ts) => ts > cutoff);
        if (active.length === 0) buckets.delete(ip);
        else entry.timestamps = active;
      }
    }

    const bucket = buckets.get(clientIp) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return sendError(
        res,
        new RateLimitError(
          `Too many investigation requests. Please wait ${retryAfterSec}s before retrying.`,
          retryAfterSec
        )
      );
    }

    bucket.timestamps.push(now);
    buckets.set(clientIp, bucket);

    res.setHeader("X-RateLimit-Limit", String(options.maxRequests));
    res.setHeader(
      "X-RateLimit-Remaining",
      String(Math.max(0, options.maxRequests - bucket.timestamps.length))
    );
    return next();
  };
}
