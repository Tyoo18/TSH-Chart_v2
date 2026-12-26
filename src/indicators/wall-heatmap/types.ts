import type { IndicatorParams } from "../types";

export interface WallHeatmapParams extends IndicatorParams {
  maxDistancePct: number;
  historyMinutes: number;
  sampleIntervalMs: number;
  minPersistSeconds: number;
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
  maxDistancePct: 2,
  historyMinutes: 30,
  sampleIntervalMs: 2000,
  minPersistSeconds: 0,
  maxOpacity: 0.48,
  bidColor: "#10b981",
  askColor: "#f43f5e",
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

  return {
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
    maxOpacity: num(
      "maxOpacity",
      DEFAULT_WALL_HEATMAP_PARAMS.maxOpacity,
      0.1,
      0.9,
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
