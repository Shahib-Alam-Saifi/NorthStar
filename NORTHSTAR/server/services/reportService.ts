import {
  DeploymentCorrelation,
  IncidentRecord,
  RunbookMatch,
  StoredInvestigation,
} from "../types.js";

export function buildMarkdownReport(record: StoredInvestigation): string {
  const { analysis } = record;
  const lines: string[] = [];

  lines.push(`# Incident Investigation Report: ${record.title}`);
  lines.push("");
  lines.push(`- **Report ID:** ${record.id}`);
  lines.push(`- **Generated:** ${new Date(record.createdAt).toISOString()}`);
  lines.push(`- **Primary Service:** ${record.serviceName}`);
  lines.push(`- **Severity:** ${analysis.incidentSeverity}`);
  lines.push(`- **Confidence:** ${analysis.confidenceLevel} (${analysis.confidenceScore}%)`);
  lines.push(`- **Analysis Engine:** NORTHSTAR (Gemini · ${record.modelUsed})`);
  lines.push(`- **Dataset Classification:** ${record.isSimulated ? "DEMO / Simulated Incident" : "User-Submitted Logs"}`);
  if (record.fileName) {
    lines.push(`- **Source File:** ${record.fileName}`);
  }
  if (record.redaction.redactedCount > 0) {
    lines.push(
      `- **Secret Protection:** ${record.redaction.redactedCount} sensitive value(s) redacted prior to AI analysis`
    );
  }
  lines.push("");

  lines.push("## 1. Executive Summary");
  lines.push(analysis.executiveSummaryDeveloper);
  lines.push("");
  lines.push("### Beginner-Friendly Summary");
  lines.push(analysis.executiveSummarySimple);
  lines.push("");

  lines.push("## 2. Confirmed Observations & Symptoms");
  if (analysis.observedSymptoms.length === 0) {
    lines.push("- No explicit symptoms recorded.");
  } else {
    analysis.observedSymptoms.forEach((s) => lines.push(`- ${s}`));
  }
  lines.push("");

  lines.push("## 3. Verified Evidence From Logs");
  if (analysis.evidenceFromLogs.length === 0) {
    lines.push("- No direct line-level evidence excerpts available.");
  } else {
    analysis.evidenceFromLogs.forEach((ev) => {
      lines.push(`- **Line ${ev.lineNumber} (${ev.timestamp}):** ${ev.observation}`);
      lines.push(`  - Excerpt: \`${ev.excerpt}\``);
      lines.push(`  - Significance: ${ev.significance}`);
    });
  }
  lines.push("");

  lines.push("## 4. Root Cause Hypotheses (Unconfirmed Until Verified)");
  analysis.rootCauseHypotheses.forEach((h, i) => {
    lines.push(`### Hypothesis ${i + 1}: ${h.title} (Likelihood: ${h.likelihood})`);
    lines.push(h.developerExplanation);
    lines.push(`- **Supporting Evidence:** ${h.supportingEvidence.join("; ") || "None cited"}`);
    if (h.contradictingEvidence?.length) {
      lines.push(`- **Contradicting Evidence:** ${h.contradictingEvidence.join("; ")}`);
    }
    lines.push(`- **Gaps / Counter-Evidence:** ${h.counterEvidenceOrGaps}`);
    lines.push("");
  });

  lines.push("## 5. Affected Services & Impact");
  analysis.affectedServices.forEach((svc) => {
    lines.push(`- **${svc.name}** [${svc.impactLevel}]: ${svc.roleInIncident}`);
  });
  lines.push("");
  lines.push(`**Technical / Business Impact:** ${analysis.potentialBusinessImpactDeveloper}`);
  lines.push("");

  lines.push("## 6. Chronological Timeline");
  analysis.investigationTimeline.forEach((t) => {
    const metaParts = [
      t.service ? `Service: ${t.service}` : "",
      t.severity ? `Severity: ${t.severity}` : "",
      t.evidenceLineNumber ? `Line ${t.evidenceLineNumber}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    lines.push(
      `- \`${t.timestamp}\` **${t.stage} — ${t.title}**${metaParts ? ` (${metaParts})` : ""}: ${t.detail}`
    );
  });
  lines.push("");

  lines.push("## 7. Safe Diagnostic Investigation Steps");
  analysis.recommendedInvestigationSteps.forEach((step) => {
    lines.push(`- **[${step.priority}] ${step.action}**`);
    lines.push(`  - Why it matters: ${step.whyItMatters}`);
    lines.push(`  - Supporting evidence: ${step.supportingEvidence}`);
    lines.push(`  - Verification: ${step.verificationMethod}`);
  });
  lines.push("");

  lines.push("## 8. Potential Remediation Suggestions (Require Human Engineering Approval)");
  analysis.safeRemediationSuggestions.forEach((rem) => {
    lines.push(`- **[${rem.priority}] ${rem.action}**`);
    lines.push(`  - Why it matters: ${rem.whyItMatters}`);
    lines.push(`  - Verification: ${rem.verificationMethod}`);
    if (rem.riskNote) lines.push(`  - Risk Note: ${rem.riskNote}`);
  });
  lines.push("");

  lines.push("## 9. Missing Information & Diagnostic Gaps");
  analysis.missingInformation.forEach((m) => lines.push(`- ${m}`));
  lines.push("");

  lines.push("## 10. Engineer Investigation Notes");
  lines.push(record.notes?.trim() ? record.notes.trim() : "_No additional investigation notes recorded._");

  return lines.join("\n");
}

