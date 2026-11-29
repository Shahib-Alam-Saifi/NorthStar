import {
  AlertCluster,
  InvestigationAnalysis,
  InvestigationRecord,
  LogEntry,
  LogSeverity,
  RedactionSummary,
} from "../types/sentinel";

const TIMESTAMP_REGEX =
  /(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?|\d{2}:\d{2}:\d{2}(?:\.\d+)?)/;

const SERVICE_BRACKET_REGEX = /\[([a-zA-Z0-9_-]+)\]/g;
const UNBRACKETED_SERVICE_REGEX =
  /\b(?:FATAL|PANIC|CRITICAL|ERROR|ERR|WARN|WARNING|INFO|DEBUG|TRACE)\s+([a-z0-9][a-z0-9-]*(?:-(?:service|gateway|db|primary|replica|cache|core|api|worker|proxy)))\b/i;

function extractServiceName(raw: string, fallbackService: string): string {
  const matches = raw.matchAll(SERVICE_BRACKET_REGEX);
  for (const m of matches) {
    const token = m[1];
    if (
      /^REDACTED(?:_|$)/i.test(token) ||
      /^(FATAL|PANIC|CRITICAL|ERROR|ERR|WARN|WARNING|INFO|DEBUG|TRACE)$/i.test(token)
    ) {
      continue;
    }
    return token;
  }
  const unbracketed = raw.match(UNBRACKETED_SERVICE_REGEX);
  if (unbracketed) {
    return unbracketed[1];
  }
  return fallbackService;
}

