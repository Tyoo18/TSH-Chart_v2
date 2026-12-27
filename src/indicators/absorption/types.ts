import type { IndicatorParams } from "../types";

export type AbsorptionZoneLengthMode = "until_broken" | "fixed";
export type AbsorptionZoneHeightPreset = "thin" | "med" | "bold";
export type AbsorptionZoneDisplayMode =
  | "all"
  | "proximity_rail"
  | "rail_only"
  | "off";
export type AbsorptionSensitivity = "low" | "balanced" | "strict";
export type AbsorptionSideFilter = "both" | "bull" | "bear";
export type AbsorptionPalettePreset =
  | "mono"
  | "classic"
  | "terminal"
  | "custom";

export interface AbsorptionParams {
  tickMultiplier: number;
  customTickStep: number;
  minBucketNotional: number;
  sensitivity: AbsorptionSensitivity;
  customMinDeltaRatioPct: number | null;
  customMaxPenetrationTicks: number | null;
  sideFilter: AbsorptionSideFilter;
  zoneLengthMode: AbsorptionZoneLengthMode;
  extendBars: number;
  zoneHeight: AbsorptionZoneHeightPreset;
  zoneDisplay: AbsorptionZoneDisplayMode;
  proximityRadiusPct: number;
  hideBrokenInRail: boolean;
  showBroken: boolean;
  maxZones: number;
  palettePreset: AbsorptionPalettePreset;
  bullColor: string;
  bearColor: string;
  fillOpacity: number;
}

export interface AbsorptionSignal {
  id: string;
  barTime: number;
  barHigh: number;
  barLow: number;
  endBarTime: number;
  spanBars: number;
  side: "bull" | "bear";
  bucketIdx: number;
  bucketLow: number;
  bucketHigh: number;
  bucketMid: number;
  tickStep: number;
  buyNotional: number;
  sellNotional: number;
  totalNotional: number;
  deltaNotional: number;
  deltaRatio: number;
  fills: number;
  broken: boolean;
  isLiveBar: boolean;
  touchCount?: number;
  anchorBarTime?: number;
  lastTouchBarTime?: number;
}

export interface AbsorptionFeedMeta {
  symbol: string;
  tradeCount: number;
  minuteCount: number;
  oldestTimeMs: number | null;
  barCount: number;
  signalCount: number;
  scanning: boolean;
  reachedChartStart: boolean;
  backoffUntil: number;
  stoppedByError: boolean;
}

export const TICK_MULTIPLIER_PRESETS = [5, 10, 25, 50, 100, 250, 500] as const;

export const SENSITIVITY_PRESETS: Record<
  AbsorptionSensitivity,
  { label: string; minDeltaRatio: number; maxPenetrationTicks: number }
> = {
  low: { label: "Low", minDeltaRatio: 0.25, maxPenetrationTicks: 4 },
  balanced: { label: "Balanced", minDeltaRatio: 0.35, maxPenetrationTicks: 2 },
  strict: { label: "Strict", minDeltaRatio: 0.5, maxPenetrationTicks: 1 },
};

export function resolveEffectiveThresholds(params: AbsorptionParams): {
  minDeltaRatio: number;
  maxPenetrationTicks: number;
  isOverridden: boolean;
} {
  const preset = SENSITIVITY_PRESETS[params.sensitivity];
  const minDeltaRatio =
    params.customMinDeltaRatioPct !== null
      ? params.customMinDeltaRatioPct / 100
      : preset.minDeltaRatio;
  const maxPenetrationTicks =
    params.customMaxPenetrationTicks !== null
      ? params.customMaxPenetrationTicks
      : preset.maxPenetrationTicks;
  return {
    minDeltaRatio,
    maxPenetrationTicks,
    isOverridden:
      params.customMinDeltaRatioPct !== null ||
      params.customMaxPenetrationTicks !== null,
  };
}

export function getProximityExitPct(enterPct: number): number {
  return enterPct + Math.max(0.05, enterPct * 0.25);
}

export const ZONE_HEIGHT_PX: Record<AbsorptionZoneHeightPreset, number> = {
  thin: 5,
  med: 8,
  bold: 12,
};

export function getDefaultSymbolParams(symbol: string): {
  tickMultiplier: number;
  minBucketNotional: number;
} {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) {
    return { tickMultiplier: 100, minBucketNotional: 300_000 };
  }
  if (sym.startsWith("ETH") || sym.startsWith("SOL")) {
    return { tickMultiplier: 50, minBucketNotional: 100_000 };
  }
  if (sym.startsWith("XAU") || sym.startsWith("PAXG")) {
    return { tickMultiplier: 25, minBucketNotional: 75_000 };
  }
  return { tickMultiplier: 25, minBucketNotional: 50_000 };
}

export function getDefaultAbsorptionParams(symbol: string): AbsorptionParams {
  const symDefaults = getDefaultSymbolParams(symbol);
  return {
    tickMultiplier: symDefaults.tickMultiplier,
    customTickStep: 0,
    minBucketNotional: symDefaults.minBucketNotional,
    sensitivity: "balanced",
    customMinDeltaRatioPct: null,
    customMaxPenetrationTicks: null,
    sideFilter: "both",
    zoneLengthMode: "until_broken",
    extendBars: 12,
    zoneHeight: "med",
    zoneDisplay: "all",
    proximityRadiusPct: 0.3,
    hideBrokenInRail: true,
    showBroken: true,
    maxZones: 120,
    palettePreset: "classic",
    bullColor: "#22e55c",
    bearColor: "#d946ef",
    fillOpacity: 0.16,
  };
}

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

