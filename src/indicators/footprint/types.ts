import type { PairSymbol } from "../../core/types";

export type FootprintMode = "bid_ask" | "profile" | "delta";
export type FootprintTickMode = "auto" | "manual";
export type FootprintPalettePreset = "mono" | "classic" | "terminal" | "custom";

export const TICK_MULTIPLIER_PRESETS = [5, 10, 25, 50, 100, 250, 500] as const;

export const FOOTPRINT_LOD_THRESHOLDS = {
  bidAskMinBarSpacing: 48,
  profileMinBarSpacing: 18,
  profileTextBarSpacing: 44,
  deltaMinBarSpacing: 34,
  stackedZoneMinBarSpacing: 12,
} as const;

export const FOOTPRINT_SYMBOL_SCOPED_KEYS = [
  "tickMode",
  "tickMultiplier",
  "customTickStep",
  "minImbalanceNotional",
  "absorptionMinNotional",
] as const;

export interface FootprintParams extends Record<string, unknown> {
  mode: FootprintMode;
  tickMode: FootprintTickMode;
  tickMultiplier: number;
  customTickStep: number;
  showCandleOverlay: boolean;
  showTooltip: boolean;
  showPoc: boolean;
  showImbalances: boolean;
  imbalanceRatioPct: number;
  minImbalanceNotional: number;
  showStackedImbalances: boolean;
  stackedMinCount: number;
  showSummaryStrip: boolean;
  showMinMaxDelta: boolean;
  highlightAbsorption: boolean;
  absorptionMinNotional: number;
  absorptionMinDeltaRatioPct: number;
  absorptionMaxPenetrationTicks: number;
  palettePreset: FootprintPalettePreset;
  bidColor: string;
  askColor: string;
  pocColor: string;
  cellOpacity: number;
}

export interface FootprintLevel {
  bucketIdx: number;
  priceLow: number;
  priceHigh: number;
  priceMid: number;
  /** Aggressive buy notional (lifting ask, right side in Bid x Ask) */
  buyNotional: number;
  /** Aggressive sell notional (hitting bid, left side in Bid x Ask) */
  sellNotional: number;
  totalNotional: number;
  /** buyNotional - sellNotional */
  deltaNotional: number;
  fills: number;
  isPoc: boolean;
  /** Ask[p] >= Bid[p-1] * ratio with min notional guard */
  buyImbalance: boolean;
  /** Bid[p] >= Ask[p+1] * ratio with min notional guard */
  sellImbalance: boolean;
  absorptionSide: "bull" | "bear" | null;
}

export interface StackedImbalanceZone {
  side: "buy" | "sell";
  barTime: number;
  startBucketIdx: number;
  endBucketIdx: number;
  priceLow: number;
  priceHigh: number;
  count: number;
  totalNotional: number;
  endBarTime: number | null;
  broken: boolean;
}

export interface FootprintBar {
  barTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  tickStep: number;
  /** Sorted descending by bucketIdx (highest price first) */
  levels: FootprintLevel[];
  maxLevelVolume: number;
  maxLevelAbsDelta: number;
  pocBucketIdx: number | null;
  pocPrice: number | null;
  totalBuyNotional: number;
  totalSellNotional: number;
  totalVolume: number;
  deltaNotional: number;
  deltaRatio: number;
  /** Cumulative delta low within bar at 1m bucket resolution */
  minDelta: number;
  /** Cumulative delta high within bar at 1m bucket resolution */
  maxDelta: number;
  totalFills: number;
  hasData: boolean;
  isLiveBar: boolean;
}

export interface FootprintFeedMeta {
  symbol: string;
  minuteCount: number;
  tradeCount: number;
  oldestTimeMs: number | null;
  barCount: number;
  coveredBarCount: number;
  resolvedTickStep: number;
  scanning: boolean;
  paused: boolean;
  reachedChartStart: boolean;
  backoffUntil: number;
  stoppedByError: boolean;
  errorMessage: string | null;
}

const VALID_MODES: readonly FootprintMode[] = ["bid_ask", "profile", "delta"];
const VALID_TICK_MODES: readonly FootprintTickMode[] = ["auto", "manual"];
const VALID_PALETTES: readonly FootprintPalettePreset[] = [
  "mono",
  "classic",
  "terminal",
  "custom",
];
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function getSymbolDefaults(symbol: PairSymbol): {
  tickMultiplier: number;
  minImbalanceNotional: number;
  absorptionMinNotional: number;
} {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) {
    return {
      tickMultiplier: 250,
      minImbalanceNotional: 25_000,
      absorptionMinNotional: 250_000,
    };
  }
  if (sym.startsWith("ETH")) {
    return {
      tickMultiplier: 100,
      minImbalanceNotional: 15_000,
      absorptionMinNotional: 100_000,
    };
  }
  return {
    tickMultiplier: 50,
    minImbalanceNotional: 5_000,
    absorptionMinNotional: 25_000,
  };
}

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeHex(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_COLOR_RE.test(value.trim())
    ? value.trim().toLowerCase()
    : fallback;
}

