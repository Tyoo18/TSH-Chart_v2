import { useEffect, useState } from "react";
import type { SymbolSpec } from "../../core/types";
import { getSymbolSpec } from "../../data/binance";
import type { IndicatorSettingsFormProps } from "../types";
import { formatLevelPrice } from "./footprintMath";
import {
  formatCompactUsd,
  normalizeFootprintParams,
  TICK_MULTIPLIER_PRESETS,
  type FootprintMode,
  type FootprintPalettePreset,
  type FootprintParams,
  type FootprintTickMode,
} from "./types";
import {
  requestPauseFootprintScan,
  requestResumeFootprintScan,
  requestRetryFootprintScan,
  requestScanOlderFootprint,
  useFootprintFeedMeta,
} from "./useFootprintFeed";

const MODE_OPTIONS: { value: FootprintMode; label: string }[] = [
  { value: "bid_ask", label: "Bid x Ask" },
  { value: "profile", label: "Profile" },
  { value: "delta", label: "Delta" },
];
const TICK_MODE_OPTIONS: { value: FootprintTickMode; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "manual", label: "Manual" },
];
const IMB_NOTIONAL_PRESETS = [0, 5_000, 15_000, 25_000, 50_000, 100_000];
const ABS_NOTIONAL_PRESETS = [
  25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000,
];
const PALETTES: { value: FootprintPalettePreset; label: string }[] = [
  { value: "mono", label: "Mono" },
  { value: "classic", label: "Classic" },
  { value: "terminal", label: "Terminal" },
  { value: "custom", label: "Custom" },
];

function formatClock(ms: number | null): string {
  if (!ms) return "--:--";
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

interface NumberFieldProps {
  value: number;
  min: number;
  max: number;
  step?: number | "any";
  round?: boolean;
  onCommit: (next: number) => void;
  className?: string;
}

function NumberField({
  value,
  min,
  max,
  step = 1,
  round = false,
  onCommit,
  className = "",
}: NumberFieldProps) {
  const [draft, setDraft] = useState(() => String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const handleChange = (raw: string) => {
    setDraft(raw);
    const trimmed = raw.trim();
    if (trimmed === "") return;
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < min || n > max) return;
    onCommit(round ? Math.round(n) : n);
  };

  const handleBlur = () => {
    const trimmed = draft.trim();
    if (trimmed === "") {
      setDraft(String(value));
      return;
    }
    const n = Number(trimmed);
    if (!Number.isFinite(n)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, round ? Math.round(n) : n));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };

  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      value={draft}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      className={className}
    />
  );
}

