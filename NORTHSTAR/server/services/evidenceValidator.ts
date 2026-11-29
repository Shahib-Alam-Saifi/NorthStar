import {
  AlertCluster,
  EvidenceItem,
  InvestigationAnalysis,
  ParsedLogLine,
  RecommendationItem,
  RootCauseHypothesis,
  SeverityLevel,
  TimelineEvent,
} from "../types.js";
import { GeminiServiceError } from "../utils/errors.js";

function normalizeSeverity(val: unknown): SeverityLevel {
  const s = String(val || "").toLowerCase();
  if (s.includes("crit")) return "Critical";
  if (s.includes("high")) return "High";
  if (s.includes("low")) return "Low";
  return "Medium";
}

function normalizeLikelihood(val: unknown): "High" | "Medium" | "Low" {
  const s = String(val || "").toLowerCase();
  if (s.includes("high")) return "High";
  if (s.includes("low")) return "Low";
  return "Medium";
}

function normalizePriority(val: unknown): "P0" | "P1" | "P2" {
  const s = String(val || "").toUpperCase();
  if (s === "P0" || s === "HIGH") return "P0";
  if (s === "P2" || s === "LOW") return "P2";
  return "P1";
}

function normalizeImpactLevel(val: unknown): "Affected" | "Degraded" | "At Risk" {
  const s = String(val || "").toLowerCase();
  if (s.includes("affect") || s.includes("down") || s.includes("outage")) return "Affected";
  if (s.includes("risk")) return "At Risk";
  return "Degraded";
}

function normalizeClusterClass(val: unknown): AlertCluster["classification"] {
  const s = String(val || "").toLowerCase();
  if (s.includes("repeat")) return "Repeated Error";
  if (s.includes("relat")) return "Related Error";
  if (s.includes("anom") || s.includes("import")) return "Important Anomaly";
  return "New Error";
}

export interface ValidationResult {
  analysis: InvestigationAnalysis;
  verificationStats: {
    submittedCount: number;
    verifiedCount: number;
    ungroundedDroppedCount: number;
  };
}

