import { useState } from "react";
import { Check, Copy, Download, Printer, Sparkles } from "lucide-react";
import { AppPage, InvestigationRecord } from "../types/sentinel";
import { buildMarkdownReport, buildTxtReport } from "../utils/logParser";
import { CompassEmptyIllustration } from "./CustomVisuals";

interface ReportsPageProps {
  investigations: InvestigationRecord[];
  activeRecordId: string | null;
  onSelectRecord: (id: string) => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onStartScenarioDemo: (scenarioId: string) => void;
  onNavigate: (page: AppPage) => void;
  onToast: (msg: string) => void;
}

export function ReportsPage({
  investigations,
  activeRecordId,
  onSelectRecord,
  onUpdateNotes,
  onStartScenarioDemo,
  onNavigate,
  onToast,
}: ReportsPageProps) {
  const [copied, setCopied] = useState(false);

  const selectedRecord =
    investigations.find((r) => r.id === activeRecordId) || investigations[0] || null;

  const handleCopyReport = async () => {
    if (!selectedRecord) return;
    try {
      await navigator.clipboard.writeText(buildMarkdownReport(selectedRecord));
      setCopied(true);
      onToast("Markdown report copied to clipboard");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast("Clipboard unavailable");
    }
  };

  const handleDownloadBundle = () => {
    if (investigations.length === 0) return;
    const bundle = {
      product: "NORTHSTAR",
      bundleType: "investigation-analysis-backup",
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      investigationCount: investigations.length,
      rawLogsIncluded: false,
      privacyNote: "Raw log contents are intentionally excluded from this backup. Analysis, evidence excerpts, notes, and follow-up answers may still contain sensitive operational information; store this file securely.",
      investigations: investigations.map((record) => {
        const { rawLogs: _excludedRawLogs, ...safeRecord } = record;
        return safeRecord;
      }),
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `northstar-investigation-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast("Investigation analysis backup downloaded (raw logs excluded)");
  };

  const handleDownload = (format: "md" | "txt") => {
    if (!selectedRecord) return;
    const content =
      format === "md"
        ? buildMarkdownReport(selectedRecord)
        : buildTxtReport(selectedRecord);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = selectedRecord.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    a.href = url;
    a.download = `northstar-report-${slug || "incident"}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast(`Downloaded .${format} incident report`);
  };

  if (!selectedRecord) {
    return (
      <div className="mx-auto max-w-3xl py-16 text-center">
        <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-10">
          <CompassEmptyIllustration label="No incident reports generated in this session yet." />
          <h1 className="mt-2 font-display text-xl font-bold text-[var(--ns-text)]">
            Generate Your First Incident Report
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--ns-muted)]">
            Run an AI investigation on your logs or launch a DEMO incident scenario first, then
            copy, download (.md / .txt), or print the structured post-incident report here.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onStartScenarioDemo("db-connection-failure")}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--ns-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Run Demo Scenario
            </button>
            <button
              type="button"
              onClick={() => onNavigate("investigate")}
              className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-4 py-2 text-xs font-medium text-[var(--ns-text)]"
            >
              Go to Investigate Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { analysis } = selectedRecord;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="no-print flex flex-col justify-between gap-4 rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor="report-investigation-select"
            className="text-xs font-medium text-[var(--ns-muted)]"
          >
            Investigation:
          </label>
          <select
            id="report-investigation-select"
            value={selectedRecord.id}
            onChange={(e) => onSelectRecord(e.target.value)}
            className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ns-text)]"
          >
            {investigations.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.title} ({inv.analysis.incidentSeverity})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadBundle}
            disabled={investigations.length === 0}
            title="Export all investigation analyses without raw log contents"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--ns-accent)]/40 bg-[var(--ns-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--ns-accent)] hover:border-[var(--ns-accent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export Backup ({investigations.length})
          </button>
          <button
            type="button"
            onClick={handleCopyReport}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#22C55E]" /> : <Copy className="h-3.5 w-3.5" />}
            Copy Report
          </button>
          <button
            type="button"
            onClick={() => handleDownload("md")}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
          >
            <Download className="h-3.5 w-3.5" />
            Download Markdown
          </button>
          <button
            type="button"
            onClick={() => handleDownload("txt")}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
          >
            <Download className="h-3.5 w-3.5" />
            Download TXT
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--ns-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)]"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Report
          </button>
        </div>
      </div>

      <p className="no-print -mt-3 text-[11px] leading-relaxed text-[var(--ns-muted)]">
        Backup exports include analysis, verified evidence excerpts, notes, and follow-up answers. Raw log contents are excluded by default; exported evidence may still contain sensitive details.
      </p>

      <article className="print-container space-y-6 rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-6 sm:p-10">
        <header className="border-b border-[var(--ns-border)] pb-6">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-[var(--ns-muted)]">
            <span>NORTHSTAR INCIDENT REPORT</span>
            <span>·</span>
            <span>{new Date(selectedRecord.createdAt).toLocaleString()}</span>
            <span>·</span>
            <span>Primary Service: {selectedRecord.serviceName}</span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold text-[var(--ns-text)]">
            {selectedRecord.title}
          </h1>
          <div className="mt-3 flex flex-wrap gap-6 text-xs">
            <span>
              <strong>Severity:</strong>{" "}
              <span
                className={
                  analysis.incidentSeverity === "Critical"
                    ? "font-semibold text-[#F43F5E]"
                    : "font-semibold text-[#F59E0B]"
                }
              >
                {analysis.incidentSeverity}
              </span>
            </span>
            <span>
              <strong>Confidence:</strong> {analysis.confidenceLevel} ({analysis.confidenceScore}%)
            </span>
            <span>
              <strong>Engine:</strong>{" "}
              {selectedRecord.source === "gemini" ? "NORTHSTAR (Gemini)" : selectedRecord.source}
            </span>
          </div>
        </header>

        <section>
          <h2 className="text-base font-semibold text-[var(--ns-text)]">1. Incident Summary</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ns-text)]">
            {analysis.executiveSummaryDeveloper}
          </p>
          <p className="mt-2 rounded-lg bg-[var(--ns-bg-secondary)] p-3 text-xs leading-relaxed text-[var(--ns-muted)]">
            <strong>Simple Mode Summary:</strong> {analysis.executiveSummarySimple}
          </p>
        </section>

        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--ns-text)]">
              2. Affected Services &amp; Impact
            </h2>
            <ul className="mt-2 space-y-2 text-xs text-[var(--ns-text)]">
              {analysis.affectedServices.map((svc) => (
                <li key={svc.name}>
                  <strong>{svc.name}</strong> ({svc.impactLevel}): {svc.roleInIncident}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-[var(--ns-muted)]">
              <strong>Impact:</strong> {analysis.potentialBusinessImpactDeveloper}
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-[var(--ns-text)]">3. Timeline</h2>
            <ul className="mt-2 space-y-2 text-xs text-[var(--ns-text)]">
              {analysis.investigationTimeline.map((t, idx) => (
                <li key={idx}>
                  <span className="font-mono text-[var(--ns-muted)]">{t.timestamp}</span>
                  {t.service ? ` [${t.service}]` : ""}
                  {t.severity ? ` (${t.severity})` : ""} —{" "}
                  <strong>{t.stage}:</strong> {t.detail}
                  {t.evidenceLineNumber ? ` (Line ${t.evidenceLineNumber})` : ""}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section>
          <h2 className="text-base font-semibold text-[var(--ns-text)]">4. Evidence</h2>
          <div className="mt-2 space-y-2">
            {analysis.evidenceFromLogs.map((ev, i) => (
              <div
                key={i}
                className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3 text-xs"
              >
                <div className="font-mono font-semibold text-[var(--ns-accent)]">
                  Line {ev.lineNumber} · {ev.timestamp}
                </div>
                <div className="mt-1 font-mono text-[11px] text-[var(--ns-text)]">{ev.excerpt}</div>
                <div className="mt-1 text-[var(--ns-muted)]">{ev.observation}</div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className="text-base font-semibold text-[var(--ns-text)]">
            5. Root Cause Hypotheses (Unconfirmed Until Verified)
          </h2>
          <div className="mt-2 space-y-3">
            {analysis.rootCauseHypotheses.map((h, i) => (
              <div
                key={h.id || i}
                className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3.5 text-xs"
              >
                <div className="font-semibold text-[var(--ns-text)]">
                  Hypothesis {i + 1}: {h.title} ({h.likelihood} Likelihood)
                </div>
                <p className="mt-1 text-[var(--ns-text)]">{h.developerExplanation}</p>
                <p className="mt-1 text-[var(--ns-muted)]">Gaps: {h.counterEvidenceOrGaps}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className="text-base font-semibold text-[var(--ns-text)]">6. Recommended Actions</h2>
          <div className="mt-2 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#16A34A] dark:text-[#22C55E]">
                Safe Diagnostic Steps
              </div>
              {analysis.recommendedInvestigationSteps.map((s) => {
                const isVerified = selectedRecord.verifiedStepIds?.includes(s.id);
                return (
                  <div key={s.id} className="text-xs text-[var(--ns-text)]">
                    • <strong>[{s.priority}]</strong> {s.action} (Verify: {s.verificationMethod})
                    {isVerified && (
                      <span className="ml-1.5 font-mono text-[11px] font-semibold text-[#16A34A] dark:text-[#22C55E]">
                        [Verified]
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#D97706] dark:text-[#F59E0B]">
                Remediation Suggestions (Approval Required)
              </div>
              {analysis.safeRemediationSuggestions.map((r) => (
                <div key={r.id} className="text-xs text-[var(--ns-text)]">
                  • <strong>[{r.priority}]</strong> {r.action} (Verify: {r.verificationMethod})
                </div>
              ))}
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-base font-semibold text-[var(--ns-text)]">
            7. Engineer Investigation Notes
          </h2>
          <textarea
            rows={4}
            value={selectedRecord.notes}
            onChange={(e) => onUpdateNotes(selectedRecord.id, e.target.value)}
            placeholder="Add post-incident follow-ups, ticket IDs, or verification outcomes..."
            className="no-print mt-2 w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] p-3 text-xs text-[var(--ns-text)] focus:border-[var(--ns-accent)] focus:outline-none"
          />
          <p className="mt-2 hidden text-xs text-slate-800 print:block">
            {selectedRecord.notes || "No additional investigation notes recorded."}
          </p>
        </section>

        {selectedRecord.followUpTurns && selectedRecord.followUpTurns.length > 0 && (
          <section>
            <h2 className="text-base font-semibold text-[var(--ns-text)]">
              8. Follow-Up Investigation Q&amp;A
            </h2>
            <div className="mt-2 space-y-2.5">
              {selectedRecord.followUpTurns.map((turn, idx) => (
                <div
                  key={`${turn.answeredAt}-${idx}`}
                  className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3 text-xs"
                >
                  <div className="font-semibold text-[var(--ns-text)]">
                    Q{idx + 1}: {turn.question}
                  </div>
                  <p className="mt-1 leading-relaxed text-[var(--ns-text)]">{turn.answer}</p>
                  {turn.citedLines.length > 0 && (
                    <div className="mt-1 font-mono text-[11px] text-[var(--ns-accent)]">
                      Cited Lines: {turn.citedLines.map((c) => `Line ${c.lineNumber}`).join(", ")}
                    </div>
                  )}
                  {turn.uncertaintyNote && (
                    <div className="mt-1 text-[11px] text-[var(--ns-muted)]">
                      Uncertainty: {turn.uncertaintyNote}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
