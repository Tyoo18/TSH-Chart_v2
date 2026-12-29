import { useEffect, useState } from "react";

export type AsyncViewStatus = "idle" | "loading" | "ready" | "empty" | "error";

export interface AsyncStateProps {
  status: AsyncViewStatus;
  /** Minimum ms spent in "loading" before rendering the indicator. Default: 300ms. */
  delayMs?: number;
  label?: string;
  emptyLabel?: string;
  errorMessage?: string | null;
  onRetry?: () => void;
  compact?: boolean;
  overlay?: boolean;
  className?: string;
}

/**
 * Neutral, swappable loading / empty / error state indicator.
 * Visual style is intentionally minimal (square border matching header) so a
 * dithered renderer can replace only this component later.
 */
export function AsyncState({
  status,
  delayMs = 300,
  label = "Loading...",
  emptyLabel = "No data",
  errorMessage,
  onRetry,
  compact = false,
  overlay = false,
  className = "",
}: AsyncStateProps) {
  const [showLoading, setShowLoading] = useState(false);

  useEffect(() => {
    if (status !== "loading") {
      setShowLoading(false);
      return;
    }
    if (delayMs <= 0) {
      setShowLoading(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowLoading(true);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [status, delayMs]);

  if (status === "idle" || status === "ready") return null;
  if (status === "loading" && !showLoading) return null;

  const wrapperBase = overlay
    ? "pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-(--tsh-canvas)/70"
    : "flex items-center justify-center";

  const boxBase = compact
    ? "pointer-events-auto inline-flex items-center gap-1.5 border border-(--tsh-border) bg-(--tsh-surface) px-2 py-0.5 font-mono text-[10px]"
    : "pointer-events-auto inline-flex items-center gap-2 border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-1.5 font-mono text-[11px]";

  if (status === "loading") {
    return (
      <div className={`${wrapperBase} ${className}`} role="status" aria-live="polite">
        <div className={`${boxBase} text-(--tsh-text-secondary)`}>
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 bg-(--tsh-text-secondary) animate-pulse"
          />
          <span className="truncate">{label}</span>
        </div>
      </div>
    );
  }

  if (status === "empty") {
    return (
      <div className={`${wrapperBase} ${className}`} role="status">
        <div className={`${boxBase} text-(--tsh-text-muted)`}>
          <span className="truncate">{emptyLabel}</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`${wrapperBase} ${className}`} role="alert">
      <div className={`${boxBase} border-(--tsh-sell) text-(--tsh-sell-text)`}>
        <span className="truncate">{errorMessage || "Failed to load"}</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="cursor-pointer border border-(--tsh-border) bg-(--tsh-elevated) px-1.5 py-0.5 text-[10px] text-(--tsh-text-primary) hover:bg-(--tsh-subtle)"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}
