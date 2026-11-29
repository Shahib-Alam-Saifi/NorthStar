import {
  AlertCluster,
  LogMetadata,
  LogSeverity,
  ParsedLogLine,
  PreprocessedLogs,
  SuspiciousSequence,
} from "../types.js";

const TIMESTAMP_REGEX =
  /(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?|\d{2}:\d{2}:\d{2}(?:\.\d+)?|[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})/;

const SERVICE_BRACKET_REGEX =
  /\[([a-zA-Z0-9_-]+)\]/g;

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

const MAX_PROMPT_LINES = 450;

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
  if (/\b(WARN|WARNING|RETRY|DEGRADED|SLOW|THROTTLED|429|401|403)\b/.test(upper)) {
    return "WARN";
  }
  if (/\b(DEBUG|TRACE)\b/.test(upper)) return "DEBUG";
  return "INFO";
}

function detectSuspiciousSequences(lines: ParsedLogLine[]): SuspiciousSequence[] {
  const sequences: SuspiciousSequence[] = [];

  // 1. Detect warning escalation followed by fatal/error
  const firstWarnIdx = lines.findIndex((l) => l.severity === "WARN");
  const firstErrorAfterWarn =
    firstWarnIdx >= 0
      ? lines.findIndex((l, idx) => idx > firstWarnIdx && (l.severity === "ERROR" || l.severity === "FATAL"))
      : -1;

  if (firstWarnIdx >= 0 && firstErrorAfterWarn > firstWarnIdx) {
    sequences.push({
      title: "Warning-to-Error Escalation",
      lineRange: `L${lines[firstWarnIdx].lineNumber}-L${lines[firstErrorAfterWarn].lineNumber}`,
      detail: `Degradation warning on L${lines[firstWarnIdx].lineNumber} (${lines[firstWarnIdx].service}) preceded failure on L${lines[firstErrorAfterWarn].lineNumber} (${lines[firstErrorAfterWarn].service}).`,
      severity: lines[firstErrorAfterWarn].severity === "FATAL" ? "Critical" : "High",
    });
  }

  // 2. Detect multi-service cascade
  const errorServices = Array.from(
    new Set(
      lines
        .filter((l) => l.severity === "ERROR" || l.severity === "FATAL")
        .map((l) => l.service)
    )
  );
  if (errorServices.length >= 2) {
    const firstErr = lines.find((l) => l.severity === "ERROR" || l.severity === "FATAL")!;
    const lastErr = [...lines]
      .reverse()
      .find((l) => l.severity === "ERROR" || l.severity === "FATAL")!;
    sequences.push({
      title: "Cross-Service Error Propagation",
      lineRange: `L${firstErr.lineNumber}-L${lastErr.lineNumber}`,
      detail: `Errors span ${errorServices.length} services (${errorServices.join(", ")}), indicating potential upstream-to-downstream cascade.`,
      severity: "Critical",
    });
  }

  // 3. Detect repeated retry/timeout bursts
  const retryLines = lines.filter((l) =>
    /retry|timeout|timed out|exhausted|pool|429|401|503|504/i.test(l.raw)
  );
  if (retryLines.length >= 3) {
    sequences.push({
      title: "Repeated Timeout / Retry Burst",
      lineRange: `L${retryLines[0].lineNumber}-L${retryLines[retryLines.length - 1].lineNumber}`,
      detail: `${retryLines.length} lines show timeout, retry, or saturation patterns.`,
      severity: "High",
    });
  }

  return sequences;
}

