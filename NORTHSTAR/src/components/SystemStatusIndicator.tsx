import { useCallback, useEffect, useState } from "react";
import { Activity, AlertCircle, CheckCircle2, CircleHelp, Database, RefreshCw, Server, Sparkles, XCircle } from "lucide-react";

type HealthState = "checking" | "online" | "offline";
interface HealthData {
  status: string;
  service?: string;
  version?: string;
  geminiConfigured?: boolean;
  persistenceMode?: string;
  persistenceWarning?: string | null;
  storedInvestigations?: number;
  timestamp?: string;
}

export function SystemStatusIndicator() {
  const [state, setState] = useState<HealthState>("checking");
  const [health, setHealth] = useState<HealthData | null>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const checkHealth = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 6500);
    try {
      const response = await fetch("/api/health", {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`Health endpoint returned ${response.status}`);
      const payload = await response.json();
      if (!payload?.success || !payload?.data || payload.data.status !== "ok") {
        throw new Error("Health endpoint returned an invalid response");
      }
      setHealth(payload.data as HealthData);
      setState("online");
      setLastChecked(new Date());
    } catch {
      setState("offline");
      setHealth(null);
      setLastChecked(new Date());
    } finally {
      window.clearTimeout(timeoutId);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") void checkHealth();
    }, 30000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void checkHealth();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [checkHealth]);

  const label = state === "checking"
    ? "Checking systems"
    : state === "offline"
    ? "API unavailable"
    : health?.geminiConfigured
    ? "AI configured"
    : "AI setup needed";
  const DotIcon = state === "online" && health?.geminiConfigured
    ? CheckCircle2
    : state === "offline"
    ? XCircle
    : state === "checking"
    ? CircleHelp
    : AlertCircle;
  const tone = state === "offline"
    ? "text-[#F43F5E]"
    : state === "online" && health?.geminiConfigured
    ? "text-[#22C55E]"
    : "text-[#F59E0B]";

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`System status: ${label}`}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-2.5 py-2 text-[11px] font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
      >
        <DotIcon className={`h-3.5 w-3.5 ${tone}`} />
        <span className="hidden xl:inline">{label}</span>
        <span className="xl:hidden">Status</span>
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-4 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-[var(--ns-text)]">System diagnostics</div>
              <p className="mt-0.5 text-[11px] text-[var(--ns-muted)]">Live application configuration check</p>
            </div>
            <button
              type="button"
              onClick={() => void checkHealth(true)}
              disabled={refreshing}
              className="rounded-md border border-[var(--ns-border)] p-1.5 text-[var(--ns-muted)] hover:text-[var(--ns-text)] disabled:opacity-50"
              aria-label="Refresh system status"
              title="Refresh status"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-xs text-[var(--ns-muted)]"><Server className="h-3.5 w-3.5" /> Backend API</span>
              <span className={`text-xs font-semibold ${state === "online" ? "text-[#22C55E]" : state === "offline" ? "text-[#F43F5E]" : "text-[#F59E0B]"}`}>{state === "online" ? "Reachable" : state === "offline" ? "Unreachable" : "Checking"}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-xs text-[var(--ns-muted)]"><Sparkles className="h-3.5 w-3.5" /> Gemini API key</span>
              <span className={`text-xs font-semibold ${health?.geminiConfigured ? "text-[#22C55E]" : "text-[#F59E0B]"}`}>{state !== "online" ? "Unknown" : health?.geminiConfigured ? "Configured" : "Not configured"}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-xs text-[var(--ns-muted)]"><Database className="h-3.5 w-3.5" /> Investigation storage</span>
              <span className="text-right text-xs font-semibold text-[var(--ns-text)]">{health?.persistenceMode === "ephemeral-memory" ? "Temporary memory" : health?.persistenceMode === "file-json" ? "Local JSON file" : health?.persistenceMode || "Unknown"}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-xs text-[var(--ns-muted)]"><Activity className="h-3.5 w-3.5" /> App version</span>
              <span className="text-xs font-mono text-[var(--ns-text)]">{health?.version || "—"}</span>
            </div>
          </div>

          {state === "online" && health?.persistenceWarning && (
            <p className="mt-3 rounded-lg bg-[#F43F5E]/10 p-2.5 text-[11px] leading-relaxed text-[var(--ns-text)]">
              Persistent storage warning: the server could not safely load or save its data. Check the server storage directory and permissions.
            </p>
          )}
          {state === "online" && health?.persistenceMode === "ephemeral-memory" && (
            <p className="mt-3 rounded-lg bg-[#F59E0B]/10 p-2.5 text-[11px] leading-relaxed text-[var(--ns-text)]">
              Server investigations are temporary and reset when the server restarts. Set STORAGE_MODE=file on a server with a persistent disk to retain redacted investigations.
            </p>
          )}
          {state === "online" && !health?.geminiConfigured && (
            <p className="mt-3 rounded-lg bg-[#F59E0B]/10 p-2.5 text-[11px] leading-relaxed text-[var(--ns-text)]">
              The backend is reachable, but Gemini is not configured. Add GEMINI_API_KEY to the server environment to enable live AI investigations.
            </p>
          )}
          {state === "offline" && (
            <p className="mt-3 rounded-lg bg-[#F43F5E]/10 p-2.5 text-[11px] leading-relaxed text-[var(--ns-text)]">
              NORTHSTAR could not reach its health endpoint. Check that the backend server is running, then refresh this status.
            </p>
          )}
          <p className="mt-3 text-[10px] text-[var(--ns-muted)]">
            {lastChecked ? `Last checked ${lastChecked.toLocaleTimeString()}` : "Waiting for first health check"}. A configured key does not guarantee valid credentials or available quota.
          </p>
        </div>
      )}
    </div>
  );
}
