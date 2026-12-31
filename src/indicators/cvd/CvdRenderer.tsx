import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type CandlestickData,
  type HistogramData,
  type IPaneApi,
  type IPriceLine,
  type ISeriesApi,
  type LineData,
  type LineWidth,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { bindPaneStretchPersistence } from "../../chart/paneHeightStorage";
import type { IndicatorRendererProps } from "../types";
import { CvdLabelPrimitive } from "./cvdLabelPrimitive";
import { hexWithAlpha, resolveCvdColors } from "./cvdMath";
import {
  formatCompactCvd,
  normalizeCvdParams,
  type CvdCandlePoint,
} from "./types";
import { useCvdFeed } from "./useCvdFeed";

type AnyCvdSeries =
  | ISeriesApi<"Candlestick">
  | ISeriesApi<"Line">
  | ISeriesApi<"Histogram">;

function toCandleData(pt: CvdCandlePoint): CandlestickData<UTCTimestamp> {
  return {
    time: pt.time as UTCTimestamp,
    open: pt.open,
    high: pt.high,
    low: pt.low,
    close: pt.close,
  };
}

function toLineData(pt: CvdCandlePoint): LineData<UTCTimestamp> {
  return {
    time: pt.time as UTCTimestamp,
    value: pt.close,
  };
}

function toDeltaData(
  pt: CvdCandlePoint,
  upColor: string,
  downColor: string,
  opacity: number,
): HistogramData<UTCTimestamp> {
  return {
    time: pt.time as UTCTimestamp,
    value: pt.delta,
    color: hexWithAlpha(pt.delta >= 0 ? upColor : downColor, opacity),
  };
}

function safeRemoveSeries(
  chart: IndicatorRendererProps["chart"],
  series: AnyCvdSeries | null,
): void {
  if (!series) return;
  try {
    chart.removeSeries(series);
  } catch {
    // Chart or series may already be disposed
  }
}