export function FootprintSettings({
  symbol,
  params,
  onChange,
}: IndicatorSettingsFormProps) {
  const [tab, setTab] = useState<"data" | "plot">("data");
  const [absOpen, setAbsOpen] = useState(false);
  const [spec, setSpec] = useState<SymbolSpec>({
    tickSize: 0.01,
    precision: 2,
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const feedMeta = useFootprintFeedMeta(symbol);
  const current = normalizeFootprintParams(params, symbol);

  useEffect(() => {
    let active = true;
    void getSymbolSpec(symbol)
      .then((next) => {
        if (active) setSpec(next);
      })
      .catch(() => {
        // Keep fallback spec
      });
    return () => {
      active = false;
    };
  }, [symbol]);

  useEffect(() => {
    if (feedMeta.backoffUntil <= Date.now()) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= feedMeta.backoffUntil) {
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [feedMeta.backoffUntil]);

  const patch = (next: Partial<FootprintParams>) => {
    onChange({ ...current, ...next });
  };

  const manualStep =
    current.customTickStep > 0
      ? current.customTickStep
      : spec.tickSize * Math.max(1, current.tickMultiplier);
  const effectiveStep =
    current.tickMode === "manual"
      ? manualStep
      : feedMeta.resolvedTickStep > 0
        ? feedMeta.resolvedTickStep
        : 0;
  const backoffSec =
    feedMeta.backoffUntil > nowMs
      ? Math.ceil((feedMeta.backoffUntil - nowMs) / 1000)
      : 0;

  const statusAction = feedMeta.stoppedByError
    ? { label: "Retry", onClick: () => requestRetryFootprintScan(symbol) }
    : feedMeta.scanning
      ? { label: "Pause", onClick: () => requestPauseFootprintScan(symbol) }
      : feedMeta.paused
        ? { label: "Resume", onClick: () => requestResumeFootprintScan(symbol) }
        : {
            label: "Scan older",
            onClick: () => requestScanOlderFootprint(symbol),
          };

  const statusSuffix =
    backoffSec > 0
      ? ` · backoff ${backoffSec}s`
      : feedMeta.stoppedByError
        ? " · error"
        : feedMeta.scanning
          ? " · scan..."
          : feedMeta.paused
            ? " · paused"
            : feedMeta.reachedChartStart
              ? " · full"
              : "";

  const compactInputClass =
    "w-24 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2 py-1 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary) outline-none focus:border-(--tsh-border-strong)";

  return (
    <div className="flex flex-col gap-3 text-[11px] text-(--tsh-text-primary)">
      <div className="flex border-b border-(--tsh-border)">
        {(["data", "plot"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-[11px] font-medium capitalize cursor-pointer ${
              tab === key
                ? "border-(--tsh-accent) text-(--tsh-text-primary)"
                : "border-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
            }`}
          >
            {key}
          </button>
        ))}
      </div>

      {tab === "data" ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2.5 py-1.5 font-mono text-[10px] text-(--tsh-text-muted)">
            <span className="truncate tabular-nums">
              {feedMeta.tradeCount.toLocaleString()} trades ·{" "}
              {feedMeta.coveredBarCount}/{feedMeta.barCount} bars · since{" "}
              {formatClock(feedMeta.oldestTimeMs)}
              {statusSuffix}
            </span>
            <button
              type="button"
              onClick={statusAction.onClick}
              className="shrink-0 rounded-xs border border-(--tsh-border) px-2 py-0.5 text-[9px] text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer"
            >
              {statusAction.label}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase text-(--tsh-text-muted)">
              Display Mode
            </span>
            <div className="flex overflow-hidden rounded-xs border border-(--tsh-border)">
              {MODE_OPTIONS.map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => patch({ mode: opt.value })}
                  className={`px-2.5 py-1 font-mono text-[10px] cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.mode === opt.value
                      ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-(--tsh-border) pt-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase text-(--tsh-text-muted)">
                  Tick Step ({symbol})
                </span>
                <span className="font-mono text-[10px] tabular-nums text-(--tsh-highlight)">
                  {effectiveStep > 0
                    ? `step = ${formatLevelPrice(effectiveStep, spec, effectiveStep)}`
                    : "step = auto"}
                </span>
              </div>
              <div className="flex overflow-hidden rounded-xs border border-(--tsh-border)">
                {TICK_MODE_OPTIONS.map((opt, idx) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => patch({ tickMode: opt.value })}
                    className={`px-2 py-1 font-mono text-[9px] cursor-pointer ${
                      idx > 0 ? "border-l border-(--tsh-border)" : ""
                    } ${
                      current.tickMode === opt.value
                        ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                        : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {current.tickMode === "manual" ? (
              <>
                <div className="grid grid-cols-7 overflow-hidden rounded-xs border border-(--tsh-border)">
                  {TICK_MULTIPLIER_PRESETS.map((mult, idx) => (
                    <button
                      key={mult}
                      type="button"
                      onClick={() =>
                        patch({ tickMultiplier: mult, customTickStep: 0 })
                      }
                      className={`py-1 font-mono text-[9px] cursor-pointer ${
                        idx > 0 ? "border-l border-(--tsh-border)" : ""
                      } ${
                        current.customTickStep === 0 &&
                        current.tickMultiplier === mult
                          ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                          : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                      }`}
                    >
                      {mult}x
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-(--tsh-text-muted)">
                    Custom step (0 = preset {spec.tickSize})
                  </span>
                  <NumberField
                    value={current.customTickStep}
                    min={0}
                    max={1_000_000}
                    step="any"
                    onCommit={(customTickStep) => patch({ customTickStep })}
                    className={compactInputClass}
                  />
                </div>
              </>
            ) : (
              <span className="text-[10px] text-(--tsh-text-muted)">
                Auto picks a clean {spec.tickSize} multiple targeting 10-18 rows
                per candle.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-2 border-t border-(--tsh-border) pt-2">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-[10px] uppercase text-(--tsh-text-muted)">
                Diagonal Imbalance
              </span>
              <input
                type="checkbox"
                checked={current.showImbalances}
                onChange={(e) => patch({ showImbalances: e.target.checked })}
                className="accent-(--tsh-accent) cursor-pointer"
              />
            </label>

            {current.showImbalances ? (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-(--tsh-text-muted)">
                    Ratio threshold (%)
                  </span>
                  <NumberField
                    value={current.imbalanceRatioPct}
                    min={150}
                    max={1000}
                    step={25}
                    round
                    onCommit={(imbalanceRatioPct) =>
                      patch({ imbalanceRatioPct })
                    }
                    className={compactInputClass}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-(--tsh-text-muted)">
                    Min vol USDT ({symbol})
                  </span>
                  <NumberField
                    value={current.minImbalanceNotional}
                    min={0}
                    max={100_000_000}
                    step={5000}
                    onCommit={(minImbalanceNotional) =>
                      patch({ minImbalanceNotional })
                    }
                    className={compactInputClass}
                  />
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {IMB_NOTIONAL_PRESETS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => patch({ minImbalanceNotional: val })}
                      className={`rounded-xs border py-1 font-mono text-[9px] cursor-pointer ${
                        current.minImbalanceNotional === val
                          ? "border-(--tsh-accent) bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                          : "border-(--tsh-border) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                      }`}
                    >
                      {val === 0 ? "0" : formatCompactUsd(val)}
                    </button>
                  ))}
                </div>

                <label className="mt-1 flex items-center justify-between gap-2 border-t border-(--tsh-border) pt-2 cursor-pointer">
                  <span className="text-[10px] text-(--tsh-text-muted)">
                    Stacked imbalance zones
                  </span>
                  <input
                    type="checkbox"
                    checked={current.showStackedImbalances}
                    onChange={(e) =>
                      patch({ showStackedImbalances: e.target.checked })
                    }
                    className="accent-(--tsh-accent) cursor-pointer"
                  />
                </label>

                {current.showStackedImbalances ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-(--tsh-text-muted)">
                      Min consecutive levels
                    </span>
                    <NumberField
                      value={current.stackedMinCount}
                      min={2}
                      max={10}
                      step={1}
                      round
                      onCommit={(stackedMinCount) => patch({ stackedMinCount })}
                      className={compactInputClass}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-2 border-t border-(--tsh-border) pt-2">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-[10px] uppercase text-(--tsh-text-muted)">
                Highlight Absorption Cells
              </span>
              <input
                type="checkbox"
                checked={current.highlightAbsorption}
                onChange={(e) =>
                  patch({ highlightAbsorption: e.target.checked })
                }
                className="accent-(--tsh-accent) cursor-pointer"
              />
            </label>

            {current.highlightAbsorption ? (
              <div>
                <button
                  type="button"
                  onClick={() => setAbsOpen((prev) => !prev)}
                  aria-expanded={absOpen}
                  className="flex w-full items-center justify-between gap-2 py-0.5 text-[10px] text-(--tsh-text-muted) hover:text-(--tsh-text-primary) cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 uppercase">
                    <svg
                      viewBox="0 0 12 12"
                      className={`h-2.5 w-2.5 transition-transform ${
                        absOpen ? "rotate-90" : ""
                      }`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.6}
                      aria-hidden="true"
                    >
                      <path d="M4.5 2.5L8 6l-3.5 3.5" />
                    </svg>
                    <span>Absorption Thresholds</span>
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatCompactUsd(current.absorptionMinNotional)} ·{" "}
                    {current.absorptionMinDeltaRatioPct}% /{" "}
                    {current.absorptionMaxPenetrationTicks}t
                  </span>
                </button>

                {absOpen ? (
                  <div className="mt-2 flex flex-col gap-2 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-(--tsh-text-muted)">
                        Min vol USDT ({symbol})
                      </span>
                      <NumberField
                        value={current.absorptionMinNotional}
                        min={100}
                        max={100_000_000}
                        step={10000}
                        onCommit={(absorptionMinNotional) =>
                          patch({ absorptionMinNotional })
                        }
                        className="w-24 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary) outline-none focus:border-(--tsh-border-strong)"
                      />
                    </div>
                    <div className="grid grid-cols-6 gap-1">
                      {ABS_NOTIONAL_PRESETS.map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => patch({ absorptionMinNotional: val })}
                          className={`rounded-xs border py-1 font-mono text-[9px] cursor-pointer ${
                            current.absorptionMinNotional === val
                              ? "border-(--tsh-accent) bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                              : "border-(--tsh-border) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                          }`}
                        >
                          {formatCompactUsd(val)}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-(--tsh-text-muted)">
                        Min delta ratio (%)
                      </span>
                      <NumberField
                        value={current.absorptionMinDeltaRatioPct}
                        min={5}
                        max={95}
                        step={1}
                        round
                        onCommit={(absorptionMinDeltaRatioPct) =>
                          patch({ absorptionMinDeltaRatioPct })
                        }
                        className="w-20 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary) outline-none focus:border-(--tsh-border-strong)"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-(--tsh-text-muted)">
                        Max penetration (ticks)
                      </span>
                      <NumberField
                        value={current.absorptionMaxPenetrationTicks}
                        min={0}
                        max={20}
                        step={1}
                        round
                        onCommit={(absorptionMaxPenetrationTicks) =>
                          patch({ absorptionMaxPenetrationTicks })
                        }
                        className="w-20 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary) outline-none focus:border-(--tsh-border-strong)"
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] uppercase text-(--tsh-text-muted)">
              Color Preset
            </label>
            <div className="grid grid-cols-4 overflow-hidden rounded-xs border border-(--tsh-border)">
              {PALETTES.map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => patch({ palettePreset: opt.value })}
                  className={`py-1.5 font-mono text-[10px] cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.palettePreset === opt.value
                      ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {current.palettePreset === "custom" ? (
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: "bidColor", label: "Bid (sell)" },
                  { key: "askColor", label: "Ask (buy)" },
                  { key: "pocColor", label: "POC" },
                ] as const
              ).map(({ key, label }) => (
                <label
                  key={key}
                  className="flex flex-col gap-1 text-[10px] text-(--tsh-text-muted)"
                >
                  <span>{label}</span>
                  <div className="flex items-center gap-1.5 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-1.5 py-1">
                    <input
                      type="color"
                      value={current[key]}
                      onChange={(e) => patch({ [key]: e.target.value })}
                      className="h-4 w-5 border-0 bg-transparent p-0 cursor-pointer"
                    />
                    <span className="truncate font-mono text-[9px] text-(--tsh-text-primary)">
                      {current[key]}
                    </span>
                  </div>
                </label>
              ))}
            </div>
          ) : null}

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] text-(--tsh-text-muted)">
              <span className="uppercase">Cell Opacity</span>
              <span className="font-mono tabular-nums text-(--tsh-text-primary)">
                {Math.round(current.cellOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={85}
              step={5}
              value={Math.round(current.cellOpacity * 100)}
              onChange={(e) =>
                patch({ cellOpacity: Number(e.target.value) / 100 })
              }
              className="accent-(--tsh-accent) cursor-pointer"
            />
          </div>

          <div className="flex flex-col gap-2 border-t border-(--tsh-border) pt-2">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Show candle footprint overlay</span>
              <input
                type="checkbox"
                checked={current.showCandleOverlay}
                onChange={(e) => patch({ showCandleOverlay: e.target.checked })}
                className="accent-(--tsh-accent) cursor-pointer"
              />
            </label>
            {!current.showCandleOverlay ? (
              <span className="text-[9px] text-(--tsh-text-muted)">
                Stacked zones, tooltip, and dock FP table stay active without
                zooming candles.
              </span>
            ) : null}
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Show hover tooltip</span>
              <input
                type="checkbox"
                checked={current.showTooltip}
                onChange={(e) => patch({ showTooltip: e.target.checked })}
                className="accent-(--tsh-accent) cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Show POC outline</span>
              <input
                type="checkbox"
                checked={current.showPoc}
                onChange={(e) => patch({ showPoc: e.target.checked })}
                className="accent-(--tsh-accent) cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Show summary strip (Vol / D / D%)</span>
              <input
                type="checkbox"
                checked={current.showSummaryStrip}
                onChange={(e) => patch({ showSummaryStrip: e.target.checked })}
                className="accent-(--tsh-accent) cursor-pointer"
              />
            </label>
            <label
              className={`flex items-center justify-between gap-2 ${
                current.showSummaryStrip
                  ? "cursor-pointer"
                  : "cursor-not-allowed opacity-45"
              }`}
            >
              <span>Show Min / Max Delta rows</span>
              <input
                type="checkbox"
                disabled={!current.showSummaryStrip}
                checked={current.showMinMaxDelta}
                onChange={(e) => patch({ showMinMaxDelta: e.target.checked })}
                className="accent-(--tsh-accent) cursor-pointer disabled:cursor-not-allowed"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
