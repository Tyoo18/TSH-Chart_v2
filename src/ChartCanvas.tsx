import { useEffect, useRef } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type LogicalRange,
} from "lightweight-charts";
import { fetchKlines, subscribeKlineStream } from "./binance";
import type {
  CandleBar,
  ConnectionStatus,
  PairSymbol,
  Timeframe,
} from "./types";

interface ChartCanvasProps {
  symbol: PairSymbol;
  timeframe: Timeframe;
  onStatusChange: (status: ConnectionStatus) => void;
}

export function ChartCanvas({
  symbol,
  timeframe,
  onStatusChange,
}: ChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);

  const barsRef = useRef<CandleBar[]>([]);
  const activeParamsRef = useRef({ symbol, timeframe });
  const isLoadingOlderRef = useRef(false);
  const hasMoreHistoryRef = useRef(true);

  useEffect(() => {
    activeParamsRef.current = { symbol, timeframe };
  }, [symbol, timeframe]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: "#0c0e12" },
        textColor: "#7a8494",
        fontFamily:
          "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#161a22" },
        horzLines: { color: "#161a22" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "#3a4252",
          width: 1,
          style: 2,
          labelBackgroundColor: "#1a1e26",
        },
        horzLine: {
          color: "#3a4252",
          width: 1,
          style: 2,
          labelBackgroundColor: "#1a1e26",
        },
      },
      rightPriceScale: {
        borderColor: "#232832",
        autoScale: true,
      },
      timeScale: {
        borderColor: "#232832",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#26a69a",
      downColor: "#ef5350",
      borderUpColor: "#26a69a",
      borderDownColor: "#ef5350",
      wickUpColor: "#26a69a",
      wickDownColor: "#ef5350",
    });

    chartRef.current = chart;
    seriesRef.current = candleSeries;

    const handleVisibleRangeChange = async (range: LogicalRange | null) => {
      if (!range || range.from > 25) return;
      if (isLoadingOlderRef.current || !hasMoreHistoryRef.current) return;

      const oldestBar = barsRef.current[0];
      if (!oldestBar) return;

      isLoadingOlderRef.current = true;
      const reqSymbol = activeParamsRef.current.symbol;
      const reqTimeframe = activeParamsRef.current.timeframe;

      try {
        const endTimeMs = (oldestBar.time - 1) * 1000;
        const olderBars = await fetchKlines(
          reqSymbol,
          reqTimeframe,
          endTimeMs,
          500,
        );

        if (
          activeParamsRef.current.symbol !== reqSymbol ||
          activeParamsRef.current.timeframe !== reqTimeframe
        ) {
          return;
        }

        const strictOlder = olderBars.filter(
          (bar) => bar.time < oldestBar.time,
        );
        if (strictOlder.length === 0) {
          hasMoreHistoryRef.current = false;
          return;
        }

        const merged = [...strictOlder, ...barsRef.current];
        barsRef.current = merged;
        seriesRef.current?.setData(merged);
      } catch {
        // Abaikan error sementara saat scroll history; user bisa geser ulang
      } finally {
        isLoadingOlderRef.current = false;
      }
    };

    chart
      .timeScale()
      .subscribeVisibleLogicalRangeChange(handleVisibleRangeChange);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        chart.resize(width, height);
      }
    });

    observer.observe(container);

    return () => {
      observer.disconnect();
      chart
        .timeScale()
        .unsubscribeVisibleLogicalRangeChange(handleVisibleRangeChange);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart) return;

    let cancelled = false;
    let unsubscribeStream: (() => void) | null = null;

    barsRef.current = [];
    hasMoreHistoryRef.current = true;
    isLoadingOlderRef.current = false;
    series.setData([]);

    const precision = symbol === "BTCUSDT" ? 1 : 2;
    const minMove = symbol === "BTCUSDT" ? 0.1 : 0.01;
    series.applyOptions({
      priceFormat: {
        type: "price",
        precision,
        minMove,
      },
    });

    onStatusChange("connecting");

    fetchKlines(symbol, timeframe, undefined, 500)
      .then((initialBars) => {
        if (cancelled) return;

        barsRef.current = initialBars;
        series.setData(initialBars);
        chart.timeScale().scrollToRealTime();

        unsubscribeStream = subscribeKlineStream(
          symbol,
          timeframe,
          (liveBar) => {
            if (cancelled) return;

            const list = barsRef.current;
            const lastBar = list[list.length - 1];

            if (!lastBar) {
              barsRef.current = [liveBar];
              series.setData(barsRef.current);
              return;
            }

            if (liveBar.time === lastBar.time) {
              list[list.length - 1] = liveBar;
              series.update(liveBar);
            } else if (liveBar.time > lastBar.time) {
              list.push(liveBar);
              series.update(liveBar);
            }
          },
          (status) => {
            if (!cancelled) onStatusChange(status);
          },
        );
      })
      .catch(() => {
        if (!cancelled) onStatusChange("disconnected");
      });

    return () => {
      cancelled = true;
      if (unsubscribeStream) {
        unsubscribeStream();
      }
    };
  }, [symbol, timeframe, onStatusChange]);

  return <div ref={containerRef} className="w-full h-full" />;
}
