import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Info,
  Play,
  Plus,
  Server,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AppPage,
  IncidentMetricsSummary,
  InvestigationRecord,
  ServiceEdgeData,
  ServiceNodeData,
  SeverityLevel,
  SimulatedIncidentItem,
} from "../types/sentinel";
import { INCIDENT_SCENARIOS, SIMULATED_TELEMETRY_SERIES } from "../data/demoScenarios";
import { AnimatedCounter, CompassEmptyIllustration } from "./CustomVisuals";

interface OverviewDashboardProps {
  services: ServiceNodeData[];
  edges: ServiceEdgeData[];
  incidents: SimulatedIncidentItem[];
  investigations: InvestigationRecord[];
  globalSearch: string;
  onNavigate: (page: AppPage) => void;
  onStartScenarioDemo: (scenarioId: string) => void;
  onOpenInvestigation: (id: string) => void;
  onQuickUploadLogs: () => void;
  onQuickPasteLogs: () => void;
  showOnboarding: boolean;
  onDismissOnboarding: () => void;
}

export function OverviewDashboard({
  services,
  edges,
  incidents,
  investigations,
  globalSearch,
  onNavigate,
  onStartScenarioDemo,
  onOpenInvestigation,
  onQuickUploadLogs,
  onQuickPasteLogs,
  showOnboarding,
  onDismissOnboarding,
}: OverviewDashboardProps) {
  const [priorityFilter, setPriorityFilter] = useState<"All" | SeverityLevel>("All");
  const [simulatingSkeleton, setSimulatingSkeleton] = useState(false);
  const [showDemoGuide, setShowDemoGuide] = useState(false);
  const [liveMetrics, setLiveMetrics] = useState<IncidentMetricsSummary | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/metrics", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { success?: boolean; data?: IncidentMetricsSummary } | null) => {
        if (json?.success && json.data) setLiveMetrics(json.data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [investigations.length]);

  const filteredIncidents = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return incidents.filter((inc) => {
      const matchesPriority = priorityFilter === "All" || inc.severity === priorityFilter;
      const matchesSearch =
        !q ||
        inc.title.toLowerCase().includes(q) ||
        inc.service.toLowerCase().includes(q) ||
        inc.summary.toLowerCase().includes(q);
      return matchesPriority && matchesSearch;
    });
  }, [incidents, priorityFilter, globalSearch]);

  const affectedCount = services.filter((s) => s.status === "affected").length;
  const warningCount = services.filter((s) => s.status === "warning").length;
  const healthPct = Math.max(
    42,
    Math.round(((services.length - affectedCount - warningCount * 0.5) / services.length) * 100)
  );
  const criticalCount = incidents.filter((i) => i.severity === "Critical").length;
  const activeCount = incidents.filter((i) => i.status !== "Monitoring").length;

  const priorityCounts: Record<SeverityLevel, number> = {
    Critical: incidents.filter((i) => i.severity === "Critical").length,
    High: incidents.filter((i) => i.severity === "High").length,
    Medium: incidents.filter((i) => i.severity === "Medium").length,
    Low: incidents.filter((i) => i.severity === "Low").length,
  };

  const handleRefreshPreview = () => {
    setSimulatingSkeleton(true);
    setTimeout(() => setSimulatingSkeleton(false), 550);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Real Stored Incident Metrics (B3) */}
      {liveMetrics && (
        <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ns-accent)]">
                Live Stored Metrics · Real Backend Records
              </p>
              <p className="text-xs text-[var(--ns-muted)]">
                Computed directly from persisted incidents &amp; investigations (never simulated).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("incidents")}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ns-accent)] hover:underline"
            >
              View Live Incidents
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-2">
              <div className="text-[11px] text-[var(--ns-muted)]">Open</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-rose-400">
                {liveMetrics.openIncidents}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-2">
              <div className="text-[11px] text-[var(--ns-muted)]">Investigating</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-amber-400">
                {liveMetrics.investigatingIncidents}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-2">
              <div className="text-[11px] text-[var(--ns-muted)]">Resolved</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-emerald-400">
                {liveMetrics.resolvedIncidents}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-2">
              <div className="text-[11px] text-[var(--ns-muted)]">Escalated</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-[var(--ns-text)]">
                {liveMetrics.escalatedIncidents}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-2">
              <div className="text-[11px] text-[var(--ns-muted)]">MTTR</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-[var(--ns-text)]">
                {liveMetrics.mttrMinutes !== null ? `${liveMetrics.mttrMinutes}m` : "—"}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* First-time User Onboarding Banner */}
      {showOnboarding && (
        <div className="rounded-xl border border-[var(--ns-accent)]/35 bg-[var(--ns-accent-soft)] p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[var(--ns-accent)]" />
              <div>
                <h2 className="text-sm font-semibold text-[var(--ns-text)]">
                  Welcome to NORTHSTAR — Incident Intelligence Platform
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ns-muted)]">
                  Start by running the{" "}
                  <strong className="text-[var(--ns-text)]">Database Connection Failure</strong>{" "}
                  DEMO simulator to watch live log clustering, Gemini root-cause analysis, 3D
                  blast-radius propagation, and Markdown report generation. Or paste your own logs
                  directly.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onStartScenarioDemo("db-connection-failure")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ns-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)] whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Run Database Failure Demo
                  </button>
                  <button
                    type="button"
                    onClick={onQuickPasteLogs}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] whitespace-nowrap"
                  >
                    Paste Custom Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDemoGuide((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ns-muted)] hover:border-[var(--ns-accent)] hover:text-[var(--ns-text)] whitespace-nowrap"
                  >
                    {showDemoGuide ? "Hide 2-Min Demo Script" : "2-Min Demo Script"}
                  </button>
                </div>

                {showDemoGuide && (
                  <ol className="mt-3 grid grid-cols-1 gap-2 border-t border-[var(--ns-border)]/70 pt-3 text-xs text-[var(--ns-muted)] sm:grid-cols-2 lg:grid-cols-4">
                    <li className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] p-2.5">
                      <span className="font-mono font-semibold text-[var(--ns-accent)]">
                        0:00 · Simulate
                      </span>
                      <p className="mt-1 text-[var(--ns-text)]">
                        Trigger Database Failure Demo to stream live logs and secret redaction.
                      </p>
                    </li>
                    <li className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] p-2.5">
                      <span className="font-mono font-semibold text-[var(--ns-accent)]">
                        0:35 · Inspect Evidence
                      </span>
                      <p className="mt-1 text-[var(--ns-text)]">
                        Click cited line numbers and switch Plain-Language vs Technical modes.
                      </p>
                    </li>
                    <li className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] p-2.5">
                      <span className="font-mono font-semibold text-[var(--ns-accent)]">
                        1:10 · Ask Follow-Up
                      </span>
                      <p className="mt-1 text-[var(--ns-text)]">
                        Query Gemini Q&amp;A for contradicting evidence and open the 3D System Map.
                      </p>
                    </li>
                    <li className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] p-2.5">
                      <span className="font-mono font-semibold text-[var(--ns-accent)]">
                        1:40 · Export Report
                      </span>
                      <p className="mt-1 text-[var(--ns-text)]">
                        Review remediation steps and download a Markdown or TXT incident report.
                      </p>
                    </li>
                  </ol>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissOnboarding}
              className="rounded-md p-1 text-[var(--ns-muted)] hover:bg-[var(--ns-surface)] hover:text-[var(--ns-text)]"
              aria-label="Dismiss onboarding guide"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Welcome Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--ns-muted)]">
            <Info className="h-3.5 w-3.5 text-[var(--ns-accent)]" />
            <span>NORTHSTAR Incident Intelligence Platform · DEMO / Simulated Metrics</span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[var(--ns-text)] sm:text-3xl">
            Good morning, Engineer
          </h1>
          <p className="mt-1 text-sm text-[var(--ns-muted)]">
            Find the signal. Fix with confidence.
          </p>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("investigate")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ns-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Start Investigation
          </button>
          <button
            type="button"
            onClick={onQuickUploadLogs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-3 py-2 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] whitespace-nowrap"
          >
            <FileUp className="h-3.5 w-3.5" />
            Upload Logs
          </button>
          <button
            type="button"
            onClick={onQuickPasteLogs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-3 py-2 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] whitespace-nowrap"
          >
            <Terminal className="h-3.5 w-3.5" />
            Paste Logs
          </button>
          <button
            type="button"
            onClick={() => onStartScenarioDemo(INCIDENT_SCENARIOS[0].id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ns-accent)]/40 bg-[var(--ns-accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--ns-accent)] hover:opacity-90 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            Run Demo Incident
          </button>
        </div>
      </div>

      {/* System Health Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
          <div className="flex items-center justify-between text-xs text-[var(--ns-muted)]">
            <span>System Health (DEMO)</span>
            <CheckCircle2
              className={`h-4 w-4 ${healthPct > 85 ? "text-[#22C55E]" : "text-[#F59E0B]"}`}
            />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-[var(--ns-text)] tabular-nums">
            <AnimatedCounter value={healthPct} suffix="%" />
          </div>
          <div className="mt-1 text-xs text-[var(--ns-muted)]">
            Simulated baseline · {affectedCount} affected
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
          <div className="flex items-center justify-between text-xs text-[var(--ns-muted)]">
            <span>Active Incidents (DEMO)</span>
            <Activity className="h-4 w-4 text-[var(--ns-accent)]" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-[var(--ns-text)] tabular-nums">
            <AnimatedCounter value={activeCount} />
          </div>
          <div className="mt-1 text-xs text-[var(--ns-muted)]">
            Simulated queue · {incidents.length} tracked
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
          <div className="flex items-center justify-between text-xs text-[var(--ns-muted)]">
            <span>Critical Alerts (DEMO)</span>
            <AlertTriangle className="h-4 w-4 text-[#F43F5E]" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-[#F43F5E] tabular-nums">
            <AnimatedCounter value={criticalCount} />
          </div>
          <div className="mt-1 text-xs text-[var(--ns-muted)]">Simulated priority alerts</div>
        </div>

        <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
          <div className="flex items-center justify-between text-xs text-[var(--ns-muted)]">
            <span>Services Monitored (DEMO)</span>
            <Server className="h-4 w-4 text-[var(--ns-accent-2)]" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-[var(--ns-text)] tabular-nums">
            <AnimatedCounter value={services.length} />
          </div>
          <div className="mt-1 text-xs text-[var(--ns-muted)]">Simulated topology nodes</div>
        </div>
      </div>

      {/* Main Bento Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 7 cols */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ns-border)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--ns-text)]">
                  Incident Priority List
                </h2>
                <p className="text-xs text-[var(--ns-muted)]">
                  DEMO incident stream · Click any incident to investigate
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--ns-bg-secondary)] p-1">
                {(["All", "Critical", "High", "Medium", "Low"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setPriorityFilter(lvl)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      priorityFilter === lvl
                        ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                        : "text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
                    }`}
                  >
                    {lvl}
                    {lvl !== "All" && (
                      <span className="ml-1 font-mono text-[10px] opacity-75">
                        {priorityCounts[lvl]}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {simulatingSkeleton ? (
              <div className="mt-4 space-y-3">
                {[1, 2, 3].map((k) => (
                  <div
                    key={k}
                    className="h-16 animate-pulse rounded-lg bg-[var(--ns-bg-secondary)]"
                  />
                ))}
              </div>
            ) : filteredIncidents.length === 0 ? (
              <div className="py-6 text-center">
                <CompassEmptyIllustration label="No simulated incidents match your current filter." />
                <button
                  type="button"
                  onClick={() => setPriorityFilter("All")}
                  className="rounded-lg border border-[var(--ns-border)] px-3 py-1.5 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
                >
                  Reset Priority Filter
                </button>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-[var(--ns-border)]">
                {filteredIncidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            inc.severity === "Critical"
                              ? "text-[#F43F5E]"
                              : inc.severity === "High"
                              ? "text-[#F59E0B]"
                              : inc.severity === "Medium"
                              ? "text-[var(--ns-accent)]"
                              : "text-[#22C55E]"
                          }`}
                        >
                          {inc.severity}
                        </span>
                        <span aria-hidden="true" className="text-[var(--ns-muted)]">
                          ·
                        </span>
                        <span className="font-mono text-[var(--ns-muted)]">{inc.service}</span>
                        <span aria-hidden="true" className="text-[var(--ns-muted)]">
                          ·
                        </span>
                        <span className="font-mono text-[var(--ns-muted)] tabular-nums">
                          {inc.startedAt}
                        </span>
                      </div>
                      <div className="mt-1 truncate text-sm font-medium text-[var(--ns-text)]">
                        {inc.title}
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-[var(--ns-muted)]">
                        {inc.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        inc.scenarioId
                          ? onStartScenarioDemo(inc.scenarioId)
                          : onNavigate("investigate")
                      }
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] whitespace-nowrap"
                    >
                      Investigate
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Telemetry Area Chart (Simulated) */}
          <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[var(--ns-text)]">
                  Recent Events &amp; Error Trajectory
                </h2>
                <p className="text-xs text-[var(--ns-muted)]">
                  DEMO / Simulated telemetry window (03:25 – 04:00 UTC)
                </p>
              </div>
              <button
                type="button"
                onClick={handleRefreshPreview}
                className="rounded-lg border border-[var(--ns-border)] px-2.5 py-1 text-xs text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
              >
                Refresh Preview
              </button>
            </div>
            <div className="mt-4 h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={SIMULATED_TELEMETRY_SERIES}>
                  <defs>
                    <linearGradient id="errGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#F43F5E" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="time" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--ns-surface)",
                      borderColor: "var(--ns-border)",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "var(--ns-text)",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="errors"
                    name="DEMO Errors/min"
                    stroke="#F43F5E"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#errGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right 5 cols */}
        <div className="space-y-6 lg:col-span-5">
          {/* AI Activity */}
          <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
            <div className="flex items-center justify-between border-b border-[var(--ns-border)] pb-3">
              <h2 className="text-base font-semibold text-[var(--ns-text)]">AI Activity</h2>
              <button
                type="button"
                onClick={() => onNavigate("investigate")}
                className="text-xs font-medium text-[var(--ns-accent)] hover:underline"
              >
                New Analysis
              </button>
            </div>

            {investigations.length === 0 ? (
              <div className="py-4 text-center">
                <CompassEmptyIllustration label="No AI investigations run in this session yet." />
                <button
                  type="button"
                  onClick={() => onStartScenarioDemo("db-connection-failure")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ns-accent)] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Play className="h-3.5 w-3.5" />
                  Run First AI Investigation
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5">
                {investigations.slice(0, 4).map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => onOpenInvestigation(inv.id)}
                    className="w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3 text-left hover:border-[var(--ns-accent)]"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[var(--ns-accent)]">
                        {inv.analysis.incidentSeverity} · {inv.analysis.confidenceScore}% conf
                      </span>
                      <span className="text-[var(--ns-muted)]">
                        {inv.source === "gemini" ? "Gemini AI" : "Offline Scan"}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-sm font-medium text-[var(--ns-text)]">
                      {inv.title}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* System Topology Preview */}
          <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
            <div className="flex items-center justify-between pb-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--ns-text)]">
                  System Topology Preview
                </h2>
                <p className="text-xs text-[var(--ns-muted)]">DEMO dependency graph</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("system-map")}
                className="text-xs font-medium text-[var(--ns-accent)] hover:underline"
              >
                Open Interactive Map
              </button>
            </div>

            <div className="relative h-52 rounded-lg border border-slate-800 bg-[#080D18]">
              <svg viewBox="0 0 100 100" className="h-full w-full">
                {edges.map((e, i) => {
                  const a = services.find((s) => s.id === e.from);
                  const b = services.find((s) => s.id === e.to);
                  if (!a || !b) return null;
                  const isAlert = a.status === "affected" || b.status === "affected";
                  return (
                    <line
                      key={i}
                      x1={a.position2D.x}
                      y1={a.position2D.y}
                      x2={b.position2D.x}
                      y2={b.position2D.y}
                      stroke={isAlert ? "#F43F5E" : "#3B82F6"}
                      strokeOpacity={isAlert ? 0.8 : 0.35}
                      strokeWidth="0.7"
                    />
                  );
                })}
                {services.map((s) => {
                  const color =
                    s.status === "affected"
                      ? "#F43F5E"
                      : s.status === "warning"
                      ? "#F59E0B"
                      : "#22C55E";
                  return (
                    <g key={s.id}>
                      <circle
                        cx={s.position2D.x}
                        cy={s.position2D.y}
                        r="3.2"
                        fill="#0D1422"
                        stroke={color}
                        strokeWidth="1.2"
                      />
                      <text
                        x={s.position2D.x}
                        y={s.position2D.y + 7.5}
                        textAnchor="middle"
                        fill="#CBD5E1"
                        fontSize="3.4"
                        fontFamily="DM Sans, sans-serif"
                      >
                        {s.name.replace(" Service", "")}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Service Status */}
          <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--ns-text)]">Service Status (DEMO)</h2>
            <p className="text-xs text-[var(--ns-muted)]">Simulated node telemetry</p>
            <div className="mt-3 divide-y divide-[var(--ns-border)]">
              {services.map((svc) => (
                <div key={svc.id} className="flex items-center justify-between py-2 text-xs">
                  <span className="font-medium text-[var(--ns-text)]">{svc.name}</span>
                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span className="text-[var(--ns-muted)]">{svc.latencyMs}ms</span>
                    <span
                      className={`w-16 text-right font-semibold ${
                        svc.status === "affected"
                          ? "text-[#F43F5E]"
                          : svc.status === "warning"
                          ? "text-[#F59E0B]"
                          : "text-[#22C55E]"
                      }`}
                    >
                      {svc.status.toUpperCase()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
