import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Activity,
  FileText,
  LayoutDashboard,
  Map,
  Palette,
  Play,
  Search,
  Settings,
  ShieldAlert,
  Terminal,
  X,
} from "lucide-react";
import { AppPage, InvestigationRecord, ServiceNodeData, ThemeId } from "../types/sentinel";
import { INCIDENT_SCENARIOS } from "../data/demoScenarios";
import { THEME_OPTIONS } from "./ThemeSwitcher";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: AppPage) => void;
  onStartScenario: (scenarioId: string) => void;
  onSelectInvestigation: (id: string) => void;
  onSelectTheme: (theme: ThemeId) => void;
  theme: ThemeId;
  investigations: InvestigationRecord[];
  services: ServiceNodeData[];
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onStartScenario,
  onSelectInvestigation,
  onSelectTheme,
  theme,
  investigations,
  services,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  const items = useMemo(() => {
    const base = [
      {
        id: "nav-overview",
        group: "Navigation",
        label: "Go to Overview Dashboard",
        icon: LayoutDashboard,
        action: () => onNavigate("overview"),
      },
      {
        id: "nav-investigate",
        group: "Navigation",
        label: "Open Investigation Workspace",
        icon: Terminal,
        action: () => onNavigate("investigate"),
      },
      {
        id: "nav-incidents",
        group: "Navigation",
        label: "View Incidents & Simulator",
        icon: ShieldAlert,
        action: () => onNavigate("incidents"),
      },
      {
        id: "nav-map",
        group: "Navigation",
        label: "Open Interactive System Map",
        icon: Map,
        action: () => onNavigate("system-map"),
      },
      {
        id: "nav-reports",
        group: "Navigation",
        label: "Generate Incident Report",
        icon: FileText,
        action: () => onNavigate("reports"),
      },
      {
        id: "nav-settings",
        group: "Navigation",
        label: "Open Settings & Themes",
        icon: Settings,
        action: () => onNavigate("settings"),
      },
      ...THEME_OPTIONS.map((opt) => ({
        id: `theme-${opt.id}`,
        group: "Themes",
        label: `Switch Theme: ${opt.label}${theme === opt.id ? " (Active)" : ""}`,
        icon: Palette,
        action: () => onSelectTheme(opt.id),
      })),
      ...INCIDENT_SCENARIOS.map((sc) => ({
        id: `sc-${sc.id}`,
        group: "DEMO Simulator",
        label: `Simulate: ${sc.shortName} (${sc.severity})`,
        icon: Play,
        action: () => onStartScenario(sc.id),
      })),
      ...investigations.map((inv) => ({
        id: `inv-${inv.id}`,
        group: "Investigations",
        label: `Open Investigation: ${inv.title}`,
        icon: Activity,
        action: () => {
          onSelectInvestigation(inv.id);
          onNavigate("investigate");
        },
      })),
      ...services.map((svc) => ({
        id: `svc-${svc.id}`,
        group: "Services",
        label: `Inspect Service: ${svc.name} (${svc.status})`,
        icon: Map,
        action: () => onNavigate("system-map"),
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)
    );
  }, [
    query,
    theme,
    investigations,
    services,
    onNavigate,
    onStartScenario,
    onSelectInvestigation,
    onSelectTheme,
  ]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-24 backdrop-blur-xs"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-xl overflow-hidden rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-[var(--ns-border)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--ns-muted)]" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to page, switch theme, simulate incident, or search..."
                className="w-full bg-transparent text-sm text-[var(--ns-text)] placeholder-[var(--ns-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                className="rounded-md p-1 text-[var(--ns-muted)] hover:bg-[var(--ns-bg-secondary)] hover:text-[var(--ns-text)]"
                aria-label="Close command palette"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {items.length === 0 ? (
                <div className="py-8 text-center text-sm text-[var(--ns-muted)]">
                  No matching commands or resources found.
                </div>
              ) : (
                items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        item.action();
                        onClose();
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm text-[var(--ns-text)] hover:bg-[var(--ns-bg-secondary)]"
                    >
                      <span className="flex items-center gap-3 truncate">
                        <Icon className="h-4 w-4 shrink-0 text-[var(--ns-accent)]" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="ml-3 shrink-0 text-xs text-[var(--ns-muted)]">
                        {item.group}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-4 py-2 text-xs text-[var(--ns-muted)]">
              <span>Press Esc to close</span>
              <span className="font-mono">Ctrl + K</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
