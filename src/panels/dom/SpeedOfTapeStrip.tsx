import { useEffect, useRef, useState } from "react";
import { NumberInput } from "../../components/NumberInput";
import type { PairSymbol } from "../../core/types";
import {
  SOT_WARMUP_SEC,
  SOT_WINDOW_OPTIONS,
  useSpeedOfTape,
  type SotMetric,
} from "./useSpeedOfTape";

interface SpeedOfTapeStripProps {
  symbol: PairSymbol;
}

function formatRate(value: number, metric: SotMetric): string {
  if (metric === "notional") {
    if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
    if (value >= 1_000) return `$${(value / 1_000).toFixed(value >= 100_000 ? 0 : 1)}K`;
    return `$${Math.round(value)}`;
  }
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(1);
  return value.toFixed(1);
}

export function SpeedOfTapeStrip({ symbol }: SpeedOfTapeStripProps) {
  const { snapshot, settings, updateSettings } = useSpeedOfTape(symbol);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const unitSuffix = settings.metric === "notional" ? "/s" : "/s";
  const buyLabel = formatRate(snapshot.buyRate, settings.metric);
  const sellLabel = formatRate(snapshot.sellRate, settings.metric);
  const hasFlow = snapshot.totalRate > 0;
  const buyBarPct = hasFlow ? snapshot.buyPct : 50;
  const sellBarPct = hasFlow ? snapshot.sellPct : 50;

  const stripHighlightStyle = snapshot.isSpike
    ? {
        backgroundColor:
          "color-mix(in srgb, var(--tsh-highlight) 16%, transparent)",
      }
    : undefined;

  return (
    <div
      ref={containerRef}
      style={stripHighlightStyle}
      className={`relative flex items-center gap-1.5 h-6 px-2 border-b bg-(--tsh-canvas) font-mono text-[10px] leading-none tabular-nums shrink-0 ${
        snapshot.isSpike
          ? "border-b-(--tsh-highlight)"
          : "border-b-(--tsh-border)"
      }`}
      title={
        snapshot.isWarmingUp
          ? `Speed of Tape (${settings.windowSec}s): baseline warming up (${snapshot.elapsedSec}s / ${SOT_WARMUP_SEC}s)`
          : `Speed of Tape (${settings.windowSec}s): ${buyLabel}${unitSuffix} buy vs ${sellLabel}${unitSuffix} sell | avg ${formatRate(snapshot.baselineRate, settings.metric)}${unitSuffix}`
      }
    >
      <span className="text-(--tsh-buy-text) font-medium whitespace-nowrap shrink-0">
        {buyLabel}
      </span>

      <div className="flex flex-1 h-1.5 min-w-6 bg-(--tsh-subtle) overflow-hidden">
        <div
          style={{
            width: `${buyBarPct}%`,
            backgroundColor: "var(--tsh-buy)",
            opacity: hasFlow ? 0.9 : 0.25,
          }}
          className="h-full transition-[width] duration-150"
        />
        <div
          style={{
            width: `${sellBarPct}%`,
            backgroundColor: "var(--tsh-sell)",
            opacity: hasFlow ? 0.9 : 0.25,
          }}
          className="h-full transition-[width] duration-150"
        />
      </div>

      <span className="text-(--tsh-sell-text) font-medium whitespace-nowrap shrink-0">
        {sellLabel}
      </span>

      <span
        className={`whitespace-nowrap shrink-0 ${
          snapshot.isWarmingUp
            ? "text-(--tsh-text-muted)"
            : snapshot.isSpike
              ? "text-(--tsh-highlight-text) font-semibold"
              : "text-(--tsh-text-secondary)"
        }`}
      >
        {snapshot.isWarmingUp
          ? "warming up"
          : snapshot.multiplier !== null
            ? `${snapshot.multiplier.toFixed(1)}x`
            : "-"}
      </span>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Speed of Tape settings"
        aria-expanded={open}
        className={`flex items-center justify-center w-4 h-4 rounded-(--tsh-radius-control) shrink-0 transition-colors cursor-pointer ${
          open
            ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
            : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-(--tsh-subtle)"
        }`}
      >
        <svg
          width="11"
          height="11"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M2 4h12M2 8h12M2 12h12" />
          <circle cx="5" cy="4" r="1.5" fill="var(--tsh-canvas)" />
          <circle cx="11" cy="8" r="1.5" fill="var(--tsh-canvas)" />
          <circle cx="7" cy="12" r="1.5" fill="var(--tsh-canvas)" />
        </svg>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Speed of Tape settings"
          className="absolute right-1.5 top-full mt-1 z-40 w-44 p-2 border border-(--tsh-border) rounded-(--tsh-radius-panel) bg-(--tsh-elevated) text-(--tsh-text-primary) flex flex-col gap-2"
        >
          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-(--tsh-text-muted) uppercase">
              Metric
            </span>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: "trades", label: "Trades/s" },
                  { id: "notional", label: "USDT/s" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ metric: opt.id })}
                  className={`h-6 px-1.5 border rounded-(--tsh-radius-control) text-[10px] cursor-pointer transition-colors ${
                    settings.metric === opt.id
                      ? "bg-(--tsh-accent) text-(--tsh-accent-fg) border-(--tsh-accent) font-medium"
                      : "bg-(--tsh-surface) text-(--tsh-text-secondary) border-(--tsh-border) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-(--tsh-text-muted) uppercase">
              Window
            </span>
            <div className="grid grid-cols-3 gap-1">
              {SOT_WINDOW_OPTIONS.map((win) => (
                <button
                  key={win}
                  type="button"
                  onClick={() => updateSettings({ windowSec: win })}
                  className={`h-6 border rounded-(--tsh-radius-control) text-[10px] cursor-pointer transition-colors ${
                    settings.windowSec === win
                      ? "bg-(--tsh-accent) text-(--tsh-accent-fg) border-(--tsh-accent) font-medium"
                      : "bg-(--tsh-surface) text-(--tsh-text-secondary) border-(--tsh-border) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {win}s
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-(--tsh-text-muted) uppercase">
              Spike (x)
            </span>
            <div className="w-16">
              <NumberInput
                value={settings.spikeMultiplier}
                onCommit={(val) => updateSettings({ spikeMultiplier: val })}
                min={1.1}
                max={20}
                ariaLabel="Speed of Tape spike multiplier"
                className="h-6 w-full px-1.5 border border-(--tsh-border) rounded-(--tsh-radius-control) bg-(--tsh-surface) text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary)"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
