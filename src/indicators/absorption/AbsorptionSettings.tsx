import { AsyncState } from "../../components/AsyncState";
import { useEffect, useState } from "react";
import { ColorPicker } from "../../components/ColorPicker";
import { NumberInput } from "../../components/NumberInput";
import type { SymbolSpec } from "../../core/types";
import { getSymbolSpec } from "../../data/binance";
import type { IndicatorSettingsFormProps } from "../types";
import { formatStepPrice, resolveTickStep } from "./absorptionMath";
import {
  getProximityExitPct,
  normalizeAbsorptionParams,
  resolveEffectiveThresholds,
  SENSITIVITY_PRESETS,
  type AbsorptionPalettePreset,
  type AbsorptionParams,
  type AbsorptionSensitivity,
  type AbsorptionSideFilter,
  type AbsorptionZoneDisplayMode,
  type AbsorptionZoneHeightPreset,
  type AbsorptionZoneLengthMode,
} from "./types";
import {
  requestScanOlderAbsorption,
  requestStopAbsorptionScan,
  useAbsorptionFeedMeta,
} from "./useAbsorptionFeed";

function NumberField({
  value,
  min,
  max,
  step = 1,
  round = false,
  onCommit,
  className = "",
}: {
  value: number;
  min: number;
  max?: number;
  step?: number | "any";
  round?: boolean;
  onCommit: (next: number) => void;
  className?: string;
}) {
  return (
    <NumberInput
      value={value}
      min={min}
      max={max}
      integer={round || step === 1}
      onCommit={onCommit}
      className={className}
    />
  );
}

