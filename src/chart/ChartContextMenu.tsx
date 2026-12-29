import { triggerRatchet } from "../core/tactile";
import { useEffect, useRef } from "react";
import {
  captureFullWorkspace,
  copyPngBlobToClipboard,
  downloadPngBlob,
} from "../core/snapshot";
import type { Timeframe } from "../core/types";

export interface ChartContextMenuState {
  x: number;
  y: number;
  clickedPrice: string | null;
}

interface ChartContextMenuProps {
  menu: ChartContextMenuState | null;
  symbol: string;
  timeframe: Timeframe;
  statusLabel: string;
  autoScale: boolean;
  onResetView: () => void;
  onToggleAutoScale: () => void;
  onJumpToPresent: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function ChartContextMenu({
  menu,
  symbol,
  timeframe,
  statusLabel,
  autoScale,
  onResetView,
  onToggleAutoScale,
  onJumpToPresent,
  onOpenSettings,
  onClose,
}: ChartContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;

    const handleOutside = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("pointerdown", handleOutside, true);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("pointerdown", handleOutside, true);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", onClose);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const menuWidth = 232;
  const menuHeight = menu.clickedPrice ? 286 : 256;
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - menuWidth - 8));
  const top = Math.max(
    8,
    Math.min(menu.y, window.innerHeight - menuHeight - 8),
  );

  const handleCopyText = async (value: string) => {
    onClose();
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Abaikan jika clipboard ditolak browser
    }
  };

  const handleSnapshot = async (action: "download" | "clipboard") => {
    onClose();
    try {
      const blob = await captureFullWorkspace({
        symbol,
        timeframe,
        statusLabel,
      });
      if (action === "clipboard") {
        await copyPngBlobToClipboard(blob);
      } else {
        const stamp = new Date()
          .toISOString()
          .replace(/[:.]/g, "-")
          .slice(0, 19);
        downloadPngBlob(blob, `tsh-workspace-${stamp}.png`);
      }
    } catch {
      // Abaikan jika capture gagal
    }
  };

  const itemClass =
    "flex w-full cursor-pointer items-center justify-between px-2.5 py-1.5 text-left text-xs text-(--tsh-text-primary) transition-colors hover:bg-zinc-500/10";

  return (
    <div
      ref={menuRef}
      style={{ left: `${left}px`, top: `${top}px` }}
      onContextMenu={(e) => e.preventDefault()} onPointerOver={(e) => { if ((e.target as HTMLElement).closest("button")) triggerRatchet(); }}
      className="fixed z-50 w-58 border border-(--tsh-border) bg-(--tsh-surface) p-1 text-(--tsh-text-primary) select-none"
    >
      <button
        type="button"
        onClick={() => {
          onClose();
          onResetView();
        }}
        className={itemClass}
      >
        <span className="flex items-center gap-2">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            className="h-3.5 w-3.5 text-(--tsh-text-secondary)"
          >
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          <span>Reset Chart View</span>
        </span>
        <span className="font-mono text-[10px] text-(--tsh-text-muted)">
          Alt+R
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onToggleAutoScale();
        }}
        className={itemClass}
      >
        <span className="flex items-center gap-2">
          <span className="flex h-3.5 w-3.5 items-center justify-center text-(--tsh-text-primary)">
            {autoScale && (
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="h-3.5 w-3.5"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
            )}
          </span>
          <span>Auto-Scale Price Axis</span>
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onJumpToPresent();
        }}
        className={itemClass}
      >
        <span className="flex items-center gap-2">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            className="h-3.5 w-3.5 text-(--tsh-text-secondary)"
          >
            <polyline points="13 17 18 12 13 7" />
            <polyline points="6 17 11 12 6 7" />
          </svg>
          <span>Jump to Latest Bar</span>
        </span>
      </button>

      <div className="my-1 border-t border-(--tsh-border)" />

      {menu.clickedPrice && (
        <button
          type="button"
          onClick={() => void handleCopyText(menu.clickedPrice as string)}
          className={itemClass}
        >
          <span className="flex items-center gap-2">
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.85"
              className="h-3.5 w-3.5 text-(--tsh-text-secondary)"
            >
              <rect x="9" y="9" width="13" height="13" rx="1" />
              <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
            </svg>
            <span>Copy Price</span>
          </span>
          <span className="font-mono text-[10px] text-(--tsh-text-secondary)">
            {menu.clickedPrice}
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={() => void handleCopyText(`${symbol}.P`)}
        className={itemClass}
      >
        <span className="flex items-center gap-2">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            className="h-3.5 w-3.5 text-(--tsh-text-secondary)"
          >
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
          <span>Copy Symbol</span>
        </span>
        <span className="font-mono text-[10px] text-(--tsh-text-muted)">
          {symbol}.P
        </span>
      </button>

      <div className="my-1 border-t border-(--tsh-border)" />

      <button
        type="button"
        onClick={() => void handleSnapshot("clipboard")}
        className={itemClass}
      >
        <span className="flex items-center gap-2">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            className="h-3.5 w-3.5 text-(--tsh-text-secondary)"
          >
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
          <span>Copy Snapshot</span>
        </span>
      </button>

      <button
        type="button"
        onClick={() => void handleSnapshot("download")}
        className={itemClass}
      >
        <span className="flex items-center gap-2">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            className="h-3.5 w-3.5 text-(--tsh-text-secondary)"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>Save Snapshot (.png)</span>
        </span>
      </button>

      <div className="my-1 border-t border-(--tsh-border)" />

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenSettings();
        }}
        className={itemClass}
      >
        <span className="flex items-center gap-2">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            className="h-3.5 w-3.5 text-(--tsh-text-secondary)"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
          <span>Settings...</span>
        </span>
      </button>
    </div>
  );
}