function clampNum(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeAbsorptionParams(
  raw: IndicatorParams | undefined,
  symbol: string,
): AbsorptionParams {
  const base = getDefaultAbsorptionParams(symbol);
  const src = raw ?? {};

  const sensitivity: AbsorptionSensitivity =
    src.sensitivity === "low" ||
    src.sensitivity === "balanced" ||
    src.sensitivity === "strict"
      ? src.sensitivity
      : base.sensitivity;

  const sideFilter: AbsorptionSideFilter =
    src.sideFilter === "bull" ||
    src.sideFilter === "bear" ||
    src.sideFilter === "both"
      ? src.sideFilter
      : base.sideFilter;

  const zoneLengthMode: AbsorptionZoneLengthMode =
    src.zoneLengthMode === "fixed" || src.zoneLengthMode === "until_broken"
      ? src.zoneLengthMode
      : base.zoneLengthMode;

  const zoneHeight: AbsorptionZoneHeightPreset =
    src.zoneHeight === "thin" ||
    src.zoneHeight === "med" ||
    src.zoneHeight === "bold"
      ? src.zoneHeight
      : base.zoneHeight;

  const zoneDisplay: AbsorptionZoneDisplayMode =
    src.zoneDisplay === "all" ||
    src.zoneDisplay === "proximity_rail" ||
    src.zoneDisplay === "rail_only" ||
    src.zoneDisplay === "off"
      ? src.zoneDisplay
      : base.zoneDisplay;

  const palettePreset: AbsorptionPalettePreset =
    src.palettePreset === "classic" ||
    src.palettePreset === "terminal" ||
    src.palettePreset === "custom" ||
    src.palettePreset === "mono"
      ? src.palettePreset
      : base.palettePreset;

  const rawMinRatio = src.customMinDeltaRatioPct;
  const customMinDeltaRatioPct =
    rawMinRatio === null || rawMinRatio === undefined || rawMinRatio === ""
      ? null
      : Number.isFinite(Number(rawMinRatio))
        ? Math.round(Math.min(95, Math.max(5, Number(rawMinRatio))))
        : null;

  const rawMaxPen = src.customMaxPenetrationTicks;
  const customMaxPenetrationTicks =
    rawMaxPen === null || rawMaxPen === undefined || rawMaxPen === ""
      ? null
      : Number.isFinite(Number(rawMaxPen))
        ? Math.round(Math.min(20, Math.max(0, Number(rawMaxPen))))
        : null;

  return {
    tickMultiplier: Math.round(
      clampNum(src.tickMultiplier, base.tickMultiplier, 1, 10000),
    ),
    customTickStep: clampNum(src.customTickStep, base.customTickStep, 0, 1e6),
    minBucketNotional: clampNum(
      src.minBucketNotional,
      base.minBucketNotional,
      100,
      1e9,
    ),
    sensitivity,
    customMinDeltaRatioPct,
    customMaxPenetrationTicks,
    sideFilter,
    zoneLengthMode,
    extendBars: Math.round(clampNum(src.extendBars, base.extendBars, 1, 80)),
    zoneHeight,
    zoneDisplay,
    proximityRadiusPct:
      Math.round(
        clampNum(src.proximityRadiusPct, base.proximityRadiusPct, 0.05, 5) *
          100,
      ) / 100,
    hideBrokenInRail:
      typeof src.hideBrokenInRail === "boolean"
        ? src.hideBrokenInRail
        : base.hideBrokenInRail,
    showBroken:
      typeof src.showBroken === "boolean" ? src.showBroken : base.showBroken,
    maxZones: Math.round(clampNum(src.maxZones, base.maxZones, 10, 300)),
    palettePreset,
    bullColor: isHexColor(src.bullColor) ? src.bullColor : base.bullColor,
    bearColor: isHexColor(src.bearColor) ? src.bearColor : base.bearColor,
    fillOpacity: clampNum(src.fillOpacity, base.fillOpacity, 0.05, 0.5),
  };
}

export function formatCompactUsd(value: number, signed = false): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : signed && value > 0 ? "+" : "";
  if (abs >= 1_000_000_000)
    return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}$${(abs / 1_000).toFixed(0)}K`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function getAbsorptionSummary(
  params: IndicatorParams,
  symbol: string,
): string {
  const p = normalizeAbsorptionParams(params, symbol);
  const stepLabel =
    p.customTickStep > 0 ? String(p.customTickStep) : `${p.tickMultiplier}x`;
  const sensLabel =
    p.customMinDeltaRatioPct !== null || p.customMaxPenetrationTicks !== null
      ? `${SENSITIVITY_PRESETS[p.sensitivity].label}*`
      : SENSITIVITY_PRESETS[p.sensitivity].label;
  return `${stepLabel} · >=${formatCompactUsd(p.minBucketNotional)} · ${sensLabel}`;
}