export function redactClientPreview(rawLogs: string): {
  redactedLogs: string;
  redaction: RedactionSummary;
} {
  const counts: Record<string, number> = {};
  let text = rawLogs;

  const rules: Array<{ label: string; regex: RegExp; replacer: (...args: string[]) => string }> = [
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

  const patterns = Object.entries(counts).map(([type, count]) => ({ type, count }));
  const redactedCount = patterns.reduce((sum, p) => sum + p.count, 0);
  return {
    redactedLogs: text,
    redaction: {
      redactedCount,
      patterns,
      warning:
        "Automated secret redaction is best-effort only. Avoid submitting sensitive production credentials.",
    },
  };
}

export function detectSeverity(line: string): LogSeverity {
  const upper = line.toUpperCase();
  if (/\b(FATAL|PANIC|CRITICAL|CRIT|EMERGENCY)\b/.test(upper)) return "FATAL";
  if (
    /\b(ERROR|ERR|EXCEPTION|FAILED|FAILURE|TIMEOUT|ECONNREFUSED|ECONNRESET|OOMKILLED|500|502|503|504)\b/.test(
      upper
    )
  ) {
    return "ERROR";
  }
  if (/\b(WARN|WARNING|RETRY|DEGRADED|SLOW|THROTTLED|429|401|403)\b/.test(upper)) return "WARN";
  if (/\b(DEBUG|TRACE)\b/.test(upper)) return "DEBUG";
  return "INFO";
}

export function parseLogs(rawLogs: string, fallbackService = "unknown-service"): LogEntry[] {
  const lines = rawLogs.split(/\r?\n/);
  return lines
    .map((line, index) => ({ line, lineNumber: index + 1 }))
    .filter(({ line }) => line.trim().length > 0)
    .map(({ line, lineNumber }) => {
      const tsMatch = line.match(TIMESTAMP_REGEX);
      const service = extractServiceName(line, fallbackService);
      const severity = detectSeverity(line);
      const hasRedactedSecret = /\[REDACTED(?:_[A-Z_]+)?\]/.test(line);

      let message = line;
      if (tsMatch) {
        message = message.replace(tsMatch[0], "").trim();
      }

      return {
        lineNumber,
        timestamp: tsMatch ? tsMatch[1] : `Line ${lineNumber}`,
        severity,
        service,
        message: message.replace(/^\s*[-|:]\s*/, ""),
        raw: line,
        hasRedactedSecret,
      };
    });
}

export function clusterLogAlerts(entries: LogEntry[]): AlertCluster[] {
  const errorAndWarn = entries.filter(
    (e) => e.severity === "FATAL" || e.severity === "ERROR" || e.severity === "WARN"
  );

  const buckets = new Map<string, { entries: LogEntry[]; samplePattern: string }>();

  for (const entry of errorAndWarn) {
    const normalized = entry.message
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>")
      .replace(/\b\d+ms\b/gi, "<duration>")
      .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, "<ip>")
      .replace(/\b\d+\b/g, "<n>")
      .slice(0, 120);

    const key = `${entry.service}::${entry.severity}::${normalized}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.entries.push(entry);
    } else {
      buckets.set(key, { entries: [entry], samplePattern: entry.message.slice(0, 110) });
    }
  }

  const clusters: AlertCluster[] = [];
  let idx = 1;
  for (const [, bucket] of buckets) {
    const count = bucket.entries.length;
    const first = bucket.entries[0];
    let classification: AlertCluster["classification"] = "New Error";
    let whyItMatters = "First appearance of this error pattern in the current log window.";

    if (first.severity === "FATAL" || /pool exhausted|circuit breaker|jwks|signature|oom|deadlock/i.test(first.message)) {
      classification = "Important Anomaly";
      whyItMatters = "Indicates systemic resource exhaustion, security failure, or cascading dependency fault.";
    } else if (count >= 3) {
      classification = "Repeated Error";
      whyItMatters = `Occurred ${count} times in this log slice, compressing ${count} raw alerts into 1 actionable group.`;
    } else if (/502|503|504|upstream|timeout|cascade/i.test(first.message)) {
      classification = "Related Error";
      whyItMatters = "Downstream propagation symptom likely triggered by an upstream dependency failure.";
    }

    clusters.push({
      id: `cluster-${idx++}`,
      classification,
      pattern: bucket.samplePattern,
      count,
      severity: first.severity,
      whyItMatters,
      sampleLineNumbers: bucket.entries.slice(0, 5).map((e) => e.lineNumber),
    });
  }

  return clusters.sort((a, b) => b.count - a.count);
}

export function runOfflineHeuristicFallback(
  rawLogs: string,
  title: string,
  serviceName: string
): InvestigationAnalysis {
  const entries = parseLogs(rawLogs, serviceName || "unspecified-service");
  const errors = entries.filter((e) => e.severity === "ERROR" || e.severity === "FATAL");
  const warnings = entries.filter((e) => e.severity === "WARN");
  const clusters = clusterLogAlerts(entries);
  const servicesSet = Array.from(new Set(entries.map((e) => e.service))).slice(0, 6);

  const severity =
    errors.some((e) => e.severity === "FATAL") || errors.length >= 5
      ? "Critical"
      : errors.length > 0
      ? "High"
      : warnings.length > 0
      ? "Medium"
      : "Low";

  return {
    executiveSummaryDeveloper: `Offline heuristic log scan (${entries.length} lines) detected ${errors.length} error events and ${warnings.length} warnings across ${servicesSet.join(", ") || serviceName}. Gemini AI reasoning was not used for this fallback summary; inspect the cited log lines directly.`,
    executiveSummarySimple: `A local pattern scan found ${errors.length} errors and ${warnings.length} warnings in your log file. Because AI analysis was unavailable, these findings are grouped strictly by keyword patterns.`,
    incidentSeverity: severity,
    observedSymptoms:
      errors.length > 0
        ? errors.slice(0, 4).map((e) => `[Line ${e.lineNumber}] ${e.service}: ${e.message.slice(0, 140)}`)
        : [`No explicit ERROR/FATAL keywords detected across ${entries.length} log lines.`],
    evidenceFromLogs: errors.slice(0, 5).map((e) => ({
      lineNumber: e.lineNumber,
      timestamp: e.timestamp,
      excerpt: e.raw.slice(0, 180),
      observation: `${e.severity} event logged by ${e.service}.`,
      significance: "Direct error signal extracted by deterministic log scanner.",
    })),
    rootCauseHypotheses: [
      {
        id: "offline-h1",
        title: "Deterministic Pattern Cluster (Requires AI or Manual Verification)",
        likelihood: "Medium",
        developerExplanation:
          clusters[0]
            ? `Most frequent error cluster (${clusters[0].count}x): "${clusters[0].pattern}". Correlate timestamps with recent deployments or upstream dependency metrics.`
            : "Insufficient error density to formulate an automated hypothesis.",
        simpleExplanation:
          "The most repeated error in your logs points to the area you should check first, though a deeper check is needed to confirm why it started.",
        supportingEvidence: errors.slice(0, 3).map((e) => `Line ${e.lineNumber} (${e.timestamp})`),
        counterEvidenceOrGaps: "Generated by offline pattern matching without LLM contextual reasoning.",
      },
    ],
    confidenceLevel: "Low",
    confidenceScore: 38,
    confidenceRationale:
      "Offline heuristic mode only performs regex severity matching and clustering; full causal reasoning requires Gemini API connectivity.",
    affectedServices: servicesSet.map((svc, idx) => ({
      name: svc,
      impactLevel: idx === 0 ? "Affected" : "Degraded",
      roleInIncident: `Emitted ${entries.filter((e) => e.service === svc && e.severity !== "INFO").length} non-info log entries.`,
    })),
    potentialBusinessImpactDeveloper:
      errors.length > 0
        ? "Potential request failures or elevated latency on endpoints backed by the affected service(s)."
        : "Minimal visible error impact in the supplied log slice.",
    potentialBusinessImpactSimple:
      errors.length > 0
        ? "Users interacting with the affected parts of the app may experience failed actions or slow loading."
        : "No immediate customer-facing outage detected in these logs.",
    recommendedInvestigationSteps: [
      {
        id: "step-1",
        action: "Inspect the earliest ERROR/FATAL line and preceding WARN lines",
        whyItMatters: "Root causes typically precede cascading downstream errors by seconds.",
        supportingEvidence: errors[0] ? `Line ${errors[0].lineNumber}: ${errors[0].timestamp}` : "Log stream",
        priority: "P0",
        verificationMethod: "Confirm whether warning metrics escalated immediately prior to first error.",
      },
    ],
    safeRemediationSuggestions: [
      {
        id: "rem-1",
        action: "Verify service health endpoints and recent deployment diffs before rolling back",
        whyItMatters: "Prevents blind restarts that could discard volatile diagnostic state.",
        supportingEvidence: title || "Submitted log bundle",
        priority: "P1",
        verificationMethod: "Check error rate drop in staging/canary telemetry after change.",
        riskNote: "Any configuration or deployment rollback requires change-management approval.",
      },
    ],
    missingInformation: [
      "Full AI causal correlation (offline fallback was used).",
      "Infrastructure CPU, memory, and connection pool saturation metrics.",
      "Recent deployment commit SHA or configuration change history.",
    ],
    investigationTimeline: entries
      .filter((e) => e.severity !== "INFO")
      .slice(0, 6)
      .map((e, i) => ({
        timestamp: e.timestamp,
        stage: i === 0 ? "First Signal" : "Log Event",
        title: `${e.service} ${e.severity}`,
        detail: e.message.slice(0, 140),
        category: e.severity === "ERROR" || e.severity === "FATAL" ? "error" : "symptom",
      })),
    alertClusters: clusters,
  };
}

export function buildMarkdownReport(record: InvestigationRecord): string {
  const { analysis } = record;
  const lines: string[] = [];

  lines.push(`# Incident Investigation Report: ${record.title}`);
  lines.push("");
  lines.push(`- **Generated:** ${new Date(record.createdAt).toLocaleString()}`);
  lines.push(`- **Primary Service:** ${record.serviceName}`);
  lines.push(`- **Severity:** ${analysis.incidentSeverity}`);
  lines.push(`- **Confidence:** ${analysis.confidenceLevel} (${analysis.confidenceScore}%)`);
  lines.push(`- **Analysis Engine:** ${record.source === "gemini" ? "NORTHSTAR (Gemini)" : record.source}`);
  if (record.redaction.redactedCount > 0) {
    lines.push(`- **Secret Protection:** ${record.redaction.redactedCount} sensitive value(s) redacted prior to analysis`);
  }
  lines.push("");

  lines.push("## 1. Executive Summary");
  lines.push(analysis.executiveSummaryDeveloper);
  lines.push("");
  lines.push("### Beginner-Friendly Summary");
  lines.push(analysis.executiveSummarySimple);
  lines.push("");

  lines.push("## 2. Confirmed Observations & Symptoms");
  analysis.observedSymptoms.forEach((s) => lines.push(`- ${s}`));
  lines.push("");

  lines.push("## 3. Evidence From Logs");
  analysis.evidenceFromLogs.forEach((ev) => {
    lines.push(`- **Line ${ev.lineNumber} (${ev.timestamp}):** ${ev.observation}`);
    lines.push(`  - Excerpt: \`${ev.excerpt}\``);
    lines.push(`  - Significance: ${ev.significance}`);
  });
  lines.push("");

  lines.push("## 4. Root Cause Hypotheses (Unconfirmed Until Verified)");
  analysis.rootCauseHypotheses.forEach((h, i) => {
    lines.push(`### Hypothesis ${i + 1}: ${h.title} (Likelihood: ${h.likelihood})`);
    lines.push(h.developerExplanation);
    lines.push(`- **Supporting Evidence:** ${h.supportingEvidence.join("; ")}`);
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
  lines.push(`**Business Impact:** ${analysis.potentialBusinessImpactDeveloper}`);
  lines.push("");

  lines.push("## 6. Chronological Timeline");
  analysis.investigationTimeline.forEach((t) => {
    const meta = [t.service, t.severity, t.evidenceLineNumber ? `Line ${t.evidenceLineNumber}` : ""]
      .filter(Boolean)
      .join(" · ");
    lines.push(
      `- \`${t.timestamp}\`${meta ? ` (${meta})` : ""} **${t.stage} — ${t.title}:** ${t.detail}`
    );
  });
  lines.push("");

  lines.push("## 7. Safe Diagnostic Investigation Steps");
  const verifiedSet = new Set(record.verifiedStepIds || []);
  analysis.recommendedInvestigationSteps.forEach((step) => {
    const statusPrefix = verifiedSet.has(step.id) ? "[x] " : "[ ] ";
    lines.push(`- ${statusPrefix}**[${step.priority}] ${step.action}**`);
    lines.push(`  - Why it matters: ${step.whyItMatters}`);
    lines.push(`  - Supporting evidence: ${step.supportingEvidence}`);
    lines.push(`  - Verification: ${step.verificationMethod}`);
  });
  lines.push("");

  lines.push("## 8. Potential Remediation Suggestions (Require Human Approval)");
  analysis.safeRemediationSuggestions.forEach((rem) => {
    lines.push(`- **[${rem.priority}] ${rem.action}**`);
    lines.push(`  - Why it matters: ${rem.whyItMatters}`);
    lines.push(`  - Verification: ${rem.verificationMethod}`);
    if (rem.riskNote) lines.push(`  - Risk Note: ${rem.riskNote}`);
  });
  lines.push("");

  lines.push("## 9. Missing Information & Uncertainty");
  analysis.missingInformation.forEach((m) => lines.push(`- ${m}`));
  lines.push("");

  lines.push("## 10. Engineer Investigation Notes");
  lines.push(record.notes?.trim() ? record.notes.trim() : "_No additional investigation notes recorded._");

  if (record.followUpTurns && record.followUpTurns.length > 0) {
    lines.push("");
    lines.push("## 11. Follow-Up Investigation Q&A");
    record.followUpTurns.forEach((turn, idx) => {
      lines.push(`### Q${idx + 1}: ${turn.question}`);
      lines.push(turn.answer);
      if (turn.citedLines.length > 0) {
        lines.push(`- **Cited Lines:** ${turn.citedLines.map((c) => `Line ${c.lineNumber}`).join(", ")}`);
      }
      if (turn.uncertaintyNote) {
        lines.push(`- **Uncertainty:** ${turn.uncertaintyNote}`);
      }
      lines.push("");
    });
  }

  return lines.join("\n");
}

export function buildTxtReport(record: InvestigationRecord): string {
  return buildMarkdownReport(record)
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/\*\*/g, "")
    .replace(/`/g, "");
}
