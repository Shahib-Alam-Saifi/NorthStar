export type SeverityLevel = "Critical" | "High" | "Medium" | "Low";
export type LogSeverity = "FATAL" | "ERROR" | "WARN" | "INFO" | "DEBUG";
export type ExplanationMode = "developer" | "simple";
export type ServiceHealthState = "healthy" | "warning" | "affected";

export interface ApiErrorPayload {
  code: string;
  message: string;
  retryable?: boolean;
  details?: Record<string, unknown>;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  error: ApiErrorPayload | null;
}

export interface RedactionMatch {
  type: string;
  count: number;
}

export interface RedactionSummary {
  redactedCount: number;
  patterns: RedactionMatch[];
  warning: string;
}

export interface ParsedLogLine {
  lineNumber: number;
  timestamp: string;
  hasExplicitTimestamp: boolean;
  severity: LogSeverity;
  service: string;
  message: string;
  raw: string;
  hasRedactedSecret: boolean;
}

export interface AlertCluster {
  id: string;
  classification: "New Error" | "Repeated Error" | "Related Error" | "Important Anomaly";
  pattern: string;
  count: number;
  severity: string;
  whyItMatters: string;
  sampleLineNumbers: number[];
}

export interface SuspiciousSequence {
  title: string;
  lineRange: string;
  detail: string;
  severity: "Critical" | "High" | "Medium";
}

export interface LogMetadata {
  totalLines: number;
  analyzedLines: number;
  truncated: boolean;
  severityCounts: Record<LogSeverity, number>;
  servicesDetected: string[];
  timeRange: { start: string; end: string } | null;
  suspiciousSequences: SuspiciousSequence[];
}

export interface PreprocessedLogs {
  normalizedLogs: string;
  numberedPromptLogs: string;
  lines: ParsedLogLine[];
  clusters: AlertCluster[];
  metadata: LogMetadata;
}

export interface EvidenceItem {
  lineNumber: number;
  lineReference: string;
  timestamp: string;
  excerpt: string;
  observation: string;
  significance: string;
  verifiedInInput: boolean;
}

export interface RootCauseHypothesis {
  id: string;
  title: string;
  likelihood: "High" | "Medium" | "Low";
  developerExplanation: string;
  simpleExplanation: string;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  counterEvidenceOrGaps: string;
}

export interface AffectedServiceInfo {
  name: string;
  impactLevel: "Affected" | "Degraded" | "At Risk";
  roleInIncident: string;
}

export interface RecommendationItem {
  id: string;
  action: string;
  whyItMatters: string;
  supportingEvidence: string;
  priority: "P0" | "P1" | "P2";
  verificationMethod: string;
  riskNote?: string;
}

export interface TimelineEvent {
  timestamp: string;
  stage: string;
  title: string;
  detail: string;
  category: "symptom" | "error" | "propagation" | "diagnostic";
  service?: string;
  severity?: string;
  evidenceLineNumber?: number;
}

export interface FollowUpCitation {
  lineNumber: number;
  excerpt: string;
  relevance: string;
}

export interface FollowUpResponse {
  question: string;
  answer: string;
  citedLines: FollowUpCitation[];
  uncertaintyNote: string;
  modelUsed: string;
  answeredAt: string;
}

export interface InvestigationAnalysis {
  incidentSummary: string;
  executiveSummaryDeveloper: string;
  executiveSummarySimple: string;
  incidentSeverity: SeverityLevel;
  observedSymptoms: string[];
  evidenceFromLogs: EvidenceItem[];
  rootCauseHypotheses: RootCauseHypothesis[];
  confidenceLevel: "High" | "Medium" | "Low";
  confidenceScore: number;
  confidenceRationale: string;
  affectedServices: AffectedServiceInfo[];
  potentialBusinessImpactDeveloper: string;
  potentialBusinessImpactSimple: string;
  recommendedInvestigationSteps: RecommendationItem[];
  safeRemediationSuggestions: RecommendationItem[];
  missingInformation: string[];
  investigationTimeline: TimelineEvent[];
  alertClusters: AlertCluster[];
}

export type PipelineStageKey =
  | "validated"
  | "redacted"
  | "preprocessed"
  | "gemini_analyzed"
  | "evidence_verified"
  | "completed";

export interface PipelineStageEvent {
  stage: PipelineStageKey;
  label: string;
  completedAt: string;
  detail?: string;
}

export interface StoredInvestigation {
  id: string;
  title: string;
  serviceName: string;
  context?: string;
  explanationMode: ExplanationMode;
  createdAt: string;
  source: "gemini";
  isSimulated: boolean;
  scenarioId?: string;
  fileName?: string;
  redactedLogs: string;
  redaction: RedactionSummary;
  metadata: LogMetadata;
  analysis: InvestigationAnalysis;
  modelUsed: string;
  evidenceVerification: {
    submittedCount: number;
    verifiedCount: number;
    ungroundedDroppedCount: number;
  };
  pipelineStages: PipelineStageEvent[];
  notes: string;
}

