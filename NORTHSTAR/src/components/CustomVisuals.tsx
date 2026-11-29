import { motion, useReducedMotion } from "motion/react";

/**
 * Custom SVG Illustration 1: Incident Detection Signal Isolation
 */
export function IncidentDetectionVisual() {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative overflow-hidden rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4">
      <div className="flex items-center justify-between text-[11px] font-mono text-[var(--ns-muted)]">
        <span>Signal Isolation · Latency Anomaly</span>
        <span className="text-[#F43F5E]">Spike Detected</span>
      </div>
      <svg viewBox="0 0 320 90" className="mt-2 h-20 w-full" aria-hidden="true">
        <line x1="0" y1="64" x2="320" y2="64" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
        <motion.path
          d="M 8 64 L 56 62 L 88 59 L 116 63 L 144 58 L 166 18 L 188 56 L 220 44 L 252 60 L 312 61"
          fill="none"
          stroke="var(--ns-accent-2)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={prefersReduced ? false : { pathLength: 0.2, opacity: 0.5 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 1.4, ease: "easeOut" }}
        />
        <circle cx="166" cy="18" r="4.5" fill="#F43F5E" />
        <circle cx="166" cy="18" r="10" stroke="#F43F5E" strokeOpacity="0.35" strokeWidth="1.2" fill="none" />
      </svg>
    </div>
  );
}

/**
 * Custom SVG Illustration 2: AI Investigation Pipeline Flow
 */
export function AIInvestigationVisual() {
  return (
    <div className="rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-4">
      <svg viewBox="0 0 340 84" className="h-20 w-full" aria-label="Log to evidence to hypothesis flow">
        {/* Connectors */}
        <line x1="78" y1="42" x2="128" y2="42" stroke="var(--ns-accent)" strokeWidth="1.5" strokeDasharray="4 3" />
        <line x1="212" y1="42" x2="262" y2="42" stroke="var(--ns-accent-2)" strokeWidth="1.5" strokeDasharray="4 3" />

        {/* Node 1: Raw Logs */}
        <rect x="6" y="18" width="72" height="48" rx="8" fill="var(--ns-surface)" stroke="var(--ns-border)" />
        <text x="42" y="39" textAnchor="middle" fill="var(--ns-text)" fontSize="9.5" fontWeight="600">Raw Logs</text>
        <text x="42" y="53" textAnchor="middle" fill="var(--ns-muted)" fontSize="8">L1..L450</text>

        {/* Node 2: Cluster & Redact */}
        <rect x="128" y="14" width="84" height="56" rx="8" fill="var(--ns-surface)" stroke="var(--ns-accent)" strokeWidth="1.2" />
        <text x="170" y="38" textAnchor="middle" fill="var(--ns-accent)" fontSize="9.5" fontWeight="700">Evidence</text>
        <text x="170" y="52" textAnchor="middle" fill="var(--ns-muted)" fontSize="8">Line-Cited</text>

        {/* Node 3: Hypothesis */}
        <rect x="262" y="18" width="72" height="48" rx="8" fill="var(--ns-surface)" stroke="var(--ns-accent-2)" strokeWidth="1.2" />
        <text x="298" y="39" textAnchor="middle" fill="var(--ns-text)" fontSize="9.5" fontWeight="600">Signal</text>
        <text x="298" y="53" textAnchor="middle" fill="var(--ns-accent-2)" fontSize="8">Next Steps</text>
      </svg>
    </div>
  );
}

/**
 * Custom SVG Illustration 3: Branded Empty State Compass Radar
 */
export function CompassEmptyIllustration({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-6 text-center">
      <svg width="72" height="72" viewBox="0 0 72 72" fill="none" aria-hidden="true">
        <circle cx="36" cy="36" r="30" stroke="var(--ns-border)" strokeDasharray="4 4" />
        <circle cx="36" cy="36" r="19" stroke="var(--ns-accent)" strokeOpacity="0.3" />
        <path
          d="M36 14 L39.5 32.5 L58 36 L39.5 39.5 L36 58 L32.5 39.5 L14 36 L32.5 32.5 Z"
          fill="var(--ns-accent)"
          fillOpacity="0.18"
          stroke="var(--ns-accent-2)"
          strokeWidth="1.25"
        />
        <circle cx="36" cy="36" r="2.5" fill="var(--ns-accent)" />
      </svg>
      <p className="mt-2 text-xs text-[var(--ns-muted)]">{label}</p>
    </div>
  );
}

/**
 * Custom Animated Numeric Counter for Dashboard KPIs
 */
