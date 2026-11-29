import { lazy, Suspense, useState } from "react";
import {
  Activity,
  ArrowRight,
  ChevronRight,
  Cpu,
  FileText,
  GitBranch,
  Lock,
  Menu,
  Search,
  Terminal,
  Wrench,
  X,
} from "lucide-react";
import { INCIDENT_SCENARIOS } from "../data/demoScenarios";
import { AppPage, ThemeId } from "../types/sentinel";
import { NorthstarLogo } from "./NorthstarLogo";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { AIInvestigationVisual, IncidentDetectionVisual, ScenarioIllustration } from "./CustomVisuals";

const ThreeHeroViz = lazy(() =>
  import("./ThreeHeroViz").then((m) => ({ default: m.ThreeHeroViz }))
);

interface LandingPageProps {
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  onNavigate: (page: AppPage) => void;
  onStartScenarioDemo: (scenarioId: string) => void;
}

export function LandingPage({
  theme,
  onSelectTheme,
  onNavigate,
  onStartScenarioDemo,
}: LandingPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewScenarioId, setPreviewScenarioId] = useState(INCIDENT_SCENARIOS[0].id);

  const activePreview =
    INCIDENT_SCENARIOS.find((s) => s.id === previewScenarioId) || INCIDENT_SCENARIOS[0];

  const problems = [
    {
      title: "Complex, high-volume logs",
      description:
        "Stack traces, JSON payloads, and interleaved service streams bury the first real failure signal under thousands of lines.",
    },
    {
      title: "Slow manual triage under pressure",
      description:
        "Engineers lose critical minutes stitching timestamps across gateways, workers, and databases during active outages.",
    },
    {
      title: "Alert noise and duplicate storms",
      description:
        "One broken dependency triggers dozens of downstream retries and timeouts that page multiple teams at once.",
    },
    {
      title: "Ambiguous root causes",
      description:
        "Symptoms look identical on the surface—a 503 at the edge could be a lock wait, thread starvation, or stale key cache.",
    },
    {
      title: "Opaque service dependencies",
      description:
        "Without an interactive map of upstream and downstream paths, teams struggle to trace blast radius accurately.",
    },
  ];

  const features = [
    {
      span: "lg:col-span-2",
      icon: Search,
      title: "AI Log Analysis",
      description:
        "Parse raw .log or .txt streams, cluster repeated noise, highlight anomalies, and extract line-referenced evidence automatically.",
      detail: "Supports Developer Mode & Beginner-Friendly Simple Mode",
      visual: <AIInvestigationVisual />,
    },
    {
      span: "lg:col-span-1",
      icon: Cpu,
      title: "Root Cause Intelligence",
      description:
        "Ranks plausible root-cause hypotheses with confidence levels while keeping confirmed facts strictly separated from speculation.",
      detail: "Evidence-first epistemic guardrails",
    },
    {
      span: "lg:col-span-1",
      icon: GitBranch,
      title: "Service Topology",
      description:
        "Interactive 3D and 2D dependency maps highlight affected nodes, warning paths, and incident propagation routes.",
      detail: "Click any node to inspect dependencies",
    },
    {
      span: "lg:col-span-2",
      icon: Activity,
      title: "Incident Detection & Timeline Replay",
      description:
        "Reconstructs chronological failure chains from the earliest warning signal to downstream impact, complete with step-by-step replay.",
      detail: "Progressive stage verification",
      visual: <IncidentDetectionVisual />,
    },
    {
      span: "lg:col-span-1",
      icon: Wrench,
      title: "Fix Recommendations",
      description:
        "Separates safe read-only diagnostic checks from production-changing remediations, with verification methods included.",
      detail: "Zero blind automated mutations",
    },
    {
      span: "lg:col-span-2",
      icon: FileText,
      title: "Smart Post-Incident Reports",
      description:
        "Generates structured Markdown, TXT, and print-ready incident reports combining evidence, hypotheses, impact, and engineer notes.",
      detail: "One-click copy, export & print",
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--ns-bg)] text-[var(--ns-text)]">
      {/* Top Navigation — strict 3-zone contract */}
      <header className="sticky top-0 z-40 border-b border-[var(--ns-border)] bg-[var(--ns-bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="flex items-center gap-2.5 font-display text-base font-bold tracking-wider text-[var(--ns-text)] whitespace-nowrap shrink-0"
          >
            <NorthstarLogo size={28} className="shrink-0" />
            NORTHSTAR
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--ns-muted)]">
            <a href="#problem" className="hover:text-[var(--ns-text)] transition-colors whitespace-nowrap shrink-0">
              Product
            </a>
            <a href="#features" className="hover:text-[var(--ns-text)] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[var(--ns-text)] transition-colors whitespace-nowrap shrink-0">
              How it works
            </a>
            <a href="#live-demo" className="hover:text-[var(--ns-text)] transition-colors whitespace-nowrap shrink-0">
              Live Demo
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate("overview")}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[var(--ns-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              Get Started
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="inline-flex md:hidden items-center justify-center rounded-lg border border-[var(--ns-border)] p-2 text-[var(--ns-muted)] hover:bg-[var(--ns-surface)]"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-6 py-4 md:hidden">
            <div className="flex flex-col gap-3 text-sm font-medium text-[var(--ns-muted)]">
              <a href="#problem" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-[var(--ns-text)]">
                Product
              </a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-[var(--ns-text)]">
                Features
              </a>
              <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-[var(--ns-text)]">
                How it works
              </a>
              <a href="#live-demo" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-[var(--ns-text)]">
                Live Demo
              </a>
              <div className="pt-2">
                <ThemeSwitcher theme={theme} onSelectTheme={onSelectTheme} compact />
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate("overview");
                }}
                className="mt-2 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--ns-accent)] px-4 py-2.5 text-sm font-semibold text-white"
              >
                Get Started
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section id="top" className="relative overflow-hidden border-b border-[var(--ns-border)] bg-grid-pattern">
        <div
          className="pointer-events-none absolute -top-24 right-1/4 h-96 w-96 rounded-full blur-3xl"
          style={{ background: "var(--ns-hero-glow)" }}
        />
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-6 py-16 lg:grid-cols-12 lg:py-22">
          <div className="lg:col-span-6">
            <p className="text-xs font-semibold tracking-wide text-[var(--ns-accent)]">
              NORTHSTAR · Incident Intelligence Platform
            </p>
            <h1 className="mt-4 max-w-2xl text-4xl font-bold tracking-tight text-[var(--ns-text)] sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08] [text-wrap:balance]">
              When systems fail, find your signal.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-[var(--ns-muted)] sm:text-lg">
              Turn complex logs and confusing incidents into clear, evidence-backed engineering
              decisions. <span className="font-medium text-[var(--ns-text)]">Find the signal. Fix with confidence.</span>
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onStartScenarioDemo("db-connection-failure")}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--ns-accent)] px-5 py-3 text-sm font-semibold text-white hover:bg-[var(--ns-accent-hover)] transition-colors whitespace-nowrap"
              >
                Explore Live Demo
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href="#features"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-5 py-3 text-sm font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] transition-colors whitespace-nowrap"
              >
                Discover the Platform
              </a>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <span className="text-xs font-medium text-[var(--ns-muted)]">Experience theme:</span>
              <ThemeSwitcher theme={theme} onSelectTheme={onSelectTheme} />
            </div>

            <div className="mt-8 grid grid-cols-3 gap-6 border-t border-[var(--ns-border)] pt-6">
              <div>
                <div className="font-mono text-xl font-semibold text-[var(--ns-text)] tabular-nums">
                  10-Section
                </div>
                <div className="mt-1 text-xs text-[var(--ns-muted)]">Structured AI Brief</div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold text-[var(--ns-accent)] tabular-nums">
                  2 Modes
                </div>
                <div className="mt-1 text-xs text-[var(--ns-muted)]">Developer &amp; Simple</div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold text-[var(--ns-text)] tabular-nums">
                  Read-Only
                </div>
                <div className="mt-1 text-xs text-[var(--ns-muted)]">Secret-Redacted Input</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-xl border border-[var(--ns-border)] bg-[#080D18] p-2 shadow-2xl">
              <Suspense
                fallback={
                  <div className="flex h-[380px] flex-col items-center justify-center gap-3 text-xs text-slate-400 lg:h-[440px]">
                    <NorthstarLogo size={36} />
                    <span className="font-mono">Initializing 3D Infrastructure Graph...</span>
                  </div>
                }
              >
                <ThreeHeroViz />
              </Suspense>
              <div className="flex items-center justify-between border-t border-slate-800/80 px-4 py-2.5 text-xs text-slate-400">
                <span>Connected Servers · API · Cache · Database</span>
                <span className="font-mono text-[#22D3EE]">DEMO · Highlighted Incident</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem Section */}
      <section id="problem" className="border-b border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#F43F5E]">The On-Call Reality</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--ns-text)] [text-wrap:balance]">
              Outages are noisy. Manual log archaeology costs precious recovery time.
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-5">
            {problems.map((problem, index) => (
              <div
                key={problem.title}
                className="flex flex-col justify-between rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-6"
              >
                <div>
                  <div className="font-mono text-xs text-[var(--ns-muted)] tabular-nums">
                    0{index + 1}
                  </div>
                  <h3 className="mt-3 text-base font-semibold text-[var(--ns-text)]">
                    {problem.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[var(--ns-muted)]">
                    {problem.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Solution Section */}
      <section className="border-b border-[var(--ns-border)] bg-[var(--ns-bg)] py-20">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold tracking-wide text-[var(--ns-accent)]">
              The NORTHSTAR Approach
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--ns-text)] [text-wrap:balance]">
              From raw log chaos to verifiable engineering hypotheses in seconds.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--ns-muted)] sm:text-base">
              Instead of guessing or letting an LLM hallucinate answers, NORTHSTAR anchors every
              claim to exact log lines and timestamps. Observations are separated from hypotheses,
              and safe diagnostic checks are separated from production changes.
            </p>
            <div className="mt-8 space-y-4 border-t border-[var(--ns-border)] pt-6 text-sm">
              <div className="flex items-start gap-3">
                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ns-accent)]" />
                <span className="text-[var(--ns-muted)]">
                  <strong className="text-[var(--ns-text)]">Confirmed Facts vs. Hypotheses:</strong>{" "}
                  Never presents a plausible theory as a proven root cause.
                </span>
              </div>
              <div className="flex items-start gap-3">
                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ns-accent)]" />
                <span className="text-[var(--ns-muted)]">
                  <strong className="text-[var(--ns-text)]">Explicit Missing Information:</strong>{" "}
                  Tells your team what metrics or traces are absent before you jump to conclusions.
                </span>
              </div>
              <div className="flex items-start gap-3">
                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ns-accent)]" />
                <span className="text-[var(--ns-muted)]">
                  <strong className="text-[var(--ns-text)]">Developer &amp; Simple Modes:</strong>{" "}
                  Switch between deep SRE precision and beginner-friendly plain language anytime.
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-6">
              <div className="flex items-center justify-between border-b border-[var(--ns-border)] pb-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ns-text)]">
                  <Terminal className="h-4 w-4 text-[var(--ns-accent)]" />
                  Evidence-Anchored Reasoning Pipeline
                </div>
                <span className="font-mono text-xs text-[var(--ns-muted)]">Read-Only Analysis</span>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4">
                  <div className="text-xs font-semibold text-[#16A34A] dark:text-[#22C55E]">
                    Confirmed Observation
                  </div>
                  <p className="mt-2 font-mono text-xs leading-relaxed text-[var(--ns-text)]">
                    [L4 · 03:54:31Z] FATAL: remaining connection slots reserved (max_connections=100)
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4">
                  <div className="text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA]">
                    Root Cause Hypothesis
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--ns-muted)]">
                    Long-running batch reconciliation query (L2: 4,820ms) saturated connection slots,
                    starving payment-service pool acquisition.
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4">
                  <div className="text-xs font-semibold text-[var(--ns-accent)]">
                    Safe Diagnostic Step
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--ns-muted)]">
                    Query pg_stat_activity for idle-in-transaction PIDs before modifying pool limits.
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4">
                  <div className="text-xs font-semibold text-[#D97706] dark:text-[#F59E0B]">
                    Missing Telemetry
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--ns-muted)]">
                    PgBouncer queue metrics &amp; recent migration deployment timestamp not in log slice.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Showcase */}
      <section id="features" className="border-b border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[var(--ns-accent)]">
              Platform Capabilities
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--ns-text)] [text-wrap:balance]">
              Six integrated investigation tools in one command center.
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-3">
            {features.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className={`${feat.span} flex flex-col justify-between rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-6 hover:border-[var(--ns-accent)]/60 transition-colors`}
                >
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--ns-border)] bg-[var(--ns-accent-soft)] text-[var(--ns-accent)]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-lg font-semibold text-[var(--ns-text)]">{feat.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--ns-muted)]">
                      {feat.description}
                    </p>
                    {feat.visual && <div className="mt-4">{feat.visual}</div>}
                  </div>
                  <div className="mt-6 border-t border-[var(--ns-border)] pt-3 text-xs text-[var(--ns-muted)]">
                    {feat.detail}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-b border-[var(--ns-border)] bg-[var(--ns-bg)] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[var(--ns-accent)]">Workflow</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--ns-text)]">
              Three steps from alert fatigue to actionable clarity.
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-6">
              <div className="font-mono text-xs font-semibold text-[var(--ns-accent)]">
                01. Submit logs
              </div>
              <h3 className="mt-3 text-lg font-semibold text-[var(--ns-text)]">
                Paste, upload, or simulate
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ns-muted)]">
                Drop a .log or .txt file, paste raw stderr output, or launch one of three realistic
                simulated infrastructure incidents. Obvious credentials are redacted automatically.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-6">
              <div className="font-mono text-xs font-semibold text-[var(--ns-accent-2)]">
                02. AI investigates
              </div>
              <h3 className="mt-3 text-lg font-semibold text-[var(--ns-text)]">
                Cluster noise &amp; trace causality
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ns-muted)]">
                NORTHSTAR groups repeated error storms, parses timestamps, and invokes server-side
                Gemini reasoning to extract line-backed evidence and ranked hypotheses.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-6">
              <div className="font-mono text-xs font-semibold text-[#16A34A] dark:text-[#22C55E]">
                03. Understand and act
              </div>
              <h3 className="mt-3 text-lg font-semibold text-[var(--ns-text)]">
                Verify safely &amp; export report
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ns-muted)]">
                Inspect blast radius on the 3D topology map, follow safe diagnostic checks, and
                export a clean Markdown, TXT, or print-ready post-incident report.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Sample Incident Preview */}
      <section id="live-demo" className="border-b border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-semibold tracking-wide text-[var(--ns-accent)]">
                DEMO · Interactive Sample Incident Preview
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--ns-text)] [text-wrap:balance]">
                Test-drive a real AI investigation in under two minutes.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onStartScenarioDemo(activePreview.id)}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--ns-accent)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--ns-accent-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              Launch This Scenario in AI Workspace
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-4">
              {INCIDENT_SCENARIOS.map((sc) => {
                const isSelected = sc.id === activePreview.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setPreviewScenarioId(sc.id)}
                    className={`w-full rounded-xl border p-4 text-left transition-colors ${
                      isSelected
                        ? "border-[var(--ns-accent)] bg-[var(--ns-accent-soft)]"
                        : "border-[var(--ns-border)] bg-[var(--ns-surface)] hover:border-[var(--ns-accent)]/50"
                    }`}
                  >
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
                    <div className="mt-1.5 text-sm font-semibold text-[var(--ns-text)]">
                      {sc.shortName}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ns-muted)]">
                      {sc.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#080D18] p-5 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="text-xs font-medium text-slate-300">
                  DEMO Log Stream · {activePreview.shortName}
                </div>
                <div className="font-mono text-[11px] text-slate-500">
                  {activePreview.logs.split("\n").length} lines · Secret redaction enabled
                </div>
              </div>
              <pre className="mt-4 max-h-72 overflow-y-auto font-mono text-xs leading-relaxed text-slate-300">
                {activePreview.logs.split("\n").map((line, i) => {
                  const isErr = /\b(ERROR|FATAL)\b/.test(line);
                  const isWarn = /\bWARN\b/.test(line);
                  return (
                    <div
                      key={i}
                      className={`rounded px-2 py-0.5 ${
                        isErr
                          ? "bg-[#F43F5E]/10 text-[#FDA4AF]"
                          : isWarn
                          ? "bg-[#F59E0B]/10 text-[#FCD34D]"
                          : "text-slate-400"
                      }`}
                    >
                      <span className="mr-3 select-none text-slate-600">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {line}
                    </div>
                  );
                })}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* Privacy and Trust Section */}
      <section className="border-b border-[var(--ns-border)] bg-[var(--ns-bg)] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-8 lg:p-10">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#16A34A] dark:text-[#22C55E]">
                  <Lock className="h-4 w-4" />
                  Privacy &amp; Operational Safety
                </div>
                <h2 className="mt-3 text-2xl font-bold tracking-tight text-[var(--ns-text)] sm:text-3xl">
                  Read-only by design. Sensitive secrets redacted before AI analysis.
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3 lg:col-span-7">
                <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4">
                  <div className="text-sm font-semibold text-[var(--ns-text)]">
                    Automatic Redaction
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ns-muted)]">
                    Bearer tokens, API keys, and database DSN passwords are masked before leaving
                    your workspace.
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4">
                  <div className="text-sm font-semibold text-[var(--ns-text)]">No Live Mutations</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ns-muted)]">
                    NORTHSTAR never executes shell commands or alters production infrastructure. You
                    remain in full control.
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4">
                  <div className="text-sm font-semibold text-[var(--ns-text)]">
                    Honest Uncertainty
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ns-muted)]">
                    Dashboard metrics are clearly labeled as DEMO data; AI output cites only real
                    log lines.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA + Footer */}
      <section className="bg-[var(--ns-bg-secondary)] py-20">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className="text-3xl font-bold tracking-tight text-[var(--ns-text)] sm:text-4xl [text-wrap:balance]">
            Ready to turn incident noise into clear engineering decisions?
          </h2>
          <p className="mt-4 text-base text-[var(--ns-muted)]">
            Open the NORTHSTAR Command Center, paste your logs or run the live Database Connection
            Failure demo.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => onStartScenarioDemo("db-connection-failure")}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--ns-accent)] px-6 py-3 text-sm font-semibold text-white hover:bg-[var(--ns-accent-hover)] transition-colors"
            >
              Explore Live Demo
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("investigate")}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-surface)] px-6 py-3 text-sm font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)] transition-colors"
            >
              Paste Your Own Logs
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-[var(--ns-border)] bg-[var(--ns-bg)] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-xs text-[var(--ns-muted)] sm:flex-row">
          <div className="flex items-center gap-2.5 font-semibold text-[var(--ns-text)]">
            <NorthstarLogo size={20} className="shrink-0" />
            <span>NORTHSTAR — Incident Intelligence Platform · Find the signal. Fix with confidence.</span>
          </div>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => onNavigate("overview")} className="hover:text-[var(--ns-text)]">
              Dashboard
            </button>
            <button type="button" onClick={() => onNavigate("investigate")} className="hover:text-[var(--ns-text)]">
              Investigate
            </button>
            <button type="button" onClick={() => onNavigate("system-map")} className="hover:text-[var(--ns-text)]">
              System Map
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
