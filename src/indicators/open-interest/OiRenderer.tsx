import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  HistogramSeries,
  LineSeries,
  type IPaneApi,
  type ISeriesApi,
  type LineWidth,
  type LogicalRange,
  type Time,
} from "lightweight-charts";
import { bindPaneStretchPersistence } from "../../chart/paneHeightStorage";
import type { IndicatorRendererProps } from "../types";
import { OiLabelPrimitive, type OiLabelSnapshot } from "./oiLabelPrimitive";
import { buildOiDeltaData, buildOiLineData, getOiValue } from "./oiMath";
import {
  formatCompactOi,
  normalizeOiParams,
  resolveOiPeriod,
} from "./types";
import { useOiFeed } from "./useOiFeed";

type AnyOiSeries = ISeriesApi<"Line"> | ISeriesApi<"Histogram">;

function readToken(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return val || fallback;
}

export function OiRenderer({
  paneId,
  chart,
  candleSeries,
  symbol,
  timeframe,
  theme,
  params: rawParams,
}: IndicatorRendererProps) {
  const params = useMemo(() => normalizeOiParams(rawParams), [rawParams]);
  const period = resolveOiPeriod(timeframe);

  const seriesRef = useRef<AnyOiSeries | null>(null);
  const paneRef = useRef<IPaneApi<Time> | null>(null);
  const unbindPaneRef = useRef<(() => void) | null>(null);
  const labelRef = useRef<OiLabelPrimitive | null>(null);
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const getLatestPrice = useCallback((): number | null => {
    try {
      const bars = candleSeries.data();
      if (bars.length === 0) return null;
      const last = bars[bars.length - 1] as { close?: number; value?: number };
      const price = typeof last.close === "number" ? last.close : last.value;
      return typeof price === "number" && Number.isFinite(price) && price > 0
        ? price
        : null;
    } catch {
      return null;
    }
  }, [candleSeries]);

  const { points, loading, error, loadOlder } = useOiFeed(
    symbol,
    period,
    params.pollIntervalSec,
    getLatestPrice,
  );

  const colors = useMemo(() => {
    void theme;
    const isLight = theme.uiMode === "light";
    return {
      line:
        params.lineColor ??
        readToken("--tsh-text-primary", isLight ? "#18181b" : "#f4f4f5"),
      pos:
        params.posColor ??
        readToken("--tsh-buy", isLight ? "#15803d" : "#22e55c"),
      neg:
        params.negColor ??
        readToken("--tsh-sell", isLight ? "#a21caf" : "#d946ef"),
      textPrimary: readToken(
        "--tsh-text-primary",
        isLight ? "#18181b" : "#f4f4f5",
      ),
      textMuted: readToken(
        "--tsh-text-muted",
        isLight ? "#71717a" : "#909099",
      ),
      highlight: readToken("--tsh-highlight-text", "#f59e0b"),
    };
  }, [theme, params.lineColor, params.posColor, params.negColor]);

  const labelSnapshot: OiLabelSnapshot = useMemo(() => {
    const modeLabel = params.mode === "delta" ? "Delta" : "Line";
    const unitLabel = params.unit === "usdt" ? "USDT" : "Contracts";
    const title = `OI ${modeLabel} · ${period} · ${unitLabel}`;

    const lastPoint = points.length > 0 ? points[points.length - 1] : null;
    const prevPoint = points.length > 1 ? points[points.length - 2] : null;
    const lastVal = lastPoint ? getOiValue(lastPoint, params.unit) : null;
    const prevVal = prevPoint ? getOiValue(prevPoint, params.unit) : null;
    const delta =
      lastVal !== null && prevVal !== null ? lastVal - prevVal : null;
    const isEstimated =
      params.unit === "usdt" && lastPoint?.isEstimatedUsdt === true;

    const statusText = error
      ? error
      : loading && lastVal === null
        ? "Loading..."
        : null;

    return {
      title,
      value: lastVal,
      delta,
      unit: params.unit,
      isEstimated,
      statusText,
      textPrimary: colors.textPrimary,
      textMuted: colors.textMuted,
      highlight: colors.highlight,
    };
  }, [
    params.mode,
    params.unit,
    period,
    points,
    loading,
    error,
    colors.textPrimary,
    colors.textMuted,
    colors.highlight,
  ]);

  const labelSnapshotRef = useRef(labelSnapshot);
  labelSnapshotRef.current = labelSnapshot;

  // Create or swap series cleanly when display mode changes, preserving sub-pane
  useEffect(() => {
    const prevSeries = seriesRef.current;
    const existingPane = paneRef.current;
    const targetPaneIndex = existingPane
      ? existingPane.paneIndex()
      : Math.max(1, chart.panes().length);

    const p = paramsRef.current;
    const priceFormat = {
      type: "custom" as const,
      minMove: 0.01,
      formatter: (val: number) => formatCompactOi(val, p.unit),
    };

    const nextSeries: AnyOiSeries =
      p.mode === "delta"
        ? chart.addSeries(
            HistogramSeries,
            {
              base: 0,
              priceLineVisible: false,
              lastValueVisible: true,
              priceFormat,
            },
            targetPaneIndex,
          )
        : chart.addSeries(
            LineSeries,
            {
              color: colors.line,
              lineWidth: p.lineWidth as LineWidth,
              priceLineVisible: false,
              lastValueVisible: true,
              priceFormat,
            },
            targetPaneIndex,
          );

    nextSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.18, bottom: 0.1 },
    });

    const label = new OiLabelPrimitive(labelSnapshotRef.current);
    nextSeries.attachPrimitive(label);

    const pane = nextSeries.getPane();
    unbindPaneRef.current?.();
    unbindPaneRef.current = bindPaneStretchPersistence(
      pane,
      paneId,
      "open_interest",
      0.28,
    );

    seriesRef.current = nextSeries;
    paneRef.current = pane;
    labelRef.current = label;

    if (prevSeries) {
      try {
        chart.removeSeries(prevSeries);
      } catch {
        // Ignore disposed series
      }
    }
  }, [
    chart,
    params.mode,
    params.unit,
    params.lineWidth,
    colors.line,
    paneId,
  ]);

  // Keep inline canvas label synced
  useEffect(() => {
    labelRef.current?.update(labelSnapshot);
  }, [labelSnapshot]);

  // Push series data
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    if (params.mode === "delta") {
      const data = buildOiDeltaData(points, params.unit, colors.pos, colors.neg);
      (series as ISeriesApi<"Histogram">).setData(data);
    } else {
      const data = buildOiLineData(points, params.unit);
      (series as ISeriesApi<"Line">).setData(data);
    }
  }, [points, params.mode, params.unit, colors.pos, colors.neg]);

  useEffect(() => {
    return () => {
      unbindPaneRef.current?.();
      unbindPaneRef.current = null;
    };
  }, []);

  // Lazy load older history when user scrolls near left edge
  useEffect(() => {
    const handleRange = (range: LogicalRange | null) => {
      if (!range) return;
      if (range.from < 20) {
        loadOlder();
      }
    };
    const ts = chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(handleRange);
    return () => {
      ts.unsubscribeVisibleLogicalRangeChange(handleRange);
    };
  }, [chart, loadOlder]);

  // Remove series/pane cleanly on unmount
  useEffect(() => {
    return () => {
      const series = seriesRef.current;
      seriesRef.current = null;
      paneRef.current = null;
      labelRef.current = null;
      if (series) {
        try {
          chart.removeSeries(series);
        } catch {
          // Ignore disposed chart
        }
      }
    };
  }, [chart]);

  return null;
}
