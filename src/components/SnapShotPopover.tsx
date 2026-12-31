import { useEffect, useRef, useState } from "react";
import {
  captureChartOnly,
  captureFullWorkspace,
  copyPngBlobToClipboard,
  downloadPngBlob,
} from "../core/snapshot";
import type { LayoutPreset } from "../core/types";

interface SnapshotPopoverProps {
  layout: LayoutPreset;
  activeSymbol: string;
  activeTimeframe: string;
  statusLabel: string;
}

type ActionKey = "chart-save" | "chart-copy" | "ws-save" | "ws-copy";

function buildTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

export function SnapshotPopover({
  layout,
  activeSymbol,
  activeTimeframe,
  statusLabel,
}: SnapshotPopoverProps) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    key: ActionKey;
    text: string;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const isSingleChart = layout === "1x1";

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const triggerFeedback = (key: ActionKey, text: string, autoClose = false) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setFeedback({ key, text });
    if (autoClose) {
      closeTimerRef.current = window.setTimeout(() => {
        setOpen(false);
        setFeedback((prev) => (prev?.key === key ? null : prev));
        closeTimerRef.current = null;
      }, 850);
      return;
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback((prev) => (prev?.key === key ? null : prev));
      feedbackTimerRef.current = null;
    }, 1500);
  };

  const handleAction = async (
    target: "chart" | "workspace",
    mode: "save" | "copy",
  ) => {
    const key: ActionKey = `${target === "chart" ? "chart" : "ws"}-${mode}`;
    try {
      const blob =
        target === "chart"
          ? await captureChartOnly(activeSymbol, activeTimeframe)
          : await captureFullWorkspace({
              symbol: activeSymbol,
              timeframe: activeTimeframe,
              statusLabel,
            });

      if (mode === "save") {
        const prefix =
          target === "chart"
            ? `tsh-chart-${activeSymbol}-${activeTimeframe}`
            : "tsh-workspace";
        downloadPngBlob(blob, `${prefix}-${buildTimestamp()}.png`);
        triggerFeedback(key, "Saved", true);
      } else {
        await copyPngBlobToClipboard(blob);
        triggerFeedback(key, "Copied", true);
      }
    } catch {
      triggerFeedback(key, "Failed");
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Take snapshot"
        className={`flex items-center justify-center w-6 h-6 transition-colors cursor-pointer ${
          open
            ? "bg-(--tsh-elevated) text-(--tsh-text-primary)"
            : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated)"
        }`}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
        >
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
      </button>

      {open && (
        <div className="fixed inset-x-2 top-[calc(2.5rem+env(safe-area-inset-top)+0.25rem)] z-50 mx-auto max-w-72 border border-(--tsh-border) bg-(--tsh-surface) p-2.5 sm:inset-x-auto sm:mx-0 sm:w-72 sm:absolute sm:right-0 sm:top-full sm:mt-1 sm:z-40">
          <div className="mb-2 text-[10px] font-mono tracking-wider text-(--tsh-text-muted)">
            SNAPSHOT
          </div>

          <div className={isSingleChart ? "" : "opacity-45"}>
            <div className="flex items-baseline justify-between mb-1.5">
              <span className="text-[11px] font-mono font-semibold text-(--tsh-text-primary)">
                Chart Only
              </span>
              <span className="text-[10px] font-mono text-(--tsh-text-muted)">
                {isSingleChart ? "Canvas & price scale" : "1x1 mode only"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!isSingleChart}
                onClick={() => void handleAction("chart", "save")}
                className="flex items-center justify-center gap-1.5 h-8 sm:h-7 px-2 text-[11px] font-mono border border-(--tsh-border) bg-(--tsh-canvas) text-(--tsh-text-primary) hover:bg-(--tsh-elevated) disabled:pointer-events-none cursor-pointer transition-colors"
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>
                  {feedback?.key === "chart-save" ? feedback.text : "Save .png"}
                </span>
              </button>

              <button
                type="button"
                disabled={!isSingleChart}
                onClick={() => void handleAction("chart", "copy")}
                className="flex items-center justify-center gap-1.5 h-8 sm:h-7 px-2 text-[11px] font-mono border border-(--tsh-border) bg-(--tsh-canvas) text-(--tsh-text-primary) hover:bg-(--tsh-elevated) disabled:pointer-events-none cursor-pointer transition-colors"
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="9" y="9" width="13" height="13" rx="1" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <span>
                  {feedback?.key === "chart-copy" ? feedback.text : "Copy"}
                </span>
              </button>
            </div>
          </div>

          <div className="h-px bg-(--tsh-border) my-2.5" />

          <div>
            <div className="flex items-baseline justify-between mb-1.5">
              <span className="text-[11px] font-mono font-semibold text-(--tsh-text-primary)">
                Full Workspace
              </span>
              <span className="text-[10px] font-mono text-(--tsh-text-muted)">
                Header, charts & panels
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => void handleAction("workspace", "save")}
                className="flex items-center justify-center gap-1.5 h-8 sm:h-7 px-2 text-[11px] font-mono border border-(--tsh-border) bg-(--tsh-canvas) text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer transition-colors"
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>
                  {feedback?.key === "ws-save" ? feedback.text : "Save .png"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleAction("workspace", "copy")}
                className="flex items-center justify-center gap-1.5 h-8 sm:h-7 px-2 text-[11px] font-mono border border-(--tsh-border) bg-(--tsh-canvas) text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer transition-colors"
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="9" y="9" width="13" height="13" rx="1" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <span>
                  {feedback?.key === "ws-copy" ? feedback.text : "Copy"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
