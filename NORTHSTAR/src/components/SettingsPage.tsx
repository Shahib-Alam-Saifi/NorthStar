import { Lock, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { InvestigationMode, ThemeId } from "../types/sentinel";
import { THEME_OPTIONS } from "./ThemeSwitcher";

interface SettingsPageProps {
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  defaultMode: InvestigationMode;
  onChangeDefaultMode: (mode: InvestigationMode) => void;
  autoRedactionEnabled: boolean;
  onToggleAutoRedaction: () => void;
  onResetWorkspace: () => void;
  onReplaySplash: () => void;
}

export function SettingsPage({
  theme,
  onSelectTheme,
  defaultMode,
  onChangeDefaultMode,
  autoRedactionEnabled,
  onToggleAutoRedaction,
  onResetWorkspace,
  onReplaySplash,
}: SettingsPageProps) {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--ns-text)]">
          Workspace Settings &amp; Privacy
        </h1>
        <p className="mt-1 text-sm text-[var(--ns-muted)]">
          Configure your NORTHSTAR visual theme, investigation defaults, and secret redaction
          safeguards.
        </p>
      </div>

      {/* Multi-Theme Showcase Picker */}
      <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
        <div className="text-sm font-semibold text-[var(--ns-text)]">
          Design System Theme
        </div>
        <p className="mt-0.5 text-xs text-[var(--ns-muted)]">
          Switch seamlessly between Arctic Clarity, Deep Signal, and Aurora.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {THEME_OPTIONS.map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectTheme(opt.id)}
                className={`rounded-xl border p-4 text-left transition-all ${
                  active
                    ? "border-[var(--ns-accent)] bg-[var(--ns-accent-soft)]"
                    : "border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] hover:border-[var(--ns-accent)]/50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="h-5 w-5 rounded-full border border-black/15"
                    style={{
                      background: `linear-gradient(135deg, ${opt.swatch[0]} 45%, ${opt.swatch[1]} 55%)`,
                    }}
                  />
                  {active && (
                    <span className="font-mono text-[11px] font-semibold text-[var(--ns-accent)]">
                      Active
                    </span>
                  )}
                </div>
                <div className="mt-3 text-sm font-semibold text-[var(--ns-text)]">{opt.label}</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ns-muted)]">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="divide-y divide-[var(--ns-border)] rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)]">
        {/* Default Explanation Mode */}
        <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div>
            <div className="text-sm font-semibold text-[var(--ns-text)]">
              Default AI Explanation Mode
            </div>
            <div className="mt-0.5 text-xs text-[var(--ns-muted)]">
              Choose whether investigations open in technical Developer Mode or plain-language
              Simple Mode.
            </div>
          </div>
          <div className="flex items-center rounded-lg bg-[var(--ns-bg-secondary)] p-1">
            <button
              type="button"
              onClick={() => onChangeDefaultMode("developer")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                defaultMode === "developer"
                  ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                  : "text-[var(--ns-muted)]"
              }`}
            >
              Developer Mode
            </button>
            <button
              type="button"
              onClick={() => onChangeDefaultMode("simple")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                defaultMode === "simple"
                  ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                  : "text-[var(--ns-muted)]"
              }`}
            >
              Simple Mode
            </button>
          </div>
        </div>

        {/* Secret Redaction */}
        <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ns-text)]">
              <Lock className="h-4 w-4 text-[#22C55E]" />
              Automatic Secret Redaction
            </div>
            <div className="mt-0.5 text-xs text-[var(--ns-muted)]">
              Scrubs API keys, Bearer tokens, and database connection passwords before logs are
              sent to Gemini.
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleAutoRedaction}
            className={`rounded-lg px-4 py-2 text-xs font-semibold ${
              autoRedactionEnabled
                ? "bg-[#22C55E]/15 text-[#16A34A] dark:text-[#22C55E]"
                : "bg-[var(--ns-bg-secondary)] text-[var(--ns-muted)]"
            }`}
          >
            {autoRedactionEnabled ? "Enabled (Recommended)" : "Disabled"}
          </button>
        </div>

        {/* Replay Opening Experience */}
        <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div>
            <div className="text-sm font-semibold text-[var(--ns-text)]">
              Opening Compass Intro
            </div>
            <div className="mt-0.5 text-xs text-[var(--ns-muted)]">
              Preview the NORTHSTAR branded launch animation sequence.
            </div>
          </div>
          <button
            type="button"
            onClick={onReplaySplash}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-4 py-2 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
          >
            <Play className="h-3.5 w-3.5" />
            Preview Intro
          </button>
        </div>

        {/* Reset Demo Data */}
        <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div>
            <div className="text-sm font-semibold text-[var(--ns-text)]">
              Reset Simulated Demo State
            </div>
            <div className="mt-0.5 text-xs text-[var(--ns-muted)]">
              Restores the simulated service baseline and clears this browser workspace view. Server-side in-memory records remain until the server restarts.
            </div>
          </div>
          <button
            type="button"
            onClick={onResetWorkspace}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] px-4 py-2 text-xs font-medium text-[var(--ns-text)] hover:border-[var(--ns-accent)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Environment
          </button>
        </div>
      </div>

      {/* Security Architecture Card */}
      <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ns-text)]">
          <ShieldCheck className="h-4 w-4 text-[var(--ns-accent-2)]" />
          Security &amp; Data Handling Guarantees
        </div>
        <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[var(--ns-muted)]">
          <li>
            • All Gemini API requests execute exclusively on the Node.js backend using server-side
            environment credentials.
          </li>
          <li>
            • NORTHSTAR is strictly read-only with respect to external infrastructure and never
            executes automated production changes.
          </li>
          <li>
            • Submitted logs are processed in memory for investigation and are not permanently
            stored on disk.
          </li>
        </ul>
      </div>
    </div>
  );
}