export function AnimatedCounter({ value, suffix = "" }: { value: number; suffix?: string }) {
  return (
    <motion.span
      key={value}
      initial={{ opacity: 0.4, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="tabular-nums"
    >
      {value}
      {suffix}
    </motion.span>
  );
}

/**
 * Custom SVG Illustrations 4-6: Scenario-specific technical schematics
 */
export function ScenarioIllustration({ scenarioId }: { scenarioId: string }) {
  if (scenarioId === "db-connection-failure") {
    return (
      <div className="mb-3 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] p-2.5">
        <svg viewBox="0 0 260 64" className="h-14 w-full" aria-hidden="true">
          <rect x="6" y="18" width="64" height="28" rx="6" fill="var(--ns-surface)" stroke="var(--ns-border)" />
          <text x="38" y="35" textAnchor="middle" fill="var(--ns-text)" fontSize="8" fontWeight="600">Payment</text>
          <line x1="70" y1="32" x2="112" y2="32" stroke="#F43F5E" strokeWidth="1.5" strokeDasharray="3 2" />
          <rect x="112" y="14" width="66" height="36" rx="6" fill="var(--ns-surface)" stroke="#F43F5E" strokeWidth="1.2" />
          <text x="145" y="30" textAnchor="middle" fill="#F43F5E" fontSize="8" fontWeight="700">Pool 100/100</text>
          <text x="145" y="42" textAnchor="middle" fill="var(--ns-muted)" fontSize="7">503 Timeout</text>
          <line x1="178" y1="32" x2="202" y2="32" stroke="#F59E0B" strokeWidth="1.5" />
          <ellipse cx="228" cy="22" rx="22" ry="6" fill="var(--ns-surface)" stroke="#F43F5E" />
          <path d="M206 22 v20 c0 3.3 9.8 6 22 6 s22-2.7 22-6 V22" fill="var(--ns-surface)" stroke="#F43F5E" />
          <text x="228" y="38" textAnchor="middle" fill="var(--ns-text)" fontSize="7.5" fontWeight="600">PG Primary</text>
        </svg>
      </div>
    );
  }

  if (scenarioId === "api-latency-spike") {
    return (
      <div className="mb-3 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] p-2.5">
        <svg viewBox="0 0 260 64" className="h-14 w-full" aria-hidden="true">
          <path
            d="M 10 48 L 48 47 L 74 44 L 98 46 L 122 14 L 146 22 L 174 16 L 204 42 L 248 45"
            fill="none"
            stroke="#F59E0B"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="10" y1="52" x2="250" y2="52" stroke="var(--ns-border)" strokeDasharray="3 3" />
          <circle cx="122" cy="14" r="3.5" fill="#F43F5E" />
          <rect x="132" y="6" width="84" height="15" rx="4" fill="var(--ns-surface)" stroke="var(--ns-border)" />
          <text x="174" y="16" textAnchor="middle" fill="var(--ns-text)" fontSize="7.5" fontWeight="600">p99 4,120ms · 504</text>
        </svg>
      </div>
    );
  }

  return (
    <div className="mb-3 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg)] p-2.5">
      <svg viewBox="0 0 260 64" className="h-14 w-full" aria-hidden="true">
        <rect x="8" y="16" width="66" height="32" rx="6" fill="var(--ns-surface)" stroke="var(--ns-accent)" />
        <text x="41" y="30" textAnchor="middle" fill="var(--ns-text)" fontSize="8" fontWeight="600">JWKS v2</text>
        <text x="41" y="41" textAnchor="middle" fill="var(--ns-accent-2)" fontSize="7">Rotated Key</text>
        <line x1="74" y1="32" x2="106" y2="32" stroke="#F43F5E" strokeWidth="1.5" strokeDasharray="3 2" />
        <rect x="106" y="16" width="62" height="32" rx="6" fill="var(--ns-surface)" stroke="#F43F5E" />
        <text x="137" y="30" textAnchor="middle" fill="#F43F5E" fontSize="8" fontWeight="700">READONLY</text>
        <text x="137" y="41" textAnchor="middle" fill="var(--ns-muted)" fontSize="7">Stale Cache</text>
        <line x1="168" y1="32" x2="194" y2="32" stroke="#F43F5E" strokeWidth="1.5" />
        <rect x="194" y="16" width="58" height="32" rx="6" fill="var(--ns-surface)" stroke="var(--ns-border)" />
        <text x="223" y="30" textAnchor="middle" fill="#F43F5E" fontSize="8" fontWeight="700">401 Surge</text>
        <text x="223" y="41" textAnchor="middle" fill="var(--ns-muted)" fontSize="7">Gateway</text>
      </svg>
    </div>
  );
}
