import type { IndicatorParams } from "../types";

export type CvdDisplayMode = "candle" | "line" | "delta" | "line_delta";
export type CvdResetMode = "daily" | "session" | "none";
export type CvdUnitMode = "base" | "quote";
export type CvdPalettePreset = "mono" | "classic" | "terminal" | "custom";
export type CvdPaneSize = "compact" | "normal" | "tall";

export interface CvdParams {
  displayMode: CvdDisplayMode;
  resetMode: CvdResetMode;
  unitMode: CvdUnitMode;
  enableSubBarWicks: boolean;
  enableLiveWicks: boolean;
  showZeroLine: boolean;
  paneSize: CvdPaneSize;
  palettePreset: CvdPalettePreset;
  upColor: string;
  downColor: string;
  lineColor: string;
  lineWidth: number;
  deltaOpacity: number;
}

export interface CvdWickRange {
  minRelBase: number;
  maxRelBase: number;
  minRelQuote: number;
  maxRelQuote: number;
}

export interface CvdCandlePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  delta: number;
  hasWick: boolean;
}

export interface CvdFeedMeta {
  key: string;
  barCount: number;
  subTimeframe: string | null;
  subBarCoveredCount: number;
  loadingBars: boolean;
  loadingSubBars: boolean;
  liveActive: boolean;
  error: string | null;
}

export const DEFAULT_CVD_PARAMS: CvdParams = {
  displayMode: "candle",
  resetMode: "daily",
  unitMode: "base",
  enableSubBarWicks: true,
  enableLiveWicks: true,
  showZeroLine: true,
  paneSize: "normal",
  palettePreset: "classic",
  upColor: "#22e55c",
  downColor: "#d946ef",
  lineColor: "#f4f4f5",
  lineWidth: 2,
  deltaOpacity: 0.55,
};

export const PANE_STRETCH_MAP: Record<CvdPaneSize, number> = {
  compact: 0.28,
  normal: 0.43,
  tall: 0.67,
};

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function normalizeCvdParams(
  raw: IndicatorParams | undefined,
): CvdParams {
  const src = raw ?? {};
  const displayMode: CvdDisplayMode =
    src.displayMode === "line" ||
    src.displayMode === "delta" ||
    src.displayMode === "line_delta" ||
    src.displayMode === "candle"
      ? src.displayMode
      : DEFAULT_CVD_PARAMS.displayMode;

  const resetMode: CvdResetMode =
    src.resetMode === "session" ||
    src.resetMode === "none" ||
    src.resetMode === "daily"
      ? src.resetMode
      : DEFAULT_CVD_PARAMS.resetMode;

  const unitMode: CvdUnitMode =
    src.unitMode === "quote" || src.unitMode === "base"
      ? src.unitMode
      : DEFAULT_CVD_PARAMS.unitMode;

  const paneSize: CvdPaneSize =
    src.paneSize === "compact" ||
    src.paneSize === "tall" ||
    src.paneSize === "normal"
      ? src.paneSize
      : DEFAULT_CVD_PARAMS.paneSize;

  const palettePreset: CvdPalettePreset =
    src.palettePreset === "classic" ||
    src.palettePreset === "terminal" ||
    src.palettePreset === "custom" ||
    src.palettePreset === "mono"
      ? src.palettePreset
      : DEFAULT_CVD_PARAMS.palettePreset;

  const rawWidth = Number(src.lineWidth);
  const lineWidth = Number.isFinite(rawWidth)
    ? Math.min(3, Math.max(1, Math.round(rawWidth)))
    : DEFAULT_CVD_PARAMS.lineWidth;

  const rawOpacity = Number(src.deltaOpacity);
  const deltaOpacity = Number.isFinite(rawOpacity)
    ? Math.min(1, Math.max(0.15, rawOpacity))
    : DEFAULT_CVD_PARAMS.deltaOpacity;

  return {
    displayMode,
    resetMode,
    unitMode,
    enableSubBarWicks:
      typeof src.enableSubBarWicks === "boolean"
        ? src.enableSubBarWicks
        : DEFAULT_CVD_PARAMS.enableSubBarWicks,
    enableLiveWicks:
      typeof src.enableLiveWicks === "boolean"
        ? src.enableLiveWicks
        : DEFAULT_CVD_PARAMS.enableLiveWicks,
    showZeroLine:
      typeof src.showZeroLine === "boolean"
        ? src.showZeroLine
        : DEFAULT_CVD_PARAMS.showZeroLine,
    paneSize,
    palettePreset,
    upColor: isHexColor(src.upColor) ? src.upColor : DEFAULT_CVD_PARAMS.upColor,
    downColor: isHexColor(src.downColor)
      ? src.downColor
      : DEFAULT_CVD_PARAMS.downColor,
    lineColor: isHexColor(src.lineColor)
      ? src.lineColor
      : DEFAULT_CVD_PARAMS.lineColor,
    lineWidth,
    deltaOpacity,
  };
}

export function getCvdBaseAsset(symbol: string): string {
  return symbol.toUpperCase().replace(/USDT$|BUSD$|USDC$/, "") || symbol;
}

export function formatCompactCvd(value: number, signed = false): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : signed && value > 0 ? "+" : "";
  if (abs >= 1_000_000_000)
    return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(2)}K`;
  if (abs >= 100) return `${sign}${abs.toFixed(1)}`;
  if (abs >= 1) return `${sign}${abs.toFixed(2)}`;
  if (abs === 0) return "0";
  return `${sign}${abs.toFixed(3)}`;
}

export function formatCvdModeLabel(mode: CvdDisplayMode): string {
  switch (mode) {
    case "candle":
      return "Candle";
    case "line":
      return "Line";
    case "delta":
      return "Delta";
    case "line_delta":
      return "Line+Delta";
  }
}

export function formatCvdResetLabel(reset: CvdResetMode): string {
  switch (reset) {
    case "daily":
      return "Daily";
    case "session":
      return "Session";
    case "none":
      return "None";
  }
}

export function getCvdSummary(params: IndicatorParams, symbol: string): string {
  const p = normalizeCvdParams(params);
  const unit = p.unitMode === "quote" ? "USDT" : getCvdBaseAsset(symbol);
  return `${formatCvdModeLabel(p.displayMode)} · ${formatCvdResetLabel(p.resetMode)} · ${unit}`;
}
