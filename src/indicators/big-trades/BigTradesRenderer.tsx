import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEventParams, Time } from "lightweight-charts";
import { attachChartPrimitive } from "../../chart/ChartContext";
import type { IndicatorRendererProps } from "../types";
import { BigTradesPrimitive, type BigTradeHit } from "./bigTradesPrimitive";
import { clusterAggTrades } from "./clustering";
import {
  computeRangeStartMs,
  formatCompactQty,
  formatCompactUsdt,
  getActiveMinThreshold,
  getBaseAsset,
  normalizeBigTradesParams,
} from "./types";
import { useBigTradesFeed } from "./useBigTradesFeed";

function formatLocalTimestamp(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function BigTradesRenderer({
  chart,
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
  const targetStartMs = useMemo(
    () =>
      computeRangeStartMs(
        normalized.displayRange,
        normalized.lookbackCandles,
        timeframe,
      ),
    [normalized.displayRange, normalized.lookbackCandles, timeframe],
  );

  const { trades, spec } = useBigTradesFeed(symbol, targetStartMs);
  const primitiveRef = useRef<BigTradesPrimitive | null>(null);
  const [hovered, setHovered] = useState<BigTradeHit | null>(null);

  const clusters = useMemo(
    () => clusterAggTrades(trades, spec.tickSize, normalized, targetStartMs),
    [trades, spec.tickSize, normalized, targetStartMs],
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
      unitMode: normalized.unitMode,
      minThreshold: getActiveMinThreshold(normalized),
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
  }, [
    clusters,
    normalized,
    theme.background,
    theme.buyColor,
    theme.sellColor,
    theme.uiSurface,
    theme.uiBorder,
    theme.uiTextPrimary,
    timeframe,
  ]);

  useEffect(() => {
    const handleCrosshairMove = (param: MouseEventParams<Time>) => {
      if (!param.point || !primitiveRef.current) {
        setHovered(null);
        return;
      }
      const hit = primitiveRef.current.findBubbleAt(
        param.point.x,
        param.point.y,
      );
      setHovered((prev) => {
        if (!prev && !hit) return prev;
        if (prev && hit && prev.trade.id === hit.trade.id) return prev;
        return hit;
      });
    };

    chart.subscribeCrosshairMove(handleCrosshairMove);
    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
    };
  }, [chart]);

  if (!hovered) return null;

  const isSell = hovered.trade.isBuyerMaker;
  const accentColor = isSell ? normalized.sellColor : normalized.buyColor;
  const baseAsset = getBaseAsset(symbol);
  const plotWidth = chart.timeScale().width() || 600;
  const approxTooltipWidth = 220;
  const clampedLeft = Math.max(
    8,
    Math.min(
      plotWidth - approxTooltipWidth - 8,
      hovered.x - approxTooltipWidth / 2,
    ),
  );
  const showBelow = hovered.y - hovered.radius < 72;
  const topPx = showBelow
    ? hovered.y + hovered.radius + 10
    : Math.max(8, hovered.y - hovered.radius - 46);

  return (
    <div
      style={{
        left: `${clampedLeft}px`,
        top: `${topPx}px`,
        borderLeftColor: accentColor,
      }}
      className="pointer-events-none absolute z-30 flex flex-col gap-0.5 border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 font-mono text-[10px] leading-tight tabular-nums text-(--tsh-text-primary)"
    >
      <div className="flex items-center gap-1.5 whitespace-nowrap">
        <span className="font-semibold">
          {isSell ? "Aggressive Sell" : "Aggressive Buy"}
        </span>
        <span className="text-(--tsh-text-muted)">·</span>
        <span>
          {formatCompactQty(hovered.trade.qty)} {baseAsset}
        </span>
        <span className="text-(--tsh-text-muted)">
          (${formatCompactUsdt(hovered.trade.notional)})
        </span>
      </div>
      <div className="flex items-center gap-1.5 whitespace-nowrap text-(--tsh-text-secondary)">
        <span>@{hovered.trade.price.toFixed(spec.precision)}</span>
        <span className="text-(--tsh-text-muted)">·</span>
        <span>{formatLocalTimestamp(hovered.trade.time)}</span>
        {hovered.trade.fillCount > 1 && (
          <>
            <span className="text-(--tsh-text-muted)">·</span>
            <span className="text-(--tsh-text-muted)">
              {hovered.trade.fillCount} fills
            </span>
          </>
        )}
      </div>
    </div>
  );
}