export function buildTxtReport(record: StoredInvestigation): string {
  return buildMarkdownReport(record)
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/\*\*/g, "")
    .replace(/`/g, "");
}

export function buildReportBundle(record: StoredInvestigation) {
  return {
    reportId: `rep-${record.id}`,
    investigationId: record.id,
    generatedAt: new Date().toISOString(),
    isSimulated: record.isSimulated,
    metadata: {
      title: record.title,
      serviceName: record.serviceName,
      severity: record.analysis.incidentSeverity,
      confidenceLevel: record.analysis.confidenceLevel,
      confidenceScore: record.analysis.confidenceScore,
      modelUsed: record.modelUsed,
    },
    structured: {
      summary: record.analysis.executiveSummaryDeveloper,
      simpleSummary: record.analysis.executiveSummarySimple,
      severity: record.analysis.incidentSeverity,
      timeline: record.analysis.investigationTimeline,
      evidence: record.analysis.evidenceFromLogs,
      hypotheses: record.analysis.rootCauseHypotheses,
      affectedServices: record.analysis.affectedServices,
      impact: record.analysis.potentialBusinessImpactDeveloper,
      recommendedDiagnosticSteps: record.analysis.recommendedInvestigationSteps,
      remediationSuggestions: record.analysis.safeRemediationSuggestions,
      missingInformation: record.analysis.missingInformation,
      notes: record.notes,
    },
    markdown: buildMarkdownReport(record),
    text: buildTxtReport(record),
  };
}

// ─── B3: Incident-level Postmortem Generator ──────────────────────────────────

export function buildIncidentPostmortemMarkdown(params: {
  incident: IncidentRecord;
  linkedInvestigations: StoredInvestigation[];
  correlatedDeployments?: DeploymentCorrelation[];
  matchedRunbooks?: RunbookMatch[];
}): string {
  const { incident, linkedInvestigations, correlatedDeployments = [], matchedRunbooks = [] } = params;
  const lines: string[] = [];
  const latest = linkedInvestigations[linkedInvestigations.length - 1];

  let mttrLabel = "Ongoing (unresolved)";
  if (incident.resolvedAt) {
    const mins = Math.max(
      0,
      Math.round((new Date(incident.resolvedAt).getTime() - new Date(incident.openedAt).getTime()) / 60000)
    );
    mttrLabel = `${mins} minute(s)`;
  }

  lines.push(`# Incident Postmortem: ${incident.title}`);
  lines.push("");
  lines.push(`- **Incident ID:** ${incident.id}`);
  lines.push(`- **Service:** ${incident.serviceName}`);
  lines.push(`- **Severity:** ${incident.severity}`);
  lines.push(`- **Status:** ${incident.status.toUpperCase()}${incident.escalated ? " (Escalated)" : ""}`);
  lines.push(`- **Opened At:** ${incident.openedAt}`);
  if (incident.resolvedAt) lines.push(`- **Resolved At:** ${incident.resolvedAt}`);
  lines.push(`- **Time to Resolution (MTTR):** ${mttrLabel}`);
  lines.push(`- **Linked Investigations:** ${linkedInvestigations.length}`);
  lines.push("");

  lines.push("## 1. Summary");
  lines.push(
    latest?.analysis.executiveSummaryDeveloper ||
      incident.context ||
      "No AI investigation summary linked yet."
  );
  lines.push("");

  if (latest) {
    lines.push("## 2. Root Cause Hypotheses & Evidence");
    latest.analysis.rootCauseHypotheses.forEach((h, idx) => {
      lines.push(`### H${idx + 1}: ${h.title} (${h.likelihood})`);
      lines.push(h.developerExplanation);
      if (h.supportingEvidence.length > 0) {
        lines.push(`- **Supporting Evidence:** ${h.supportingEvidence.join("; ")}`);
      }
      lines.push(`- **Gaps / Counter-Evidence:** ${h.counterEvidenceOrGaps}`);
      lines.push("");
    });
  }

  lines.push("## 3. Deployment Correlation (60m Lookback)");
  if (correlatedDeployments.length === 0) {
    lines.push("- No recent deployments recorded for this service window.");
  } else {
    correlatedDeployments.forEach((c) => {
      lines.push(
        `- **${c.deployment.serviceName} @ ${c.deployment.version}**${c.deployment.commitSha ? ` (${c.deployment.commitSha})` : ""}: ${c.confidenceNote} — ${c.deployment.summary}`
      );
    });
  }
  lines.push("");

  lines.push("## 4. Matched Runbooks");
  if (matchedRunbooks.length === 0) {
    lines.push("- No matching runbooks recorded.");
  } else {
    matchedRunbooks.forEach((m) => {
      lines.push(`- **${m.runbook.title}** (matched: ${m.matchedSignals.join(", ")})`);
    });
  }
  lines.push("");

  lines.push("## 5. Action Items (Human Approval Required)");
  if (latest && latest.analysis.safeRemediationSuggestions.length > 0) {
    latest.analysis.safeRemediationSuggestions.forEach((r) => {
      lines.push(`- [ ] **[${r.priority}]** ${r.action} — _Verification: ${r.verificationMethod}_`);
    });
  } else {
    lines.push("- [ ] Review incident telemetry and update runbooks if applicable.");
  }
  lines.push("");

  return lines.join("\n");
}
