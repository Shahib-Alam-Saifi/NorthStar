import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  FileUp,
  GitCompare,
  HelpCircle,
  Lock,
  Map,
  MessageSquare,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Wrench,
} from "lucide-react";
import { INCIDENT_SCENARIOS } from "../data/demoScenarios";
import {
  AppPage,
  FollowUpTurn,
  IncidentScenario,
  InvestigationAnalysis,
  InvestigationMode,
  InvestigationRecord,
  PipelineStageEvent,
  RecommendationItem,
  RedactionSummary,
} from "../types/sentinel";
import {
  clusterLogAlerts,
  parseLogs,
  redactClientPreview,
  runOfflineHeuristicFallback,
} from "../utils/logParser";
import { LogViewer } from "./LogViewer";
import { NorthstarLogo } from "./NorthstarLogo";

interface InvestigationApiPayload {
  investigationId?: string;
  id?: string;
  title?: string;
  serviceName?: string;
  analyzedAt?: string;
  modelUsed?: string;
  redaction?: RedactionSummary;
  analysis?: InvestigationAnalysis;
  pipelineStages?: PipelineStageEvent[];
}

interface InvestigateWorkspaceProps {
  activeRecord: InvestigationRecord | null;
  allInvestigations?: InvestigationRecord[];
  activeScenario: IncidentScenario | null;
  defaultMode: InvestigationMode;
  autoRedactionEnabled: boolean;
  onInvestigationComplete: (record: InvestigationRecord) => void;
  onSelectInvestigation?: (id: string) => void;
  onUpdateFollowUpTurns?: (id: string, turns: FollowUpTurn[]) => void;
  onToggleVerifiedStep?: (id: string, stepId: string) => void;
  onStartScenario: (scenarioId: string) => void;
  onNavigate: (page: AppPage) => void;
  onToast: (msg: string) => void;
  initialFocusUpload?: boolean;
}

const MAX_FILE_BYTES = 250 * 1024;

