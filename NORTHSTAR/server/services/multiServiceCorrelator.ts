/**
 * multiServiceCorrelator.ts
 *
 * Adapter that accepts logs from multiple services (up to 5),
 * redacts & preprocesses each via the existing security/logPreprocessor modules,
 * merges them into a tagged cross-service log stream, and delegates reasoning
 * to the existing executeInvestigationPipeline() without modifying it.
 */

import type {
  DeploymentCorrelation,
  DeploymentEvent,
  ExplanationMode,
  RunbookMatch,
  StoredInvestigation,
} from "../types.js";
import { validateLogsContent } from "../middleware/requestValidation.js";
import { redactSensitiveLogs, sanitizeMetadataText } from "../utils/security.js";
import { executeInvestigationPipeline } from "./investigationService.js";
import { preprocessLogs } from "./logPreprocessor.js";
import {
  correlateDeployments,
  formatDeploymentContextForPrompt,
} from "./deploymentCorrelator.js";
import { matchRunbooks } from "./runbookService.js";
import { linkInvestigationToIncident } from "./incidentService.js";

export interface ServiceLogInput {
  serviceName: string;
  logs: string;
}

export interface CorrelatedServiceStats {
  serviceName: string;
  totalLines: number;
  errorCount: number;
  warnCount: number;
  redactedCount: number;
  firstTimestamp: string | null;
}

export interface MultiServiceCorrelationResult {
  investigation: StoredInvestigation;
  serviceStats: CorrelatedServiceStats[];
  propagationOrder: string[];
  matchedRunbooks: RunbookMatch[];
  correlatedDeployments: DeploymentCorrelation[];
}

const MAX_SERVICES = 5;

/**
 * Normalizes, redacts, and merges up to 5 service log streams chronologically
 * (preserving line tags) and computes deterministic cross-service stats.
 */
export function buildCorrelatedLogStream(services: ServiceLogInput[]): {
  mergedLogs: string;
  serviceStats: CorrelatedServiceStats[];
  propagationOrder: string[];
  earliestTimestamp: string | null;
} {
  if (!Array.isArray(services) || services.length === 0) {
    throw new Error("At least one service log stream is required.");
  }
  if (services.length > MAX_SERVICES) {
    throw new Error(`A maximum of ${MAX_SERVICES} services can be correlated at once.`);
  }

  const taggedLines: Array<{ sortKey: string; order: number; text: string; serviceName: string; hasError: boolean }> = [];
  const serviceStats: CorrelatedServiceStats[] = [];
  let globalOrder = 0;

  for (const svc of services) {
    const cleanService = sanitizeMetadataText(svc.serviceName, 80, "unspecified-service");
    const validatedLogs = validateLogsContent(svc.logs);
    const { redactedLogs, redaction } = redactSensitiveLogs(validatedLogs);
    const preprocessed = preprocessLogs(redactedLogs, cleanService);

    serviceStats.push({
      serviceName: cleanService,
      totalLines: preprocessed.metadata.totalLines,
      errorCount:
        preprocessed.metadata.severityCounts.FATAL +
        preprocessed.metadata.severityCounts.ERROR,
      warnCount: preprocessed.metadata.severityCounts.WARN,
      redactedCount: redaction.redactedCount,
      firstTimestamp: preprocessed.metadata.timeRange?.start ?? null,
    });

    for (const line of preprocessed.lines) {
      const bracketTokens = [...line.raw.matchAll(/\[([a-zA-Z0-9_-]+)\]/g)].map((m) => m[1]);
      const hasServiceBracket = bracketTokens.some((tok) => !/^REDACTED(?:_|$)/i.test(tok));
      const taggedText = hasServiceBracket ? line.raw : `[${cleanService}] ${line.raw}`;
      taggedLines.push({
        sortKey: line.hasExplicitTimestamp ? line.timestamp : `~${String(globalOrder).padStart(6, "0")}`,
        order: globalOrder++,
        text: taggedText,
        serviceName: cleanService,
        hasError: line.severity === "FATAL" || line.severity === "ERROR",
      });
    }
  }

  taggedLines.sort((a, b) => {
    if (a.sortKey === b.sortKey) return a.order - b.order;
    return a.sortKey.localeCompare(b.sortKey);
  });

  const propagationOrder: string[] = [];
  for (const item of taggedLines) {
    if (item.hasError && !propagationOrder.includes(item.serviceName)) {
      propagationOrder.push(item.serviceName);
    }
  }

  const explicit = taggedLines.find((t) => !t.sortKey.startsWith("~"));

  return {
    mergedLogs: taggedLines.map((t) => t.text).join("\n"),
    serviceStats,
    propagationOrder,
    earliestTimestamp: explicit ? explicit.sortKey : null,
  };
}

export async function runMultiServiceCorrelation(params: {
  title: string;
  services: ServiceLogInput[];
  context?: string;
  explanationMode?: ExplanationMode;
  incidentId?: string;
  deployments?: DeploymentEvent[];
}): Promise<MultiServiceCorrelationResult> {
  const { mergedLogs, serviceStats, propagationOrder, earliestTimestamp } =
    buildCorrelatedLogStream(params.services);

  const serviceNames = serviceStats.map((s) => s.serviceName);
  const correlatedDeployments = correlateDeployments({
    affectedServices: serviceNames,
    incidentTimestamp: earliestTimestamp || new Date().toISOString(),
    deployments: params.deployments,
  });

  const deploymentContext = formatDeploymentContextForPrompt(correlatedDeployments);
  const combinedContext = [
    params.context ? sanitizeMetadataText(params.context, 400, "") : "",
    `Multi-service correlation across: ${serviceNames.join(", ")}.`,
    propagationOrder.length > 0
      ? `Observed error sequence: ${propagationOrder.join(" -> ")}.`
      : "",
    deploymentContext,
  ]
    .filter(Boolean)
    .join(" ");

  const investigation = await executeInvestigationPipeline({
    title: sanitizeMetadataText(params.title, 140, "Multi-Service Correlation Investigation"),
    serviceName: serviceNames.join(", ").slice(0, 80),
    logs: mergedLogs,
    context: combinedContext,
    explanationMode: params.explanationMode ?? "developer",
    isSimulated: false,
    autoRedact: true,
  });

  if (params.incidentId) {
    try {
      linkInvestigationToIncident(params.incidentId, investigation.id);
    } catch {
      // Non-fatal if incidentId is absent or invalid
    }
  }

  const corpus = [
    investigation.analysis.executiveSummaryDeveloper,
    ...investigation.analysis.observedSymptoms,
    ...investigation.analysis.rootCauseHypotheses.map((h) => h.title),
  ].join(" ");

  const matchedRunbooks = matchRunbooks({
    title: investigation.title,
    serviceName: serviceNames[0],
    textCorpus: corpus,
  });

  return {
    investigation,
    serviceStats,
    propagationOrder,
    matchedRunbooks,
    correlatedDeployments,
  };
}