export function getDefaultFootprintParams(symbol: PairSymbol): FootprintParams {
  const d = getSymbolDefaults(symbol);
  return {
    mode: "bid_ask",
    tickMode: "auto",
    tickMultiplier: d.tickMultiplier,
    customTickStep: 0,
    showCandleOverlay: true,
    showTooltip: true,
    showPoc: true,
    showImbalances: true,
    imbalanceRatioPct: 300,
    minImbalanceNotional: d.minImbalanceNotional,
    showStackedImbalances: true,
    stackedMinCount: 3,
    showSummaryStrip: true,
    showMinMaxDelta: false,
    highlightAbsorption: true,
    absorptionMinNotional: d.absorptionMinNotional,
    absorptionMinDeltaRatioPct: 35,
    absorptionMaxPenetrationTicks: 2,
    palettePreset: "classic",
    bidColor: "#d946ef",
    askColor: "#22e55c",
    pocColor: "#f59e0b",
    cellOpacity: 0.45,
  };
}

export function normalizeFootprintParams(
  raw: Record<string, unknown> | undefined,
  symbol: PairSymbol,
): FootprintParams {
  const base = getDefaultFootprintParams(symbol);
  if (!raw) return base;

  const mode = VALID_MODES.includes(raw.mode as FootprintMode)
    ? (raw.mode as FootprintMode)
    : base.mode;
  const tickMode = VALID_TICK_MODES.includes(raw.tickMode as FootprintTickMode)
    ? (raw.tickMode as FootprintTickMode)
    : base.tickMode;
  const palettePreset = VALID_PALETTES.includes(
    raw.palettePreset as FootprintPalettePreset,
  )
    ? (raw.palettePreset as FootprintPalettePreset)
    : base.palettePreset;

  return {
    mode,
    tickMode,
    tickMultiplier: Math.round(
      clampNumber(raw.tickMultiplier, 1, 100_000, base.tickMultiplier),
    ),
    customTickStep: clampNumber(raw.customTickStep, 0, 1_000_000, 0),
    showCandleOverlay:
      typeof raw.showCandleOverlay === "boolean"
        ? raw.showCandleOverlay
        : base.showCandleOverlay,
    showTooltip:
      typeof raw.showTooltip === "boolean" ? raw.showTooltip : base.showTooltip,
    showPoc: typeof raw.showPoc === "boolean" ? raw.showPoc : base.showPoc,
    showImbalances:
      typeof raw.showImbalances === "boolean"
        ? raw.showImbalances
        : base.showImbalances,
    imbalanceRatioPct: Math.round(
      clampNumber(raw.imbalanceRatioPct, 150, 1000, base.imbalanceRatioPct),
    ),
    minImbalanceNotional: clampNumber(
      raw.minImbalanceNotional,
      0,
      100_000_000,
      base.minImbalanceNotional,
    ),
    showStackedImbalances:
      typeof raw.showStackedImbalances === "boolean"
        ? raw.showStackedImbalances
        : base.showStackedImbalances,
    stackedMinCount: Math.round(
      clampNumber(raw.stackedMinCount, 2, 10, base.stackedMinCount),
    ),
    showSummaryStrip:
      typeof raw.showSummaryStrip === "boolean"
        ? raw.showSummaryStrip
        : base.showSummaryStrip,
    showMinMaxDelta:
      typeof raw.showMinMaxDelta === "boolean"
        ? raw.showMinMaxDelta
        : base.showMinMaxDelta,
    highlightAbsorption:
      typeof raw.highlightAbsorption === "boolean"
        ? raw.highlightAbsorption
        : base.highlightAbsorption,
    absorptionMinNotional: clampNumber(
      raw.absorptionMinNotional,
      100,
      100_000_000,
      base.absorptionMinNotional,
    ),
    absorptionMinDeltaRatioPct: Math.round(
      clampNumber(
        raw.absorptionMinDeltaRatioPct,
        5,
        95,
        base.absorptionMinDeltaRatioPct,
      ),
    ),
    absorptionMaxPenetrationTicks: Math.round(
      clampNumber(
        raw.absorptionMaxPenetrationTicks,
        0,
        20,
        base.absorptionMaxPenetrationTicks,
      ),
    ),
    palettePreset,
    bidColor: normalizeHex(raw.bidColor, base.bidColor),
    askColor: normalizeHex(raw.askColor, base.askColor),
    pocColor: normalizeHex(raw.pocColor, base.pocColor),
    cellOpacity: Number(
      clampNumber(raw.cellOpacity, 0.15, 0.85, base.cellOpacity).toFixed(2),
    ),
  };
}

export function formatCompactUsd(value: number, withSign = false): string {
  if (!Number.isFinite(value)) return "0";
  const sign = value < 0 ? "-" : withSign && value > 0 ? "+" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000)
    return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000)
    return `${sign}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  if (abs >= 1_000)
    return `${sign}${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
  return `${sign}${Math.round(abs)}`;
}

export function getFootprintSummary(
  raw: Record<string, unknown> | undefined,
  symbol: PairSymbol,
): string {
  const p = normalizeFootprintParams(raw, symbol);
  const modeLabel = !p.showCandleOverlay
    ? "Zones/Table"
    : p.mode === "bid_ask"
      ? "Bid x Ask"
      : p.mode === "profile"
        ? "Profile"
        : "Delta";
  const stepLabel =
    p.tickMode === "auto"
      ? "Auto"
      : p.customTickStep > 0
        ? String(p.customTickStep)
        : `${p.tickMultiplier}x`;
  return `${modeLabel} · ${stepLabel}`;
}
