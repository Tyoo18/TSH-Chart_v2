import { useEffect, useState } from "react";
import type { SymbolSpec } from "../../core/types";
import { getSymbolSpec } from "../../data/binance";
import type { IndicatorSettingsFormProps } from "../types";
import { formatStepPrice, resolveTickStep } from "./absorptionMath";
import {
  formatCompactUsd,
  getProximityExitPct,
  normalizeAbsorptionParams,
  resolveEffectiveThresholds,
  SENSITIVITY_PRESETS,
  TICK_MULTIPLIER_PRESETS,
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

const NOTIONAL_PRESETS = [
  50_000, 100_000, 250_000, 500_000, 1_000_000, 2_000_000,
];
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

  const [ratioDraft, setRatioDraft] = useState(() =>
    current.customMinDeltaRatioPct !== null
      ? String(current.customMinDeltaRatioPct)
      : "",
  );
  const [penDraft, setPenDraft] = useState(() =>
    current.customMaxPenetrationTicks !== null
      ? String(current.customMaxPenetrationTicks)
      : "",
  );

  useEffect(() => {
    setRatioDraft(
      current.customMinDeltaRatioPct !== null
        ? String(current.customMinDeltaRatioPct)
        : "",
    );
  }, [current.customMinDeltaRatioPct]);

  useEffect(() => {
    setPenDraft(
      current.customMaxPenetrationTicks !== null
        ? String(current.customMaxPenetrationTicks)
        : "",
    );
  }, [current.customMaxPenetrationTicks]);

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

  const handleRatioChange = (raw: string) => {
    setRatioDraft(raw);
    const trimmed = raw.trim();
    if (trimmed === "") {
      patch({ customMinDeltaRatioPct: null });
      return;
    }
    const n = Number(trimmed);
    if (Number.isFinite(n) && n >= 5 && n <= 95) {
      patch({ customMinDeltaRatioPct: Math.round(n) });
    }
  };

  const handleRatioBlur = () => {
    const trimmed = ratioDraft.trim();
    if (trimmed === "") {
      setRatioDraft("");
      if (current.customMinDeltaRatioPct !== null) {
        patch({ customMinDeltaRatioPct: null });
      }
      return;
    }
    const n = Number(trimmed);
    if (!Number.isFinite(n)) {
      setRatioDraft(
        current.customMinDeltaRatioPct !== null
          ? String(current.customMinDeltaRatioPct)
          : "",
      );
      return;
    }
    const clamped = Math.round(Math.min(95, Math.max(5, n)));
    setRatioDraft(String(clamped));
    patch({ customMinDeltaRatioPct: clamped });
  };

  const handlePenChange = (raw: string) => {
    setPenDraft(raw);
    const trimmed = raw.trim();
    if (trimmed === "") {
      patch({ customMaxPenetrationTicks: null });
      return;
    }
    const n = Number(trimmed);
    if (Number.isFinite(n) && n >= 0 && n <= 20) {
      patch({ customMaxPenetrationTicks: Math.round(n) });
    }
  };

  const handlePenBlur = () => {
    const trimmed = penDraft.trim();
    if (trimmed === "") {
      setPenDraft("");
      if (current.customMaxPenetrationTicks !== null) {
        patch({ customMaxPenetrationTicks: null });
      }
      return;
    }
    const n = Number(trimmed);
    if (!Number.isFinite(n)) {
      setPenDraft(
        current.customMaxPenetrationTicks !== null
          ? String(current.customMaxPenetrationTicks)
          : "",
      );
      return;
    }
    const clamped = Math.round(Math.min(20, Math.max(0, n)));
    setPenDraft(String(clamped));
    patch({ customMaxPenetrationTicks: clamped });
  };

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
                className="shrink-0 rounded-xs border border-(--tsh-border) px-2 py-0.5 text-[9px] text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer"
              >
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => requestScanOlderAbsorption(symbol)}
                className="shrink-0 rounded-xs border border-(--tsh-border) px-2 py-0.5 text-[9px] text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer"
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
              <input
                type="number"
                min={0}
                step="any"
                value={current.customTickStep}
                onChange={(e) =>
                  patch({
                    customTickStep: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-28 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2 py-1 text-right font-mono text-[10px] text-(--tsh-text-primary) outline-none focus:border-(--tsh-border-strong)"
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
            <input
              type="number"
              min={100}
              step={10000}
              value={current.minBucketNotional}
              onChange={(e) =>
                patch({
                  minBucketNotional: Math.max(
                    100,
                    Number(e.target.value) || 100,
                  ),
                })
              }
              className="rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2.5 py-1.5 font-mono text-[11px] text-(--tsh-text-primary) outline-none focus:border-(--tsh-border-strong)"
            />
            <div className="grid grid-cols-6 gap-1">
              {NOTIONAL_PRESETS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => patch({ minBucketNotional: val })}
                  className={`rounded-xs border py-1 font-mono text-[9px] cursor-pointer ${
                    current.minBucketNotional === val
                      ? "border-(--tsh-accent) bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                      : "border-(--tsh-border) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {formatCompactUsd(val).replace("$", "")}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-(--tsh-border) pt-2">
            <span className="text-[10px] uppercase text-(--tsh-text-muted)">
              Sensitivity
            </span>
            <div className="flex overflow-hidden rounded-xs border border-(--tsh-border)">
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
            <div className="flex overflow-hidden rounded-xs border border-(--tsh-border)">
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
              <div className="mt-2 flex flex-col gap-2 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="text-[10px] text-(--tsh-text-primary)">
                      Min Delta Ratio (%)
                    </span>
                    <span className="font-mono text-[9px] text-(--tsh-text-muted)">
                      Empty = preset ({presetRatioPct}%)
                    </span>
                  </div>
                  <input
                    type="number"
                    min={5}
                    max={95}
                    step={1}
                    placeholder={String(presetRatioPct)}
                    value={ratioDraft}
                    onChange={(e) => handleRatioChange(e.target.value)}
                    onBlur={handleRatioBlur}
                    className="w-20 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary) placeholder:text-(--tsh-text-muted) outline-none focus:border-(--tsh-border-strong)"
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
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={1}
                    placeholder={String(preset.maxPenetrationTicks)}
                    value={penDraft}
                    onChange={(e) => handlePenChange(e.target.value)}
                    onBlur={handlePenBlur}
                    className="w-20 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary) placeholder:text-(--tsh-text-muted) outline-none focus:border-(--tsh-border-strong)"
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
                      className="rounded-xs border border-(--tsh-border) px-2 py-0.5 text-[9px] text-(--tsh-text-muted) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary) cursor-pointer"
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
            <div className="grid grid-cols-4 overflow-hidden rounded-xs border border-(--tsh-border)">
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
              <div className="flex overflow-hidden rounded-xs border border-(--tsh-border)">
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
                <input
                  type="number"
                  min={1}
                  max={80}
                  value={current.extendBars}
                  onChange={(e) =>
                    patch({
                      extendBars: Math.min(
                        80,
                        Math.max(1, Math.round(Number(e.target.value) || 1)),
                      ),
                    })
                  }
                  className="w-20 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2 py-1 text-right font-mono text-[10px] text-(--tsh-text-primary) outline-none"
                />
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase text-(--tsh-text-muted)">
              Zone Height
            </span>
            <div className="flex overflow-hidden rounded-xs border border-(--tsh-border)">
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
                  <div className="flex items-center gap-1.5 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-1.5 py-1">
                    <input
                      type="color"
                      value={current[key]}
                      onChange={(e) => patch({ [key]: e.target.value })}
                      className="h-4 w-5 border-0 bg-transparent p-0 cursor-pointer"
                    />
                    <span className="font-mono text-[10px] text-(--tsh-text-primary)">
                      {current[key]}
                    </span>
                  </div>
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
