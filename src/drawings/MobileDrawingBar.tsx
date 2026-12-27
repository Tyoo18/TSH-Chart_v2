import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { IChartApi } from "lightweight-charts";
import { CheckIcon, LockIcon, TrashIcon, UndoIcon, UnlockIcon } from "./icons";

interface MobileDrawingBarProps {
  chart: IChartApi;
  canUndo: boolean;
  isLocked: boolean;
  canDelete: boolean;
  hasTopBar: boolean;
  activePointY: number | null;
  onDone: () => void;
  onUndo: () => void;
  onToggleLock: () => void;
  onDelete: () => void;
}

export function MobileDrawingBar({
  chart,
  canUndo,
  isLocked,
  canDelete,
  hasTopBar,
  activePointY,
  onDone,
  onUndo,
  onToggleLock,
  onDelete,
}: MobileDrawingBarProps) {
  const [layout, setLayout] = useState<{
    left: number;
    top: number;
    maxWidth: number;
  } | null>(null);

  useLayoutEffect(() => {
    let chartEl: HTMLElement | null = null;
    try {
      chartEl = chart.chartElement();
    } catch {
      return;
    }

    const measure = () => {
      if (!chartEl) return;
      const rect = chartEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        setLayout(null);
        return;
      }
      const pane = chart.paneSize();
      const plotW = pane.width > 0 ? Math.min(pane.width, rect.width) : rect.width;
      const plotH = pane.height > 0 ? Math.min(pane.height, rect.height) : rect.height;

      const barHeight = 36;
      const topY = hasTopBar ? 46 : 8;
      const bottomY = Math.max(topY, plotH - barHeight - 8);
      const placeAtBottom =
        activePointY !== null ? activePointY < plotH * 0.52 : false;

      setLayout({
        left: rect.left + plotW / 2,
        top: rect.top + (placeAtBottom ? bottomY : topY),
        maxWidth: Math.max(220, plotW - 12),
      });
    };

    measure();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(chartEl);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);

    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [chart, hasTopBar, activePointY]);

  if (typeof document === "undefined" || !layout) return null;

  const stop = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return createPortal(
    <div
      data-mobile-drawing-bar
      role="toolbar"
      aria-label="Kontrol drawing mobile"
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onWheel={stop}
      style={{
        left: layout.left,
        top: layout.top,
        maxWidth: layout.maxWidth,
        transform: "translateX(-50%)",
      }}
      className="fixed z-30 flex items-center gap-1 border border-(--tsh-border-strong) bg-(--tsh-surface) px-1.5 py-1 text-[11px] font-medium text-(--tsh-text-primary) select-none"
    >
      <button
        type="button"
        onClick={onDone}
        className="flex h-7 cursor-pointer items-center gap-1 bg-(--tsh-accent) px-2 text-(--tsh-canvas) transition-opacity active:opacity-80"
      >
        <CheckIcon className="h-3.5 w-3.5" />
        <span>Selesai</span>
      </button>

      <span className="h-4 w-px bg-(--tsh-border)" />

      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        aria-label="Undo drawing"
        className={`flex h-7 items-center gap-1 px-2 transition-colors ${
          canUndo
            ? "cursor-pointer text-(--tsh-text-secondary) active:bg-(--tsh-elevated) active:text-(--tsh-text-primary)"
            : "cursor-not-allowed text-(--tsh-text-muted) opacity-40"
        }`}
      >
        <UndoIcon className="h-3.5 w-3.5" />
        <span>Undo</span>
      </button>

      <button
        type="button"
        onClick={onToggleLock}
        disabled={!canDelete}
        aria-label={isLocked ? "Buka kunci drawing" : "Kunci drawing"}
        aria-pressed={isLocked}
        className={`flex h-7 items-center gap-1 px-2 transition-colors ${
          !canDelete
            ? "cursor-not-allowed text-(--tsh-text-muted) opacity-40"
            : isLocked
              ? "cursor-pointer bg-(--tsh-subtle) text-(--tsh-highlight)"
              : "cursor-pointer text-(--tsh-text-secondary) active:bg-(--tsh-elevated) active:text-(--tsh-text-primary)"
        }`}
      >
        {isLocked ? (
          <LockIcon className="h-3.5 w-3.5" />
        ) : (
          <UnlockIcon className="h-3.5 w-3.5" />
        )}
        <span>{isLocked ? "Locked" : "Lock"}</span>
      </button>

      <button
        type="button"
        onClick={onDelete}
        disabled={!canDelete}
        aria-label="Hapus drawing"
        className={`flex h-7 items-center gap-1 px-2 transition-colors ${
          canDelete
            ? "cursor-pointer text-(--tsh-text-secondary) active:bg-rose-500/15 active:text-rose-400"
            : "cursor-not-allowed text-(--tsh-text-muted) opacity-40"
        }`}
      >
        <TrashIcon className="h-3.5 w-3.5" />
        <span>Hapus</span>
      </button>
    </div>,
    document.body,
  );
}
