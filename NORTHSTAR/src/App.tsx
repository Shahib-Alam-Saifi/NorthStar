import { Component, ReactNode, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  BASE_EDGES,
  BASE_SERVICES,
  INCIDENT_SCENARIOS,
  SIMULATED_RECENT_INCIDENTS,
} from "./data/demoScenarios";
import {
  AppPage,
  FollowUpTurn,
  IncidentScenario,
  IncidentStatus,
  InvestigationMode,
  InvestigationRecord,
  LiveIncidentRecord,
  ServiceNodeData,
  ThemeId,
} from "./types/sentinel";
import { SplashScreen } from "./components/SplashScreen";
import { LandingPage } from "./components/LandingPage";
import { AppShell } from "./components/AppShell";
import { CommandPalette } from "./components/CommandPalette";

const OverviewDashboard = lazy(() =>
  import("./components/OverviewDashboard").then((m) => ({ default: m.OverviewDashboard }))
);
const InvestigateWorkspace = lazy(() =>
  import("./components/InvestigateWorkspace").then((m) => ({ default: m.InvestigateWorkspace }))
);
const IncidentsPage = lazy(() =>
  import("./components/IncidentsPage").then((m) => ({ default: m.IncidentsPage }))
);
const SystemMapPage = lazy(() =>
  import("./components/SystemMapPage").then((m) => ({ default: m.SystemMapPage }))
);
const ReportsPage = lazy(() =>
  import("./components/ReportsPage").then((m) => ({ default: m.ReportsPage }))
);
const SettingsPage = lazy(() =>
  import("./components/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);

function readStoredPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const val = window.localStorage.getItem(key);
    if (val && (allowed as readonly string[]).includes(val)) {
      return val as T;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return fallback;
}

function readStoredBool(key: string, fallback: boolean): boolean {
  try {
    const val = window.localStorage.getItem(key);
    if (val === "true") return true;
    if (val === "false") return false;
  } catch {
    // Ignore storage access restrictions
  }
  return fallback;
}

function writeStoredPref(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage access restrictions
  }
}

const INVESTIGATION_CACHE_KEY = "northstar.investigations.v1";
const MAX_BROWSER_INVESTIGATIONS = 20;

function readStoredInvestigations(): InvestigationRecord[] {
  try {
    const raw = window.localStorage.getItem(INVESTIGATION_CACHE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is InvestigationRecord =>
        Boolean(
          item &&
          typeof item === "object" &&
          typeof (item as InvestigationRecord).id === "string" &&
          typeof (item as InvestigationRecord).title === "string" &&
          (item as InvestigationRecord).analysis &&
          typeof (item as InvestigationRecord).analysis === "object"
        )
      )
      .slice(0, MAX_BROWSER_INVESTIGATIONS)
      .map((item) => ({ ...item, rawLogs: "" }));
  } catch {
    return [];
  }
}

function persistInvestigationSummaries(records: InvestigationRecord[]): void {
  try {
    // Keep report/analysis continuity across reloads without copying uploaded log bodies
    // into browser storage. Raw logs remain available only in the active workspace/server.
    const safeRecords = records.slice(0, MAX_BROWSER_INVESTIGATIONS).map((record) => ({
      ...record,
      rawLogs: "",
    }));
    window.localStorage.setItem(INVESTIGATION_CACHE_KEY, JSON.stringify(safeRecords));
  } catch {
    // Storage may be disabled or full; the active in-memory session still works.
  }
}

function WorkspacePageFallback() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 py-8">
      <div className="h-24 animate-pulse rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] motion-reduce:animate-none" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="h-36 animate-pulse rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] motion-reduce:animate-none" />
        <div className="h-36 animate-pulse rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] motion-reduce:animate-none" />
        <div className="h-36 animate-pulse rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] motion-reduce:animate-none" />
      </div>
    </div>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--ns-bg)] p-6 text-[var(--ns-text)]">
          <div className="max-w-md rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-6 text-center shadow-xl">
            <h1 className="text-lg font-bold">Unexpected Workspace Error</h1>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ns-muted)]">
              Something went wrong while rendering this workspace. Reload NORTHSTAR to recover.
              Recent investigation summaries may be restored from this browser, but uploaded log text is not cached there.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-[var(--ns-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)]"
            >
              Reload NORTHSTAR
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [showSplash, setShowSplash] = useState(() => !readStoredBool("northstar.splashSeen", false));
  const handleSplashComplete = useCallback(() => {
    writeStoredPref("northstar.splashSeen", "true");
    setShowSplash(false);
  }, []);
  const [currentPage, setCurrentPage] = useState<AppPage>("landing");
  const [theme, setTheme] = useState<ThemeId>(() =>
    readStoredPref<ThemeId>("northstar.theme", ["deep-signal", "arctic", "aurora"], "deep-signal")
  );
  const [defaultMode, setDefaultMode] = useState<InvestigationMode>(() =>
    readStoredPref<InvestigationMode>("northstar.defaultMode", ["developer", "simple"], "developer")
  );
  const [autoRedactionEnabled, setAutoRedactionEnabled] = useState(() =>
    readStoredBool("northstar.autoRedaction", true)
  );
  const [globalSearch, setGlobalSearch] = useState("");
  const [commandOpen, setCommandOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() =>
    readStoredBool("northstar.showOnboarding", true)
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [activeScenarioId, setActiveScenarioId] = useState<string | null>("db-connection-failure");
  const [investigations, setInvestigations] = useState<InvestigationRecord[]>(() => readStoredInvestigations());
  const [activeInvestigationId, setActiveInvestigationId] = useState<string | null>(null);
  const [focusUploadOnInvestigate, setFocusUploadOnInvestigate] = useState(false);
  const [liveIncidents, setLiveIncidents] = useState<LiveIncidentRecord[]>([]);

  // Sync browser tab title per page
  useEffect(() => {
    const pageTitles: Record<AppPage, string> = {
      landing: "NORTHSTAR — Incident Intelligence Platform",
      overview: "Overview · NORTHSTAR",
      investigate: "Investigate · NORTHSTAR",
      incidents: "Incidents · NORTHSTAR",
      "system-map": "System Map · NORTHSTAR",
      reports: "Reports · NORTHSTAR",
      settings: "Settings · NORTHSTAR",
    };
    document.title = pageTitles[currentPage];
  }, [currentPage]);

  // Sync data-theme attribute, Tailwind .dark class, and persisted prefs
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    if (theme === "deep-signal") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    writeStoredPref("northstar.theme", theme);
  }, [theme]);

  useEffect(() => {
    writeStoredPref("northstar.defaultMode", defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    writeStoredPref("northstar.autoRedaction", String(autoRedactionEnabled));
  }, [autoRedactionEnabled]);

  useEffect(() => {
    writeStoredPref("northstar.showOnboarding", String(showOnboarding));
  }, [showOnboarding]);

  useEffect(() => {
    persistInvestigationSummaries(investigations);
  }, [investigations]);

  const fetchLiveIncidents = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/incidents/live", { signal });
      if (!res.ok) return;
      const json = (await res.json()) as { success?: boolean; data?: { incidents?: LiveIncidentRecord[] } };
      if (json.success && Array.isArray(json.data?.incidents)) {
        setLiveIncidents(json.data.incidents);
      }
    } catch {
      // Ignore network / abort errors during background polling
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchLiveIncidents(controller.signal);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchLiveIncidents();
      }
    }, 30000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [fetchLiveIncidents]);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setCommandOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  const activeScenario: IncidentScenario | null = useMemo(
    () => INCIDENT_SCENARIOS.find((s) => s.id === activeScenarioId) || null,
    [activeScenarioId]
  );

  const simulatedServices: ServiceNodeData[] = useMemo(() => {
    if (!activeScenario) return BASE_SERVICES;
    return BASE_SERVICES.map((svc) => {
      if (activeScenario.affectedNodeIds.includes(svc.id)) {
        return {
          ...svc,
          status: "affected",
          latencyMs: svc.latencyMs * 18,
          errorRatePct: Number((svc.errorRatePct + 14.2).toFixed(2)),
        };
      }
      if (activeScenario.warningNodeIds.includes(svc.id)) {
        return {
          ...svc,
          status: "warning",
          latencyMs: svc.latencyMs * 4,
          errorRatePct: Number((svc.errorRatePct + 2.4).toFixed(2)),
        };
      }
      return svc;
    });
  }, [activeScenario]);

  const activeInvestigation = useMemo(
    () => investigations.find((inv) => inv.id === activeInvestigationId) || null,
    [investigations, activeInvestigationId]
  );

  const handleStartScenarioDemo = useCallback(
    (scenarioId: string) => {
      const scenario = INCIDENT_SCENARIOS.find((s) => s.id === scenarioId);
      if (!scenario) return;
      setActiveScenarioId(scenarioId);
      setActiveInvestigationId(null);
      setFocusUploadOnInvestigate(true);
      setCurrentPage("investigate");
      showToast(`DEMO incident loaded: ${scenario.shortName}`);
      void fetch("/api/simulations/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId }),
      }).catch(() => {});
    },
    [showToast]
  );

  const handleInvestigationComplete = useCallback((record: InvestigationRecord) => {
    setInvestigations((prev) => [record, ...prev]);
    setActiveInvestigationId(record.id);
    setFocusUploadOnInvestigate(false);
  }, []);

  const handleUpdateNotes = useCallback((id: string, notes: string) => {
    setInvestigations((prev) =>
      prev.map((inv) => (inv.id === id ? { ...inv, notes } : inv))
    );
    if (!id.startsWith("inv-offline-")) {
      void fetch(`/api/investigations/${encodeURIComponent(id)}/notes`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes }),
      }).catch(() => {});
    }
  }, []);

  const handleUpdateFollowUpTurns = useCallback((id: string, turns: FollowUpTurn[]) => {
    setInvestigations((prev) =>
      prev.map((inv) => (inv.id === id ? { ...inv, followUpTurns: turns } : inv))
    );
  }, []);

  const handleToggleVerifiedStep = useCallback((id: string, stepId: string) => {
    setInvestigations((prev) =>
      prev.map((inv) => {
        if (inv.id !== id) return inv;
        const current = inv.verifiedStepIds || [];
        const next = current.includes(stepId)
          ? current.filter((s) => s !== stepId)
          : [...current, stepId];
        return { ...inv, verifiedStepIds: next };
      })
    );
  }, []);

  const handleResetWorkspace = useCallback(() => {
    setActiveScenarioId(null);
    setInvestigations([]);
    setActiveInvestigationId(null);
    showToast("DEMO environment reset to healthy baseline");
    void fetch("/api/simulations/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenarioId: "healthy-baseline" }),
    }).catch(() => {});
  }, [showToast]);

  const handleOpenInvestigationById = useCallback(
    async (investigationId: string) => {
      const existing = investigations.find((inv) => inv.id === investigationId);
      if (existing) {
        setActiveInvestigationId(investigationId);
        setCurrentPage("investigate");
        return;
      }
      try {
        const res = await fetch(`/api/investigations/${encodeURIComponent(investigationId)}`);
        if (!res.ok) {
          showToast("Investigation record not found on server.");
          return;
        }
        const json = (await res.json()) as {
          success?: boolean;
          data?: {
            id: string;
            title: string;
            serviceName: string;
            context?: string;
            createdAt: string;
            modelUsed?: string;
            scenarioId?: string;
            fileName?: string;
            redactedLogs: string;
            redaction: InvestigationRecord["redaction"];
            analysis: InvestigationRecord["analysis"];
            pipelineStages?: InvestigationRecord["pipelineStages"];
            notes?: string;
          };
        };
        if (json.success && json.data) {
          const d = json.data;
          const record: InvestigationRecord = {
            id: d.id,
            title: d.title,
            serviceName: d.serviceName,
            context: d.context,
            createdAt: d.createdAt,
            source: "gemini",
            modelUsed: d.modelUsed,
            scenarioId: d.scenarioId,
            fileName: d.fileName,
            rawLogs: d.redactedLogs || "",
            redaction: d.redaction,
            analysis: d.analysis,
            pipelineStages: d.pipelineStages,
            notes: d.notes || "",
          };
          setInvestigations((prev) => [record, ...prev.filter((i) => i.id !== record.id)]);
          setActiveInvestigationId(record.id);
          setCurrentPage("investigate");
        }
      } catch {
        showToast("Failed to load investigation from server.");
      }
    },
    [investigations, showToast]
  );

  const handleLiveIncidentStatusChange = useCallback(
    async (id: string, status: IncidentStatus, reason?: string) => {
      try {
        const res = await fetch(`/api/incidents/live/${encodeURIComponent(id)}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, reason }),
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
          showToast(errJson?.error?.message || "Failed to update incident status.");
          return;
        }
        showToast(`Incident marked ${status}`);
        void fetchLiveIncidents();
      } catch {
        showToast("Network error updating incident status.");
      }
    },
    [fetchLiveIncidents, showToast]
  );

  const handleLiveIncidentEscalate = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/incidents/live/${encodeURIComponent(id)}/escalate`, {
          method: "PATCH",
        });
        if (!res.ok) {
          showToast("Failed to escalate incident.");
          return;
        }
        showToast("Incident escalated and notification dispatched");
        void fetchLiveIncidents();
      } catch {
        showToast("Network error escalating incident.");
      }
    },
    [fetchLiveIncidents, showToast]
  );

  const handleLiveIncidentReopen = useCallback(
    async (id: string, reason?: string) => {
      try {
        const res = await fetch(`/api/incidents/live/${encodeURIComponent(id)}/reopen`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        });
        if (!res.ok) {
          showToast("Failed to reopen incident.");
          return;
        }
        showToast("Incident reopened");
        void fetchLiveIncidents();
      } catch {
        showToast("Network error reopening incident.");
      }
    },
    [fetchLiveIncidents, showToast]
  );

  const toastPortal = (
    <AnimatePresence>
      {toastMessage && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.18 }}
          className="no-print fixed right-5 bottom-5 z-50 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-4 py-2.5 text-xs font-medium text-[var(--ns-text)] shadow-xl"
        >
          {toastMessage}
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        {showSplash && <SplashScreen onComplete={handleSplashComplete} />}

        {currentPage === "landing" ? (
          <>
            <LandingPage
              theme={theme}
              onSelectTheme={(t) => {
                setTheme(t);
                showToast(`Theme switched to ${t === "deep-signal" ? "Deep Signal" : t === "arctic" ? "Arctic Clarity" : "Aurora"}`);
              }}
              onNavigate={setCurrentPage}
              onStartScenarioDemo={handleStartScenarioDemo}
            />
            {toastPortal}
          </>
        ) : (
          <>
            <AppShell
              currentPage={currentPage}
              onNavigate={setCurrentPage}
              theme={theme}
              onSelectTheme={(t) => {
                setTheme(t);
                showToast(`Theme switched to ${t === "deep-signal" ? "Deep Signal" : t === "arctic" ? "Arctic Clarity" : "Aurora"}`);
              }}
              globalSearch={globalSearch}
              onGlobalSearchChange={setGlobalSearch}
              onOpenCommandPalette={() => setCommandOpen(true)}
              notifications={SIMULATED_RECENT_INCIDENTS}
              onStartScenarioDemo={handleStartScenarioDemo}
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentPage}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                >
                  <Suspense fallback={<WorkspacePageFallback />}>
                    {currentPage === "overview" && (
                      <OverviewDashboard
                        services={simulatedServices}
                        edges={BASE_EDGES}
                        incidents={SIMULATED_RECENT_INCIDENTS}
                        investigations={investigations}
                        globalSearch={globalSearch}
                        onNavigate={setCurrentPage}
                        onStartScenarioDemo={handleStartScenarioDemo}
                        onOpenInvestigation={(id) => {
                          setActiveInvestigationId(id);
                          setCurrentPage("investigate");
                        }}
                        onQuickUploadLogs={() => {
                          setActiveInvestigationId(null);
                          setFocusUploadOnInvestigate(true);
                          setCurrentPage("investigate");
                        }}
                        onQuickPasteLogs={() => {
                          setActiveInvestigationId(null);
                          setFocusUploadOnInvestigate(true);
                          setCurrentPage("investigate");
                        }}
                        showOnboarding={showOnboarding}
                        onDismissOnboarding={() => setShowOnboarding(false)}
                      />
                    )}

                    {currentPage === "investigate" && (
                      <InvestigateWorkspace
                        activeRecord={activeInvestigation}
                        allInvestigations={investigations}
                        activeScenario={activeScenario}
                        defaultMode={defaultMode}
                        autoRedactionEnabled={autoRedactionEnabled}
                        onInvestigationComplete={handleInvestigationComplete}
                        onSelectInvestigation={(id) => setActiveInvestigationId(id)}
                        onUpdateFollowUpTurns={handleUpdateFollowUpTurns}
                        onToggleVerifiedStep={handleToggleVerifiedStep}
                        onStartScenario={(id) => {
                          setActiveScenarioId(id);
                          setActiveInvestigationId(null);
                        }}
                        onNavigate={setCurrentPage}
                        onToast={showToast}
                        initialFocusUpload={focusUploadOnInvestigate}
                      />
                    )}

                    {currentPage === "incidents" && (
                      <IncidentsPage
                        incidents={SIMULATED_RECENT_INCIDENTS}
                        liveIncidents={liveIncidents}
                        activeScenario={activeScenario}
                        globalSearch={globalSearch}
                        onStartScenarioDemo={handleStartScenarioDemo}
                        onResetSimulation={() => {
                          setActiveScenarioId(null);
                          showToast("DEMO topology restored to healthy baseline");
                        }}
                        onNavigate={setCurrentPage}
                        onRefreshLiveIncidents={() => void fetchLiveIncidents()}
                        onLiveIncidentStatusChange={handleLiveIncidentStatusChange}
                        onLiveIncidentEscalate={handleLiveIncidentEscalate}
                        onLiveIncidentReopen={handleLiveIncidentReopen}
                        onOpenInvestigation={(id) => void handleOpenInvestigationById(id)}
                      />
                    )}

                    {currentPage === "system-map" && (
                      <SystemMapPage
                        services={simulatedServices}
                        edges={BASE_EDGES}
                        activeScenario={activeScenario}
                        onStartScenarioDemo={handleStartScenarioDemo}
                        onPreviewScenarioOnMap={(id) => setActiveScenarioId(id)}
                      />
                    )}

                    {currentPage === "reports" && (
                      <ReportsPage
                        investigations={investigations}
                        activeRecordId={activeInvestigationId}
                        onSelectRecord={setActiveInvestigationId}
                        onUpdateNotes={handleUpdateNotes}
                        onStartScenarioDemo={handleStartScenarioDemo}
                        onNavigate={setCurrentPage}
                        onToast={showToast}
                      />
                    )}

                    {currentPage === "settings" && (
                      <SettingsPage
                        theme={theme}
                        onSelectTheme={setTheme}
                        defaultMode={defaultMode}
                        onChangeDefaultMode={setDefaultMode}
                        autoRedactionEnabled={autoRedactionEnabled}
                        onToggleAutoRedaction={() => setAutoRedactionEnabled((v) => !v)}
                        onResetWorkspace={handleResetWorkspace}
                        onReplaySplash={() => setShowSplash(true)}
                      />
                    )}
                  </Suspense>
                </motion.div>
              </AnimatePresence>
            </AppShell>

            <CommandPalette
              open={commandOpen}
              onClose={() => setCommandOpen(false)}
              onNavigate={setCurrentPage}
              onStartScenario={handleStartScenarioDemo}
              onSelectInvestigation={(id) => setActiveInvestigationId(id)}
              onSelectTheme={setTheme}
              theme={theme}
              investigations={investigations}
              services={simulatedServices}
            />

            {toastPortal}
          </>
        )}
      </MotionConfig>
    </ErrorBoundary>
  );
}
