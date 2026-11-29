import type { Request } from "express";
import type { ExplanationMode } from "../types.js";
import {
  PayloadTooLargeError,
  UnsupportedFormatError,
  ValidationError,
} from "../utils/errors.js";
import { sanitizeMetadataText } from "../utils/security.js";

export const MAX_LOG_BYTES = 250 * 1024; // 250 KB
export const MIN_LOG_CHARS = 10;

export interface ValidatedInvestigationInput {
  title: string;
  serviceName: string;
  logs: string;
  context?: string;
  explanationMode: ExplanationMode;
  fileName?: string;
  autoRedact: boolean;
}

function validateFileExtensionAndMime(fileName?: string, mimeType?: string) {
  if (fileName) {
    const cleanName = fileName.trim().toLowerCase();
    if (!/\.(log|txt)$/.test(cleanName)) {
      throw new UnsupportedFormatError(
        `Unsupported file extension for "${fileName}". Only .log and .txt files are accepted.`
      );
    }
  }
  if (mimeType) {
    const normalized = mimeType.toLowerCase().split(";")[0].trim();
    const allowedMimes = ["text/plain", "application/octet-stream", "text/x-log"];
    if (normalized && !allowedMimes.includes(normalized)) {
      throw new UnsupportedFormatError(
        `Unsupported file MIME type "${normalized}". Upload plain text (.log or .txt) logs.`
      );
    }
  }
}

export function validateLogsContent(logs: unknown): string {
  if (typeof logs !== "string") {
    throw new ValidationError("Log content must be provided as plain text.", "INVALID_LOG_CONTENT");
  }
  const trimmed = logs.trim();
  if (trimmed.length < MIN_LOG_CHARS) {
    throw new ValidationError(
      "Log content is empty or too short. Provide at least 10 characters of logs.",
      "EMPTY_LOGS"
    );
  }
  const byteLength = Buffer.byteLength(logs, "utf8");
  if (byteLength > MAX_LOG_BYTES) {
    throw new PayloadTooLargeError(
      `Log payload (${Math.round(byteLength / 1024)}KB) exceeds the 250KB analysis limit. Trim logs to the relevant incident window.`,
      { maxBytes: MAX_LOG_BYTES, receivedBytes: byteLength }
    );
  }
  // Reject binary payloads containing NUL bytes
  if (/\u0000/.test(logs)) {
    throw new UnsupportedFormatError("Binary content detected. Only UTF-8 text logs are supported.");
  }
  return logs;
}

export function validateExplanationMode(mode: unknown): ExplanationMode {
  if (mode === undefined || mode === null || mode === "") return "developer";
  if (mode === "developer" || mode === "simple") return mode;
  throw new ValidationError(
    `Invalid explanationMode "${String(mode)}". Expected "developer" or "simple".`,
    "INVALID_EXPLANATION_MODE"
  );
}

interface MultipartResult {
  fields: Record<string, string>;
  file?: {
    fileName: string;
    mimeType: string;
    content: Buffer;
  };
}

function parseMultipartFormData(rawBuffer: Buffer, contentType: string): MultipartResult {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) {
    throw new ValidationError("Malformed multipart/form-data header: missing boundary.", "MALFORMED_REQUEST");
  }
  const boundary = `--${boundaryMatch[1] || boundaryMatch[2]}`;
  const rawString = rawBuffer.toString("latin1");
  const parts = rawString.split(boundary).slice(1, -1);

  const fields: Record<string, string> = {};
  let file: MultipartResult["file"];

  for (const part of parts) {
    const trimmedPart = part.replace(/^\r\n/, "").replace(/\r\n$/, "");
    const headerEnd = trimmedPart.indexOf("\r\n\r\n");
    if (headerEnd === -1) continue;

    const headerSection = trimmedPart.slice(0, headerEnd);
    const bodyLatin1 = trimmedPart.slice(headerEnd + 4);
    const bodyBuffer = Buffer.from(bodyLatin1, "latin1");

    const nameMatch = headerSection.match(/name="([^"]+)"/i);
    if (!nameMatch) continue;
    const fieldName = nameMatch[1];

    const fileNameMatch = headerSection.match(/filename="([^"]*)"/i);
    const mimeMatch = headerSection.match(/Content-Type:\s*([^\r\n]+)/i);

    if (fileNameMatch) {
      if (file) {
        throw new ValidationError("Please upload one log file at a time.", "MULTIPLE_FILES_NOT_SUPPORTED");
      }
      file = {
        fileName: fileNameMatch[1],
        mimeType: mimeMatch ? mimeMatch[1].trim() : "text/plain",
        content: bodyBuffer,
      };
    } else {
      fields[fieldName] = bodyBuffer.toString("utf8");
    }
  }

  return { fields, file };
}

