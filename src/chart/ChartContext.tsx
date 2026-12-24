import { createContext, useContext } from "react";
import type { IChartApi, ISeriesApi } from "lightweight-charts";
import type { ChartThemeSettings, PairSymbol, Timeframe } from "../core/types";

export interface ChartContextValue {
  chart: IChartApi | null;
  candleSeries: ISeriesApi<"Candlestick"> | null;
  paneId: string;
  symbol: PairSymbol;
  timeframe: Timeframe;
  theme: ChartThemeSettings;
  rightRailHost?: HTMLDivElement | null;
}

export const ChartContext = createContext<ChartContextValue | null>(null);

export function useChartContext(): ChartContextValue {
  const ctx = useContext(ChartContext);
  if (!ctx) {
    throw new Error("useChartContext must be used inside <ChartCanvas>");
  }
  return ctx;
}

export function attachChartPrimitive(
  series: ISeriesApi<"Candlestick">,
  primitive: Parameters<ISeriesApi<"Candlestick">["attachPrimitive"]>[0],
): () => void {
  series.attachPrimitive(primitive);
  return () => {
    try {
      series.detachPrimitive(primitive);
    } catch {
      // Chart may already be disposed when a pane unmounts
    }
  };
}