export function InvestigateWorkspace({
  activeRecord,
  allInvestigations = [],
  activeScenario,
  defaultMode,
  autoRedactionEnabled,
  onInvestigationComplete,
  onSelectInvestigation,
  onUpdateFollowUpTurns,
  onToggleVerifiedStep,
  onStartScenario,
  onNavigate,
  onToast,
  initialFocusUpload,
}: InvestigateWorkspaceProps) {
  const [title, setTitle] = useState(
    activeRecord?.title || activeScenario?.title || "Database Connection Pool Exhaustion & Checkout 503 Cascade"
  );
  const [serviceName, setServiceName] = useState(
    activeRecord?.serviceName || activeScenario?.serviceName || "Database"
  );
  const [context, setContext] = useState(activeRecord?.context || "");
  const [fileName, setFileName] = useState<string | undefined>(activeRecord?.fileName);
  const [rawLogs, setRawLogs] = useState(
    activeRecord?.rawLogs || activeScenario?.logs || INCIDENT_SCENARIOS[0].logs
  );
  const [mode, setMode] = useState<InvestigationMode>(defaultMode);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [completedStages, setCompletedStages] = useState<PipelineStageEvent[]>([]);
  const [apiError, setApiError] = useState<{ message: string; code?: string } | null>(null);
  const [highlightedLines, setHighlightedLines] = useState<number[]>([]);
  const [jumpNonce, setJumpNonce] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const [showInputPanel, setShowInputPanel] = useState(!activeRecord);
  const [followUpInput, setFollowUpInput] = useState("");
  const [followUpTurns, setFollowUpTurns] = useState<FollowUpTurn[]>(
    activeRecord?.followUpTurns || []
  );
  const [isAskingFollowUp, setIsAskingFollowUp] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [compareWithId, setCompareWithId] = useState<string>("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    if (activeRecord) {
      setTitle(activeRecord.title);
      setServiceName(activeRecord.serviceName);
      setContext(activeRecord.context || "");
      setFileName(activeRecord.fileName);
      setRawLogs(activeRecord.rawLogs);
      setApiError(null);
      setReplayIndex(null);
      setHighlightedLines([]);
      setFollowUpTurns(activeRecord.followUpTurns || []);
      setFollowUpError(null);
      const other = allInvestigations.find((inv) => inv.id !== activeRecord.id);
      setCompareWithId(other?.id || "");
    }
  }, [activeRecord?.id]);

  useEffect(() => {
    if (activeScenario && !activeRecord) {
      setTitle(activeScenario.title);
      setServiceName(activeScenario.serviceName);
      setContext("");
      setFileName(undefined);
      setRawLogs(activeScenario.logs);
      setShowInputPanel(true);
    }
  }, [activeScenario?.id]);

  useEffect(() => {
    if (initialFocusUpload) {
      setShowInputPanel(true);
    }
  }, [initialFocusUpload]);

  const { redactedLogs, redaction } = useMemo(() => {
    if (!autoRedactionEnabled) {
      return { redactedLogs: rawLogs, redaction: { redactedCount: 0, patterns: [] } };
    }
    return redactClientPreview(rawLogs);
  }, [rawLogs, autoRedactionEnabled]);

  const parsedEntries = useMemo(
    () => parseLogs(redactedLogs, serviceName),
    [redactedLogs, serviceName]
  );

  const localClusters = useMemo(() => clusterLogAlerts(parsedEntries), [parsedEntries]);

  const activeClusters =
    activeRecord?.analysis.alertClusters?.length
      ? activeRecord.analysis.alertClusters
      : localClusters;

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(log|txt)$/i.test(file.name)) {
      setApiError({
        message: `Unsupported file "${file.name}". Please upload a .log or .txt file.`,
        code: "UNSUPPORTED_FILE_TYPE",
      });
      onToast("Unsupported file format. Only .log and .txt files are allowed.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setApiError({
        message: `File "${file.name}" (${Math.round(file.size / 1024)}KB) exceeds the 250KB upload limit.`,
        code: "PAYLOAD_TOO_LARGE",
      });
      onToast("File exceeds 250KB size limit.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || "");
      setRawLogs(content);
      setFileName(file.name);
      setApiError(null);
      if (!title.trim() || INCIDENT_SCENARIOS.some((s) => s.title === title)) {
        setTitle(`Log Investigation: ${file.name}`);
      }
      onToast(`Loaded ${file.name} (${content.split(/\r?\n/).length} lines)`);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onToast("Copied to clipboard");
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      onToast("Clipboard access unavailable");
    }
  };

  const runGeminiInvestigation = async () => {
    if (rawLogs.trim().length < 10) {
      setApiError({
        message: "Please enter at least 10 characters of logs before starting.",
        code: "EMPTY_LOGS",
      });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsAnalyzing(true);
    setApiError(null);
    setCompletedStages([]);

    try {
      const res = await fetch("/api/investigations?stream=true", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          logs: autoRedactionEnabled ? redactedLogs : rawLogs,
          incidentTitle: title.trim() || "Untitled Incident Investigation",
          serviceName,
          context: context.trim() || undefined,
          explanationMode: mode,
          fileName,
          autoRedact: autoRedactionEnabled,
        }),
      });

      const contentType = res.headers.get("content-type") || "";
      let finalPayload: { data?: InvestigationApiPayload } | InvestigationApiPayload | null = null;

      if (contentType.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split("\n\n");
          buffer = events.pop() || "";

          for (const evtBlock of events) {
            const lines = evtBlock.split("\n");
            let eventName = "message";
            let dataStr = "";
            for (const line of lines) {
              if (line.startsWith("event:")) eventName = line.slice(6).trim();
              else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;
            const parsed = JSON.parse(dataStr);
            if (eventName === "stage") {
              setCompletedStages((prev) => [...prev, parsed as PipelineStageEvent]);
            } else if (eventName === "result") {
              finalPayload = parsed as { data?: InvestigationApiPayload };
            } else if (eventName === "error") {
              throw Object.assign(
                new Error(parsed?.error?.message || "Gemini investigation failed."),
                { code: parsed?.error?.code }
              );
            }
          }
        }
      } else {
        const jsonBody = await res.json();
        if (!res.ok || jsonBody?.success === false) {
          throw Object.assign(
            new Error(jsonBody?.error?.message || jsonBody?.error || "Gemini investigation failed."),
            { code: jsonBody?.error?.code || jsonBody?.code }
          );
        }
        finalPayload = jsonBody as { data?: InvestigationApiPayload };
      }

      const data =
        finalPayload && "data" in finalPayload && finalPayload.data
          ? finalPayload.data
          : (finalPayload as InvestigationApiPayload | null);
      if (!data || !data.analysis) {
        throw new Error("Incomplete investigation payload returned by server.");
      }

      const newRecord: InvestigationRecord = {
        id: data.investigationId || data.id || `inv-${Date.now()}`,
        title: data.title || title.trim() || "Untitled Incident Investigation",
        serviceName: data.serviceName || serviceName,
        context: context.trim() || undefined,
        createdAt: data.analyzedAt || new Date().toISOString(),
        source: "gemini",
        modelUsed: data.modelUsed,
        scenarioId: activeScenario?.id,
        fileName,
        rawLogs: autoRedactionEnabled ? redactedLogs : rawLogs,
        redaction: data.redaction || redaction,
        analysis: data.analysis,
        pipelineStages: data.pipelineStages || [],
        followUpTurns: [],
        verifiedStepIds: [],
        notes: "",
      };

      onInvestigationComplete(newRecord);
      setShowInputPanel(false);
      onToast(`AI investigation complete (${data.modelUsed || "Gemini"})`);
    } catch (err: unknown) {
      if ((err as Error)?.name === "AbortError") return;
      const e = err as Error & { code?: string };
      setApiError({
        message: e.message || "Unable to reach Gemini investigation service.",
        code: e.code,
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const runExplicitOfflineFallback = () => {
    const analysis = runOfflineHeuristicFallback(
      autoRedactionEnabled ? redactedLogs : rawLogs,
      title,
      serviceName
    );
    const fallbackRecord: InvestigationRecord = {
      id: `inv-offline-${Date.now()}`,
      title: title.trim() || "Offline Log Scan",
      serviceName,
      context: context.trim() || undefined,
      createdAt: new Date().toISOString(),
      source: "offline-heuristic",
      scenarioId: activeScenario?.id,
      fileName,
      rawLogs: autoRedactionEnabled ? redactedLogs : rawLogs,
      redaction,
      analysis,
      notes: "",
    };
    setApiError(null);
    onInvestigationComplete(fallbackRecord);
    setShowInputPanel(false);
    onToast("Completed offline heuristic log scan");
  };

  const replayStages = activeScenario?.recordedReplay || [];
  useEffect(() => {
    if (replayIndex === null) return;
    if (replayIndex >= replayStages.length) {
      return;
    }
    const stage = replayStages[replayIndex];
    setHighlightedLines(stage.highlightedLineNumbers);
    const timer = window.setTimeout(() => {
      if (replayIndex + 1 < replayStages.length) {
        setReplayIndex(replayIndex + 1);
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [replayIndex, replayStages]);

  const analysis = activeRecord?.analysis;
  const verifiedSet = useMemo(
    () => new Set(activeRecord?.verifiedStepIds || []),
    [activeRecord?.verifiedStepIds]
  );

  const jumpToLogLine = (lineNumber: number) => {
    setHighlightedLines([lineNumber]);
    setJumpNonce((n) => n + 1);
    window.setTimeout(() => {
      const el = document.getElementById(`log-line-${lineNumber}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 40);
  };

  const askFollowUpQuestion = async (questionOverride?: string) => {
    if (!activeRecord || !analysis) return;
    const q = (questionOverride ?? followUpInput).trim();
    if (q.length < 3) {
      setFollowUpError("Enter a follow-up question of at least 3 characters.");
      return;
    }

    setIsAskingFollowUp(true);
    setFollowUpError(null);

    try {
      const res = await fetch("/api/investigations/followup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          investigationId: !activeRecord.id.startsWith("inv-offline-") ? activeRecord.id : undefined,
          question: q,
          explanationMode: mode,
          logs: activeRecord.rawLogs,
          title: activeRecord.title,
          serviceName: activeRecord.serviceName,
          analysis: activeRecord.analysis,
          history: followUpTurns.map((t) => ({ question: t.question, answer: t.answer })),
        }),
      });
      const payload = await res.json();
      if (!res.ok || payload?.success === false) {
        throw new Error(payload?.error?.message || "Failed to answer follow-up question.");
      }

      const turn = payload.data as FollowUpTurn;
      const updatedTurns = [...followUpTurns, turn];
      setFollowUpTurns(updatedTurns);
      onUpdateFollowUpTurns?.(activeRecord.id, updatedTurns);
      if (!questionOverride) setFollowUpInput("");
    } catch (err) {
      setFollowUpError(err instanceof Error ? err.message : "Follow-up query failed.");
    } finally {
      setIsAskingFollowUp(false);
    }
  };

  const renderRecommendationCard = (rec: RecommendationItem, isMutation: boolean) => {
    const isChecked = !isMutation && verifiedSet.has(rec.id);
    return (
      <div
        key={rec.id}
        className={`rounded-lg border p-3.5 transition-colors ${
          isChecked
            ? "border-[#22C55E]/50 bg-[#22C55E]/6"
            : "border-[var(--ns-border)] bg-[var(--ns-bg-secondary)]"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`font-mono font-semibold ${
                rec.priority === "P0"
                  ? "text-[#F43F5E]"
                  : rec.priority === "P1"
                  ? "text-[#F59E0B]"
                  : "text-[var(--ns-accent)]"
              }`}
            >
              {rec.priority}
            </span>
            <span aria-hidden="true" className="text-[var(--ns-muted)]">
              ·
            </span>
            <span
              className={
                isMutation
                  ? "font-medium text-[#F59E0B]"
                  : "font-medium text-[#16A34A] dark:text-[#22C55E]"
              }
            >
              {isMutation ? "Change Requires Approval" : "Safe Diagnostic Check"}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {!isMutation && activeRecord && onToggleVerifiedStep && (
              <button
                type="button"
                onClick={() => onToggleVerifiedStep(activeRecord.id, rec.id)}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  isChecked
                    ? "border-[#22C55E] bg-[#22C55E]/15 text-[#16A34A] dark:text-[#22C55E]"
                    : "border-[var(--ns-border)] bg-[var(--ns-surface)] text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
                }`}
              >
                <Check className="h-3 w-3" />
                {isChecked ? "Verified" : "Mark Verified"}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                handleCopy(
                  rec.id,
                  `${rec.action}\nWhy it matters: ${rec.whyItMatters}\nVerification: ${rec.verificationMethod}`
                )
              }
              className="inline-flex items-center gap-1 rounded border border-[var(--ns-border)] bg-[var(--ns-surface)] px-2 py-1 text-[11px] text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
            >
              {copiedId === rec.id ? (
                <Check className="h-3 w-3 text-[#22C55E]" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              Copy
            </button>
          </div>
        </div>

        <div className="mt-2 text-sm font-semibold text-[var(--ns-text)]">{rec.action}</div>
        <p className="mt-1 text-xs leading-relaxed text-[var(--ns-muted)]">
          <strong className="text-[var(--ns-text)]">Why it matters:</strong> {rec.whyItMatters}
        </p>
        <div className="mt-2 grid grid-cols-1 gap-1.5 border-t border-[var(--ns-border)] pt-2 text-[11px] text-[var(--ns-muted)]">
          <div>
            <strong>Evidence:</strong> {rec.supportingEvidence}
          </div>
          <div>
            <strong>Verify via:</strong> {rec.verificationMethod}
          </div>
          {rec.riskNote && (
            <div className="text-[#F59E0B]">
              <strong>Risk note:</strong> {rec.riskNote}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Top Action & Simulator Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-4 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ns-muted)]">
            <span>NORTHSTAR Investigation Workspace</span>
            {activeScenario && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[var(--ns-accent)]">
                  DEMO Scenario: {activeScenario.shortName}
                </span>
              </>
            )}
          </div>
          <h1 className="mt-0.5 font-display text-xl font-bold text-[var(--ns-text)]">
            {title || "New Incident Investigation"}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-[var(--ns-bg-secondary)] p-1">
            <button
              type="button"
              onClick={() => setMode("developer")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === "developer"
                  ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                  : "text-[var(--ns-muted)]"
              }`}
            >
              Developer Mode
            </button>
            <button
              type="button"
              onClick={() => setMode("simple")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === "simple"
                  ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                  : "text-[var(--ns-muted)]"
              }`}
            >
              Simple Mode
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowInputPanel(!showInputPanel)}
            className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-2 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] whitespace-nowrap"
          >
            {showInputPanel ? "Hide Log Input" : "Edit / Upload Logs"}
          </button>

          <button
            type="button"
            onClick={runGeminiInvestigation}
            disabled={isAnalyzing}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--ns-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)] disabled:opacity-60 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isAnalyzing ? "Investigating..." : "Run AI Investigation"}
          </button>
        </div>
      </div>

      {/* Collapsible Input & Incident Simulator Drawer */}
      {showInputPanel && (
        <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ns-border)] pb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--ns-text)]">
                Submit Logs or Simulate Incident
              </h2>
              <p className="text-xs text-[var(--ns-muted)]">
                Paste raw application logs, upload a .log/.txt file, or trigger a DEMO outage.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[var(--ns-muted)]">DEMO Simulator:</span>
              {INCIDENT_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    onStartScenario(sc.id);
                    setTitle(sc.title);
                    setServiceName(sc.serviceName);
                    setRawLogs(sc.logs);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeScenario?.id === sc.id
                      ? "border-[var(--ns-accent)] bg-[var(--ns-accent-soft)] text-[var(--ns-accent)]"
                      : "border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
                  }`}
                >
                  <Play className="h-3 w-3" />
                  {sc.shortName}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-6">
              <label className="block text-xs font-medium text-[var(--ns-text)]">
                Incident Title (optional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Checkout API 503 Spike"
                className="mt-1.5 w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] px-3 py-2 text-sm text-[var(--ns-text)] focus:border-[var(--ns-accent)] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[var(--ns-text)]">
                Affected Service
              </label>
              <select
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] px-3 py-2 text-sm text-[var(--ns-text)] focus:border-[var(--ns-accent)] focus:outline-none"
              >
                {[
                  "API Gateway",
                  "Authentication Service",
                  "Database",
                  "Cache",
                  "Payment Service",
                  "Frontend",
                  "Backend",
                  "Other / Multi-Service",
                ].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end md:col-span-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".log,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-4 py-2 text-sm font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
              >
                <FileUp className="h-4 w-4" />
                Upload .log / .txt
              </button>
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-xs font-medium text-[var(--ns-text)]">
              Optional Context (e.g., recent deployment, traffic spike, maintenance window)
            </label>
            <input
              type="text"
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="e.g., Deployed v2.14.0 ledger batch job 5 minutes prior to error spike"
              className="mt-1.5 w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] px-3 py-2 text-xs text-[var(--ns-text)] focus:border-[var(--ns-accent)] focus:outline-none"
            />
          </div>

          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-[var(--ns-text)]">Raw Incident Logs</label>
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ns-muted)]">
                <Lock className="h-3.5 w-3.5 text-[#22C55E]" />
                {autoRedactionEnabled
                  ? redaction.redactedCount > 0
                    ? `${redaction.redactedCount} sensitive credential(s) redacted prior to AI submission`
                    : "Best-effort secret redaction active (passwords, API keys, Bearer tokens)"
                  : "Secret redaction disabled in Settings — avoid pasting production credentials"}
              </span>
            </div>
            <textarea
              rows={7}
              value={rawLogs}
              onChange={(e) => {
                setRawLogs(e.target.value);
                setFileName(undefined);
              }}
              placeholder="Paste raw logs, stack traces, or Kubernetes pod output here..."
              className="mt-1.5 w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] p-3 font-mono text-xs leading-relaxed text-[var(--ns-text)] focus:border-[var(--ns-accent)] focus:outline-none"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[var(--ns-muted)]">
              Warning: Logs may still contain sensitive custom tokens. Redaction is best-effort;
              unredacted logs are never permanently persisted.
            </p>
            <button
              type="button"
              onClick={runGeminiInvestigation}
              disabled={isAnalyzing}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--ns-accent)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)] disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {isAnalyzing ? "Running Gemini Analysis..." : "Analyze Logs with NORTHSTAR"}
            </button>
          </div>
        </div>
      )}

      {/* Three-Panel Investigation Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT PANEL */}
        <div className="lg:col-span-4">
          <LogViewer
            entries={parsedEntries}
            clusters={activeClusters}
            highlightedLines={highlightedLines}
            onSelectLine={(ln) => setHighlightedLines([ln])}
            jumpNonce={jumpNonce}
          />
        </div>

        {/* CENTER PANEL */}
        <div className="space-y-5 lg:col-span-5">
          {isAnalyzing && (
            <div className="rounded-xl border border-[var(--ns-accent)]/40 bg-[var(--ns-surface)] p-6">
              <div className="flex items-center gap-3 text-sm font-semibold text-[var(--ns-text)]">
                <NorthstarLogo size={24} className="animate-spin motion-reduce:animate-none" />
                <span>NORTHSTAR Live Investigation Pipeline</span>
              </div>
              <div className="mt-4 space-y-2.5">
                {completedStages.length === 0 ? (
                  <div className="text-xs text-[var(--ns-muted)]">
                    Connecting to backend pipeline &amp; validating request...
                  </div>
                ) : (
                  completedStages.map((st, idx) => (
                    <div
                      key={`${st.stage}-${idx}`}
                      className="flex items-center justify-between gap-2 text-xs text-[#16A34A] dark:text-[#22C55E]"
                    >
                      <span className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
                        <span>{st.label}</span>
                      </span>
                      <span className="font-mono text-[10px] text-[var(--ns-muted)]">
                        {new Date(st.completedAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
                {completedStages.length > 0 &&
                  !completedStages.some((s) => s.stage === "gemini_analyzed") && (
                    <div className="flex items-center gap-2 text-xs font-medium text-[var(--ns-accent)]">
                      <Sparkles className="h-4 w-4 shrink-0" />
                      <span>Running Gemini structured root-cause reasoning...</span>
                    </div>
                  )}
              </div>
            </div>
          )}

          {apiError && !isAnalyzing && (
            <div className="rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/8 p-5">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#F43F5E]" />
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ns-text)]">
                    AI Analysis Unavailable ({apiError.code || "Error"})
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ns-muted)]">
                    {apiError.message}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={runGeminiInvestigation}
                      className="rounded-lg bg-[var(--ns-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)]"
                    >
                      Retry Gemini Analysis
                    </button>
                    <button
                      type="button"
                      onClick={runExplicitOfflineFallback}
                      className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ns-text)]"
                    >
                      Run Offline Heuristic Log Parser (No AI)
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!analysis && !isAnalyzing && !apiError && (
            <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-8 text-center">
              <div className="mx-auto flex justify-center">
                <NorthstarLogo size={40} />
              </div>
              <h3 className="mt-3 text-base font-semibold text-[var(--ns-text)]">
                Ready to Find Your Signal
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--ns-muted)]">
                Your logs are parsed and clustered on the left. Click{" "}
                <strong className="text-[var(--ns-text)]">Run AI Investigation</strong> to generate
                evidence-anchored root-cause hypotheses, severity, impact, and safe next steps.
              </p>
              <button
                type="button"
                onClick={runGeminiInvestigation}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[var(--ns-accent)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)]"
              >
                <Sparkles className="h-4 w-4" />
                Run AI Investigation
              </button>
            </div>
          )}

          {analysis && !isAnalyzing && (
            <>
              {/* 1. Incident Summary + 5. Confidence Level + 7. Impact */}
              <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ns-border)] pb-3">
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        analysis.incidentSeverity === "Critical"
                          ? "text-[#F43F5E]"
                          : analysis.incidentSeverity === "High"
                          ? "text-[#F59E0B]"
                          : "text-[var(--ns-accent)]"
                      }`}
                    >
                      {analysis.incidentSeverity} Severity
                    </span>
                    <span aria-hidden="true" className="text-[var(--ns-muted)]">
                      ·
                    </span>
                    <span className="font-mono text-[var(--ns-muted)]">
                      Confidence: {analysis.confidenceLevel} ({analysis.confidenceScore}%)
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[var(--ns-accent)]">
                    {mode === "developer" ? "Developer Mode" : "Simple Mode"}
                  </span>
                </div>

                <h3 className="mt-4 text-sm font-semibold text-[var(--ns-text)]">
                  1. Incident Summary
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--ns-text)]">
                  {mode === "developer"
                    ? analysis.executiveSummaryDeveloper
                    : analysis.executiveSummarySimple}
                </p>

                <div className="mt-4 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3 text-xs text-[var(--ns-muted)]">
                  <strong className="text-[var(--ns-text)]">
                    5. Confidence Level ({analysis.confidenceLevel} · {analysis.confidenceScore}%):
                  </strong>{" "}
                  {analysis.confidenceRationale}
                </div>

                <div className="mt-4 border-t border-[var(--ns-border)] pt-3">
                  <div className="text-xs font-semibold text-[var(--ns-text)]">
                    7. Business / Technical Impact
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ns-muted)]">
                    {mode === "developer"
                      ? analysis.potentialBusinessImpactDeveloper
                      : analysis.potentialBusinessImpactSimple}
                  </p>
                </div>
              </div>

              {/* 2. Observed Symptoms & 3. Evidence from Logs */}
              <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
                <h3 className="text-sm font-semibold text-[var(--ns-text)]">
                  2. Observed Symptoms &amp; 3. Evidence from Logs
                </h3>
                <p className="mt-0.5 text-xs text-[var(--ns-muted)]">
                  Confirmed directly from submitted log lines. Click any line reference to highlight
                  it in the Log Inspector.
                </p>

                <ul className="mt-3 space-y-1.5 text-xs text-[var(--ns-text)]">
                  {analysis.observedSymptoms.map((sym, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
                      <span>{sym}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 space-y-2.5">
                  {analysis.evidenceFromLogs.map((ev, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => jumpToLogLine(ev.lineNumber)}
                          className="font-mono font-semibold text-[var(--ns-accent)] hover:underline"
                        >
                          Line {ev.lineNumber} · {ev.timestamp}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(`ev-${i}`, ev.excerpt)}
                          className="text-[11px] text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
                        >
                          {copiedId === `ev-${i}` ? "Copied" : "Copy line"}
                        </button>
                      </div>
                      <pre className="mt-1.5 overflow-x-auto rounded bg-[#080D18] px-2.5 py-1.5 font-mono text-[11px] text-slate-200">
                        {ev.excerpt}
                      </pre>
                      <p className="mt-2 text-xs text-[var(--ns-text)]">{ev.observation}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--ns-muted)]">
                        Significance: {ev.significance}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4. Root Cause Hypotheses */}
              <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[var(--ns-text)]">
                    4. Root Cause Hypotheses
                  </h3>
                  <span className="text-[11px] font-medium text-[#7C3AED] dark:text-[#A78BFA]">
                    Unverified Hypothesis — Not Confirmed Root Cause
                  </span>
                </div>
                <div className="mt-3 space-y-3">
                  {analysis.rootCauseHypotheses.map((hyp, i) => (
                    <div
                      key={hyp.id || i}
                      className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--ns-text)]">
                          H{i + 1}: {hyp.title}
                        </span>
                        <span className="font-mono text-[#7C3AED] dark:text-[#A78BFA]">
                          {hyp.likelihood} Likelihood
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-[var(--ns-text)]">
                        {mode === "developer" ? hyp.developerExplanation : hyp.simpleExplanation}
                      </p>
                      <div className="mt-2.5 space-y-1 border-t border-[var(--ns-border)] pt-2 text-[11px] text-[var(--ns-muted)]">
                        <div>
                          <strong>Supporting evidence:</strong> {hyp.supportingEvidence.join(" · ")}
                        </div>
                        {hyp.contradictingEvidence && hyp.contradictingEvidence.length > 0 && (
                          <div>
                            <strong>Contradicting evidence:</strong>{" "}
                            {hyp.contradictingEvidence.join(" · ")}
                          </div>
                        )}
                        <div>
                          <strong>Counter-evidence / gaps:</strong> {hyp.counterEvidenceOrGaps}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 9. Missing Information */}
              <div className="rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/8 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#D97706] dark:text-[#F59E0B]">
                  <HelpCircle className="h-4 w-4" />
                  9. Missing Information &amp; Diagnostic Gaps
                </div>
                <ul className="mt-2 space-y-1 text-xs text-[var(--ns-text)]">
                  {analysis.missingInformation.map((m, i) => (
                    <li key={i}>• {m}</li>
                  ))}
                </ul>
              </div>

              {/* 8. Recommended Next Steps */}
              <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ns-text)]">
                  <Wrench className="h-4 w-4 text-[var(--ns-accent)]" />
                  8. Recommended Next Steps (Safe Diagnostic Checks)
                </div>
                <div className="mt-3 space-y-2.5">
                  {analysis.recommendedInvestigationSteps.map((step) =>
                    renderRecommendationCard(step, false)
                  )}
                </div>

                <div className="mt-6 flex items-center gap-2 border-t border-[var(--ns-border)] pt-5 text-sm font-semibold text-[var(--ns-text)]">
                  <ShieldAlert className="h-4 w-4 text-[#F59E0B]" />
                  Potential Remediation Suggestions (Require Human Approval)
                </div>
                <div className="mt-3 space-y-2.5">
                  {analysis.safeRemediationSuggestions.map((rem) =>
                    renderRecommendationCard(rem, true)
                  )}
                </div>
              </div>

              {/* Follow-Up Investigation Q&A */}
              <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ns-text)]">
                    <MessageSquare className="h-4 w-4 text-[var(--ns-accent)]" />
                    Ask NORTHSTAR About This Incident
                  </div>
                  <span className="text-[11px] text-[var(--ns-muted)]">
                    Evidence-grounded follow-up ({mode === "simple" ? "Simple" : "Developer"} Mode)
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {[
                    "Why do you suspect this root cause?",
                    "Which log line supports this?",
                    "What evidence contradicts this hypothesis?",
                    "What should I investigate next?",
                    "How can I verify this issue is resolved?",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={isAskingFollowUp}
                      onClick={() => askFollowUpQuestion(preset)}
                      className="rounded-md border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-2.5 py-1 text-[11px] font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] disabled:opacity-50"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                {followUpTurns.length > 0 && (
                  <div className="mt-4 space-y-3 border-t border-[var(--ns-border)] pt-4">
                    {followUpTurns.map((turn, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3.5 text-xs"
                      >
                        <div className="font-semibold text-[var(--ns-text)]">Q: {turn.question}</div>
                        <p className="mt-1.5 leading-relaxed text-[var(--ns-text)]">{turn.answer}</p>
                        {turn.citedLines.length > 0 && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="text-[11px] text-[var(--ns-muted)]">Evidence:</span>
                            {turn.citedLines.map((c) => (
                              <button
                                key={c.lineNumber}
                                type="button"
                                onClick={() => jumpToLogLine(c.lineNumber)}
                                className="font-mono text-[11px] font-semibold text-[var(--ns-accent)] hover:underline"
                                title={c.relevance}
                              >
                                Line {c.lineNumber}
                              </button>
                            ))}
                          </div>
                        )}
                        <p className="mt-1.5 text-[11px] text-[var(--ns-muted)]">
                          Uncertainty note: {turn.uncertaintyNote}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {followUpError && (
                  <p className="mt-3 text-xs text-[#F43F5E]">{followUpError}</p>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void askFollowUpQuestion();
                  }}
                  className="mt-3 flex gap-2"
                >
                  <input
                    type="text"
                    value={followUpInput}
                    onChange={(e) => setFollowUpInput(e.target.value)}
                    placeholder="Ask a follow-up question about logs, hypotheses, or verification..."
                    className="flex-1 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] px-3 py-2 text-xs text-[var(--ns-text)] focus:border-[var(--ns-accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void askFollowUpQuestion()}
                    disabled={isAskingFollowUp || followUpInput.trim().length < 3}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ns-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {isAskingFollowUp ? "Thinking..." : "Ask"}
                  </button>
                </form>
              </div>

              {/* DEMO Before & After Health Comparison */}
              {activeScenario && (
                <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--ns-text)]">
                      Before &amp; After Health Comparison
                    </h3>
                    <span className="font-mono text-[11px] text-[var(--ns-accent)]">
                      DEMO Recovery Preview
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--ns-muted)]">
                    DEMO projection showing simulated recovery if the proposed resolution is applied.
                    No real production server was modified.
                  </p>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-[#F43F5E]/30 bg-[#F43F5E]/8 p-3.5">
                      <div className="text-xs font-semibold text-[#F43F5E]">
                        Before Investigation (DEMO Outage)
                      </div>
                      <div className="mt-2 space-y-1 font-mono text-xs text-[var(--ns-text)] tabular-nums">
                        <div>Error Rate: {activeScenario.beforeAfter.beforeInvestigation.errorRate}</div>
                        <div>p99 Latency: {activeScenario.beforeAfter.beforeInvestigation.p99Latency}</div>
                        <div>Active Alerts: {activeScenario.beforeAfter.beforeInvestigation.activeAlerts}</div>
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/8 p-3.5">
                      <div className="text-xs font-semibold text-[#16A34A] dark:text-[#22C55E]">
                        Simulated Recovery State (DEMO)
                      </div>
                      <div className="mt-2 space-y-1 font-mono text-xs text-[var(--ns-text)] tabular-nums">
                        <div>Error Rate: {activeScenario.beforeAfter.simulatedRecovery.errorRate}</div>
                        <div>p99 Latency: {activeScenario.beforeAfter.simulatedRecovery.p99Latency}</div>
                        <div>Active Alerts: {activeScenario.beforeAfter.simulatedRecovery.activeAlerts}</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Session Incident Comparison (only rendered when 2+ real investigations exist in session) */}
              {allInvestigations.length >= 2 && activeRecord && (() => {
                const otherRuns = allInvestigations.filter((inv) => inv.id !== activeRecord.id);
                const compared =
                  otherRuns.find((inv) => inv.id === compareWithId) || otherRuns[0];
                if (!compared) return null;
                return (
                  <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ns-border)] pb-3">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ns-text)]">
                        <GitCompare className="h-4 w-4 text-[var(--ns-accent)]" />
                        Session Incident Comparison
                      </div>
                      <select
                        value={compared.id}
                        onChange={(e) => setCompareWithId(e.target.value)}
                        aria-label="Select investigation to compare"
                        className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] px-2.5 py-1 text-xs text-[var(--ns-text)]"
                      >
                        {otherRuns.map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            vs. {inv.title.slice(0, 38)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                      <div className="rounded-lg border border-[var(--ns-accent)]/40 bg-[var(--ns-bg-secondary)] p-3">
                        <div className="font-semibold text-[var(--ns-accent)]">Current Run</div>
                        <div className="mt-1 truncate font-medium text-[var(--ns-text)]">
                          {activeRecord.title}
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[var(--ns-muted)] tabular-nums">
                          {analysis.incidentSeverity} · {analysis.confidenceScore}% conf ·{" "}
                          {analysis.affectedServices.length} services
                        </div>
                      </div>
                      <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[var(--ns-muted)]">Prior Run</span>
                          {onSelectInvestigation && (
                            <button
                              type="button"
                              onClick={() => onSelectInvestigation(compared.id)}
                              className="text-[11px] font-medium text-[var(--ns-accent)] hover:underline"
                            >
                              Switch
                            </button>
                          )}
                        </div>
                        <div className="mt-1 truncate font-medium text-[var(--ns-text)]">
                          {compared.title}
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[var(--ns-muted)] tabular-nums">
                          {compared.analysis.incidentSeverity} · {compared.analysis.confidenceScore}% conf ·{" "}
                          {compared.analysis.affectedServices.length} services
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </div>

        {/* RIGHT PANEL */}
        <div className="space-y-5 lg:col-span-3">
          {/* 6. Affected Services */}
          <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-4">
            <h3 className="text-sm font-semibold text-[var(--ns-text)]">6. Affected Services</h3>
            {analysis ? (
              <div className="mt-3 space-y-2.5">
                {analysis.affectedServices.map((svc) => (
                  <div
                    key={svc.name}
                    className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ns-text)]">{svc.name}</span>
                      <span
                        className={`font-medium ${
                          svc.impactLevel === "Affected"
                            ? "text-[#F43F5E]"
                            : svc.impactLevel === "Degraded"
                            ? "text-[#F59E0B]"
                            : "text-[var(--ns-accent)]"
                        }`}
                      >
                        {svc.impactLevel}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--ns-muted)]">
                      {svc.roleInIncident}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-[var(--ns-muted)]">
                Primary service context: <strong>{serviceName}</strong>. Run investigation to map
                affected dependencies.
              </p>
            )}

            <button
              type="button"
              onClick={() => onNavigate("system-map")}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-2 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
            >
              <Map className="h-3.5 w-3.5 text-[var(--ns-accent)]" />
              Inspect Interactive Topology Map
            </button>
          </div>

          {/* 10. Incident Timeline */}
          <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--ns-text)]">10. Incident Timeline</h3>
              {replayStages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setReplayIndex(replayIndex !== null ? null : 0)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-2 py-1 text-[11px] font-medium text-[var(--ns-accent)] hover:border-[var(--ns-accent)]"
                >
                  {replayIndex !== null ? (
                    <>
                      <RotateCcw className="h-3 w-3" /> Reset Replay
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3" /> Replay Demo
                    </>
                  )}
                </button>
              )}
            </div>

            {replayIndex !== null && replayStages[replayIndex] && (
              <div className="mt-3 rounded-lg border border-[var(--ns-accent)]/40 bg-[var(--ns-accent-soft)] p-3 text-xs">
                <div className="font-mono text-[11px] font-semibold text-[var(--ns-accent)]">
                  DEMO Stage {replayIndex + 1}/{replayStages.length} ·{" "}
                  {replayStages[replayIndex].timestamp}
                </div>
                <div className="mt-1 font-semibold text-[var(--ns-text)]">
                  {replayStages[replayIndex].label}
                </div>
                <p className="mt-1 text-[var(--ns-muted)]">{replayStages[replayIndex].detail}</p>
              </div>
            )}

            {analysis?.investigationTimeline?.length ? (
              <div className="mt-3 divide-y divide-[var(--ns-border)]">
                {analysis.investigationTimeline.map((item, idx) => (
                  <div key={idx} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[11px] text-[var(--ns-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3 w-3" />
                        <span>{item.timestamp}</span>
                      </span>
                      {item.evidenceLineNumber && (
                        <button
                          type="button"
                          onClick={() => jumpToLogLine(item.evidenceLineNumber!)}
                          className="font-semibold text-[var(--ns-accent)] hover:underline"
                        >
                          Line {item.evidenceLineNumber}
                        </button>
                      )}
                    </div>
                    <div className="mt-0.5 font-semibold text-[var(--ns-text)]">
                      {item.stage}: {item.title}
                    </div>
                    {(item.service || item.severity) && (
                      <div className="mt-0.5 text-[11px] text-[var(--ns-muted)]">
                        {item.service || "System"}
                        {item.severity ? ` · ${item.severity}` : ""}
                      </div>
                    )}
                    <p className="mt-0.5 text-[var(--ns-muted)]">{item.detail}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-[var(--ns-muted)]">
                Chronological timeline events will appear here after analysis.
              </p>
            )}
          </div>

          {/* Quick Actions */}
          <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-4">
            <h3 className="text-sm font-semibold text-[var(--ns-text)]">Quick Actions</h3>
            <div className="mt-3 space-y-2">
              <button
                type="button"
                disabled={!analysis}
                onClick={() => onNavigate("reports")}
                className="flex w-full items-center justify-between rounded-lg bg-[var(--ns-accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)] disabled:opacity-40"
              >
                <span className="flex items-center gap-2">
                  <FileText className="h-3.5 w-3.5" />
                  Generate Smart Report
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!analysis}
                onClick={() =>
                  analysis &&
                  handleCopy(
                    "exec-brief",
                    `${title}\nSeverity: ${analysis.incidentSeverity}\nSummary: ${
                      mode === "developer"
                        ? analysis.executiveSummaryDeveloper
                        : analysis.executiveSummarySimple
                    }`
                  )
                }
                className="flex w-full items-center justify-between rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-2 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] disabled:opacity-40"
              >
                <span className="flex items-center gap-2">
                  <Copy className="h-3.5 w-3.5" />
                  Copy Executive Brief
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
