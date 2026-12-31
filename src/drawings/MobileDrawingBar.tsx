import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { IChartApi } from "lightweight-charts";
import {
  CheckIcon,
  LockIcon,
  MagnetIcon,
  RedoIcon,
  TrashIcon,
  UndoIcon,
  UnlockIcon,
} from "./icons";

interface MobileDrawingBarProps {
  chart: IChartApi;
  canUndo: boolean;
  canRedo: boolean;
  magnetEnabled: boolean;
  isLocked: boolean;
  canDelete: boolean;
  hasTopBar: boolean;
  activePointY: number | null;
  onDone: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleMagnet: () => void;
  onToggleLock: () => void;
  onDelete: () => void;
}

export function MobileDrawingBar({
  chart,
  canUndo,
  canRedo,
  magnetEnabled,
  isLocked,
  canDelete,
  hasTopBar,
  activePointY,
  onDone,
  onUndo,
  onRedo,
  onToggleMagnet,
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

      const barHeight = 48;
      const topY = hasTopBar ? 50 : 8;
      const bottomY = Math.max(topY, plotH - barHeight - 8);
      const placeAtBottom =
        activePointY !== null ? activePointY < plotH * 0.52 : false;

      setLayout({
        left: rect.left + plotW / 2,
        top: rect.top + (placeAtBottom ? bottomY : topY),
        maxWidth: Math.max(240, plotW - 10),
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
      className="fixed z-30 flex items-center gap-0.5 overflow-x-auto no-scrollbar border border-(--tsh-border) bg-(--tsh-surface) px-1 py-0.5 text-[11px] font-medium text-(--tsh-text-primary) select-none"
    >
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        aria-label="Undo drawing"
        className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center transition-colors ${
          canUndo
            ? "cursor-pointer text-(--tsh-text-secondary) active:bg-(--tsh-elevated) active:text-(--tsh-text-primary)"
            : "cursor-not-allowed text-(--tsh-text-muted) opacity-40"
        }`}
      >
        <UndoIcon className="h-4 w-4" />
      </button>

      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        aria-label="Redo drawing"
        className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center transition-colors ${
          canRedo
            ? "cursor-pointer text-(--tsh-text-secondary) active:bg-(--tsh-elevated) active:text-(--tsh-text-primary)"
            : "cursor-not-allowed text-(--tsh-text-muted) opacity-40"
        }`}
      >
        <RedoIcon className="h-4 w-4" />
      </button>

      <button
        type="button"
        onClick={onToggleMagnet}
        aria-label={magnetEnabled ? "Matikan magnet" : "Nyalakan magnet"}
        aria-pressed={magnetEnabled}
        className={`flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center transition-colors ${
          magnetEnabled
            ? "bg-(--tsh-subtle) text-(--tsh-highlight)"
            : "text-(--tsh-text-secondary) active:bg-(--tsh-elevated)"
        }`}
      >
        <MagnetIcon className="h-4 w-4" />
      </button>

      {canDelete && (
        <button
          type="button"
          onClick={onToggleLock}
          aria-label={isLocked ? "Buka kunci drawing" : "Kunci drawing"}
          aria-pressed={isLocked}
          className={`flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center transition-colors ${
            isLocked
              ? "bg-(--tsh-subtle) text-(--tsh-highlight)"
              : "text-(--tsh-text-secondary) active:bg-(--tsh-elevated)"
          }`}
        >
          {isLocked ? (
            <LockIcon className="h-4 w-4" />
          ) : (
            <UnlockIcon className="h-4 w-4" />
          )}
        </button>
      )}

      <button
        type="button"
        onClick={onDelete}
        disabled={!canDelete}
        aria-label="Hapus drawing"
        className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center transition-colors ${
          canDelete
            ? "cursor-pointer text-(--tsh-text-secondary) active:bg-(--tsh-sell)/15 active:text-(--tsh-sell-text)"
            : "cursor-not-allowed text-(--tsh-text-muted) opacity-40"
        }`}
      >
        <TrashIcon className="h-4 w-4" />
      </button>

      <span className="mx-0.5 h-5 w-px shrink-0 bg-(--tsh-border)" />

      <button
        type="button"
        onClick={onDone}
        className="flex min-h-11 shrink-0 cursor-pointer items-center gap-1 bg-(--tsh-accent) px-2.5 text-(--tsh-canvas) transition-opacity active:opacity-80"
      >
        <CheckIcon className="h-4 w-4" />
        <span>Selesai</span>
      </button>
    </div>,
    document.body,
  );
}
