import type { ComponentType } from "react";
import type { IChartApi, ISeriesApi } from "lightweight-charts";
import type { ChartThemeSettings, PairSymbol, Timeframe } from "../core/types";

export type IndicatorId =
  | "big_trades"
  | "cvd"
  | "absorption"
  | "footprint"
  | "volume_profile"
  | "wall_heatmap"
  | "tpo"
  | "open_interest";

export type IndicatorCategory = "orderflow" | "volumes";

export type IndicatorParams = Record<string, unknown>;

export interface IndicatorInstance {
  instanceId: string;
  indicatorId: IndicatorId;
  name: string;
  visible: boolean;
  params: IndicatorParams;
  symbolOverrides?: Record<string, IndicatorParams>;
}

export interface IndicatorPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  instances: IndicatorInstance[];
}

export interface IndicatorsState {
  byPane: Record<string, IndicatorInstance[]>;
  lastParamsBySymbol: Record<string, IndicatorParams>;
  presets: IndicatorPreset[];
}

export interface IndicatorRendererProps {
  instanceId: string;
  paneId: string;
  chart: IChartApi;
  candleSeries: ISeriesApi<"Candlestick">;
  symbol: PairSymbol;
  timeframe: Timeframe;
  theme: ChartThemeSettings;
  params: IndicatorParams;
}

export interface IndicatorSettingsFormProps {
  symbol: PairSymbol;
  params: IndicatorParams;
  onChange: (nextParams: IndicatorParams) => void;
}

export interface IndicatorCatalogItem {
  id: IndicatorId;
  name: string;
  category: IndicatorCategory;
  description: string;
  /** Parameter keys persisted independently per (indicatorId, symbol) */
  symbolScopedKeys?: string[];
  getDefaultParams: (symbol: PairSymbol) => IndicatorParams;
  getSummary: (params: IndicatorParams, symbol: PairSymbol) => string;
  Renderer?: ComponentType<IndicatorRendererProps>;
  SettingsForm?: ComponentType<IndicatorSettingsFormProps>;
}