export interface ServiceNodeData {
  id: string;
  name: string;
  type: "gateway" | "auth" | "database" | "cache" | "payment" | "frontend" | "backend";
  status: ServiceHealthState;
  latencyMs: number;
  errorRatePct: number;
  rps: number;
  region: string;
  description: string;
  dependencies: string[];
  position3D: [number, number, number];
  position2D: { x: number; y: number };
}

export interface ServiceEdgeData {
  from: string;
  to: string;
  protocol: string;
  isPropagationPath?: boolean;
}

export interface ReplayStage {
  step: number;
  label: string;
  timestamp: string;
  detail: string;
  highlightedLineNumbers: number[];
  affectedNodeIds: string[];
}

export interface DemoScenario {
  id: string;
  title: string;
  shortName: string;
  serviceName: string;
  severity: SeverityLevel;
  description: string;
  expectedSymptoms: string[];
  affectedNodeIds: string[];
  warningNodeIds: string[];
  propagationEdges: Array<[string, string]>;
  logs: string;
  recordedReplay: ReplayStage[];
}

export interface ActiveSimulation {
  id: string;
  scenarioId: string;
  scenarioTitle: string;
  isSimulated: true;
  startedAt: string;
  status: "active";
  services: ServiceNodeData[];
  edges: ServiceEdgeData[];
  timeline: ReplayStage[];
  expectedSymptoms: string[];
}

// ─── B3: Live Incident Lifecycle ────────────────────────────────────────────

export type IncidentStatus = "open" | "investigating" | "resolved";

export interface NotificationRecord {
  channel: "slack" | "console";
  event: "opened" | "escalated" | "resolved" | "investigating";
  sentAt: string;
  success: boolean;
  attempt: number;
  failureReason?: string;
}

export interface IncidentRecord {
  id: string;
  fingerprint: string;
  title: string;
  serviceName: string;
  severity: SeverityLevel;
  status: IncidentStatus;
  escalated: boolean;
  source: "webhook" | "manual";
  sourcePayload?: Record<string, unknown>;
  context?: string;
  linkedInvestigationIds: string[];
  latestInvestigationId?: string;
  openedAt: string;
  updatedAt: string;
  resolvedAt?: string;
  escalatedAt?: string;
  notificationHistory: NotificationRecord[];
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  attachedLogs?: string;
}

// ─── B3: Alert Webhook Payloads ──────────────────────────────────────────────

/** Prometheus Alertmanager v4 webhook payload */
export interface AlertmanagerWebhookPayload {
  version: string;
  groupKey: string;
  receiver: string;
  status: "firing" | "resolved";
  alerts: AlertmanagerAlert[];
  groupLabels: Record<string, string>;
  commonLabels: Record<string, string>;
  commonAnnotations: Record<string, string>;
  externalURL: string;
}

export interface AlertmanagerAlert {
  status: "firing" | "resolved";
  labels: Record<string, string>;
  annotations: Record<string, string>;
  fingerprint: string;
  startsAt: string;
  endsAt: string;
  generatorURL?: string;
}

/** Normalized internal alert — common shape after any source is parsed */
export interface NormalizedAlert {
  fingerprint: string;
  title: string;
  serviceName: string;
  severity: SeverityLevel;
  status: "firing" | "resolved";
  description: string;
  labels: Record<string, string>;
  annotations: Record<string, string>;
  sourcePayload: Record<string, unknown>;
  receivedAt: string;
  attachedLogs?: string;
}

// ─── B3 Phase 2: Runbooks, Deployments, Metrics, Multi-Service ───────────────

export interface RunbookEntry {
  id: string;
  title: string;
  services: string[];
  keywords: string[];
  severityHint?: SeverityLevel;
  summary: string;
  diagnosticSteps: string[];
  remediationSteps: string[];
  requiresHumanApproval: true;
  source: "built-in" | "supplied";
}

export interface RunbookMatch {
  runbook: RunbookEntry;
  score: number;
  matchedSignals: string[];
}

export interface DeploymentEvent {
  id: string;
  serviceName: string;
  version: string;
  commitSha?: string;
  author?: string;
  summary: string;
  deployedAt: string;
}

export interface DeploymentCorrelation {
  deployment: DeploymentEvent;
  minutesBeforeIncident: number;
  serviceMatch: "exact" | "related";
  confidenceNote: string;
}

export interface IncidentMetricsSummary {
  generatedAt: string;
  totalIncidents: number;
  openIncidents: number;
  investigatingIncidents: number;
  resolvedIncidents: number;
  escalatedIncidents: number;
  totalInvestigations: number;
  mttrMinutes: number | null;
  severityCounts: Record<SeverityLevel, number>;
  byService: Array<{
    serviceName: string;
    total: number;
    open: number;
    resolved: number;
  }>;
}
