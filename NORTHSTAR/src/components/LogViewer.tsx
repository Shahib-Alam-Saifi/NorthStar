import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Layers, Lock, Search } from "lucide-react";
import { AlertCluster, LogEntry, LogSeverity } from "../types/sentinel";

interface LogViewerProps {
  entries: LogEntry[];
  clusters: AlertCluster[];
  highlightedLines: number[];
  onSelectLine?: (lineNumber: number) => void;
  jumpNonce?: number;
}

export function LogViewer({
  entries,
  clusters,
  highlightedLines,
  onSelectLine,
  jumpNonce,
}: LogViewerProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | LogSeverity>("ALL");
  const [activeTab, setActiveTab] = useState<"logs" | "clusters">("logs");
  const [expandedLine, setExpandedLine] = useState<number | null>(null);

  useEffect(() => {
    if (jumpNonce && highlightedLines.length > 0) {
      setActiveTab("logs");
      setSeverityFilter("ALL");
      setSearchQuery("");
      setExpandedLine(highlightedLines[0]);
    }
  }, [jumpNonce, highlightedLines]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      const matchesSeverity = severityFilter === "ALL" || entry.severity === severityFilter;
      const matchesQuery =
        !q ||
        entry.raw.toLowerCase().includes(q) ||
        entry.service.toLowerCase().includes(q);
      return matchesSeverity && matchesQuery;
    });
  }, [entries, searchQuery, severityFilter]);

  const severityBadgeClass = (sev: LogSeverity) => {
    switch (sev) {
      case "FATAL":
      case "ERROR":
        return "text-[#F43F5E]";
      case "WARN":
        return "text-[#F59E0B]";
      case "DEBUG":
        return "text-[var(--ns-muted)]";
      default:
        return "text-[#16A34A] dark:text-[#22C55E]";
    }
  };

  const clusterTypeColor = (classification: AlertCluster["classification"]) => {
    switch (classification) {
      case "Important Anomaly":
        return "text-[#F43F5E]";
      case "Repeated Error":
        return "text-[#F59E0B]";
      case "Related Error":
        return "text-[#8B5CF6]";
      default:
        return "text-[var(--ns-accent)]";
    }
  };

  return (
    <div className="flex h-full flex-col rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)]">
      {/* Header + Tabs */}
      <div className="border-b border-[var(--ns-border)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--ns-text)]">Log Inspector</h3>
          <div className="flex items-center gap-1 rounded-lg bg-[var(--ns-bg-secondary)] p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab("logs")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                activeTab === "logs"
                  ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                  : "text-[var(--ns-muted)]"
              }`}
            >
              Logs ({entries.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("clusters")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                activeTab === "clusters"
                  ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                  : "text-[var(--ns-muted)]"
              }`}
            >
              <Layers className="h-3 w-3" />
              Clusters ({clusters.length})
            </button>
          </div>
        </div>

        {activeTab === "logs" && (
          <div className="mt-3 space-y-2">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--ns-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter log lines or service..."
                className="w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] py-1.5 pl-8 pr-3 text-xs text-[var(--ns-text)] placeholder-[var(--ns-muted)] focus:border-[var(--ns-accent)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(["ALL", "FATAL", "ERROR", "WARN", "INFO"] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    severityFilter === sev
                      ? "bg-[var(--ns-accent)] text-white"
                      : "bg-[var(--ns-bg-secondary)] text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="max-h-[620px] flex-1 overflow-y-auto p-2">
        {activeTab === "logs" ? (
          filteredEntries.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--ns-muted)]">
              No log lines match your current search or severity filter.
            </div>
          ) : (
            <div className="space-y-1 font-mono text-xs">
              {filteredEntries.map((entry) => {
                const isHighlighted = highlightedLines.includes(entry.lineNumber);
                const isExpanded = expandedLine === entry.lineNumber;
                const isErr = entry.severity === "ERROR" || entry.severity === "FATAL";
                return (
                  <div
                    key={entry.lineNumber}
                    id={`log-line-${entry.lineNumber}`}
                    className={`rounded-lg border transition-colors ${
                      isHighlighted
                        ? "border-[var(--ns-accent)] bg-[var(--ns-accent-soft)]"
                        : isErr
                        ? "border-[#F43F5E]/25 bg-[#F43F5E]/6"
                        : "border-transparent hover:bg-[var(--ns-bg-secondary)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedLine(isExpanded ? null : entry.lineNumber);
                        onSelectLine?.(entry.lineNumber);
                      }}
                      className="flex w-full items-start gap-2 px-2 py-1.5 text-left"
                    >
                      <span className="mt-0.5 shrink-0 text-[var(--ns-muted)]">
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <span className="w-7 shrink-0 text-[var(--ns-muted)] tabular-nums">
                        L{entry.lineNumber}
                      </span>
                      <span className={`w-12 shrink-0 font-semibold ${severityBadgeClass(entry.severity)}`}>
                        {entry.severity}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[var(--ns-text)]">
                        {entry.message}
                      </span>
                      {entry.hasRedactedSecret && (
                        <span title="Sensitive credential redacted" className="mt-0.5 shrink-0">
                          <Lock className="h-3 w-3 text-[#22C55E]" />
                        </span>
                      )}
                    </button>

                    {isExpanded && (
                      <div className="border-t border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-3 py-2 text-[11px]">
                        <div className="flex flex-wrap gap-3 text-[var(--ns-muted)]">
                          <span>Timestamp: {entry.timestamp}</span>
                          <span>Service: {entry.service}</span>
                        </div>
                        <pre className="mt-1.5 whitespace-pre-wrap break-all text-[var(--ns-text)]">
                          {entry.raw}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : clusters.length === 0 ? (
          <div className="py-12 text-center text-xs text-[var(--ns-muted)]">
            No repeated error clusters or anomalies found in these logs.
          </div>
        ) : (
          <div className="space-y-2.5 p-1">
            <p className="px-1 text-xs text-[var(--ns-muted)]">
              Noise reduction groups repeated alerts so you see signal instead of alert storms.
            </p>
            {clusters.map((cluster) => (
              <div
                key={cluster.id}
                className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-semibold ${clusterTypeColor(cluster.classification)}`}>
                    {cluster.classification}
                  </span>
                  <span className="font-mono text-[var(--ns-muted)] tabular-nums">
                    {cluster.count}x occurrences
                  </span>
                </div>
                <div className="mt-1.5 break-all font-mono text-[11px] text-[var(--ns-text)]">
                  {cluster.pattern}
                </div>
                <p className="mt-1.5 text-xs text-[var(--ns-muted)]">{cluster.whyItMatters}</p>
                {cluster.sampleLineNumbers.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {cluster.sampleLineNumbers.map((ln) => (
                      <button
                        key={ln}
                        type="button"
                        onClick={() => {
                          setActiveTab("logs");
                          setExpandedLine(ln);
                          onSelectLine?.(ln);
                        }}
                        className="rounded border border-[var(--ns-border)] bg-[var(--ns-surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
                      >
                        Jump to L{ln}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
