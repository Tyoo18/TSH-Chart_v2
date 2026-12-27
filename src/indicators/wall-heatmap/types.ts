import type { IndicatorParams } from "../types";

export type WallHeatmapStyle = "dither" | "solid";

export interface WallHeatmapParams extends IndicatorParams {
  renderStyle: WallHeatmapStyle;
  dotSize: number;
  maxDistancePct: number;
  historyMinutes: number;
  sampleIntervalMs: number;
  minPersistSeconds: number;
  hidePulled: boolean;
  maxOpacity: number;
  bidColor: string;
  askColor: string;
  showCurrentLabels: boolean;
  extendLiveLine: boolean;
}

export interface WallTrailLevel {
  price: number;
  notional: number;
  side: "bid" | "ask";
}

export interface WallTrailSnapshot {
  timeSec: number;
  timestampMs: number;
  tickStep: number;
  thresholdUsdt: number;
  levels: WallTrailLevel[];
}

export const DEFAULT_WALL_HEATMAP_PARAMS: WallHeatmapParams = {
  renderStyle: "dither",
  dotSize: 2,
  maxDistancePct: 2,
  historyMinutes: 30,
  sampleIntervalMs: 2000,
  minPersistSeconds: 0,
  hidePulled: true,
  maxOpacity: 0.72,
  bidColor: "#22e55c",
  askColor: "#d946ef",
  showCurrentLabels: true,
  extendLiveLine: true,
};

export function resolveWallHeatmapParams(
  raw: IndicatorParams,
): WallHeatmapParams {
  const num = (
    key: keyof WallHeatmapParams,
    fallback: number,
    min: number,
    max: number,
  ) => {
    const v = Number(raw[key]);
    if (!Number.isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, v));
  };
  const str = (key: keyof WallHeatmapParams, fallback: string) =>
    typeof raw[key] === "string" && raw[key].trim()
      ? (raw[key] as string).trim()
      : fallback;

  const renderStyle: WallHeatmapStyle =
    raw.renderStyle === "solid" ? "solid" : "dither";

  return {
    renderStyle,
    dotSize: Math.round(
      num("dotSize", DEFAULT_WALL_HEATMAP_PARAMS.dotSize, 1, 4),
    ),
    maxDistancePct: num(
      "maxDistancePct",
      DEFAULT_WALL_HEATMAP_PARAMS.maxDistancePct,
      0.2,
      10,
    ),
    historyMinutes: num(
      "historyMinutes",
      DEFAULT_WALL_HEATMAP_PARAMS.historyMinutes,
      5,
      120,
    ),
    sampleIntervalMs: num(
      "sampleIntervalMs",
      DEFAULT_WALL_HEATMAP_PARAMS.sampleIntervalMs,
      1000,
      10000,
    ),
    minPersistSeconds: num(
      "minPersistSeconds",
      DEFAULT_WALL_HEATMAP_PARAMS.minPersistSeconds,
      0,
      3600,
    ),
    hidePulled:
      typeof raw.hidePulled === "boolean"
        ? raw.hidePulled
        : DEFAULT_WALL_HEATMAP_PARAMS.hidePulled,
    maxOpacity: num(
      "maxOpacity",
      DEFAULT_WALL_HEATMAP_PARAMS.maxOpacity,
      0.1,
      0.95,
    ),
    bidColor: str("bidColor", DEFAULT_WALL_HEATMAP_PARAMS.bidColor),
    askColor: str("askColor", DEFAULT_WALL_HEATMAP_PARAMS.askColor),
    showCurrentLabels:
      typeof raw.showCurrentLabels === "boolean"
        ? raw.showCurrentLabels
        : DEFAULT_WALL_HEATMAP_PARAMS.showCurrentLabels,
    extendLiveLine:
      typeof raw.extendLiveLine === "boolean"
        ? raw.extendLiveLine
        : DEFAULT_WALL_HEATMAP_PARAMS.extendLiveLine,
  };
}
