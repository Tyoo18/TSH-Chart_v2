import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type LogicalRange,
  type MouseEventParams,
} from "lightweight-charts";
import {
  fetchKlines,
  getServerNowMs,
  getSymbolSpec,
  normalizeBars,
  subscribeKlineStream,
} from "./binance";
import {
  TIMEFRAME_SECONDS,
  type CandleBar,
  type ConnectionStatus,
  type PairSymbol,
  type SymbolSpec,
  type Timeframe,
} from "./types";

interface ChartCanvasProps {
  symbol: PairSymbol;
  timeframe: Timeframe;
  onStatusChange: (status: ConnectionStatus) => void;
}

function formatCountdown(remainingSec: number): string {
  const clamped = Math.max(0, Math.floor(remainingSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${String(h).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function ChartCanvas({
  symbol,
  timeframe,
  onStatusChange,
}: ChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);

  const badgeElRef = useRef<HTMLDivElement | null>(null);
  const badgePriceRef = useRef<HTMLSpanElement | null>(null);
  const badgeTimerRef = useRef<HTMLSpanElement | null>(null);

  const barsRef = useRef<CandleBar[]>([]);
  const specRef = useRef<SymbolSpec>({ tickSize: 0.01, precision: 2 });
  const activeParamsRef = useRef({ symbol, timeframe });
  const isLoadingOlderRef = useRef(false);
  const hasMoreHistoryRef = useRef(true);
  const isHoveringRef = useRef(false);

  const [hudBar, setHudBar] = useState<CandleBar | null>(null);
  const [precision, setPrecision] = useState(2);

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
        background: { type: ColorType.Solid, color: "#09090b" },
        textColor: "#9ca3af",
        fontFamily:
          '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { visible: false, color: "#141417" },
        horzLines: { visible: false, color: "#141417" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "#52525b",
          width: 1,
          style: 2,
          labelBackgroundColor: "#141418",
        },
        horzLine: {
          color: "#52525b",
          width: 1,
          style: 2,
          labelBackgroundColor: "#141418",
        },
      },
      rightPriceScale: {
        borderColor: "#242429",
        autoScale: true,
        minimumWidth: 78,
        scaleMargins: { top: 0.08, bottom: 0.14 },
      },
      timeScale: {
        borderColor: "#242429",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        barSpacing: 14,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#e4e4e7",
      downColor: "#52525b",
      borderVisible: true,
      borderUpColor: "#f4f4f5",
      borderDownColor: "#71717a",
      wickVisible: true,
      wickUpColor: "#a1a1aa",
      wickDownColor: "#71717a",
      lastValueVisible: false,
      priceLineVisible: true,
      priceLineColor: "#d4d4d8",
      priceLineStyle: LineStyle.Dotted,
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

        const merged = normalizeBars([...strictOlder, ...barsRef.current]);
        barsRef.current = merged;
        seriesRef.current?.setData(merged);
      } catch {
        // Abaikan error jaringan sementara; user bisa geser ulang untuk memuat histori
      } finally {
        isLoadingOlderRef.current = false;
      }
    };

    const handleCrosshairMove = (param: MouseEventParams) => {
      if (
        !param.time ||
        !param.point ||
        param.point.x < 0 ||
        param.point.y < 0
      ) {
        isHoveringRef.current = false;
        const latest = barsRef.current[barsRef.current.length - 1] ?? null;
        setHudBar(latest);
        return;
      }

      isHoveringRef.current = true;
      const targetTime = Number(param.time);
      const found = barsRef.current.find((b) => b.time === targetTime) ?? null;
      if (found) {
        setHudBar(found);
      }
    };

    chart
      .timeScale()
      .subscribeVisibleLogicalRangeChange(handleVisibleRangeChange);
    chart.subscribeCrosshairMove(handleCrosshairMove);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        chart.resize(width, height);
      }
    });

    observer.observe(container);

    let rafId = 0;
    let prevVisible = false;
    let prevTop = Number.NaN;
    let prevWidth = 0;
    let prevPrice = "";
    let prevTimer = "";

    const syncPriceBadge = () => {
      const badgeEl = badgeElRef.current;
      const priceEl = badgePriceRef.current;
      const timerEl = badgeTimerRef.current;
      const activeSeries = seriesRef.current;

      if (badgeEl && priceEl && timerEl && activeSeries) {
        const latest = barsRef.current[barsRef.current.length - 1];
        const y = latest ? activeSeries.priceToCoordinate(latest.close) : null;
        const maxBottom = container.clientHeight - 26;

        if (!latest || y === null || y < 0 || y > maxBottom) {
          if (prevVisible) {
            badgeEl.style.display = "none";
            prevVisible = false;
          }
        } else {
          const priceAxisCell = container.querySelector(
            "table tr:first-child td:last-child",
          ) as HTMLElement | null;
          const axisWidth = priceAxisCell?.offsetWidth || 78;

          const tfSec = TIMEFRAME_SECONDS[activeParamsRef.current.timeframe];
          const nowSec = Math.floor(getServerNowMs() / 1000);
          const activeCandleStart = Math.max(
            latest.time,
            Math.floor(nowSec / tfSec) * tfSec,
          );
          const remaining = activeCandleStart + tfSec - nowSec;

          const priceText = latest.close.toFixed(specRef.current.precision);
          const timerText = formatCountdown(remaining);
          const top = Math.round(y - 16);

          if (!prevVisible) {
            badgeEl.style.display = "flex";
            prevVisible = true;
          }
          if (axisWidth !== prevWidth) {
            badgeEl.style.width = `${axisWidth}px`;
            prevWidth = axisWidth;
          }
          if (top !== prevTop) {
            badgeEl.style.transform = `translate3d(0, ${top}px, 0)`;
            prevTop = top;
          }
          if (priceText !== prevPrice) {
            priceEl.textContent = priceText;
            prevPrice = priceText;
          }
          if (timerText !== prevTimer) {
            timerEl.textContent = timerText;
            prevTimer = timerText;
          }
        }
      }

      rafId = window.requestAnimationFrame(syncPriceBadge);
    };

    rafId = window.requestAnimationFrame(syncPriceBadge);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      chart
        .timeScale()
        .unsubscribeVisibleLogicalRangeChange(handleVisibleRangeChange);
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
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
    isHoveringRef.current = false;
    series.setData([]);
    setHudBar(null);
    onStatusChange("connecting");

    const syncLatestGap = async () => {
      if (cancelled || barsRef.current.length === 0) return;
      try {
        const recent = await fetchKlines(symbol, timeframe, undefined, 120);
        if (cancelled || recent.length === 0) return;

        const merged = normalizeBars([...barsRef.current, ...recent]);
        barsRef.current = merged;
        series.setData(merged);

        if (!isHoveringRef.current) {
          setHudBar(merged[merged.length - 1] ?? null);
        }
      } catch {
        // Biarkan stream live tetap berjalan jika sync ringan gagal
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void syncLatestGap();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    Promise.all([
      getSymbolSpec(symbol),
      fetchKlines(symbol, timeframe, undefined, 500),
    ])
      .then(([spec, initialBars]) => {
        if (cancelled) return;

        specRef.current = spec;
        setPrecision(spec.precision);
        series.applyOptions({
          priceFormat: {
            type: "price",
            precision: spec.precision,
            minMove: spec.tickSize,
          },
        });

        barsRef.current = initialBars;
        series.setData(initialBars);
        setHudBar(initialBars[initialBars.length - 1] ?? null);
        chart.timeScale().scrollToRealTime();

        unsubscribeStream = subscribeKlineStream(symbol, timeframe, {
          onCandle: (liveBar) => {
            if (cancelled) return;

            const list = barsRef.current;
            const lastBar = list[list.length - 1];

            if (!lastBar) {
              barsRef.current = [liveBar];
              series.setData(barsRef.current);
              if (!isHoveringRef.current) setHudBar(liveBar);
              return;
            }

            if (liveBar.time === lastBar.time) {
              list[list.length - 1] = liveBar;
              series.update(liveBar);
              if (!isHoveringRef.current) setHudBar(liveBar);
            } else if (liveBar.time > lastBar.time) {
              list.push(liveBar);
              series.update(liveBar);
              if (!isHoveringRef.current) setHudBar(liveBar);
            }
          },
          onStatus: (status) => {
            if (!cancelled) onStatusChange(status);
          },
          onReconnect: () => {
            void syncLatestGap();
          },
        });
      })
      .catch(() => {
        if (!cancelled) onStatusChange("disconnected");
      });

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (unsubscribeStream) {
        unsubscribeStream();
      }
    };
  }, [symbol, timeframe, onStatusChange]);

  const changePct =
    hudBar && hudBar.open > 0
      ? ((hudBar.close - hudBar.open) / hudBar.open) * 100
      : 0;
  const isBull = hudBar ? hudBar.close >= hudBar.open : true;

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />

      {hudBar && (
        <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
          <span className="text-(--tsh-text-primary)-semibold">
            {symbol} · {timeframe.toUpperCase()}
          </span>
          <span className="text-(--tsh-text-muted)">
            O{" "}
            <span className="text-(--tsh-text-secondary)">
              {hudBar.open.toFixed(precision)}
            </span>
          </span>
          <span className="text-(--tsh-text-muted)">
            H{" "}
            <span className="text-(--tsh-text-secondary)">
              {hudBar.high.toFixed(precision)}
            </span>
          </span>
          <span className="text-(--tsh-text-muted)">
            L{" "}
            <span className="text-(--tsh-text-secondary)">
              {hudBar.low.toFixed(precision)}
            </span>
          </span>
          <span className="text-(--tsh-text-muted)">
            C{" "}
            <span className={isBull ? "text-[#e4e4e7]" : "text-[#a1a1aa]"}>
              {hudBar.close.toFixed(precision)}
            </span>
          </span>
          <span className={isBull ? "text-[#e4e4e7]" : "text-[#71717a]"}>
            {changePct >= 0 ? "+" : ""}
            {changePct.toFixed(2)}%
          </span>
          <span className="text-(--tsh-text-muted)">
            V{" "}
            <span className="text-(--tsh-text-secondary)">
              {hudBar.volume.toFixed(2)}
            </span>
          </span>
        </div>
      )}

      <div className="pointer-events-none absolute inset-y-0 right-0 z-20">
        <div
          ref={badgeElRef}
          style={{ display: "none", top: 0, height: "32px" }}
          className="absolute right-0 flex-col justify-center px-2 bg-[#d4d4d8] text-[#09090b] font-mono text-[11px] leading-none tabular-nums will-change-transform"
        >
          <span ref={badgePriceRef} className="font-semibold" />
          <span ref={badgeTimerRef} className="mt-0.5 text-[10px] opacity-85" />
        </div>
      </div>
    </div>
  );
}