export function CvdRenderer({
  paneId,
  chart,
  symbol,
  timeframe,
  theme,
  params: rawParams,
}: IndicatorRendererProps) {
  const params = useMemo(() => normalizeCvdParams(rawParams), [rawParams]);
  const colors = useMemo(() => {
    void theme;
    return resolveCvdColors(params);
  }, [params, theme]);

  const paramsRef = useRef(params);
  const colorsRef = useRef(colors);
  const mainSeriesRef = useRef<AnyCvdSeries | null>(null);
  const deltaSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const zeroLineRef = useRef<IPriceLine | null>(null);
  const paneRef = useRef<IPaneApi<Time> | null>(null);
  const unbindPaneRef = useRef<(() => void) | null>(null);
  const labelRef = useRef<CvdLabelPrimitive | null>(null);
  const pointsRef = useRef<CvdCandlePoint[]>([]);
  const pointByTimeRef = useRef(new Map<number, CvdCandlePoint>());
  const hoveredTimeRef = useRef<number | null>(null);
  const lastSeriesTimeRef = useRef<number>(0);

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  useEffect(() => {
    colorsRef.current = colors;
  }, [colors]);

  const syncLabel = useCallback(() => {
    const label = labelRef.current;
    if (!label) return;
    const hovered = hoveredTimeRef.current;
    const activePoint =
      hovered !== null
        ? (pointByTimeRef.current.get(hovered) ??
          pointsRef.current[pointsRef.current.length - 1] ??
          null)
        : (pointsRef.current[pointsRef.current.length - 1] ?? null);
    label.update(paramsRef.current, symbol, activePoint, colorsRef.current);
  }, [symbol]);

  const pushFullData = useCallback(
    (points: CvdCandlePoint[]) => {
      pointsRef.current = points;
      const map = new Map<number, CvdCandlePoint>();
      for (let i = 0; i < points.length; i += 1) {
        map.set(points[i].time, points[i]);
      }
      pointByTimeRef.current = map;
      lastSeriesTimeRef.current = points[points.length - 1]?.time ?? 0;

      const main = mainSeriesRef.current;
      const delta = deltaSeriesRef.current;
      const p = paramsRef.current;
      const c = colorsRef.current;
      if (!main) {
        syncLabel();
        return;
      }

      if (p.displayMode === "candle") {
        (main as ISeriesApi<"Candlestick">).setData(points.map(toCandleData));
      } else if (p.displayMode === "delta") {
        (main as ISeriesApi<"Histogram">).setData(
          points.map((pt) =>
            toDeltaData(pt, c.deltaUp, c.deltaDown, p.deltaOpacity),
          ),
        );
      } else {
        (main as ISeriesApi<"Line">).setData(points.map(toLineData));
        if (delta) {
          delta.setData(
            points.map((pt) =>
              toDeltaData(pt, c.deltaUp, c.deltaDown, p.deltaOpacity),
            ),
          );
        }
      }

      syncLabel();
    },
    [syncLabel],
  );

  const pushLivePoint = useCallback(
    (point: CvdCandlePoint, prevBarPoint: CvdCandlePoint | null) => {
      const main = mainSeriesRef.current;
      const delta = deltaSeriesRef.current;
      const p = paramsRef.current;
      const c = colorsRef.current;
      if (!main) return;

      if (prevBarPoint) {
        pointByTimeRef.current.set(prevBarPoint.time, prevBarPoint);
        const pts = pointsRef.current;
        if (pts.length >= 2 && pts[pts.length - 2].time === prevBarPoint.time) {
          pts[pts.length - 2] = prevBarPoint;
        }
        // Lightweight Charts cannot .update() an older bar after a newer one exists
        if (prevBarPoint.time >= lastSeriesTimeRef.current) {
          if (p.displayMode === "candle") {
            (main as ISeriesApi<"Candlestick">).update(
              toCandleData(prevBarPoint),
            );
          } else if (p.displayMode === "delta") {
            (main as ISeriesApi<"Histogram">).update(
              toDeltaData(prevBarPoint, c.deltaUp, c.deltaDown, p.deltaOpacity),
            );
          } else {
            (main as ISeriesApi<"Line">).update(toLineData(prevBarPoint));
            delta?.update(
              toDeltaData(prevBarPoint, c.deltaUp, c.deltaDown, p.deltaOpacity),
            );
          }
          lastSeriesTimeRef.current = prevBarPoint.time;
        } else {
          pushFullData(pointsRef.current);
          return;
        }
      }

      pointByTimeRef.current.set(point.time, point);
      if (point.time < lastSeriesTimeRef.current) {
        pushFullData(pointsRef.current);
        return;
      }

      if (p.displayMode === "candle") {
        (main as ISeriesApi<"Candlestick">).update(toCandleData(point));
      } else if (p.displayMode === "delta") {
        (main as ISeriesApi<"Histogram">).update(
          toDeltaData(point, c.deltaUp, c.deltaDown, p.deltaOpacity),
        );
      } else {
        (main as ISeriesApi<"Line">).update(toLineData(point));
        delta?.update(
          toDeltaData(point, c.deltaUp, c.deltaDown, p.deltaOpacity),
        );
      }
      lastSeriesTimeRef.current = point.time;
      syncLabel();
    },
    [pushFullData, syncLabel],
  );

  // Create or swap series when displayMode changes while preserving the same sub-pane
  useEffect(() => {
    const prevMain = mainSeriesRef.current;
    const prevDelta = deltaSeriesRef.current;
    const prevZero = zeroLineRef.current;
    const prevLabel = labelRef.current;

    const existingPane = paneRef.current;
    const targetPaneIndex = existingPane
      ? existingPane.paneIndex()
      : Math.max(1, chart.panes().length);

    const p = paramsRef.current;
    const c = colorsRef.current;
    const priceFormat = {
      type: "custom" as const,
      minMove: 0.01,
      formatter: (val: number) => formatCompactCvd(val),
    };

    let nextMain: AnyCvdSeries;
    let nextDelta: ISeriesApi<"Histogram"> | null = null;

    if (p.displayMode === "candle") {
      nextMain = chart.addSeries(
        CandlestickSeries,
        {
          upColor: c.up,
          downColor: c.down,
          borderUpColor: c.borderUp,
          borderDownColor: c.borderDown,
          wickUpColor: c.wickUp,
          wickDownColor: c.wickDown,
          priceLineVisible: false,
          lastValueVisible: true,
          priceFormat,
        },
        targetPaneIndex,
      );
      nextMain.priceScale().applyOptions({
        scaleMargins: { top: 0.16, bottom: 0.08 },
      });
    } else if (p.displayMode === "delta") {
      nextMain = chart.addSeries(
        HistogramSeries,
        {
          base: 0,
          priceLineVisible: false,
          lastValueVisible: true,
          priceFormat,
        },
        targetPaneIndex,
      );
      nextMain.priceScale().applyOptions({
        scaleMargins: { top: 0.16, bottom: 0.08 },
      });
    } else {
      if (p.displayMode === "line_delta") {
        nextDelta = chart.addSeries(
          HistogramSeries,
          {
            priceScaleId: "cvd-delta",
            base: 0,
            priceLineVisible: false,
            lastValueVisible: false,
            priceFormat,
          },
          targetPaneIndex,
        );
        nextDelta.priceScale().applyOptions({
          visible: false,
          scaleMargins: { top: 0.58, bottom: 0.02 },
        });
      }

      nextMain = chart.addSeries(
        LineSeries,
        {
          color: c.line,
          lineWidth: p.lineWidth as LineWidth,
          priceLineVisible: false,
          lastValueVisible: true,
          priceFormat,
        },
        targetPaneIndex,
      );
      nextMain.priceScale().applyOptions({
        scaleMargins: {
          top: 0.16,
          bottom: p.displayMode === "line_delta" ? 0.28 : 0.08,
        },
      });
    }

    const label = new CvdLabelPrimitive({
      title: "CVD",
      point: pointsRef.current[pointsRef.current.length - 1] ?? null,
      displayMode: p.displayMode,
      colors: c,
    });
    nextMain.attachPrimitive(label);

    const pane = nextMain.getPane();
    unbindPaneRef.current?.();
    unbindPaneRef.current = bindPaneStretchPersistence(
      pane,
      paneId,
      "cvd",
      0.3,
    );

    mainSeriesRef.current = nextMain;
    deltaSeriesRef.current = nextDelta;
    paneRef.current = pane;
    labelRef.current = label;
    zeroLineRef.current = null;

    if (p.showZeroLine) {
      zeroLineRef.current = nextMain.createPriceLine({
        price: 0,
        color: c.zeroLine,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: "",
      });
    }

    // Remove previous series after attaching new ones so the sub-pane never collapses
    if (prevMain && prevZero) {
      try {
        prevMain.removePriceLine(prevZero);
      } catch {
        // Already removed
      }
    }
    if (prevMain && prevLabel) {
      try {
        prevMain.detachPrimitive(prevLabel);
      } catch {
        // Already detached
      }
    }
    safeRemoveSeries(chart, prevMain);
    safeRemoveSeries(chart, prevDelta);

    if (pointsRef.current.length > 0) {
      pushFullData(pointsRef.current);
    } else {
      syncLabel();
    }
  }, [chart, paneId, params.displayMode, pushFullData, syncLabel]);

  useEffect(() => {
    return () => {
      unbindPaneRef.current?.();
      unbindPaneRef.current = null;
    };
  }, []);

  // Apply style/theme/zero-line/stretch updates without recreating series
  useEffect(() => {
    const main = mainSeriesRef.current;
    if (!main) return;

    if (params.displayMode === "candle") {
      (main as ISeriesApi<"Candlestick">).applyOptions({
        upColor: colors.up,
        downColor: colors.down,
        borderUpColor: colors.borderUp,
        borderDownColor: colors.borderDown,
        wickUpColor: colors.wickUp,
        wickDownColor: colors.wickDown,
      });
    } else if (
      params.displayMode === "line" ||
      params.displayMode === "line_delta"
    ) {
      (main as ISeriesApi<"Line">).applyOptions({
        color: colors.line,
        lineWidth: params.lineWidth as LineWidth,
      });
    }

    if (params.showZeroLine) {
      if (zeroLineRef.current) {
        zeroLineRef.current.applyOptions({ color: colors.zeroLine });
      } else {
        zeroLineRef.current = main.createPriceLine({
          price: 0,
          color: colors.zeroLine,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: false,
          title: "",
        });
      }
    } else if (zeroLineRef.current) {
      try {
        main.removePriceLine(zeroLineRef.current);
      } catch {
        // Already removed
      }
      zeroLineRef.current = null;
    }

    if (
      (params.displayMode === "delta" || params.displayMode === "line_delta") &&
      pointsRef.current.length > 0
    ) {
      const target =
        params.displayMode === "delta"
          ? (main as ISeriesApi<"Histogram">)
          : deltaSeriesRef.current;
      target?.setData(
        pointsRef.current.map((pt) =>
          toDeltaData(
            pt,
            colors.deltaUp,
            colors.deltaDown,
            params.deltaOpacity,
          ),
        ),
      );
    }

    syncLabel();
  }, [
    colors,
    params.displayMode,
    params.deltaOpacity,
    params.lineWidth,
    params.showZeroLine,
    syncLabel,
  ]);

  // Crosshair readout hover sync
  useEffect(() => {
    const handleCrosshair = (param: MouseEventParams<Time>) => {
      if (typeof param.time === "number") {
        hoveredTimeRef.current = param.time;
      } else {
        hoveredTimeRef.current = null;
      }
      syncLabel();
    };
    chart.subscribeCrosshairMove(handleCrosshair);
    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshair);
    };
  }, [chart, syncLabel]);

  // Full cleanup only when CvdRenderer unmounts (hidden/removed/chart recreated)
  useEffect(() => {
    return () => {
      const main = mainSeriesRef.current;
      const delta = deltaSeriesRef.current;
      const label = labelRef.current;
      const zero = zeroLineRef.current;
      if (main && zero) {
        try {
          main.removePriceLine(zero);
        } catch {
          // Ignored
        }
      }
      if (main && label) {
        try {
          main.detachPrimitive(label);
        } catch {
          // Ignored
        }
      }
      safeRemoveSeries(chart, main);
      safeRemoveSeries(chart, delta);
      mainSeriesRef.current = null;
      deltaSeriesRef.current = null;
      paneRef.current = null;
      labelRef.current = null;
      zeroLineRef.current = null;
    };
  }, [chart]);

  useCvdFeed(chart, symbol, timeframe, params, {
    onFullData: pushFullData,
    onLivePoint: pushLivePoint,
  });

  return null;
}
