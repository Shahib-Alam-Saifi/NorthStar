/**
 * runbookService.ts
 *
 * Matches incident signals (title, service, symptoms, hypotheses, clusters)
 * against built-in and user-supplied SRE runbook documentation.
 * All remediation steps remain advisory and require human approval.
 */

import crypto from "crypto";
import { BUILTIN_RUNBOOKS } from "../data/runbooks.js";
import type { RunbookEntry, RunbookMatch, SeverityLevel } from "../types.js";
import { sanitizeMetadataText } from "../utils/security.js";

const suppliedRunbooks: RunbookEntry[] = [];

export function listRunbooks(): RunbookEntry[] {
  return [...suppliedRunbooks, ...BUILTIN_RUNBOOKS];
}

export function registerSuppliedRunbook(input: {
  title: string;
  services: string[];
  keywords: string[];
  severityHint?: SeverityLevel;
  summary: string;
  diagnosticSteps: string[];
  remediationSteps: string[];
}): RunbookEntry {
  const entry: RunbookEntry = {
    id: `rb-user-${crypto.randomBytes(6).toString("hex")}`,
    title: sanitizeMetadataText(input.title, 140, "Custom Runbook"),
    services: input.services
      .map((s) => sanitizeMetadataText(s, 80, ""))
      .filter(Boolean)
      .slice(0, 12),
    keywords: input.keywords
      .map((k) => sanitizeMetadataText(k, 80, "").toLowerCase())
      .filter(Boolean)
      .slice(0, 25),
    severityHint: input.severityHint,
    summary: sanitizeMetadataText(input.summary, 600, "User-supplied runbook."),
    diagnosticSteps: input.diagnosticSteps
      .map((s) => sanitizeMetadataText(s, 400, ""))
      .filter(Boolean)
      .slice(0, 15),
    remediationSteps: input.remediationSteps
      .map((s) => sanitizeMetadataText(s, 400, ""))
      .filter(Boolean)
      .slice(0, 15),
    requiresHumanApproval: true,
    source: "supplied",
  };
  suppliedRunbooks.unshift(entry);
  if (suppliedRunbooks.length > 50) suppliedRunbooks.pop();
  return entry;
}

export function clearSuppliedRunbooks(): void {
  suppliedRunbooks.length = 0;
}

export function matchRunbooks(query: {
  title?: string;
  serviceName?: string;
  textCorpus?: string;
  limit?: number;
}): RunbookMatch[] {
  const title = (query.title || "").toLowerCase();
  const service = (query.serviceName || "").toLowerCase();
  const corpus = `${title} ${service} ${(query.textCorpus || "").toLowerCase()}`;

  const matches: RunbookMatch[] = [];

  for (const rb of listRunbooks()) {
    let score = 0;
    const matchedSignals: string[] = [];

    for (const svc of rb.services) {
      const s = svc.toLowerCase();
      if (service && (service.includes(s) || s.includes(service))) {
        score += 3;
        matchedSignals.push(`service:${svc}`);
        break;
      }
    }

    for (const kw of rb.keywords) {
      if (corpus.includes(kw.toLowerCase())) {
        score += 2;
        matchedSignals.push(`keyword:${kw}`);
      }
    }

    if (score > 0) {
      matches.push({ runbook: rb, score, matchedSignals });
    }
  }

  return matches
    .sort((a, b) => b.score - a.score)
    .slice(0, query.limit ?? 3);
}
