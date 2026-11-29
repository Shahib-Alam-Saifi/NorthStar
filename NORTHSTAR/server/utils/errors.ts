import type { Response } from "express";
import type { ApiEnvelope, ApiErrorPayload } from "../types.js";

export class AppError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly retryable: boolean;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    status = 500,
    code = "INTERNAL_ERROR",
    retryable = false,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, code = "INVALID_INPUT", details?: Record<string, unknown>) {
    super(message, 400, code, false, details);
  }
}

export class UnsupportedFormatError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 415, "UNSUPPORTED_FILE_TYPE", false, details);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 413, "PAYLOAD_TOO_LARGE", false, details);
  }
}

export class RateLimitError extends AppError {
  constructor(message: string, retryAfterSeconds = 30) {
    super(message, 429, "RATE_LIMITED", true, { retryAfterSeconds });
  }
}

export class NotFoundError extends AppError {
  constructor(message: string, code = "NOT_FOUND") {
    super(message, 404, code, false);
  }
}

export class GeminiServiceError extends AppError {
  constructor(message: string, status = 502, code = "GEMINI_ERROR", retryable = true) {
    super(message, status, code, retryable);
  }
}

export function extractSafeErrorMessage(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw || "Unexpected server error.");
  try {
    const parsed = JSON.parse(msg);
    if (parsed?.error?.message) {
      return String(parsed.error.message);
    }
  } catch {
    // Plain text error
  }
  return msg
    .replace(/(AIza[0-9A-Za-z\-_]{10,}|sk-[A-Za-z0-9]{10,}|Bearer\s+[A-Za-z0-9\-._~+/]+=*)/gi, "[REDACTED]")
    .slice(0, 400);
}

export function toApiErrorPayload(err: unknown): { status: number; payload: ApiErrorPayload } {
  if (err instanceof AppError) {
    return {
      status: err.status,
      payload: {
        code: err.code,
        message: err.message,
        retryable: err.retryable,
        ...(err.details ? { details: err.details } : {}),
      },
    };
  }

  const rawMsg = extractSafeErrorMessage(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
    return {
      status: 403,
      payload: {
        code: "API_KEY_INVALID",
        message: "Gemini API key was rejected. Verify GEMINI_API_KEY in Settings > Secrets.",
        retryable: false,
      },
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(rawMsg)) {
    return {
      status: 429,
      payload: {
        code: "RATE_LIMITED",
        message: "Gemini API quota or rate limit reached. Wait briefly and retry.",
        retryable: true,
      },
    };
  }
  if (/503|UNAVAILABLE|high demand/i.test(rawMsg)) {
    return {
      status: 503,
      payload: {
        code: "MODEL_UNAVAILABLE",
        message: "Gemini model is experiencing temporary high demand. Please retry shortly.",
        retryable: true,
      },
    };
  }
  if (/\b(timed?\s+out|ETIMEDOUT|ABORT_ERR|exceeded\s+\d+s\s+timeout)\b/i.test(rawMsg)) {
    return {
      status: 504,
      payload: {
        code: "AI_TIMEOUT",
        message: "Gemini investigation timed out before completing. Try reducing log size or retrying.",
        retryable: true,
      },
    };
  }

  // Keep diagnostic details in server logs only; internal SDK/runtime errors can
  // contain request metadata, file paths, or other information not meant for clients.
  if (err instanceof Error) {
    console.error("[NORTHSTAR][API] Unhandled error:", err);
  } else {
    console.error("[NORTHSTAR][API] Unhandled non-Error value:", rawMsg);
  }

  return {
    status: 500,
    payload: {
      code: "INTERNAL_ERROR",
      message: "An unexpected server error occurred. Please retry. If it continues, check the server logs.",
      retryable: true,
    },
  };
}

export function sendSuccess<T>(res: Response, data: T, status = 200) {
  const body: ApiEnvelope<T> = {
    success: true,
    data,
    error: null,
  };
  return res.status(status).json(body);
}

export function sendError(res: Response, err: unknown) {
  const { status, payload } = toApiErrorPayload(err);
  const body: ApiEnvelope<null> = {
    success: false,
    data: null,
    error: payload,
  };
  return res.status(status).json(body);
}