export function validateAndNormalizeAnalysis(
  rawObj: unknown,
  parsedLines: ParsedLogLine[],
  localClusters: AlertCluster[]
): ValidationResult {
  if (!rawObj || typeof rawObj !== "object" || Array.isArray(rawObj)) {
    throw new GeminiServiceError(
      "Model returned a non-object JSON payload.",
      502,
      "INVALID_MODEL_RESPONSE",
      true
    );
  }

  const obj = rawObj as Record<string, unknown>;
  const lineMap = new Map<number, ParsedLogLine>();
  for (const line of parsedLines) {
    lineMap.set(line.lineNumber, line);
  }

  const executiveSummaryDeveloper = String(obj.executiveSummaryDeveloper || "").trim();
  const executiveSummarySimple = String(obj.executiveSummarySimple || "").trim();
  if (!executiveSummaryDeveloper || !executiveSummarySimple) {
    throw new GeminiServiceError(
      "Model response omitted required executive summary fields.",
      502,
      "INVALID_MODEL_RESPONSE",
      true
    );
  }

  // Verify every cited evidence item against real submitted log lines
  const rawEvidence = Array.isArray(obj.evidenceFromLogs) ? obj.evidenceFromLogs : [];
  const verifiedEvidence: EvidenceItem[] = [];
  let ungroundedDroppedCount = 0;

  for (const item of rawEvidence) {
    if (!item || typeof item !== "object") continue;
    const ev = item as Record<string, unknown>;
    const ln = Number(ev.lineNumber);
    const actualLine = Number.isInteger(ln) ? lineMap.get(ln) : undefined;

    if (!actualLine) {
      ungroundedDroppedCount += 1;
      continue;
    }

    const modelExcerpt = String(ev.excerpt || "").trim();
    const groundedExcerpt =
      modelExcerpt && actualLine.raw.includes(modelExcerpt)
        ? modelExcerpt
        : actualLine.raw.slice(0, 220);

    verifiedEvidence.push({
      lineNumber: actualLine.lineNumber,
      lineReference: `L${actualLine.lineNumber}`,
      timestamp: actualLine.hasExplicitTimestamp
        ? actualLine.timestamp
        : String(ev.timestamp || actualLine.timestamp),
      excerpt: groundedExcerpt,
      observation: String(ev.observation || `${actualLine.severity} log event on line ${actualLine.lineNumber}`).trim(),
      significance: String(ev.significance || "Directly observed in submitted logs.").trim(),
      verifiedInInput: true,
    });
  }

  // Validate hypotheses
  const rawHypotheses = Array.isArray(obj.rootCauseHypotheses) ? obj.rootCauseHypotheses : [];
  const rootCauseHypotheses: RootCauseHypothesis[] = rawHypotheses
    .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === "object"))
    .map((h, i) => ({
      id: String(h.id || `H${i + 1}`),
      title: String(h.title || `Hypothesis ${i + 1}`).trim(),
      likelihood: normalizeLikelihood(h.likelihood),
      developerExplanation: String(h.developerExplanation || "").trim(),
      simpleExplanation: String(h.simpleExplanation || "").trim(),
      supportingEvidence: Array.isArray(h.supportingEvidence)
        ? h.supportingEvidence.map((s) => String(s)).filter(Boolean)
        : [],
      contradictingEvidence: Array.isArray(h.contradictingEvidence)
        ? h.contradictingEvidence.map((s) => String(s)).filter(Boolean)
        : [],
      counterEvidenceOrGaps: String(
        h.counterEvidenceOrGaps || "Requires targeted diagnostic verification."
      ).trim(),
    }));

  const rawSteps = Array.isArray(obj.recommendedInvestigationSteps)
    ? obj.recommendedInvestigationSteps
    : [];
  const recommendedInvestigationSteps: RecommendationItem[] = rawSteps
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
    .map((s, i) => ({
      id: String(s.id || `diag-${i + 1}`),
      action: String(s.action || "").trim(),
      whyItMatters: String(s.whyItMatters || "").trim(),
      supportingEvidence: String(s.supportingEvidence || "Submitted log stream").trim(),
      priority: normalizePriority(s.priority),
      verificationMethod: String(s.verificationMethod || "").trim(),
    }))
    .filter((s) => Boolean(s.action));

  const rawRemediations = Array.isArray(obj.safeRemediationSuggestions)
    ? obj.safeRemediationSuggestions
    : [];
  const safeRemediationSuggestions: RecommendationItem[] = rawRemediations
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
    .map((r, i) => ({
      id: String(r.id || `rem-${i + 1}`),
      action: String(r.action || "").trim(),
      whyItMatters: String(r.whyItMatters || "").trim(),
      supportingEvidence: String(r.supportingEvidence || "Submitted log stream").trim(),
      priority: normalizePriority(r.priority),
      verificationMethod: String(r.verificationMethod || "").trim(),
      riskNote: String(
        r.riskNote || "Informational suggestion only. Requires human engineering review before production change."
      ).trim(),
    }))
    .filter((r) => Boolean(r.action));

  const rawAffected = Array.isArray(obj.affectedServices) ? obj.affectedServices : [];
  const affectedServices = rawAffected
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === "object"))
    .map((a) => ({
      name: String(a.name || "Unspecified").trim(),
      impactLevel: normalizeImpactLevel(a.impactLevel),
      roleInIncident: String(a.roleInIncident || "").trim(),
    }));

  const rawTimeline = Array.isArray(obj.investigationTimeline) ? obj.investigationTimeline : [];
  const investigationTimeline: TimelineEvent[] = rawTimeline
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .map((t) => {
      const cat = String(t.category || "symptom").toLowerCase();
      const category: TimelineEvent["category"] =
        cat === "error" || cat === "propagation" || cat === "diagnostic" ? cat : "symptom";
      const ln = Number(t.evidenceLineNumber);
      const validLine = Number.isInteger(ln) && lineMap.has(ln) ? ln : undefined;
      const lineObj = validLine ? lineMap.get(validLine) : undefined;
      return {
        timestamp: String(t.timestamp || lineObj?.timestamp || "Unknown").trim(),
        stage: String(t.stage || "Event").trim(),
        title: String(t.title || "").trim(),
        detail: String(t.detail || "").trim(),
        category,
        service: t.service ? String(t.service).trim() : lineObj?.service,
        severity: t.severity ? String(t.severity).trim() : lineObj?.severity,
        ...(validLine ? { evidenceLineNumber: validLine } : {}),
      };
    });

  const rawClusters = Array.isArray(obj.alertClusters) ? obj.alertClusters : [];
  const aiClusters: AlertCluster[] = rawClusters
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
    .map((c, idx) => ({
      id: String(c.id || `cluster-ai-${idx + 1}`),
      classification: normalizeClusterClass(c.classification),
      pattern: String(c.pattern || "").trim(),
      count: Math.max(1, Math.round(Number(c.count) || 1)),
      severity: String(c.severity || "ERROR").trim(),
      whyItMatters: String(c.whyItMatters || "").trim(),
      sampleLineNumbers: Array.isArray(c.sampleLineNumbers)
        ? c.sampleLineNumbers
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && lineMap.has(n))
        : [],
    }))
    .filter((c) => Boolean(c.pattern));

  const missingInformation = Array.isArray(obj.missingInformation)
    ? obj.missingInformation.map((m) => String(m).trim()).filter(Boolean)
    : [];

  if (ungroundedDroppedCount > 0) {
    missingInformation.push(
      `NORTHSTAR evidence verification filtered ${ungroundedDroppedCount} unverified line citation(s) not matching submitted logs.`
    );
  }

  const rawScore = Number(obj.confidenceScore);
  const confidenceScore = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(100, Math.round(rawScore)))
    : 50;

  const analysis: InvestigationAnalysis = {
    incidentSummary: executiveSummaryDeveloper,
    executiveSummaryDeveloper,
    executiveSummarySimple,
    incidentSeverity: normalizeSeverity(obj.incidentSeverity),
    observedSymptoms: Array.isArray(obj.observedSymptoms)
      ? obj.observedSymptoms.map((s) => String(s).trim()).filter(Boolean)
      : [],
    evidenceFromLogs: verifiedEvidence,
    rootCauseHypotheses,
    confidenceLevel: normalizeLikelihood(obj.confidenceLevel),
    confidenceScore,
    confidenceRationale: String(
      obj.confidenceRationale || "Confidence reflects completeness of submitted log evidence."
    ).trim(),
    affectedServices,
    potentialBusinessImpactDeveloper: String(
      obj.potentialBusinessImpactDeveloper || "Impact cannot be fully determined from logs alone."
    ).trim(),
    potentialBusinessImpactSimple: String(
      obj.potentialBusinessImpactSimple || "Service impact depends on affected endpoints shown in logs."
    ).trim(),
    recommendedInvestigationSteps,
    safeRemediationSuggestions,
    missingInformation,
    investigationTimeline,
    alertClusters: aiClusters.length > 0 ? aiClusters : localClusters,
  };

  return {
    analysis,
    verificationStats: {
      submittedCount: rawEvidence.length,
      verifiedCount: verifiedEvidence.length,
      ungroundedDroppedCount,
    },
  };
}

