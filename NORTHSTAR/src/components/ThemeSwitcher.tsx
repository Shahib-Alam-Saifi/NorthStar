import { ThemeId } from "../types/sentinel";

interface ThemeSwitcherProps {
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  compact?: boolean;
}

export const THEME_OPTIONS: Array<{
  id: ThemeId;
  label: string;
  shortLabel: string;
  swatch: [string, string];
  description: string;
}> = [
  {
    id: "arctic",
    label: "Arctic Clarity",
    shortLabel: "Arctic",
    swatch: ["#F4F8FC", "#2563EB"],
    description: "Soft ice white, cobalt blue, and lavender precision",
  },
  {
    id: "deep-signal",
    label: "Deep Signal",
    shortLabel: "Deep Signal",
    swatch: ["#080D18", "#22D3EE"],
    description: "Deep navy canvas, electric blue, and controlled cyan signal",
  },
  {
    id: "aurora",
    label: "Aurora",
    shortLabel: "Aurora",
    swatch: ["#FAF6F0", "#7C3AED"],
    description: "Warm ivory canvas with violet, coral, and soft orange",
  },
];

export function ThemeSwitcher({ theme, onSelectTheme, compact = false }: ThemeSwitcherProps) {
  return (
    <div
      className="inline-flex items-center gap-1 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-1"
      role="group"
      aria-label="Color theme selector"
    >
      {THEME_OPTIONS.map((opt) => {
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onSelectTheme(opt.id)}
            title={opt.label}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              active
                ? "bg-[var(--ns-surface)] text-[var(--ns-text)] shadow-xs"
                : "text-[var(--ns-muted)] hover:text-[var(--ns-text)]"
            }`}
          >
            <span
              className="inline-block h-2.5 w-2.5 rounded-full border border-black/15"
              style={{
                background: `linear-gradient(135deg, ${opt.swatch[0]} 45%, ${opt.swatch[1]} 55%)`,
              }}
            />
            <span>{compact ? opt.shortLabel : opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
