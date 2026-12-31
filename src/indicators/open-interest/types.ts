import type { Timeframe } from "../../core/types";

export type OiMode = "line" | "delta";
export type OiUnit = "contracts" | "usdt";
export type OiPaneSize = "sm" | "md" | "lg";
export type OiPeriod =
  | "5m"
  | "15m"
  | "30m"
  | "1h"
  | "2h"
  | "4h"
  | "6h"
  | "12h"
  | "1d";

export interface OiPoint {
  time: number; // Candle open time in UTC seconds
  contracts: number; // sumOpenInterest (or live openInterest)
  valueUsdt: number | null; // sumOpenInterestValue (or estimated contracts * price for live)
  isEstimatedUsdt?: boolean;
  isLive?: boolean;
}

export interface OiParams {
  mode: OiMode;
  unit: OiUnit;
  pollIntervalSec: number;
  paneSize: OiPaneSize;
  lineWidth: number;
  lineColor: string | null;
  posColor: string | null;
  negColor: string | null;
}

export const OI_PERIOD_SECONDS: Record<OiPeriod, number> = {
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1h": 3600,
  "2h": 7200,
  "4h": 14400,
  "6h": 21600,
  "12h": 43200,
  "1d": 86400,
};

export const OI_POLL_OPTIONS = [5, 10, 15, 30] as const;

export const DEFAULT_OI_PARAMS: OiParams = {
  mode: "line",
  unit: "contracts",
  pollIntervalSec: 5,
  paneSize: "sm",
  lineWidth: 2,
  lineColor: null,
  posColor: null,
  negColor: null,
};

export function resolveOiPeriod(timeframe: Timeframe): OiPeriod {
  switch (timeframe) {
    case "1m":
    case "5m":
      return "5m";
    case "15m":
      return "15m";
    case "30m":
      return "30m";
    case "1h":
      return "1h";
    case "2h":
      return "2h";
    case "4h":
      return "4h";
    case "1d":
    default:
      return "1d";
  }
}

function sanitizeColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function normalizeOiParams(raw: Record<string, unknown> | undefined): OiParams {
  if (!raw) return { ...DEFAULT_OI_PARAMS };
  const mode: OiMode = raw.mode === "delta" ? "delta" : "line";
  const unit: OiUnit = raw.unit === "usdt" ? "usdt" : "contracts";
  const paneSize: OiPaneSize =
    raw.paneSize === "md" || raw.paneSize === "lg" ? raw.paneSize : "sm";
  const rawPoll = Number(raw.pollIntervalSec);
  const pollIntervalSec =
    Number.isFinite(rawPoll) && rawPoll >= 3 && rawPoll <= 120
      ? Math.round(rawPoll)
      : DEFAULT_OI_PARAMS.pollIntervalSec;
  const rawWidth = Number(raw.lineWidth);
  const lineWidth =
    Number.isFinite(rawWidth) && rawWidth >= 1 && rawWidth <= 4
      ? Math.round(rawWidth)
      : DEFAULT_OI_PARAMS.lineWidth;

  return {
    mode,
    unit,
    pollIntervalSec,
    paneSize,
    lineWidth,
    lineColor: sanitizeColor(raw.lineColor),
    posColor: sanitizeColor(raw.posColor),
    negColor: sanitizeColor(raw.negColor),
  };
}

export function getOiSummary(params: OiParams): string {
  const modeLabel = params.mode === "delta" ? "Delta" : "Line";
  const unitLabel = params.unit === "usdt" ? "USDT" : "Contracts";
  return `${modeLabel} · ${unitLabel} · ${params.pollIntervalSec}s`;
}

export function formatCompactOi(value: number, unit: OiUnit): string {
  if (!Number.isFinite(value)) return "-";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const prefix = unit === "usdt" ? "$" : "";

  if (abs >= 1_000_000_000) return `${sign}${prefix}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${prefix}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${prefix}${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
  if (abs >= 10) return `${sign}${prefix}${abs.toFixed(1)}`;
  return `${sign}${prefix}${abs.toFixed(2)}`;
}
