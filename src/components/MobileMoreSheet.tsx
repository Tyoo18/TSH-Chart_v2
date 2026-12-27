import { useRef, useState } from "react";
import { AlertsMenu } from "../alerts/AlertsMenu";
import { LayoutPicker } from "./LayoutPicker";
import { SnapshotPopover } from "./SnapShotPopover";
import type { LayoutPreset, Timeframe } from "../core/types";

interface MobileMoreSheetProps {
  open: boolean;
  layout: LayoutPreset;
  activeSymbol: string;
  activeTimeframe: Timeframe;
  statusLabel: string;
  isFullscreen: boolean;
  onSelectLayout: (layout: LayoutPreset) => void;
  onToggleFullscreen: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function MobileMoreSheet({
  open,
  layout,
  activeSymbol,
  activeTimeframe,
  statusLabel,
  isFullscreen,
  onSelectLayout,
  onToggleFullscreen,
  onOpenSettings,
  onClose,
}: MobileMoreSheetProps) {
  const dragStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  if (!open) return null;

  const onHandlePointerDown = (e: React.PointerEvent) => {
    dragStartYRef.current = e.clientY;
    setDragOffsetY(0);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onHandlePointerMove = (e: React.PointerEvent) => {
    if (dragStartYRef.current === null) return;
    setDragOffsetY(Math.max(0, e.clientY - dragStartYRef.current));
  };

  const onHandlePointerUp = () => {
    if (dragOffsetY > 64) {
      onClose();
    }
    dragStartYRef.current = null;
    setDragOffsetY(0);
  };

  return (
    <div
      data-mobile-sheet
      role="dialog"
      aria-modal="true"
      aria-label="Menu lainnya"
      className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={
          dragOffsetY > 0
            ? { transform: `translateY(${dragOffsetY}px)` }
            : undefined
        }
        className="flex max-h-[75dvh] w-full flex-col border-t border-(--tsh-border-strong) bg-(--tsh-surface) pb-[env(safe-area-inset-bottom)] text-(--tsh-text-primary)"
      >
        <div
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={onHandlePointerUp}
          onPointerCancel={onHandlePointerUp}
          className="flex shrink-0 touch-none items-center justify-center py-2.5"
        >
          <span className="h-1 w-10 rounded-full bg-(--tsh-border-strong)" />
        </div>

        <div className="flex items-center justify-between border-b border-(--tsh-border) px-3 pb-2">
          <div className="flex items-center gap-2">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-3.5 w-3.5 text-(--tsh-text-primary)"
            >
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
            <span className="text-xs font-semibold tracking-tight">
              TSH-Chart
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu"
            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center text-xs text-(--tsh-text-muted) active:bg-(--tsh-elevated)"
          >
            Tutup
          </button>
        </div>

        <div className="flex flex-col divide-y divide-(--tsh-border) overflow-y-auto px-3 py-1">
          <div className="flex min-h-12 items-center justify-between py-1">
            <span className="text-xs text-(--tsh-text-secondary)">Layout</span>
            <LayoutPicker value={layout} onChange={onSelectLayout} />
          </div>

          <div className="flex min-h-12 items-center justify-between py-1">
            <span className="text-xs text-(--tsh-text-secondary)">
              Price Alerts
            </span>
            <AlertsMenu activeSymbol={activeSymbol} />
          </div>

          <div className="flex min-h-12 items-center justify-between py-1">
            <span className="text-xs text-(--tsh-text-secondary)">
              Snapshot PNG
            </span>
            <SnapshotPopover
              layout={layout}
              activeSymbol={activeSymbol}
              activeTimeframe={activeTimeframe}
              statusLabel={statusLabel}
            />
          </div>

          <button
            type="button"
            onClick={() => {
              onToggleFullscreen();
              onClose();
            }}
            className="flex min-h-12 w-full cursor-pointer items-center justify-between py-2 text-xs text-(--tsh-text-secondary) active:bg-(--tsh-elevated)"
          >
            <span>{isFullscreen ? "Keluar Fullscreen" : "Fullscreen"}</span>
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.85"
              className="h-4 w-4 text-(--tsh-text-muted)"
            >
              <polyline points="15 3 21 3 21 9" />
              <polyline points="9 21 3 21 3 15" />
              <line x1="21" y1="3" x2="14" y2="10" />
              <line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="flex min-h-12 w-full cursor-pointer items-center justify-between py-2 text-xs text-(--tsh-text-secondary) active:bg-(--tsh-elevated)"
          >
            <span>Pengaturan Tampilan</span>
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.85"
              className="h-4 w-4 text-(--tsh-text-muted)"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
