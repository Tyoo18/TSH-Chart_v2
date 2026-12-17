import type { PairSymbol, Timeframe } from "../../core/types";
import type { IndicatorParams } from "../types";

export type BigTradesSideFilter = "both" | "buy" | "sell";
export type BigTradesStyle = "filled" | "ring";
export type BigTradesPalettePreset = "terminal" | "classic" | "custom";
export type BigTradesDisplayRange = "session" | "candles";
export type BigTradesUnitMode = "notional" | "qty";

export interface BigTradesParams {
  displayRange: BigTradesDisplayRange;
  lookbackCandles: number;
  unitMode: BigTradesUnitMode;
  minNotional: number;
  minQty: number;
  maxFilter: number;
  sideFilter: BigTradesSideFilter;
  clusterEnabled: boolean;
  clusterWindowMs: number;
  maxTickRange: number;
  maxBubbles: number;
  palettePreset: BigTradesPalettePreset;
  buyColor: string;
  sellColor: string;
  plotStyle: BigTradesStyle;
  opacity: number;
  minRadius: number;
  maxRadius: number;
  showLabels: boolean;
  showHalo: boolean;
}

export interface ClusteredBigTrade {
  id: number;
  price: number;
  minPrice: number;
  maxPrice: number;
  qty: number;
  notional: number;
  time: number;
  firstTime: number;
  isBuyerMaker: boolean;
  fillCount: number;
}

export const BIG_TRADES_PRESETS: Record<
  Exclude<BigTradesPalettePreset, "custom">,
  { label: string; buyColor: string; sellColor: string }
> = {
  terminal: {
    label: "Terminal",
    buyColor: "#f4f4f5",
    sellColor: "#d97706",
  },
  classic: {
    label: "Muted Classic",
    buyColor: "#3f8f6b",
    sellColor: "#c24c4c",
  },
};

export function getBaseAsset(symbol: PairSymbol): string {
  const sym = symbol.toUpperCase();
  if (sym.endsWith("USDT")) return sym.slice(0, -4);
  if (sym.endsWith("USDC")) return sym.slice(0, -4);
  if (sym.endsWith("BUSD")) return sym.slice(0, -4);
  return sym;
}

export function getCurrentSessionStartMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  return Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate(),
    0,
    0,
    0,
    0,
  );
}

export function formatSessionStartLabel(): string {
  const ms = getCurrentSessionStartMs();
  const date = new Date(ms);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const tzOffsetMin = -date.getTimezoneOffset();
  const tzLabel =
    tzOffsetMin === 420
      ? "WIB"
      : tzOffsetMin === 480
        ? "WITA"
        : tzOffsetMin === 540
          ? "WIT"
          : `UTC${tzOffsetMin >= 0 ? "+" : ""}${tzOffsetMin / 60}`;
  return `Current session (${hh}:${mm} ${tzLabel})`;
}

export function timeframeToSeconds(timeframe: Timeframe | string): number {
  const match = /^(\d+)([mhdwM])$/.exec(timeframe);
  if (!match) return 300;
  const value = Number(match[1]);
  const unit = match[2];
  if (unit === "m") return value * 60;
  if (unit === "h") return value * 3600;
  if (unit === "d") return value * 86400;
  if (unit === "w") return value * 604800;
  if (unit === "M") return value * 2592000;
  return 300;
}

export function computeRangeStartMs(
  displayRange: BigTradesDisplayRange,
  lookbackCandles: number,
  timeframe: Timeframe,
  nowMs = Date.now(),
): number {
  if (displayRange === "session") {
    const todayUtcStartMs = getCurrentSessionStartMs(nowMs);
    return Math.min(todayUtcStartMs, nowMs - 4 * 3_600_000);
  }
  const tfSec = timeframeToSeconds(timeframe);
  const nowSec = Math.floor(nowMs / 1000);
  const currentBarStart = Math.floor(nowSec / tfSec) * tfSec;
  const startSec = currentBarStart - Math.max(0, lookbackCandles - 1) * tfSec;
  return startSec * 1000;
}

export function getNotionalPresetsForSymbol(symbol: PairSymbol): number[] {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) {
    return [100_000, 250_000, 500_000, 1_000_000, 2_500_000];
  }
  if (sym.startsWith("ETH") || sym.startsWith("SOL") || sym.startsWith("XAU")) {
    return [50_000, 100_000, 250_000, 500_000, 1_000_000];
  }
  return [25_000, 50_000, 100_000, 250_000, 500_000];
}

export function getQtyPresetsForSymbol(symbol: PairSymbol): number[] {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) {
    return [1, 2, 5, 10, 25];
  }
  if (sym.startsWith("XAU")) {
    return [10, 25, 50, 100, 200];
  }
  if (sym.startsWith("ETH")) {
    return [10, 25, 50, 100, 250];
  }
  return [50, 100, 250, 500, 1000];
}

export function getDefaultMinNotional(symbol: PairSymbol): number {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) return 250_000;
  if (sym.startsWith("ETH")) return 150_000;
  if (sym.startsWith("XAU")) return 100_000;
  return 50_000;
}

export function getDefaultMinQty(symbol: PairSymbol): number {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) return 3;
  if (sym.startsWith("ETH")) return 50;
  if (sym.startsWith("XAU")) return 50;
  return 100;
}

