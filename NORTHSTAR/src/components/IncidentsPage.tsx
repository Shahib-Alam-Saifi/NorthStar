import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { INCIDENT_SCENARIOS } from "../data/demoScenarios";
import {
  AppPage,
  DeploymentCorrelation,
  IncidentScenario,
  IncidentStatus,
  LiveIncidentRecord,
  RunbookMatch,
  SeverityLevel,
  SimulatedIncidentItem,
} from "../types/sentinel";
import { CompassEmptyIllustration, ScenarioIllustration } from "./CustomVisuals";

interface IncidentsPageProps {
  incidents: SimulatedIncidentItem[];
  liveIncidents?: LiveIncidentRecord[];
  activeScenario: IncidentScenario | null;
  globalSearch: string;
  onStartScenarioDemo: (scenarioId: string) => void;
  onResetSimulation: () => void;
  onNavigate: (page: AppPage) => void;
  onRefreshLiveIncidents?: () => void;
  onLiveIncidentStatusChange?: (id: string, status: IncidentStatus, reason?: string) => void;
  onLiveIncidentEscalate?: (id: string) => void;
  onLiveIncidentReopen?: (id: string, reason?: string) => void;
  onOpenInvestigation?: (investigationId: string) => void;
}

export function IncidentsPage({
  incidents,
  liveIncidents = [],
  activeScenario,
  globalSearch,
  onStartScenarioDemo,
  onResetSimulation,
  onNavigate,
  onRefreshLiveIncidents,
  onLiveIncidentStatusChange,
  onLiveIncidentEscalate,
  onLiveIncidentReopen,
  onOpenInvestigation,
}: IncidentsPageProps) {
  const [activeTab, setActiveTab] = useState<"live" | "demo">(
    liveIncidents.length > 0 ? "live" : "demo"
  );
  const [severityFilter, setSeverityFilter] = useState<"All" | SeverityLevel>("All");
  const [serviceFilter, setServiceFilter] = useState<string>("All");
  const [localSearch, setLocalSearch] = useState("");
  const [expandedIncidentId, setExpandedIncidentId] = useState<string | null>(null);
  const [incidentDetails, setIncidentDetails] = useState<
    Record<
      string,
      {
        matchedRunbooks: RunbookMatch[];
        correlatedDeployments: DeploymentCorrelation[];
      }
    >
  >({});
  const [evidenceText, setEvidenceText] = useState("");
  const [evidenceSubmitting, setEvidenceSubmitting] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  const toggleExpandIncident = async (id: string) => {
    if (expandedIncidentId === id) {
      setExpandedIncidentId(null);
      return;
    }
    setExpandedIncidentId(id);
    setEvidenceError(null);
    try {
      const res = await fetch(`/api/incidents/live/${encodeURIComponent(id)}`);
      if (!res.ok) return;
      const json = (await res.json()) as {
        success?: boolean;
        data?: {
          matchedRunbooks?: RunbookMatch[];
          correlatedDeployments?: DeploymentCorrelation[];
        };
      };
      if (json.success && json.data) {
        setIncidentDetails((prev) => ({
          ...prev,
          [id]: {
            matchedRunbooks: json.data?.matchedRunbooks || [],
            correlatedDeployments: json.data?.correlatedDeployments || [],
          },
        }));
      }
    } catch {
      // Ignore transient fetch errors
    }
  };

  const handleSubmitEvidence = async (incidentId: string) => {
    if (!evidenceText.trim()) return;
    setEvidenceSubmitting(true);
    setEvidenceError(null);
    try {
      const res = await fetch(`/api/incidents/live/${encodeURIComponent(incidentId)}/evidence`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logs: evidenceText }),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: { message?: string };
        data?: {
          matchedRunbooks?: RunbookMatch[];
          correlatedDeployments?: DeploymentCorrelation[];
        };
      } | null;
      if (!res.ok || !json?.success) {
        setEvidenceError(json?.error?.message || "Failed to run iterative investigation.");
      } else {
        setEvidenceText("");
        if (json.data) {
          setIncidentDetails((prev) => ({
            ...prev,
            [incidentId]: {
              matchedRunbooks: json.data?.matchedRunbooks || [],
              correlatedDeployments: json.data?.correlatedDeployments || [],
            },
          }));
        }
        onRefreshLiveIncidents?.();
      }
    } catch {
      setEvidenceError("Network error submitting additional evidence.");
    } finally {
      setEvidenceSubmitting(false);
    }
  };

  const serviceOptions = useMemo(
    () => ["All", ...Array.from(new Set(incidents.map((i) => i.service)))],
    [incidents]
  );

  const filteredLive = useMemo(() => {
    const q = (localSearch || globalSearch).trim().toLowerCase();
    return liveIncidents.filter((inc) => {
      const matchSev = severityFilter === "All" || inc.severity === severityFilter;
      const matchQuery =
        !q ||
        inc.title.toLowerCase().includes(q) ||
        inc.serviceName.toLowerCase().includes(q) ||
        (inc.context || "").toLowerCase().includes(q);
      return matchSev && matchQuery;
    });
  }, [liveIncidents, severityFilter, localSearch, globalSearch]);

  const filtered = useMemo(() => {
    const q = (localSearch || globalSearch).trim().toLowerCase();
    return incidents.filter((inc) => {
      const matchSev = severityFilter === "All" || inc.severity === severityFilter;
      const matchSvc = serviceFilter === "All" || inc.service === serviceFilter;
      const matchQuery =
        !q ||
        inc.title.toLowerCase().includes(q) ||
        inc.service.toLowerCase().includes(q) ||
        inc.summary.toLowerCase().includes(q);
      return matchSev && matchSvc && matchQuery;
    });
  }, [incidents, severityFilter, serviceFilter, localSearch, globalSearch]);

  const openLiveCount = liveIncidents.filter((i) => i.status !== "resolved").length;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[var(--ns-accent)]">
            {activeTab === "live"
              ? "Live On-Call · Webhook & AI Triage"
              : "DEMO Environment · Incident Simulator"}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[var(--ns-text)]">
            Incidents &amp; Failure Scenarios
          </h1>
          <p className="mt-1 text-sm text-[var(--ns-muted)]">
            {activeTab === "live"
              ? "Real incident records ingested via Alertmanager/generic webhooks with automated AI investigation."
              : "Trigger a DEMO outage scenario to inspect simulated service transitions, generated logs, and AI root-cause investigation."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-1">
            <button
              type="button"
              onClick={() => setActiveTab("live")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "live"
                  ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                  : "text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
              }`}
            >
              Live Incidents ({openLiveCount > 0 ? `${openLiveCount} active` : liveIncidents.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("demo")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "demo"
                  ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                  : "text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
              }`}
            >
              DEMO Scenarios
            </button>
          </div>

          {activeTab === "live" && onRefreshLiveIncidents && (
            <button
              type="button"
              onClick={onRefreshLiveIncidents}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-3 py-2 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          )}

          {activeTab === "demo" && activeScenario && (
            <button
              type="button"
              onClick={onResetSimulation}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset DEMO Topology
            </button>
          )}
        </div>
      </div>

      {activeTab === "live" && (
        <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ns-border)] pb-4">
            <div className="relative flex w-full max-w-xs items-center">
              <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--ns-muted)]" />
              <input
                type="search"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Filter live incidents..."
                className="w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] py-1.5 pl-8 pr-3 text-xs text-[var(--ns-text)] focus:border-[var(--ns-accent)] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-[var(--ns-bg-secondary)] p-1">
              {(["All", "Critical", "High", "Medium", "Low"] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSeverityFilter(lvl)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    severityFilter === lvl
                      ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                      : "text-[var(--ns-muted)]"
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          {filteredLive.length === 0 ? (
            <CompassEmptyIllustration label="No live incidents ingested yet. Send an alert to /api/webhooks/alertmanager or /api/webhooks/generic." />
          ) : (
            <div className="mt-4 divide-y divide-[var(--ns-border)]">
              {filteredLive.map((inc) => {
                const statusBadgeClass =
                  inc.status === "open"
                    ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                    : inc.status === "investigating"
                    ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                    : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";

                return (
                  <div
                    key={inc.id}
                    className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase ${statusBadgeClass}`}
                        >
                          {inc.status}
                        </span>
                        {inc.escalated && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-400">
                            <AlertTriangle className="h-3 w-3" />
                            Escalated
                          </span>
                        )}
                        <span
                          className={`font-semibold ${
                            inc.severity === "Critical"
                              ? "text-[#F43F5E]"
                              : inc.severity === "High"
                              ? "text-[#F59E0B]"
                              : "text-[var(--ns-accent)]"
                          }`}
                        >
                          {inc.severity}
                        </span>
                        <span aria-hidden="true" className="text-[var(--ns-muted)]">·</span>
                        <span className="font-mono text-[var(--ns-text)]">{inc.serviceName}</span>
                        <span aria-hidden="true" className="text-[var(--ns-muted)]">·</span>
                        <span className="font-mono text-[var(--ns-muted)]">{inc.openedAt}</span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-[var(--ns-text)]">
                        {inc.title}
                      </div>
                      {inc.context && (
                        <p className="mt-0.5 text-xs text-[var(--ns-muted)]">{inc.context}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {inc.latestInvestigationId && onOpenInvestigation && (
                        <button
                          type="button"
                          onClick={() => onOpenInvestigation(inc.latestInvestigationId!)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ns-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)] whitespace-nowrap"
                        >
                          View Analysis
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {inc.status !== "resolved" && !inc.escalated && onLiveIncidentEscalate && (
                        <button
                          type="button"
                          onClick={() => onLiveIncidentEscalate(inc.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-400 hover:bg-amber-500/20 whitespace-nowrap"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Escalate
                        </button>
                      )}

                      {inc.status !== "resolved" && onLiveIncidentStatusChange && (
                        <button
                          type="button"
                          onClick={() =>
                            onLiveIncidentStatusChange(
                              inc.id,
                              "resolved",
                              inc.linkedInvestigationIds.length > 0
                                ? "Verified and resolved by on-call engineer"
                                : "Manually verified and resolved"
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-400 hover:bg-emerald-500/20 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Resolve
                        </button>
                      )}

                      {inc.status === "resolved" && onLiveIncidentReopen && (
                        <button
                          type="button"
                          onClick={() => onLiveIncidentReopen(inc.id, "Reopened from Incidents view")}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] whitespace-nowrap"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reopen
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void toggleExpandIncident(inc.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-2.5 py-1.5 text-xs font-medium text-[var(--ns-muted)] hover:text-[var(--ns-text)] whitespace-nowrap"
                      >
                        Runbooks &amp; Evidence
                        {expandedIncidentId === inc.id ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {expandedIncidentId && (
            <div className="mt-4 rounded-xl border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--ns-text)]">
                  Incident Context: Runbooks, Deployments &amp; Iterative Evidence ({expandedIncidentId})
                </span>
                <button
                  type="button"
                  onClick={() => setExpandedIncidentId(null)}
                  className="text-xs text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* Matched Runbooks */}
                <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ns-text)]">
                    <BookOpen className="h-3.5 w-3.5 text-[var(--ns-accent)]" />
                    Matched Runbooks
                  </div>
                  {(incidentDetails[expandedIncidentId]?.matchedRunbooks || []).length === 0 ? (
                    <p className="mt-2 text-xs text-[var(--ns-muted)]">
                      No matching runbooks found for this incident yet.
                    </p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {incidentDetails[expandedIncidentId].matchedRunbooks.map((m) => (
                        <div key={m.runbook.id} className="rounded-md border border-[var(--ns-border)] p-2 text-xs">
                          <div className="font-semibold text-[var(--ns-text)]">{m.runbook.title}</div>
                          <p className="mt-0.5 text-[var(--ns-muted)]">{m.runbook.summary}</p>
                          <div className="mt-1 text-[11px] text-amber-400">
                            Advisory only — remediation requires human approval.
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Correlated Deployments */}
                <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ns-text)]">
                    <GitBranch className="h-3.5 w-3.5 text-[var(--ns-accent)]" />
                    Correlated Deployments (60m lookback)
                  </div>
                  {(incidentDetails[expandedIncidentId]?.correlatedDeployments || []).length === 0 ? (
                    <p className="mt-2 text-xs text-[var(--ns-muted)]">
                      No recent deployments recorded for this service window.
                    </p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {incidentDetails[expandedIncidentId].correlatedDeployments.map((c) => (
                        <div key={c.deployment.id} className="rounded-md border border-[var(--ns-border)] p-2 text-xs">
                          <div className="font-mono font-semibold text-[var(--ns-text)]">
                            {c.deployment.serviceName} @ {c.deployment.version}
                          </div>
                          <p className="mt-0.5 text-[var(--ns-muted)]">{c.confidenceNote}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Iterative Evidence Form */}
              <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ns-text)]">
                  <Plus className="h-3.5 w-3.5 text-[var(--ns-accent)]" />
                  Add Additional Log Evidence (Iterative Investigation)
                </div>
                <textarea
                  rows={3}
                  value={evidenceText}
                  onChange={(e) => setEvidenceText(e.target.value)}
                  placeholder="Paste additional log lines or diagnostic output to run a follow-up investigation iteration..."
                  className="mt-2 w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] p-2 font-mono text-xs text-[var(--ns-text)] focus:border-[var(--ns-accent)] focus:outline-none"
                />
                {evidenceError && (
                  <p className="mt-1 text-xs text-rose-400">{evidenceError}</p>
                )}
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    disabled={evidenceSubmitting || evidenceText.trim().length < 10}
                    onClick={() => void handleSubmitEvidence(expandedIncidentId)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ns-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)] disabled:opacity-50"
                  >
                    {evidenceSubmitting ? "Analyzing..." : "Run Follow-Up Investigation"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === "demo" && (
      <>
      {/* Incident Simulator Launcher */}
      <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
        <div className="flex items-center justify-between border-b border-[var(--ns-border)] pb-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--ns-text)]">
              Incident Simulator (DEMO)
            </h2>
            <p className="text-xs text-[var(--ns-muted)]">
              Simulated scenarios never modify real infrastructure.
            </p>
          </div>
          <span className="font-mono text-xs text-[var(--ns-muted)]">3 Scenarios</span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {INCIDENT_SCENARIOS.map((sc) => {
            const isActive = activeScenario?.id === sc.id;
            return (
              <div
                key={sc.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  isActive
                    ? "border-[var(--ns-accent)] bg-[var(--ns-accent-soft)]"
                    : "border-[var(--ns-border)] bg-[var(--ns-bg-secondary)]"
                }`}
              >
                <div>
                  <ScenarioIllustration scenarioId={sc.id} />
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-[var(--ns-muted)]">{sc.serviceName}</span>
                    <span
                      className={`font-semibold ${
                        sc.severity === "Critical" ? "text-[#F43F5E]" : "text-[#F59E0B]"
                      }`}
                    >
                      {sc.severity}
                    </span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-[var(--ns-text)]">
                    {sc.shortName}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ns-muted)]">
                    {sc.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onStartScenarioDemo(sc.id)}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--ns-accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Simulate Incident (DEMO)
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tracked Simulated Incidents List */}
      <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ns-border)] pb-4">
          <div className="relative flex w-full max-w-xs items-center">
            <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--ns-muted)]" />
            <input
              type="search"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Filter incidents..."
              className="w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] py-1.5 pl-8 pr-3 text-xs text-[var(--ns-text)] focus:border-[var(--ns-accent)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              aria-label="Filter by service"
              className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] px-2.5 py-1.5 text-xs text-[var(--ns-text)]"
            >
              {serviceOptions.map((svc) => (
                <option key={svc} value={svc}>
                  Service: {svc}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 rounded-lg bg-[var(--ns-bg-secondary)] p-1">
              {(["All", "Critical", "High", "Medium", "Low"] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSeverityFilter(lvl)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    severityFilter === lvl
                      ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                      : "text-[var(--ns-muted)]"
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <CompassEmptyIllustration label="No simulated incidents match your current filters." />
        ) : (
          <div className="mt-4 divide-y divide-[var(--ns-border)]">
            {filtered.map((inc) => (
              <div
                key={inc.id}
                className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <ShieldAlert
                      className={`h-3.5 w-3.5 ${
                        inc.severity === "Critical"
                          ? "text-[#F43F5E]"
                          : inc.severity === "High"
                          ? "text-[#F59E0B]"
                          : "text-[var(--ns-accent)]"
                      }`}
                    />
                    <span
                      className={`font-semibold ${
                        inc.severity === "Critical"
                          ? "text-[#F43F5E]"
                          : inc.severity === "High"
                          ? "text-[#F59E0B]"
                          : "text-[var(--ns-accent)]"
                      }`}
                    >
                      {inc.severity}
                    </span>
                    <span aria-hidden="true" className="text-[var(--ns-muted)]">
                      ·
                    </span>
                    <span className="font-mono text-[var(--ns-text)]">{inc.service}</span>
                    <span aria-hidden="true" className="text-[var(--ns-muted)]">
                      ·
                    </span>
                    <span className="text-[var(--ns-muted)]">{inc.status}</span>
                    <span aria-hidden="true" className="text-[var(--ns-muted)]">
                      ·
                    </span>
                    <span className="font-mono text-[var(--ns-muted)]">{inc.startedAt}</span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[var(--ns-text)]">{inc.title}</div>
                  <p className="mt-0.5 text-xs text-[var(--ns-muted)]">{inc.summary}</p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    inc.scenarioId
                      ? onStartScenarioDemo(inc.scenarioId)
                      : onNavigate("investigate")
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3.5 py-2 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] whitespace-nowrap"
                >
                  Open Investigation
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      </>
      )}
    </div>
  );
}