export async function readRawBody(req: Request, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let exceededLimit = false;
    let settled = false;

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.length;
      if (total > maxBytes) {
        exceededLimit = true;
        chunks.length = 0;
        return;
      }
      if (!exceededLimit) chunks.push(buffer);
    });

    req.on("end", () => {
      if (settled) return;
      if (exceededLimit) {
        fail(
          new PayloadTooLargeError(
            `Uploaded request exceeds the ${Math.ceil(maxBytes / 1024)}KB payload limit.`,
            { maxBytes, receivedBytes: total }
          )
        );
        return;
      }
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    req.on("aborted", () => {
      fail(new ValidationError("The upload was interrupted before it completed. Please retry.", "REQUEST_ABORTED"));
    });
    req.on("close", () => {
      if (!req.complete) {
        fail(new ValidationError("The upload connection closed before completion. Please retry.", "REQUEST_ABORTED"));
      }
    });
    req.on("error", (err) => fail(err));
  });
}

export async function extractAndValidateInvestigationRequest(
  req: Request
): Promise<ValidatedInvestigationInput> {
  const contentTypeHeader = String(req.headers["content-type"] || "");
  const contentType = contentTypeHeader.toLowerCase();

  let rawBody: Record<string, unknown> = {};
  let uploadedFileName: string | undefined;
  let uploadedMimeType: string | undefined;
  let extractedLogs: unknown;

  if (contentType.includes("multipart/form-data")) {
    const buf = await readRawBody(req, MAX_LOG_BYTES + 64 * 1024);
    // Multipart boundaries are case-sensitive; preserve the original header value.
    const parsed = parseMultipartFormData(buf, contentTypeHeader);
    rawBody = parsed.fields;
    if (parsed.file) {
      uploadedFileName = parsed.file.fileName;
      uploadedMimeType = parsed.file.mimeType;
      if (parsed.file.content.byteLength > MAX_LOG_BYTES) {
        throw new PayloadTooLargeError(
          `Uploaded file "${uploadedFileName}" exceeds the 250KB size limit.`,
          { maxBytes: MAX_LOG_BYTES, receivedBytes: parsed.file.content.byteLength }
        );
      }
      extractedLogs = parsed.file.content.toString("utf8");
    } else {
      extractedLogs = parsed.fields.logs ?? parsed.fields.logContent;
    }
  } else {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      throw new ValidationError("Request body must be a valid JSON object.", "MALFORMED_REQUEST");
    }
    rawBody = req.body as Record<string, unknown>;
    uploadedFileName =
      typeof rawBody.fileName === "string" && rawBody.fileName.trim()
        ? rawBody.fileName.trim()
        : undefined;
    uploadedMimeType =
      typeof rawBody.fileType === "string" ? rawBody.fileType.trim() : undefined;
    extractedLogs = rawBody.logs ?? rawBody.logContent;
  }

  validateFileExtensionAndMime(uploadedFileName, uploadedMimeType);
  const logs = validateLogsContent(extractedLogs);

  const title = sanitizeMetadataText(
    rawBody.incidentTitle ?? rawBody.title,
    140,
    uploadedFileName ? `Log Investigation: ${uploadedFileName}` : "Untitled Incident Investigation"
  );
  const serviceName = sanitizeMetadataText(
    rawBody.serviceName,
    80,
    "Unspecified"
  );
  const contextText = sanitizeMetadataText(rawBody.context, 500, "");
  const explanationMode = validateExplanationMode(rawBody.explanationMode ?? rawBody.mode);
  const autoRedact =
    rawBody.autoRedact === false || rawBody.autoRedact === "false" ? false : true;

  return {
    title,
    serviceName,
    logs,
    context: contextText || undefined,
    explanationMode,
    fileName: uploadedFileName,
    autoRedact,
  };
}
