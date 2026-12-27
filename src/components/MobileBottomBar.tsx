import type { DockPanelId } from "../core/types";
import { TrendlineToolIcon } from "../drawings/icons";

interface MobileBottomBarProps {
  drawActive: boolean;
  indicatorsActive: boolean;
  dockVisible: Record<DockPanelId, boolean>;
  onOpenDraw: () => void;
  onOpenIndicators: () => void;
  onToggleDock: (panelId: DockPanelId) => void;
}

const DOCK_ITEMS: Array<{ id: DockPanelId; label: string }> = [
  { id: "dom", label: "DOM" },
  { id: "ts", label: "T&S" },
  { id: "fp", label: "FP" },
];

export function MobileBottomBar({
  drawActive,
  indicatorsActive,
  dockVisible,
  onOpenDraw,
  onOpenIndicators,
  onToggleDock,
}: MobileBottomBarProps) {
  return (
    <nav
      data-mobile-bottom-bar
      aria-label="Navigasi utama mobile"
      className="flex h-12 shrink-0 items-center justify-around border-t border-(--tsh-border) bg-(--tsh-surface) select-none"
    >
      <button
        type="button"
        onClick={onOpenDraw}
        aria-pressed={drawActive}
        className={`relative flex h-full min-h-11 min-w-11 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
          drawActive
            ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
            : "text-(--tsh-text-muted)"
        }`}
      >
        {drawActive && (
          <span className="absolute top-0 right-3 left-3 h-0.5 bg-(--tsh-accent)" />
        )}
        <TrendlineToolIcon className="h-4 w-4" />
        <span>Draw</span>
      </button>

      <button
        type="button"
        data-mobile-indicators-trigger
        onClick={onOpenIndicators}
        aria-pressed={indicatorsActive}
        className={`relative flex h-full min-h-11 min-w-11 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
          indicatorsActive
            ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
            : "text-(--tsh-text-muted)"
        }`}
      >
        {indicatorsActive && (
          <span className="absolute top-0 right-3 left-3 h-0.5 bg-(--tsh-accent)" />
        )}
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-4 w-4"
        >
          <path d="M3 3v18h18" />
          <path d="m7 14 4-4 4 4 5-6" />
        </svg>
        <span>Indikator</span>
      </button>

      {DOCK_ITEMS.map((item) => {
        const active = dockVisible[item.id];
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onToggleDock(item.id)}
            aria-pressed={active}
            className={`relative flex h-full min-h-11 min-w-11 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 font-mono text-[10px] font-semibold tracking-wide transition-colors ${
              active
                ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                : "text-(--tsh-text-muted)"
            }`}
          >
            {active && (
              <span className="absolute top-0 right-3 left-3 h-0.5 bg-(--tsh-accent)" />
            )}
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                active ? "bg-(--tsh-text-primary)" : "bg-(--tsh-border-strong)"
              }`}
            />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
