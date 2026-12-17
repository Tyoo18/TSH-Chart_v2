import { useEffect, useMemo, useRef } from "react";
import { attachChartPrimitive } from "../../chart/ChartContext";
import type { IndicatorRendererProps } from "../types";
import { BigTradesPrimitive } from "./bigTradesPrimitive";
import { clusterAggTrades } from "./clustering";
import { normalizeBigTradesParams } from "./types";
import { useBigTradesFeed } from "./useBigTradesFeed";

export function BigTradesRenderer({
  candleSeries,
  symbol,
  timeframe,
  theme,
  params,
}: IndicatorRendererProps) {
  const normalized = useMemo(
    () => normalizeBigTradesParams(params, symbol),
    [params, symbol],
  );
  const { trades, spec } = useBigTradesFeed(symbol);
  const primitiveRef = useRef<BigTradesPrimitive | null>(null);

  const clusters = useMemo(
    () => clusterAggTrades(trades, spec.tickSize, normalized),
    [trades, spec.tickSize, normalized],
  );

  useEffect(() => {
    const primitive = new BigTradesPrimitive();
    primitiveRef.current = primitive;
    const detach = attachChartPrimitive(candleSeries, primitive);
    return () => {
      detach();
      primitiveRef.current = null;
    };
  }, [candleSeries]);

  useEffect(() => {
    primitiveRef.current?.update(clusters, {
      minNotional: normalized.minNotional,
      buyColor: normalized.buyColor,
      sellColor: normalized.sellColor,
      plotStyle: normalized.plotStyle,
      opacity: normalized.opacity,
      minRadius: normalized.minRadius,
      maxRadius: normalized.maxRadius,
      showLabels: normalized.showLabels,
      showHalo: normalized.showHalo,
      backgroundColor: theme.background,
      timeframe,
    });
  }, [clusters, normalized, theme.background, timeframe]);

  return null;
}
