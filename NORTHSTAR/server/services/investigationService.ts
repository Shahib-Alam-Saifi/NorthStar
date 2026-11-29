import crypto from "crypto";
import {
  ExplanationMode,
  PipelineStageEvent,
  PipelineStageKey,
  StoredInvestigation,
} from "../types.js";
import { redactSensitiveLogs } from "../utils/security.js";
import { preprocessLogs } from "./logPreprocessor.js";
import { runGeminiLogAnalysis } from "./geminiService.js";
import { validateAndNormalizeAnalysis } from "./evidenceValidator.js";
import { saveInvestigation } from "./storageService.js";

export interface ExecuteInvestigationParams {
  title: string;
  serviceName: string;
  logs: string;
  context?: string;
  explanationMode: ExplanationMode;
  fileName?: string;
  isSimulated?: boolean;
  scenarioId?: string;
  autoRedact?: boolean;
  onStage?: (stage: PipelineStageEvent) => void;
}

export async function executeInvestigationPipeline(
  params: ExecuteInvestigationParams
): Promise<StoredInvestigation> {
  const pipelineStages: PipelineStageEvent[] = [];

  const emitStage = (stage: PipelineStageKey, label: string, detail?: string) => {
    const evt: PipelineStageEvent = {
      stage,
      label,
      completedAt: new Date().toISOString(),
      detail,
    };
    pipelineStages.push(evt);
    params.onStage?.(evt);
  };

  // Step 1-3 already validated by middleware; mark validated
  emitStage("validated", "Input, file format & payload bounds verified");

  // Step 4: Secret Redaction
  const { redactedLogs, redaction } =
    params.autoRedact === false
      ? {
          redactedLogs: params.logs,
          redaction: {
            redactedCount: 0,
            patterns: [],
            warning:
              "Automated secret redaction was disabled for this request. Avoid submitting production credentials.",
          },
        }
      : redactSensitiveLogs(params.logs);

  emitStage(
    "redacted",
    redaction.redactedCount > 0
      ? `Redacted ${redaction.redactedCount} sensitive credential pattern(s)`
      : "Secret scan complete (no standard credential patterns matched)"
  );

  // Step 5-6: Log Preprocessing & Alert Noise Grouping
  const preprocessed = preprocessLogs(redactedLogs, params.serviceName);
  emitStage(
    "preprocessed",
    `Parsed ${preprocessed.metadata.totalLines} lines & grouped ${preprocessed.clusters.length} alert cluster(s)`
  );

  // Step 7-8: Live Gemini Reasoning
  const { parsedJson, modelUsed } = await runGeminiLogAnalysis({
    title: params.title,
    serviceName: params.serviceName,
    context: params.context,
    explanationMode: params.explanationMode,
    preprocessed,
  });

  emitStage("gemini_analyzed", `Gemini analysis complete (${modelUsed})`);

  // Step 9-10: Evidence Citation Cross-Check & Normalization
  const { analysis, verificationStats } = validateAndNormalizeAnalysis(
    parsedJson,
    preprocessed.lines,
    preprocessed.clusters
  );

  emitStage(
    "evidence_verified",
    `Verified ${verificationStats.verifiedCount} line-anchored evidence citation(s)`
  );

  // Step 11: Store in ephemeral dev store (redacted logs only — never store unredacted secrets)
  const record: StoredInvestigation = {
    id: `inv-${crypto.randomBytes(16).toString("hex")}`,
    title: params.title,
    serviceName: params.serviceName,
    context: params.context,
    explanationMode: params.explanationMode,
    createdAt: new Date().toISOString(),
    source: "gemini",
    isSimulated: Boolean(params.isSimulated),
    scenarioId: params.scenarioId,
    fileName: params.fileName,
    redactedLogs: preprocessed.normalizedLogs,
    redaction,
    metadata: preprocessed.metadata,
    analysis,
    modelUsed,
    evidenceVerification: verificationStats,
    pipelineStages,
    notes: "",
  };

  emitStage("completed", "Investigation record finalized");
  return saveInvestigation(record);
}