export function getDefaultBigTradesParams(symbol: PairSymbol): BigTradesParams {
  return {
    displayRange: "session",
    lookbackCandles: 100,
    unitMode: "notional",
    minNotional: getDefaultMinNotional(symbol),
    minQty: getDefaultMinQty(symbol),
    maxFilter: 0,
    sideFilter: "both",
    clusterEnabled: false,
    clusterWindowMs: 150,
    maxTickRange: 3,
    maxBubbles: 400,
    palettePreset: "terminal",
    buyColor: BIG_TRADES_PRESETS.terminal.buyColor,
    sellColor: BIG_TRADES_PRESETS.terminal.sellColor,
    plotStyle: "filled",
    opacity: 0.45,
    minRadius: 6,
    maxRadius: 26,
    showLabels: true,
    showHalo: true,
  };
}

function asFiniteNumber(
  value: unknown,
  fallback: number,
  min: number,
  max?: number,
): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const lower = Math.max(min, num);
  return max !== undefined ? Math.min(max, lower) : lower;
}

function asColorHex(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)
    ? trimmed
    : fallback;
}

export function normalizeBigTradesParams(
  raw: IndicatorParams,
  symbol: PairSymbol,
): BigTradesParams {
  const d = getDefaultBigTradesParams(symbol);
  const displayRange: BigTradesDisplayRange =
    raw.displayRange === "candles" ? "candles" : "session";
  const unitMode: BigTradesUnitMode =
    raw.unitMode === "qty" ? "qty" : "notional";
  const sideFilter: BigTradesSideFilter =
    raw.sideFilter === "buy" || raw.sideFilter === "sell"
      ? raw.sideFilter
      : "both";
  const plotStyle: BigTradesStyle =
    raw.plotStyle === "ring" ? "ring" : "filled";
  const palettePreset: BigTradesPalettePreset =
    raw.palettePreset === "classic" || raw.palettePreset === "custom"
      ? raw.palettePreset
      : "terminal";

  const minRadius = asFiniteNumber(raw.minRadius, d.minRadius, 3, 20);
  const maxRadius = asFiniteNumber(raw.maxRadius, d.maxRadius, minRadius, 48);

  return {
    displayRange,
    lookbackCandles: Math.round(
      asFiniteNumber(raw.lookbackCandles, d.lookbackCandles, 5, 2000),
    ),
    unitMode,
    minNotional: asFiniteNumber(raw.minNotional, d.minNotional, 100),
    minQty: asFiniteNumber(raw.minQty, d.minQty, 0.001),
    maxFilter: asFiniteNumber(raw.maxFilter, d.maxFilter, 0),
    sideFilter,
    clusterEnabled: raw.clusterEnabled === true,
    clusterWindowMs: asFiniteNumber(
      raw.clusterWindowMs,
      d.clusterWindowMs,
      10,
      5000,
    ),
    maxTickRange: asFiniteNumber(raw.maxTickRange, d.maxTickRange, 0, 200),
    maxBubbles: Math.round(
      asFiniteNumber(raw.maxBubbles, d.maxBubbles, 20, 1500),
    ),
    palettePreset,
    buyColor: asColorHex(raw.buyColor, d.buyColor),
    sellColor: asColorHex(raw.sellColor, d.sellColor),
    plotStyle,
    opacity: asFiniteNumber(raw.opacity, d.opacity, 0.15, 0.95),
    minRadius,
    maxRadius,
    showLabels:
      typeof raw.showLabels === "boolean" ? raw.showLabels : d.showLabels,
    showHalo: typeof raw.showHalo === "boolean" ? raw.showHalo : d.showHalo,
  };
}

export function getActiveMinThreshold(params: BigTradesParams): number {
  return params.unitMode === "qty" ? params.minQty : params.minNotional;
}

export function getTradeMetric(
  trade: { qty: number; notional: number },
  unitMode: BigTradesUnitMode,
): number {
  return unitMode === "qty" ? trade.qty : trade.notional;
}

export function formatCompactUsdt(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 1 : 2)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 100_000 ? 0 : 1)}K`;
  }
  return Math.round(value).toString();
}

export function formatCompactQty(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 1 : 2)}K`;
  }
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

export function formatMetricValue(
  value: number,
  unitMode: BigTradesUnitMode,
): string {
  return unitMode === "qty"
    ? formatCompactQty(value)
    : formatCompactUsdt(value);
}

export function getBigTradesSummary(
  raw: IndicatorParams,
  symbol: PairSymbol,
): string {
  const p = normalizeBigTradesParams(raw, symbol);
  const tags: string[] = [];
  if (p.sideFilter === "buy") tags.push("B");
  if (p.sideFilter === "sell") tags.push("S");
  if (p.clusterEnabled) tags.push("C");
  const suffix = tags.length > 0 ? ` · ${tags.join(" · ")}` : "";
  const thresholdLabel =
    p.unitMode === "qty"
      ? `${formatCompactQty(p.minQty)} ${getBaseAsset(symbol)}`
      : formatCompactUsdt(p.minNotional);
  return `Big Trades (≥ ${thresholdLabel}${suffix})`;
}
