export type AppPage =
  | "landing"
  | "overview"
  | "investigate"
  | "incidents"
  | "system-map"
  | "reports"
  | "settings";

export type ThemeId = "deep-signal" | "arctic" | "aurora";

export type SeverityLevel = "Critical" | "High" | "Medium" | "Low";
export type LogSeverity = "FATAL" | "ERROR" | "WARN" | "INFO" | "DEBUG";
export type InvestigationMode = "developer" | "simple";
export type ServiceHealthState = "healthy" | "warning" | "affected";

export interface LogEntry {
  lineNumber: number;
  timestamp: string;
  severity: LogSeverity;
  service: string;
  message: string;
  raw: string;
  hasRedactedSecret?: boolean;
}

export interface EvidenceItem {
  lineNumber: number;
  lineReference?: string;
  timestamp: string;
  excerpt: string;
  observation: string;
  significance: string;
  verifiedInInput?: boolean;
}

export interface RootCauseHypothesis {
  id: string;
  title: string;
  likelihood: "High" | "Medium" | "Low";
  developerExplanation: string;
  simpleExplanation: string;
  supportingEvidence: string[];
  contradictingEvidence?: string[];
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

export interface FollowUpTurn {
  question: string;
  answer: string;
  citedLines: FollowUpCitation[];
  uncertaintyNote: string;
  modelUsed: string;
  answeredAt: string;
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

export interface InvestigationAnalysis {
  incidentSummary?: string;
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

export interface RedactionSummary {
  redactedCount: number;
  patterns: Array<{ type: string; count: number }>;
  warning?: string;
}

export interface PipelineStageEvent {
  stage: string;
  label: string;
  completedAt: string;
  detail?: string;
}

export interface InvestigationRecord {
  id: string;
  title: string;
  serviceName: string;
  context?: string;
  createdAt: string;
  source: "gemini" | "offline-heuristic" | "simulated-demo";
  modelUsed?: string;
  scenarioId?: string;
  fileName?: string;
  rawLogs: string;
  redaction: RedactionSummary;
  analysis: InvestigationAnalysis;
  pipelineStages?: PipelineStageEvent[];
  followUpTurns?: FollowUpTurn[];
  verifiedStepIds?: string[];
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

export interface BeforeAfterComparison {
  beforeInvestigation: {
    errorRate: string;
    p99Latency: string;
    activeAlerts: number;
    serviceState: string;
  };
  identifiedIssue: string;
  proposedResolution: string;
  simulatedRecovery: {
    errorRate: string;
    p99Latency: string;
    activeAlerts: number;
    serviceState: string;
  };
}

export interface ReplayStage {
  step: number;
  label: string;
  timestamp: string;
  detail: string;
  highlightedLineNumbers: number[];
  affectedNodeIds: string[];
}

export interface IncidentScenario {
  id: string;
  title: string;
  shortName: string;
  serviceName: string;
  severity: SeverityLevel;
  description: string;
  affectedNodeIds: string[];
  warningNodeIds: string[];
  propagationEdges: Array<[string, string]>;
  logs: string;
  beforeAfter: BeforeAfterComparison;
  recordedReplay: ReplayStage[];
}

export interface SimulatedIncidentItem {
  id: string;
  title: string;
  service: string;
  severity: SeverityLevel;
  status: "Investigating" | "Identified" | "Monitoring";
  startedAt: string;
  summary: string;
  scenarioId?: string;
}

export type IncidentStatus = "open" | "investigating" | "resolved";

export interface LiveIncidentRecord {
  id: string;
  fingerprint: string;
  title: string;
  serviceName: string;
  severity: SeverityLevel;
  status: IncidentStatus;
  escalated: boolean;
  source: "webhook" | "manual";
  context?: string;
  linkedInvestigationIds: string[];
  latestInvestigationId?: string;
  openedAt: string;
  updatedAt: string;
  resolvedAt?: string;
  escalatedAt?: string;
  labels?: Record<string, string>;
}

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