export function clusterLogAlerts(entries: ParsedLogLine[]): AlertCluster[] {
  const errorAndWarn = entries.filter(
    (e) => e.severity === "FATAL" || e.severity === "ERROR" || e.severity === "WARN"
  );

  const buckets = new Map<string, { entries: ParsedLogLine[]; samplePattern: string }>();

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
    let whyItMatters = "First occurrence of this pattern in the submitted log window.";

    if (
      first.severity === "FATAL" ||
      /pool exhausted|max_connections|circuit breaker|jwks|signature|oom|deadlock/i.test(
        first.message
      )
    ) {
      classification = "Important Anomaly";
      whyItMatters = "Signals resource exhaustion, security/auth break, or systemic fault.";
    } else if (count >= 3) {
      classification = "Repeated Error";
      whyItMatters = `Occurred ${count} times; grouped for signal clarity without discarding individual records.`;
    } else if (/502|503|504|upstream|timeout|cascade/i.test(first.message)) {
      classification = "Related Error";
      whyItMatters = "Downstream propagation symptom likely coupled to an upstream fault.";
    }

    clusters.push({
      id: `cluster-${idx++}`,
      classification,
      pattern: bucket.samplePattern,
      count,
      severity: first.severity,
      whyItMatters,
      sampleLineNumbers: bucket.entries.slice(0, 6).map((e) => e.lineNumber),
    });
  }

  return clusters.sort((a, b) => b.count - a.count);
}

export function preprocessLogs(
  redactedLogs: string,
  fallbackService = "unspecified-service"
): PreprocessedLogs {
  // Normalize CRLF -> LF while preserving every line number accurately
  const normalizedLogs = redactedLogs.replace(/\r\n?/g, "\n");
  const rawLines = normalizedLogs.split("\n");
  const submittedLineCount =
    normalizedLogs.length === 0
      ? 0
      : rawLines.length - (normalizedLogs.endsWith("\n") ? 1 : 0);

  // Keep original physical line numbers so every AI citation maps to the exact submitted line.
  const nonEmptyLines = rawLines
    .map((raw, index) => ({ raw, lineNumber: index + 1 }))
    .filter(({ raw }) => raw.trim().length > 0);

  const severityCounts: Record<LogSeverity, number> = {
    FATAL: 0,
    ERROR: 0,
    WARN: 0,
    INFO: 0,
    DEBUG: 0,
  };

  const parsedLines: ParsedLogLine[] = nonEmptyLines.map(({ raw, lineNumber }) => {
    const tsMatch = raw.match(TIMESTAMP_REGEX);
    const service = extractServiceName(raw, fallbackService);
    const severity = detectSeverity(raw);
    severityCounts[severity] += 1;

    let message = raw;
    if (tsMatch) {
      message = message.replace(tsMatch[0], "").trim();
    }

    return {
      lineNumber,
      timestamp: tsMatch ? tsMatch[1] : `Line ${lineNumber}`,
      hasExplicitTimestamp: Boolean(tsMatch),
      severity,
      service,
      message: message.replace(/^\s*[-|:]\s*/, ""),
      raw,
      hasRedactedSecret: /\[REDACTED(?:_[A-Z_]+)?\]/.test(raw),
    };
  });

  const slicedForPrompt = parsedLines.slice(0, MAX_PROMPT_LINES);
  const numberedPromptLogs = slicedForPrompt
    .map((entry) => `L${entry.lineNumber}: ${entry.raw}`)
    .join("\n");

  const servicesDetected = Array.from(new Set(parsedLines.map((l) => l.service)));
  const explicitTimestamps = parsedLines.filter((l) => l.hasExplicitTimestamp);
  const timeRange =
    explicitTimestamps.length > 0
      ? {
          start: explicitTimestamps[0].timestamp,
          end: explicitTimestamps[explicitTimestamps.length - 1].timestamp,
        }
      : null;

  const metadata: LogMetadata = {
    totalLines: submittedLineCount,
    analyzedLines: slicedForPrompt.length,
    truncated: parsedLines.length > MAX_PROMPT_LINES,
    severityCounts,
    servicesDetected,
    timeRange,
    suspiciousSequences: detectSuspiciousSequences(parsedLines),
  };

  const clusters = clusterLogAlerts(parsedLines);

  return {
    normalizedLogs,
    numberedPromptLogs,
    lines: parsedLines,
    clusters,
    metadata,
  };
}