export function verifyFollowUpAnswer(
  rawObj: unknown,
  parsedLines: ParsedLogLine[]
): {
  answer: string;
  citedLines: Array<{ lineNumber: number; excerpt: string; relevance: string }>;
  uncertaintyNote: string;
} {
  if (!rawObj || typeof rawObj !== "object") {
    throw new GeminiServiceError("Invalid follow-up response format.", 502, "INVALID_MODEL_RESPONSE", true);
  }
  const obj = rawObj as Record<string, unknown>;
  const answer = String(obj.answer || "").trim();
  if (!answer) {
    throw new GeminiServiceError("Empty answer returned for follow-up question.", 502, "INVALID_MODEL_RESPONSE", true);
  }

  const lineMap = new Map<number, ParsedLogLine>();
  for (const l of parsedLines) lineMap.set(l.lineNumber, l);

  const rawCited = Array.isArray(obj.citedLines) ? obj.citedLines : [];
  const citedLines = rawCited
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
    .map((c) => {
      const ln = Number(c.lineNumber);
      const actual = Number.isInteger(ln) ? lineMap.get(ln) : undefined;
      if (!actual) return null;
      return {
        lineNumber: actual.lineNumber,
        excerpt: actual.raw.slice(0, 200),
        relevance: String(c.relevance || "Referenced in follow-up analysis.").trim(),
      };
    })
    .filter((c): c is { lineNumber: number; excerpt: string; relevance: string } => c !== null);

  return {
    answer,
    citedLines,
    uncertaintyNote: String(
      obj.uncertaintyNote || "Answer grounded strictly in the submitted log slice."
    ).trim(),
  };
}