const SENSITIVITY_OPTIONS: AbsorptionSensitivity[] = [
  "low",
  "balanced",
  "strict",
];
const SIDE_FILTERS: { value: AbsorptionSideFilter; label: string }[] = [
  { value: "both", label: "Both" },
  { value: "bull", label: "Bull" },
  { value: "bear", label: "Bear" },
];
const LENGTH_MODES: { value: AbsorptionZoneLengthMode; label: string }[] = [
  { value: "until_broken", label: "Until broken" },
  { value: "fixed", label: "Fixed" },
];
const HEIGHT_OPTIONS: { value: AbsorptionZoneHeightPreset; label: string }[] = [
  { value: "thin", label: "Thin" },
  { value: "med", label: "Med" },
  { value: "bold", label: "Bold" },
];
const ZONE_DISPLAY_OPTIONS: {
  value: AbsorptionZoneDisplayMode;
  label: string;
  hint: string;
}[] = [
  { value: "all", label: "All", hint: "All zones on chart; rail off." },
  {
    value: "proximity_rail",
    label: "Prox+Rail",
    hint: "Auto-reveal near price + right rail.",
  },
  {
    value: "rail_only",
    label: "Rail",
    hint: "Rail only; click diamond to pin zone.",
  },
  { value: "off", label: "Off", hint: "Zones and rail hidden." },
];
const PALETTES: { value: AbsorptionPalettePreset; label: string }[] = [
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

export function AbsorptionSettings({
  symbol,
  params,
  onChange,
}: IndicatorSettingsFormProps) {
  const [tab, setTab] = useState<"data" | "plot">("data");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [spec, setSpec] = useState<SymbolSpec>({
    tickSize: 0.01,
    precision: 2,
  });
  const feedMeta = useAbsorptionFeedMeta(symbol);
  const current = normalizeAbsorptionParams(params, symbol);
  const preset = SENSITIVITY_PRESETS[current.sensitivity];
  const presetRatioPct = Math.round(preset.minDeltaRatio * 100);
  const thresholds = resolveEffectiveThresholds(current);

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

  const effectiveStep = resolveTickStep(spec, current);
  const backoffSec =
    feedMeta.backoffUntil > Date.now()
      ? Math.ceil((feedMeta.backoffUntil - Date.now()) / 1000)
      : 0;

  const patch = (next: Partial<AbsorptionParams>) => {
    onChange({ ...current, ...next });
  };

  return (
    <div className="flex flex-col gap-3 text-[11px] text-(--tsh-text-primary)">
      <div className="flex border-b border-(--tsh-border)">
        {(["data", "plot"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 text-[11px] font-medium capitalize cursor-pointer ${
              tab === key
                ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
            }`}
          >
            {key}
          </button>
        ))}
      </div>

      {tab === "data" ? (
        <div className="flex flex-col gap-3">
          {(feedMeta.scanning || feedMeta.stoppedByError || (feedMeta.signalCount === 0 && feedMeta.tradeCount === 0)) && (
            <AsyncState
              status={
                feedMeta.stoppedByError
                  ? "error"
                  : feedMeta.scanning
                    ? "loading"
                    : "empty"
              }
              label="Backfilling absorption..."
              emptyLabel="No absorption zones yet"
              errorMessage="Absorption scan stopped"
              compact
              className="justify-start"
            />
          )}
          <div className="flex items-center justify-between gap-2 border border-(--tsh-border) bg-(--tsh-canvas) px-2.5 py-1.5 font-mono text-[10px] text-(--tsh-text-muted)">
            <span className="truncate tabular-nums">
              {feedMeta.tradeCount.toLocaleString()} trades · since{" "}
              {formatClock(feedMeta.oldestTimeMs)} · {feedMeta.signalCount}{" "}
              zones
              {backoffSec > 0
                ? ` · backoff ${backoffSec}s`
                : feedMeta.scanning
                  ? " · scan..."
                  : feedMeta.reachedChartStart
                    ? " · full"
                    : feedMeta.stoppedByError
                      ? " · error"
                      : ""}
            </span>
            {feedMeta.scanning ? (
              <button
                type="button"
                onClick={() => requestStopAbsorptionScan(symbol)}
                className="shrink-0 border border-(--tsh-border) px-2 py-0.5 text-[9px] text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer"
              >
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => requestScanOlderAbsorption(symbol)}
                className="shrink-0 border border-(--tsh-border) px-2 py-0.5 text-[9px] text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer"
              >
                Scan older
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="uppercase text-(--tsh-text-muted)">
                Tick Step ({symbol})
              </span>
              <span className="font-mono tabular-nums text-(--tsh-highlight)">
                step = {formatStepPrice(effectiveStep, spec, effectiveStep)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-(--tsh-text-muted)">
                Custom step (0 = preset {spec.tickSize})
              </span>
              <NumberField
                min={0}
                step="any"
                value={current.customTickStep}
                onCommit={(customTickStep) => patch({ customTickStep })}
                className="w-28 border border-(--tsh-border) bg-(--tsh-canvas) px-2 py-1 text-right font-mono text-[10px] text-(--tsh-text-primary) outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="uppercase text-(--tsh-text-muted)">
                Min Volume (USDT)
              </span>
              <span className="font-mono text-(--tsh-text-muted)">
                Scoped to {symbol}
              </span>
            </div>
            <NumberField
              min={100}
              step={10000}
              value={current.minBucketNotional}
              onCommit={(minBucketNotional) => patch({ minBucketNotional })}
              className=" border border-(--tsh-border) bg-(--tsh-canvas) px-2.5 py-1.5 font-mono text-[11px] text-(--tsh-text-primary) outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-(--tsh-border) pt-2">
            <span className="text-[10px] uppercase text-(--tsh-text-muted)">
              Sensitivity
            </span>
            <div className="flex overflow-hidden border border-(--tsh-border)">
              {SENSITIVITY_OPTIONS.map((key, idx) => (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    patch({
                      sensitivity: key,
                      customMinDeltaRatioPct: null,
                      customMaxPenetrationTicks: null,
                    })
                  }
                  className={`px-2.5 py-1 font-mono text-[10px] cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.sensitivity === key
                      ? thresholds.isOverridden
                        ? "bg-(--tsh-subtle) text-(--tsh-text-muted)"
                        : "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {SENSITIVITY_PRESETS[key].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase text-(--tsh-text-muted)">
              Side Filter
            </span>
            <div className="flex overflow-hidden border border-(--tsh-border)">
              {SIDE_FILTERS.map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => patch({ sideFilter: opt.value })}
                  className={`px-2.5 py-1 font-mono text-[10px] cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.sideFilter === opt.value
                      ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-(--tsh-border) pt-2">
            <button
              type="button"
              onClick={() => setAdvancedOpen((prev) => !prev)}
              aria-expanded={advancedOpen}
              className="flex w-full items-center justify-between gap-2 py-0.5 text-[10px] cursor-pointer text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
            >
              <span className="flex items-center gap-1.5 uppercase">
                <svg
                  viewBox="0 0 12 12"
                  className={`h-2.5 w-2.5 transition-transform ${
                    advancedOpen ? "rotate-90" : ""
                  }`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.6}
                  aria-hidden="true"
                >
                  <path d="M4.5 2.5L8 6l-3.5 3.5" />
                </svg>
                <span>Advanced</span>
              </span>
              <span
                className={`font-mono tabular-nums ${
                  thresholds.isOverridden
                    ? "text-(--tsh-highlight)"
                    : "text-(--tsh-text-muted)"
                }`}
              >
                {Math.round(thresholds.minDeltaRatio * 100)}% /{" "}
                {thresholds.maxPenetrationTicks}t
                {thresholds.isOverridden ? " (custom)" : ""}
              </span>
            </button>

            {advancedOpen ? (
              <div className="mt-2 flex flex-col gap-2 border border-(--tsh-border) bg-(--tsh-canvas) p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="text-[10px] text-(--tsh-text-primary)">
                      Min Delta Ratio (%)
                    </span>
                    <span className="font-mono text-[9px] text-(--tsh-text-muted)">
                      Empty = preset ({presetRatioPct}%)
                    </span>
                  </div>
                  <NumberInput
                    value={current.customMinDeltaRatioPct}
                    min={5}
                    max={95}
                    integer
                    allowEmpty
                    placeholder={String(presetRatioPct)}
                    ariaLabel="Min Delta Ratio percent"
                    onCommit={(next) => patch({ customMinDeltaRatioPct: next })}
                    onCommitNullable={(next) => patch({ customMinDeltaRatioPct: next })}
                    className="w-20 border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary) placeholder:text-(--tsh-text-muted) outline-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="text-[10px] text-(--tsh-text-primary)">
                      Max Penetration (ticks)
                    </span>
                    <span className="font-mono text-[9px] text-(--tsh-text-muted)">
                      0 = exact wick · preset ({preset.maxPenetrationTicks})
                    </span>
                  </div>
                  <NumberInput
                    value={current.customMaxPenetrationTicks}
                    min={0}
                    max={20}
                    integer
                    allowEmpty
                    placeholder={String(preset.maxPenetrationTicks)}
                    ariaLabel="Max Penetration ticks"
                    onCommit={(next) => patch({ customMaxPenetrationTicks: next })}
                    onCommitNullable={(next) => patch({ customMaxPenetrationTicks: next })}
                    className="w-20 border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary) placeholder:text-(--tsh-text-muted) outline-none"
                  />
                </div>

                {thresholds.isOverridden ? (
                  <div className="flex justify-end border-t border-(--tsh-border) pt-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          customMinDeltaRatioPct: null,
                          customMaxPenetrationTicks: null,
                        })
                      }
                      className=" border border-(--tsh-border) px-2 py-0.5 text-[9px] text-(--tsh-text-muted) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary) cursor-pointer"
                    >
                      Use preset ({preset.label})
                    </button>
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
              Zone Display
            </label>
            <div className="grid grid-cols-4 overflow-hidden border border-(--tsh-border)">
              {ZONE_DISPLAY_OPTIONS.map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => patch({ zoneDisplay: opt.value })}
                  className={`py-1.5 font-mono text-[10px] cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.zoneDisplay === opt.value
                      ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <span className="text-[9.5px] text-(--tsh-text-muted)">
              {
                ZONE_DISPLAY_OPTIONS.find(
                  (o) => o.value === current.zoneDisplay,
                )?.hint
              }
            </span>
          </div>

          {current.zoneDisplay === "proximity_rail" ? (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[10px] text-(--tsh-text-muted)">
                <span className="uppercase">Proximity Radius</span>
                <span className="font-mono tabular-nums text-(--tsh-text-primary)">
                  {current.proximityRadiusPct.toFixed(2)}%{" "}
                  <span className="text-(--tsh-text-muted)">
                    (hide{" "}
                    {getProximityExitPct(current.proximityRadiusPct).toFixed(2)}
                    %)
                  </span>
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={3}
                step={0.05}
                value={current.proximityRadiusPct}
                onChange={(e) =>
                  patch({
                    proximityRadiusPct:
                      Math.round(Number(e.target.value) * 100) / 100,
                  })
                }
                className="accent-(--tsh-accent) cursor-pointer"
              />
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase text-(--tsh-text-muted)">
                Zone Length
              </span>
              <div className="flex overflow-hidden border border-(--tsh-border)">
                {LENGTH_MODES.map((opt, idx) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => patch({ zoneLengthMode: opt.value })}
                    className={`px-2.5 py-1 font-mono text-[10px] cursor-pointer ${
                      idx > 0 ? "border-l border-(--tsh-border)" : ""
                    } ${
                      current.zoneLengthMode === opt.value
                        ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                        : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            {current.zoneLengthMode === "fixed" ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-(--tsh-text-muted)">
                  Bars forward
                </span>
                <NumberField
                  min={1}
                  max={80}
                  round
                  value={current.extendBars}
                  onCommit={(extendBars) => patch({ extendBars })}
                  className="w-20 border border-(--tsh-border) bg-(--tsh-canvas) px-2 py-1 text-right font-mono text-[10px] text-(--tsh-text-primary) outline-none"
                />
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase text-(--tsh-text-muted)">
              Zone Height
            </span>
            <div className="flex overflow-hidden border border-(--tsh-border)">
              {HEIGHT_OPTIONS.map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => patch({ zoneHeight: opt.value })}
                  className={`px-2.5 py-1 font-mono text-[10px] cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.zoneHeight === opt.value
                      ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] uppercase text-(--tsh-text-muted)">
              Color Preset
            </label>
            <div className="grid grid-cols-4 overflow-hidden border border-(--tsh-border)">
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
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: "bullColor", label: "Bullish (buy wall)" },
                  { key: "bearColor", label: "Bearish (sell wall)" },
                ] as const
              ).map(({ key, label }) => (
                <label
                  key={key}
                  className="flex flex-col gap-1 text-[10px] text-(--tsh-text-muted)"
                >
                  <span>{label}</span>
                  <ColorPicker
                    value={current[key]}
                    ariaLabel={label}
                    showHex
                    containerClassName="w-full"
                    hexClassName="font-mono text-[10px] text-(--tsh-text-primary)"
                    onChange={(next) => patch({ [key]: next })}
                  />
                </label>
              ))}
            </div>
          ) : null}

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] text-(--tsh-text-muted)">
              <span className="uppercase">Fill Opacity</span>
              <span className="font-mono tabular-nums text-(--tsh-text-primary)">
                {Math.round(current.fillOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={50}
              step={5}
              value={Math.round(current.fillOpacity * 100)}
              onChange={(e) =>
                patch({ fillOpacity: Number(e.target.value) / 100 })
              }
              className="accent-(--tsh-accent) cursor-pointer"
            />
          </div>

          <div className="flex flex-col gap-2 border-t border-(--tsh-border) pt-2">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Show broken zones (dashed)</span>
              <input
                type="checkbox"
                checked={current.showBroken}
                onChange={(e) => patch({ showBroken: e.target.checked })}
                className="accent-(--tsh-accent) cursor-pointer"
              />
            </label>
            {current.zoneDisplay === "proximity_rail" ||
            current.zoneDisplay === "rail_only" ? (
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Hide broken zones in rail</span>
                <input
                  type="checkbox"
                  checked={current.hideBrokenInRail}
                  onChange={(e) =>
                    patch({ hideBrokenInRail: e.target.checked })
                  }
                  className="accent-(--tsh-accent) cursor-pointer"
                />
              </label>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
