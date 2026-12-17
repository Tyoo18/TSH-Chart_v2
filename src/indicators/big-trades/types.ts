import type { PairSymbol } from "../../core/types";
import type { IndicatorParams } from "../types";

export type BigTradesSideFilter = "both" | "buy" | "sell";
export type BigTradesStyle = "filled" | "ring";
export type BigTradesPalettePreset = "terminal" | "classic" | "custom";

export interface BigTradesParams {
  minNotional: number;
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

export function getNotionalPresetsForSymbol(symbol: PairSymbol): number[] {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) {
    return [100_000, 250_000, 500_000, 1_000_000, 2_500_000];
  }
  if (sym.startsWith("ETH") || sym.startsWith("SOL")) {
    return [50_000, 100_000, 250_000, 500_000, 1_000_000];
  }
  if (sym.startsWith("XAU")) {
    return [50_000, 100_000, 250_000, 500_000, 1_000_000];
  }
  return [25_000, 50_000, 100_000, 250_000, 500_000];
}

export function getDefaultMinNotional(symbol: PairSymbol): number {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) return 250_000;
  if (sym.startsWith("ETH")) return 150_000;
  if (sym.startsWith("XAU")) return 100_000;
  return 50_000;
}

export function getDefaultBigTradesParams(symbol: PairSymbol): BigTradesParams {
  return {
    minNotional: getDefaultMinNotional(symbol),
    sideFilter: "both",
    clusterEnabled: false,
    clusterWindowMs: 150,
    maxTickRange: 3,
    maxBubbles: 300,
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
    minNotional: asFiniteNumber(raw.minNotional, d.minNotional, 100),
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
      asFiniteNumber(raw.maxBubbles, d.maxBubbles, 20, 1000),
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

export function formatCompactUsdt(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 1 : 2)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 100_000 ? 0 : 1)}K`;
  }
  return Math.round(value).toString();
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
  return `Big Trades (≥ ${formatCompactUsdt(p.minNotional)}${suffix})`;
}
