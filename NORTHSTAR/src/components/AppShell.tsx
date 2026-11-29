import { ReactNode, useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  FileText,
  Home,
  LayoutDashboard,
  Map,
  Menu,
  Search,
  Settings,
  ShieldAlert,
  Terminal,
  User,
  X,
} from "lucide-react";
import { AppPage, SimulatedIncidentItem, ThemeId } from "../types/sentinel";
import { NorthstarLogo } from "./NorthstarLogo";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { SystemStatusIndicator } from "./SystemStatusIndicator";

interface AppShellProps {
  currentPage: AppPage;
  onNavigate: (page: AppPage) => void;
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  globalSearch: string;
  onGlobalSearchChange: (val: string) => void;
  onOpenCommandPalette: () => void;
  notifications: SimulatedIncidentItem[];
  onStartScenarioDemo: (scenarioId: string) => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: AppPage; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "investigate", label: "Investigate", icon: Terminal },
  { id: "incidents", label: "Incidents", icon: ShieldAlert },
  { id: "system-map", label: "System Map", icon: Map },
  { id: "reports", label: "Reports", icon: FileText },
  { id: "settings", label: "Settings", icon: Settings },
];

export function AppShell({
  currentPage,
  onNavigate,
  theme,
  onSelectTheme,
  globalSearch,
  onGlobalSearchChange,
  onOpenCommandPalette,
  notifications,
  onStartScenarioDemo,
  children,
}: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const headerMenusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (headerMenusRef.current && !headerMenusRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNotifOpen(false);
        setProfileOpen(false);
        setMobileNavOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, []);

  return (
    <div className="flex min-h-screen bg-[var(--ns-bg)] text-[var(--ns-text)]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col border-r border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] transition-all duration-200 ${
          sidebarCollapsed ? "w-18" : "w-60"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--ns-border)] px-4">
          <button
            type="button"
            onClick={() => onNavigate("landing")}
            className="flex items-center gap-2.5 overflow-hidden text-left font-display font-bold tracking-wider text-[var(--ns-text)]"
            title="Return to NORTHSTAR landing page"
          >
            <NorthstarLogo size={28} className="shrink-0" />
            {!sidebarCollapsed && <span className="truncate text-sm">NORTHSTAR</span>}
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="rounded-md p-1.5 text-[var(--ns-muted)] hover:bg-[var(--ns-surface)] hover:text-[var(--ns-text)]"
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Application navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "bg-[var(--ns-accent-soft)] text-[var(--ns-accent)]"
                    : "text-[var(--ns-muted)] hover:bg-[var(--ns-surface)] hover:text-[var(--ns-text)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[var(--ns-border)] p-3">
          <button
            type="button"
            onClick={() => onNavigate("landing")}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-[var(--ns-muted)] hover:bg-[var(--ns-surface)] hover:text-[var(--ns-text)] whitespace-nowrap"
          >
            <Home className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Back to Landing</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/55 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="flex h-full w-64 flex-col bg-[var(--ns-bg-secondary)] p-4 text-[var(--ns-text)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--ns-border)] pb-4">
              <span className="flex items-center gap-2 font-display text-sm font-bold tracking-wider">
                <NorthstarLogo size={24} className="shrink-0" />
                NORTHSTAR
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-md p-1.5 text-[var(--ns-muted)] hover:bg-[var(--ns-surface)]"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-4 flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = currentPage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? "bg-[var(--ns-accent-soft)] text-[var(--ns-accent)]"
                        : "text-[var(--ns-muted)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="space-y-3 border-t border-[var(--ns-border)] pt-3">
              <ThemeSwitcher theme={theme} onSelectTheme={onSelectTheme} compact />
              <button
                type="button"
                onClick={() => {
                  onNavigate("landing");
                  setMobileNavOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg border border-[var(--ns-border)] px-3 py-2 text-xs font-medium text-[var(--ns-muted)]"
              >
                <Home className="h-4 w-4" />
                Back to Landing Page
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[var(--ns-border)] bg-[var(--ns-bg-secondary)]/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="inline-flex lg:hidden items-center justify-center rounded-lg border border-[var(--ns-border)] p-2 text-[var(--ns-muted)] hover:bg-[var(--ns-surface)]"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="relative flex w-full max-w-md items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--ns-muted)]" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
                placeholder="Search incidents, logs, or services..."
                aria-label="Search incidents, logs, or services"
                className="w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] py-1.5 pl-9 pr-20 text-sm text-[var(--ns-text)] placeholder-[var(--ns-muted)] focus:border-[var(--ns-accent)] focus:outline-none"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => onGlobalSearchChange("")}
                  aria-label="Clear search"
                  className="absolute right-14 hidden sm:inline-flex rounded p-0.5 text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="absolute right-2 hidden sm:inline-flex items-center rounded border border-[var(--ns-border)] bg-[var(--ns-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
                title="Open command palette (Ctrl+K)"
              >
                Ctrl+K
              </button>
            </div>
          </div>

          <div ref={headerMenusRef} className="flex items-center gap-2.5 shrink-0">
            <div className="hidden md:block">
              <ThemeSwitcher theme={theme} onSelectTheme={onSelectTheme} compact />
            </div>

            <SystemStatusIndicator />

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  setProfileOpen(false);
                }}
                className="relative rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] p-2 text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
                aria-label="Alert notifications"
              >
                <Bell className="h-4 w-4" />
                <span className="sr-only">{notifications.length} demo alerts</span>
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-3 shadow-xl">
                  <div className="flex items-center justify-between border-b border-[var(--ns-border)] pb-2">
                    <span className="text-xs font-semibold text-[var(--ns-text)]">
                      DEMO Alert Feed
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                    {notifications.slice(0, 4).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          if (n.scenarioId) {
                            onStartScenarioDemo(n.scenarioId);
                          } else {
                            onNavigate("incidents");
                          }
                        }}
                        className="w-full rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-2.5 text-left hover:border-[var(--ns-accent)]"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span
                            className={`font-semibold ${
                              n.severity === "Critical"
                                ? "text-[#F43F5E]"
                                : n.severity === "High"
                                ? "text-[#F59E0B]"
                                : "text-[var(--ns-accent)]"
                            }`}
                          >
                            {n.severity}
                          </span>
                          <span className="font-mono text-[var(--ns-muted)]">{n.startedAt}</span>
                        </div>
                        <div className="mt-1 text-xs font-medium text-[var(--ns-text)]">
                          {n.title}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={profileOpen}
                onClick={() => {
                  setProfileOpen(!profileOpen);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--ns-accent-soft)] text-[var(--ns-accent)]">
                  <User className="h-3.5 w-3.5" />
                </span>
                <span className="hidden sm:inline whitespace-nowrap">On-Call Engineer</span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-2 shadow-xl">
                  <div className="border-b border-[var(--ns-border)] px-3 py-2">
                    <div className="text-xs font-semibold text-[var(--ns-text)]">
                      On-Call Engineer
                    </div>
                    <div className="text-[11px] text-[var(--ns-muted)]">
                      Read-Only Investigation Mode
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate("settings");
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--ns-text)] hover:bg-[var(--ns-bg-secondary)]"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Workspace Settings &amp; Themes
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate("reports");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--ns-text)] hover:bg-[var(--ns-bg-secondary)]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Export Incident Reports
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
