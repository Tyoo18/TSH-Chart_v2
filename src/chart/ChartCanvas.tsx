import { clearChartCrosshair, publishChartCrosshair } from "./chartCrosshairBus";
import { triggerRatchet } from "../core/tactile";
import { AsyncState, type AsyncViewStatus } from "../components/AsyncState";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  CandlestickSeries,
  ColorType,
  LineSeries,
  CrosshairMode,
  LineStyle,
  TickMarkType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type LogicalRange,
  type MouseEventParams,
  type Time,
} from "lightweight-charts";
import {
  ChartContextMenu,
  type ChartContextMenuState,
} from "../chart/ChartContextMenu";
import { ChartContext, type ChartContextValue } from "./ChartContext";
import {
  fetchBookTicker,
  fetchKlines,
  getServerNowMs,
  getSymbolSpec,
  normalizeBars,
  subscribeAggTradeStream,
  subscribeBookTickerStream,
  subscribeKlineStream,
} from "../data/binance";
import { getContrastTextColor } from "../core/theme";
import { useIsPortraitMobile } from "../core/useIsPortraitMobile";
import { TimelineStrip } from "../timeline/TimelineStrip";
import {
  TIMEFRAME_SECONDS,
  type BookTicker,
  type CandleBar,
  type ChartThemeSettings,
  type ConnectionStatus,
  type PairSymbol,
  type SymbolSpec,
  type Timeframe,
} from "../core/types";

interface ChartCanvasProps {
  paneId: string;
  symbol: PairSymbol;
  timeframe: Timeframe;
  theme: ChartThemeSettings;
  statusLabel: string;
  onStatusChange: (status: ConnectionStatus) => void;
  onOpenSettings: () => void;
  children?: ReactNode;
}

const DEFAULT_BAR_SPACING = 14;
const DEFAULT_RIGHT_OFFSET = 8;
const FUTURE_WHITESPACE_STEP = 300;
const FUTURE_WHITESPACE_MIN = 300;
const FUTURE_WHITESPACE_MAX = 5000;
const FUTURE_TARGET_SPAN_SEC = 7 * 24 * 60 * 60;

function getInitialFutureBars(timeframeSec: number): number {
  if (!Number.isFinite(timeframeSec) || timeframeSec <= 0) {
    return FUTURE_WHITESPACE_MIN;
  }
  const needed = Math.ceil(FUTURE_TARGET_SPAN_SEC / timeframeSec);
  return Math.min(1500, Math.max(FUTURE_WHITESPACE_MIN, needed));
}

function scrollToLatestBar(
  chart: IChartApi,
  futureCount: number,
  realBarCount?: number,
): void {
  const ts = chart.timeScale();
  if (typeof realBarCount === "number" && realBarCount > 0) {
    const chartWidth = ts.width();
    if (chartWidth > 0) {
      const visibleBars = chartWidth / DEFAULT_BAR_SPACING;
      const lastRealIdx = realBarCount - 1;
      ts.setVisibleLogicalRange({
        from: lastRealIdx - visibleBars + DEFAULT_RIGHT_OFFSET,
        to: lastRealIdx + DEFAULT_RIGHT_OFFSET,
      });
      return;
    }
  }
  ts.scrollToPosition(-futureCount + DEFAULT_RIGHT_OFFSET, false);
}

function buildFutureWhitespace(
  lastBarTime: number,
  timeframeSec: number,
  count: number,
): Array<{ time: Time }> {
  const out: Array<{ time: Time }> = [];
  for (let i = 1; i <= count; i += 1) {
    out.push({ time: (lastBarTime + i * timeframeSec) as Time });
  }
  return out;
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

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function timeToLocalDate(time: Time): Date | null {
  if (typeof time === "number") {
    return new Date(time * 1000);
  }
  if (typeof time === "string") {
    const parsed = Date.parse(time);
    return Number.isFinite(parsed) ? new Date(parsed) : null;
  }
  if (time && typeof time === "object" && "year" in time) {
    return new Date(time.year, time.month - 1, time.day);
  }
  return null;
}

function formatLocalCrosshairTime(time: Time): string {
  const d = timeToLocalDate(time);
  if (!d) return "";
  const dayName = DAYS_SHORT[d.getDay()];
  const dd = String(d.getDate()).padStart(2, "0");
  const mon = MONTHS_SHORT[d.getMonth()];
  const yy = String(d.getFullYear()).slice(-2);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${dayName} ${dd} ${mon} '${yy} ${hh}:${mm}`;
}

function formatLocalTickMark(time: Time, tickMarkType: TickMarkType): string {
  const d = timeToLocalDate(time);
  if (!d) return "";
  if (tickMarkType === TickMarkType.Year) {
    return String(d.getFullYear());
  }
  if (tickMarkType === TickMarkType.Month) {
    return MONTHS_SHORT[d.getMonth()];
  }
  if (tickMarkType === TickMarkType.DayOfMonth) {
    return String(d.getDate());
  }
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (tickMarkType === TickMarkType.TimeWithSeconds) {
    const ss = String(d.getSeconds()).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  }
  return `${hh}:${mm}`;
}

export function ChartCanvas({
  paneId,
  symbol,
  timeframe,
  theme,
  statusLabel,
  onStatusChange,
  onOpenSettings,
  children,
}: ChartCanvasProps) {
  const isPortraitMobile = useIsPortraitMobile();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const futureSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const futureCountRef = useRef<number>(FUTURE_WHITESPACE_MIN);
  const [timelineChart, setTimelineChart] = useState<IChartApi | null>(null);
  const [timelineSeries, setTimelineSeries] =
    useState<ISeriesApi<"Candlestick"> | null>(null);
  const [rightRailHost, setRightRailHost] = useState<HTMLDivElement | null>(
    null,
  );

  const badgeElRef = useRef<HTMLDivElement | null>(null);
  const badgePriceRef = useRef<HTMLSpanElement | null>(null);
  const badgeTimerRef = useRef<HTMLSpanElement | null>(null);
  const customLastLineElRef = useRef<HTMLDivElement | null>(null);
  const bidLineElRef = useRef<HTMLDivElement | null>(null);
  const askLineElRef = useRef<HTMLDivElement | null>(null);
  const bidBadgeElRef = useRef<HTMLDivElement | null>(null);
  const askBadgeElRef = useRef<HTMLDivElement | null>(null);
  const bidPriceRef = useRef<HTMLSpanElement | null>(null);
  const askPriceRef = useRef<HTMLSpanElement | null>(null);
  const bookTickerRef = useRef<BookTicker | null>(null);

  const barsRef = useRef<CandleBar[]>([]);
  const specRef = useRef<SymbolSpec>({ tickSize: 0.01, precision: 2 });
  const activeParamsRef = useRef({ symbol, timeframe });
  const themeRef = useRef(theme);
  const onStatusChangeRef = useRef(onStatusChange);
  const isLoadingOlderRef = useRef(false);
  const axisDragRef = useRef<{ axis: "price" | "time"; x: number; y: number } | null>(null);
  const hasMoreHistoryRef = useRef(true);
  const isHoveringRef = useRef(false);
  const paneIdRef = useRef(paneId);
  const symbolRef = useRef(symbol);
  const timeframeRef = useRef(timeframe);
  const lastPointerXRef = useRef<number | null>(null);
  const scheduleBadgeSyncRef = useRef<() => void>(() => {});
  const lastTouchTapRef = useRef<{ time: number; x: number; y: number } | null>(
    null,
  );
  const lastAxisTapRef = useRef<{
    axis: "price" | "time";
    time: number;
    x: number;
    y: number;
  } | null>(null);
  const lastPointerTypeRef = useRef<string>("mouse");
  const touchDownRef = useRef<{
    id: number;
    time: number;
    x: number;
    y: number;
  } | null>(null);
  const axisTouchDownRef = useRef<{
    id: number;
    axis: "price" | "time";
    time: number;
    x: number;
    y: number;
  } | null>(null);
  const touchLongPressTimerRef = useRef<number | null>(null);
  const touchCrossActiveRef = useRef(false);
  const touchCrossPointerCountRef = useRef(0);
  const cachedAxisWidthRef = useRef(78);
  const cachedTimeAxisHeightRef = useRef(26);
  const touchCrossPosRef = useRef<{ x: number; y: number } | null>(null);
  const touchCrossDragLastRef = useRef<{ x: number; y: number } | null>(null);
  const [touchCrossActive, setTouchCrossActive] = useState(false);
  const [touchCrossGrabLabel, setTouchCrossGrabLabel] = useState<string | null>(
    null,
  );

  const [hudBar, setHudBar] = useState<CandleBar | null>(null);
  const [precision, setPrecision] = useState(2);
  const [showJumpPresent, setShowJumpPresent] = useState(false);
  const [chartLoadState, setChartLoadState] = useState<AsyncViewStatus>("loading");
  const [chartLoadError, setChartLoadError] = useState<string | null>(null);
  const [chartRetryTick, setChartRetryTick] = useState(0);
  const [axisWidth, setAxisWidth] = useState(78);
  const [autoScale, setAutoScale] = useState(true);
  const [contextMenu, setContextMenu] = useState<ChartContextMenuState | null>(
    null,
  );

  useEffect(() => {
    activeParamsRef.current = { symbol, timeframe };
  }, [symbol, timeframe, chartRetryTick]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme, isPortraitMobile]);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);
  useEffect(() => {
    paneIdRef.current = paneId;
    symbolRef.current = symbol;
    timeframeRef.current = timeframe;
  }, [paneId, symbol, timeframe]);

  const resetChartView = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.priceScale("right").applyOptions({ autoScale: true });
    chart.timeScale().applyOptions({
      barSpacing: DEFAULT_BAR_SPACING,
      rightOffset: DEFAULT_RIGHT_OFFSET,
    });
    scrollToLatestBar(chart, futureCountRef.current, barsRef.current.length);
    setAutoScale(true);
    setShowJumpPresent(false);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialTheme = themeRef.current;
    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: initialTheme.background },
        textColor: initialTheme.uiTextSecondary,
        fontFamily:
          '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: 11,
        attributionLogo: false,
      },
      localization: {
        timeFormatter: formatLocalCrosshairTime,
      },
      grid: {
        vertLines: {
          visible: initialTheme.showVertGrid,
          color: initialTheme.gridColor,
        },
        horzLines: {
          visible: initialTheme.showHorzGrid,
          color: initialTheme.gridColor,
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: initialTheme.crosshairColor,
          width: 1,
          style: 2,
          labelBackgroundColor: initialTheme.uiElevated,
        },
        horzLine: {
          color: initialTheme.crosshairColor,
          width: 1,
          style: 2,
          labelBackgroundColor: initialTheme.uiElevated,
        },
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: false, price: false },
        mouseWheel: true,
        pinch: true,
      },
      rightPriceScale: {
        borderColor: initialTheme.uiBorder,
        autoScale: true,
        minimumWidth: 58,
        scaleMargins: { top: 0.08, bottom: 0.14 },
      },
      timeScale: {
        borderColor: initialTheme.uiBorder,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: DEFAULT_RIGHT_OFFSET,
        barSpacing: DEFAULT_BAR_SPACING,
        tickMarkFormatter: formatLocalTickMark,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: initialTheme.upColor,
      downColor: initialTheme.downColor,
      borderVisible: initialTheme.showBorders,
      borderUpColor: initialTheme.borderUpColor,
      borderDownColor: initialTheme.borderDownColor,
      wickVisible: initialTheme.showWicks,
      wickUpColor: initialTheme.wickUpColor,
      wickDownColor: initialTheme.wickDownColor,
      lastValueVisible: false,
      priceLineVisible:
        initialTheme.showLastPriceLine &&
        initialTheme.priceLineLength === "full",
      priceLineColor: initialTheme.priceLineColor,
      priceLineStyle: LineStyle.Dotted,
    });

    const futureSeries = chart.addSeries(LineSeries, {
      lastValueVisible: false,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
      visible: true,
      lineWidth: 1,
      priceScaleId: "future-whitespace",
    });

    chartRef.current = chart;
    seriesRef.current = candleSeries;
    futureSeriesRef.current = futureSeries;

    setTimelineChart(chart);
    setTimelineSeries(candleSeries);

    const getPriceAxisWidth = () => {
      const cell = container.querySelector(
        "table tr:first-child td:last-child",
      ) as HTMLElement | null;
      return cell?.offsetWidth || 78;
    };

    const getTimeAxisHeight = () => {
      const cell = container.querySelector(
        "table tr:last-child td:first-child",
      ) as HTMLElement | null;
      return cell?.offsetHeight || 26;
    };

    let pointerDownY: number | null = null;
    let unlockedAutoScaleInDrag = false;

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (
        touchCrossActiveRef.current ||
        chart.chartElement().dataset.drawingInteraction === "active"
      ) {
        return;
      }
      const rect = container.getBoundingClientRect();
      if (
        e.clientX < rect.right - getPriceAxisWidth() &&
        e.clientY < rect.bottom - getTimeAxisHeight()
      ) {
        pointerDownY = e.clientY;
        unlockedAutoScaleInDrag = false;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (pointerDownY === null || unlockedAutoScaleInDrag) return;
      if (
        touchCrossActiveRef.current ||
        chart.chartElement().dataset.drawingInteraction === "active"
      ) {
        pointerDownY = null;
        return;
      }
      if (Math.abs(e.clientY - pointerDownY) > 4) {
        unlockedAutoScaleInDrag = true;
        chart.priceScale("right").applyOptions({ autoScale: false });
        setAutoScale(false);
      }
    };

    const handlePointerUp = () => {
      pointerDownY = null;
      unlockedAutoScaleInDrag = false;
    };

    const handleDoubleClick = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const pWidth = getPriceAxisWidth();
      const tHeight = getTimeAxisHeight();

      if (
        e.clientX >= rect.right - pWidth &&
        e.clientY < rect.bottom - tHeight
      ) {
        chart.priceScale("right").applyOptions({ autoScale: true });
        setAutoScale(true);
      } else if (
        e.clientY >= rect.bottom - tHeight &&
        e.clientX < rect.right - pWidth
      ) {
        chart.timeScale().applyOptions({
          barSpacing: DEFAULT_BAR_SPACING,
          rightOffset: DEFAULT_RIGHT_OFFSET,
        });
        scrollToLatestBar(chart, futureCountRef.current, barsRef.current.length);
        setShowJumpPresent(false);
      }
    };

    container.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    container.addEventListener("dblclick", handleDoubleClick);

    const handleVisibleRangeChange = async (range: LogicalRange | null) => {
      const currentFutureCount = futureCountRef.current;
      setShowJumpPresent(
        chart.timeScale().scrollPosition() < -currentFutureCount - 8,
      );
      if (range && barsRef.current.length > 0) {
        const totalPoints = barsRef.current.length + currentFutureCount;
        if (
          range.to > totalPoints - 50 &&
          currentFutureCount < FUTURE_WHITESPACE_MAX
        ) {
          const lastReal = barsRef.current[barsRef.current.length - 1];
          const tfSec = TIMEFRAME_SECONDS[activeParamsRef.current.timeframe];
          if (lastReal && tfSec > 0) {
            const nextCount = Math.min(
              FUTURE_WHITESPACE_MAX,
              currentFutureCount + FUTURE_WHITESPACE_STEP,
            );
            futureCountRef.current = nextCount;
            futureSeriesRef.current?.setData(
              buildFutureWhitespace(lastReal.time, tfSec, nextCount),
            );
          }
        }
      }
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
        // Abaikan error jaringan sementara
      } finally {
        isLoadingOlderRef.current = false;
      }
    };

    const handleCrosshairMove = (param: MouseEventParams) => {
      if (!param.point || param.point.x < 0 || param.point.y < 0) {
        isHoveringRef.current = false;
        lastPointerXRef.current = null;
        publishChartCrosshair(paneIdRef.current, symbolRef.current, timeframeRef.current, null);
        setHudBar(barsRef.current[barsRef.current.length - 1] ?? null);
        return;
      }
      lastPointerXRef.current = param.point.x;
      let targetTime: number | null =
        typeof param.time === "number" ? param.time : null;
      if (targetTime === null) {
        const coordTime = chart.timeScale().coordinateToTime(param.point.x);
        if (typeof coordTime === "number") targetTime = coordTime;
      }
      if (targetTime === null) {
        isHoveringRef.current = false;
        publishChartCrosshair(paneIdRef.current, symbolRef.current, timeframeRef.current, null);
        setHudBar(barsRef.current[barsRef.current.length - 1] ?? null);
        return;
      }
      isHoveringRef.current = true;
      publishChartCrosshair(paneIdRef.current, symbolRef.current, timeframeRef.current, targetTime);
      const found = barsRef.current.find((b) => b.time === targetTime) ?? null;
      if (found) setHudBar(found);
    };

    const handleCrosshairRangeSync = () => {
      const px = lastPointerXRef.current;
      if (px === null || !isHoveringRef.current) return;
      const coordTime = chart.timeScale().coordinateToTime(px);
      const nextTime = typeof coordTime === "number" ? coordTime : null;
      publishChartCrosshair(paneIdRef.current, symbolRef.current, timeframeRef.current, nextTime);
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleCrosshairRangeSync);
    chart
      .timeScale()
      .subscribeVisibleLogicalRangeChange(handleVisibleRangeChange);
    chart.subscribeCrosshairMove(handleCrosshairMove);

    let cachedAxisWidth = getPriceAxisWidth();
    let cachedTimeAxisHeight = getTimeAxisHeight();
    const updateAxisCache = () => {
      cachedAxisWidth = getPriceAxisWidth();
      cachedTimeAxisHeight = getTimeAxisHeight();
      cachedAxisWidthRef.current = cachedAxisWidth;
      cachedTimeAxisHeightRef.current = cachedTimeAxisHeight;
    };
    updateAxisCache();

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        chart.resize(width, height);
        updateAxisCache();
        scheduleBadgeSync();
      }
    });
    observer.observe(container);

    let rafId: number | null = null;

    const scheduleBadgeSync = () => {
      if (rafId !== null || document.visibilityState === "hidden") return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncPriceBadge();
      });
    };
    scheduleBadgeSyncRef.current = scheduleBadgeSync;

    const syncPriceBadge = () => {
      const badgeEl = badgeElRef.current;
      const priceEl = badgePriceRef.current;
      const timerEl = badgeTimerRef.current;
      const customLastEl = customLastLineElRef.current;
      const bidLineEl = bidLineElRef.current;
      const askLineEl = askLineElRef.current;
      const bidBadgeEl = bidBadgeElRef.current;
      const askBadgeEl = askBadgeElRef.current;
      const bidPriceEl = bidPriceRef.current;
      const askPriceEl = askPriceRef.current;
      const activeSeries = seriesRef.current;
      const curTheme = themeRef.current;

      if (badgeEl && priceEl && timerEl && activeSeries) {
        const currentAxisWidth = cachedAxisWidth;
        const timeAxisHeight = cachedTimeAxisHeight;
        const maxBottom = container.clientHeight - timeAxisHeight;
        const plotWidth = Math.max(0, container.clientWidth - currentAxisWidth);
        const prec = specRef.current.precision;

        setAxisWidth((prev) => (prev === currentAxisWidth ? prev : currentAxisWidth));

        const latest = barsRef.current[barsRef.current.length - 1];
        const y = latest ? activeSeries.priceToCoordinate(latest.close) : null;
        const showCd = curTheme.showCountdown;
        const lastHeight = showCd ? 32 : 22;
        const lastVisible = Boolean(
          latest && y !== null && y >= 0 && y <= maxBottom,
        );

        let currentStartX: number | null = null;
        if (latest && curTheme.priceLineLength === "current") {
          const rawX = chart.timeScale().timeToCoordinate(latest.time);
          if (rawX !== null) {
            currentStartX = Math.max(0, Math.round(rawX));
          }
        }

        if (!lastVisible || !latest || y === null) {
          badgeEl.style.display = "none";
          if (customLastEl) customLastEl.style.display = "none";
        } else {
          const tfSec = TIMEFRAME_SECONDS[activeParamsRef.current.timeframe];
          const nowSec = Math.floor(getServerNowMs() / 1000);
          const activeCandleStart = Math.max(
            latest.time,
            Math.floor(nowSec / tfSec) * tfSec,
          );
          const remaining = activeCandleStart + tfSec - nowSec;
          const top = Math.round(y - lastHeight / 2);

          badgeEl.style.display = "flex";
          badgeEl.style.height = `${lastHeight}px`;
          badgeEl.style.width = `${currentAxisWidth}px`;
          badgeEl.style.backgroundColor = curTheme.priceLineColor;
          badgeEl.style.color = getContrastTextColor(curTheme.priceLineColor);
          badgeEl.style.transform = `translate3d(0, ${top}px, 0)`;

          timerEl.style.display = showCd ? "block" : "none";
          priceEl.textContent = latest.close.toFixed(prec);
          timerEl.textContent = formatCountdown(remaining);

          if (customLastEl) {
            if (
              curTheme.showLastPriceLine &&
              curTheme.priceLineLength === "current" &&
              currentStartX !== null &&
              plotWidth - currentStartX > 0
            ) {
              customLastEl.style.display = "block";
              customLastEl.style.width = `${plotWidth - currentStartX}px`;
              customLastEl.style.borderTopWidth = "1px";
              customLastEl.style.borderTopStyle = curTheme.priceLineStyle;
              customLastEl.style.borderTopColor = curTheme.priceLineColor;
              customLastEl.style.transform = `translate3d(${currentStartX}px, ${Math.round(y)}px, 0)`;
            } else {
              customLastEl.style.display = "none";
            }
          }
        }

        const ticker = bookTickerRef.current;
        if (
          curTheme.showBidAskLines &&
          ticker &&
          bidLineEl &&
          askLineEl &&
          bidBadgeEl &&
          askBadgeEl &&
          bidPriceEl &&
          askPriceEl
        ) {
          const rawBidY = activeSeries.priceToCoordinate(ticker.bidPrice);
          const rawAskY = activeSeries.priceToCoordinate(ticker.askPrice);

          const isCurrentSpan = curTheme.priceLineLength === "current";
          const lineStartX = isCurrentSpan ? currentStartX : 0;
          const lineWidth =
            lineStartX !== null ? Math.max(0, plotWidth - lineStartX) : 0;

          if (
            rawBidY !== null &&
            rawBidY >= 0 &&
            rawBidY <= maxBottom &&
            lineStartX !== null &&
            lineWidth > 0
          ) {
            bidLineEl.style.display = "block";
            bidLineEl.style.width = `${lineWidth}px`;
            bidLineEl.style.borderTopColor = curTheme.bidLineColor;
            bidLineEl.style.transform = `translate3d(${lineStartX}px, ${Math.round(rawBidY)}px, 0)`;
          } else {
            bidLineEl.style.display = "none";
          }

          if (
            rawAskY !== null &&
            rawAskY >= 0 &&
            rawAskY <= maxBottom &&
            lineStartX !== null &&
            lineWidth > 0
          ) {
            askLineEl.style.display = "block";
            askLineEl.style.width = `${lineWidth}px`;
            askLineEl.style.borderTopColor = curTheme.askLineColor;
            askLineEl.style.transform = `translate3d(${lineStartX}px, ${Math.round(rawAskY)}px, 0)`;
          } else {
            askLineEl.style.display = "none";
          }

          const badgeH = 18;
          const halfBadge = badgeH / 2;
          let askCenterY: number | null = rawAskY;
          let bidCenterY: number | null = rawBidY;

          if (curTheme.noOverlappingLabels) {
            if (lastVisible && y !== null) {
              const lastTop = y - lastHeight / 2;
              const lastBottom = y + lastHeight / 2;
              if (askCenterY !== null && askCenterY + halfBadge > lastTop - 1) {
                askCenterY = lastTop - halfBadge - 1;
              }
              if (
                bidCenterY !== null &&
                bidCenterY - halfBadge < lastBottom + 1
              ) {
                bidCenterY = lastBottom + halfBadge + 1;
              }
            }
            if (
              askCenterY !== null &&
              bidCenterY !== null &&
              askCenterY + badgeH + 1 > bidCenterY
            ) {
              askCenterY = bidCenterY - badgeH - 1;
            }
          }

          if (
            askCenterY !== null &&
            askCenterY >= halfBadge &&
            askCenterY <= maxBottom - halfBadge
          ) {
            askBadgeEl.style.display = "flex";
            askBadgeEl.style.backgroundColor = curTheme.askLineColor;
            askBadgeEl.style.color = getContrastTextColor(
              curTheme.askLineColor,
            );
            askBadgeEl.style.transform = `translate3d(0, ${Math.round(askCenterY - halfBadge)}px, 0)`;
            askPriceEl.style.width = `${currentAxisWidth}px`;
            askPriceEl.textContent = ticker.askPrice.toFixed(prec);
          } else {
            askBadgeEl.style.display = "none";
          }

          if (
            bidCenterY !== null &&
            bidCenterY >= halfBadge &&
            bidCenterY <= maxBottom - halfBadge
          ) {
            bidBadgeEl.style.display = "flex";
            bidBadgeEl.style.backgroundColor = curTheme.bidLineColor;
            bidBadgeEl.style.color = getContrastTextColor(
              curTheme.bidLineColor,
            );
            bidBadgeEl.style.transform = `translate3d(0, ${Math.round(bidCenterY - halfBadge)}px, 0)`;
            bidPriceEl.style.width = `${currentAxisWidth}px`;
            bidPriceEl.textContent = ticker.bidPrice.toFixed(prec);
          } else {
            bidBadgeEl.style.display = "none";
          }
        } else {
          if (bidLineEl) bidLineEl.style.display = "none";
          if (askLineEl) askLineEl.style.display = "none";
          if (bidBadgeEl) bidBadgeEl.style.display = "none";
          if (askBadgeEl) askBadgeEl.style.display = "none";
        }
      }

    };

    const handleRangeSync = () => {
      updateAxisCache();
      scheduleBadgeSync();
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleRangeSync);

    const handleBadgeVisibility = () => {
      if (document.visibilityState === "visible") {
        updateAxisCache();
        scheduleBadgeSync();
      }
    };
    document.addEventListener("visibilitychange", handleBadgeVisibility);

    const countdownTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        scheduleBadgeSync();
      }
    }, 1000);

    scheduleBadgeSync();

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.clearInterval(countdownTimer);
      document.removeEventListener("visibilitychange", handleBadgeVisibility);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleRangeSync);
      container.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      container.removeEventListener("dblclick", handleDoubleClick);
      observer.disconnect();
      chart
        .timeScale()
        .unsubscribeVisibleLogicalRangeChange(handleVisibleRangeChange);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleCrosshairRangeSync);
      clearChartCrosshair(paneIdRef.current);
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      setTimelineChart(null);
      setTimelineSeries(null);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return;

    const lineStyle =
      theme.priceLineStyle === "solid"
        ? LineStyle.Solid
        : theme.priceLineStyle === "dashed"
          ? LineStyle.Dashed
          : LineStyle.Dotted;

    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: theme.background },
        textColor: theme.uiTextSecondary,
      },
      grid: {
        vertLines: { visible: theme.showVertGrid, color: theme.gridColor },
        horzLines: { visible: theme.showHorzGrid, color: theme.gridColor },
      },
      crosshair: {
        vertLine: {
          color: theme.crosshairColor,
          labelBackgroundColor: theme.uiElevated,
        },
        horzLine: {
          color: theme.crosshairColor,
          labelBackgroundColor: theme.uiElevated,
        },
      },
      rightPriceScale: {
        borderColor: theme.uiBorder,
        minimumWidth: isPortraitMobile ? 56 : 78,
      },
      timeScale: { borderColor: theme.uiBorder },
    });

    series.applyOptions({
      upColor: theme.upColor,
      downColor: theme.downColor,
      borderVisible: theme.showBorders,
      borderUpColor: theme.borderUpColor,
      borderDownColor: theme.borderDownColor,
      wickVisible: theme.showWicks,
      wickUpColor: theme.wickUpColor,
      wickDownColor: theme.wickDownColor,
      priceLineVisible:
        theme.showLastPriceLine && theme.priceLineLength === "full",
      priceLineColor: theme.priceLineColor,
      priceLineStyle: lineStyle,
    });
  }, [theme, isPortraitMobile]);

  useEffect(() => {
    let cancelled = false;
    bookTickerRef.current = null;

    fetchBookTicker(symbol)
      .then((initial) => {
        if (!cancelled && initial) {
          bookTickerRef.current = initial;
        }
      })
      .catch(() => {});

    const unsubscribe = subscribeBookTickerStream(symbol, (ticker) => {
      if (!cancelled) {
        bookTickerRef.current = ticker;
        scheduleBadgeSyncRef.current();
      }
    });

    return () => {
      cancelled = true;
      bookTickerRef.current = null;
      unsubscribe();
    };
  }, [symbol]);

  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart) return;

    let cancelled = false;
    let unsubscribeStream: (() => void) | null = null;
    let unsubscribeTradeStream: (() => void) | null = null;

    barsRef.current = [];
    hasMoreHistoryRef.current = true;
    isLoadingOlderRef.current = false;
    isHoveringRef.current = false;
    setShowJumpPresent(false);
    setAutoScale(true);
    series.setData([]);
    futureCountRef.current = getInitialFutureBars(TIMEFRAME_SECONDS[timeframe]);
    futureSeriesRef.current?.setData([]);
    setHudBar(null);
    chart.priceScale("right").applyOptions({ autoScale: true });
    onStatusChangeRef.current("connecting");
    setChartLoadState("loading");
    setChartLoadError(null);

    const syncLatestGap = async () => {
      if (cancelled || barsRef.current.length === 0) return;
      try {
        const recent = await fetchKlines(symbol, timeframe, undefined, 120);
        if (cancelled || recent.length === 0) return;
        const merged = normalizeBars([...barsRef.current, ...recent]);
        barsRef.current = merged;
        series.setData(merged);
        const gapLast = merged[merged.length - 1];
        if (gapLast) {
          futureSeriesRef.current?.setData(
            buildFutureWhitespace(
              gapLast.time,
              TIMEFRAME_SECONDS[timeframe],
              futureCountRef.current,
            ),
          );
        }
        if (!isHoveringRef.current)
          setHudBar(gapLast ?? null);
        scheduleBadgeSyncRef.current();
      } catch {
        // Biarkan stream live tetap berjalan
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void syncLatestGap();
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
        setChartLoadState(initialBars.length === 0 ? "empty" : "ready");
        const initLast = initialBars[initialBars.length - 1];
        if (initLast) {
          futureSeriesRef.current?.setData(
            buildFutureWhitespace(
              initLast.time,
              TIMEFRAME_SECONDS[timeframe],
              futureCountRef.current,
            ),
          );
        }
        setHudBar(initLast ?? null);
        scrollToLatestBar(chart, futureCountRef.current, initialBars.length);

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
              scheduleBadgeSyncRef.current();
            } else if (liveBar.time > lastBar.time) {
              list.push(liveBar);
              series.update(liveBar);
              const tfSec = TIMEFRAME_SECONDS[timeframe];
              futureSeriesRef.current?.update({
                time: (liveBar.time + futureCountRef.current * tfSec) as Time,
              });
              if (!isHoveringRef.current) setHudBar(liveBar);
              scheduleBadgeSyncRef.current();
            }
          },
          onStatus: (status) => {
            if (!cancelled) onStatusChangeRef.current(status);
          },
          onReconnect: () => {
            void syncLatestGap();
          },
        });

        const tfSec = TIMEFRAME_SECONDS[timeframe];
        unsubscribeTradeStream = subscribeAggTradeStream(symbol, {
          onStatus: () => {
            // Connection status is tracked by the kline stream
          },
          onTrade: (trade) => {
            if (cancelled) return;
            const list = barsRef.current;
            const lastBar = list[list.length - 1];
            if (!lastBar) return;
            const tradeSec = Math.floor(trade.time / 1000);
            if (tradeSec < lastBar.time || tradeSec >= lastBar.time + tfSec) return;
            const nextHigh = Math.max(lastBar.high, trade.price);
            const nextLow = Math.min(lastBar.low, trade.price);
            if (
              lastBar.close === trade.price &&
              lastBar.high === nextHigh &&
              lastBar.low === nextLow
            ) {
              return;
            }
            const nextBar: CandleBar = {
              ...lastBar,
              high: nextHigh,
              low: nextLow,
              close: trade.price,
            };
            list[list.length - 1] = nextBar;
            series.update(nextBar);
            if (!isHoveringRef.current) setHudBar(nextBar);
            scheduleBadgeSyncRef.current();
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          onStatusChangeRef.current("disconnected");
          setChartLoadState("error");
          setChartLoadError(`Failed to load ${symbol} ${timeframe}`);
        }
      });

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (unsubscribeTradeStream) unsubscribeTradeStream();
      if (unsubscribeStream) unsubscribeStream();
    };
  }, [symbol, timeframe]);

  useEffect(() => {
    const handleAltReset = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
        resetChartView();
      }
    };
    window.addEventListener("keydown", handleAltReset);
    return () => window.removeEventListener("keydown", handleAltReset);
  }, [resetChartView]);

  const handleJumpToPresent = () => {
    if (chartRef.current) scrollToLatestBar(chartRef.current, futureCountRef.current, barsRef.current.length);
    setShowJumpPresent(false);
  };

  const handleToggleAutoScale = () => {
    const next = !autoScale;
    chartRef.current?.priceScale("right").applyOptions({ autoScale: next });
    setAutoScale(next);
  };

  const openContextMenuAt = (clientX: number, clientY: number) => {
    const container = containerRef.current;
    const series = seriesRef.current;
    let clickedPrice: string | null = null;

    if (container && series) {
      const rect = container.getBoundingClientRect();
      const localY = clientY - rect.top;
      const price = series.coordinateToPrice(localY);
      if (price !== null && Number.isFinite(price)) {
        clickedPrice = price.toFixed(specRef.current.precision);
      }
    }

    setContextMenu({ x: clientX, y: clientY, clickedPrice });
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    // On touch devices, suppress long-press native/context menu so hold-to-draw crosshair works cleanly.
    if (lastPointerTypeRef.current === "touch") return;
    openContextMenuAt(e.clientX, e.clientY);
  };

  const getTouchAxisZone = (
    clientX: number,
    clientY: number,
  ): "price" | "time" | null => {
    const container = containerRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const plotW = Math.max(0, rect.width - cachedAxisWidthRef.current);
    const plotH = Math.max(0, rect.height - cachedTimeAxisHeightRef.current);
    if (localX >= plotW && localX <= rect.width && localY >= 0 && localY < plotH) {
      return "price";
    }
    if (localY >= plotH && localY <= rect.height && localX >= 0 && localX < plotW) {
      return "time";
    }
    return null;
  };

  const isInsidePlotArea = (clientX: number, clientY: number): boolean => {
    const container = containerRef.current;
    if (!container) return false;
    const rect = container.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const plotW = Math.max(0, rect.width - cachedAxisWidthRef.current);
    const plotH = Math.max(0, rect.height - cachedTimeAxisHeightRef.current);
    return localX >= 0 && localX < plotW && localY >= 0 && localY < plotH;
  };

  const cancelLongPressTimer = () => {
    if (touchLongPressTimerRef.current !== null) {
      window.clearTimeout(touchLongPressTimerRef.current);
      touchLongPressTimerRef.current = null;
    }
  };

  const applyTouchCrossLocal = (rawX: number, rawY: number) => {
    const container = containerRef.current;
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!container || !chart || !series) return;
    const rect = container.getBoundingClientRect();
    const maxW = Math.max(0, rect.width - cachedAxisWidthRef.current - 1);
    const maxH = Math.max(0, rect.height - cachedTimeAxisHeightRef.current - 1);
    const localX = Math.max(0, Math.min(maxW, rawX));
    const localY = Math.max(0, Math.min(maxH, rawY));
    touchCrossPosRef.current = { x: localX, y: localY };

    const price = series.coordinateToPrice(localY);
    const logical = chart.timeScale().coordinateToLogical(localX);
    const bars = barsRef.current;
    let time: number | null = null;
    if (logical !== null && Number.isFinite(logical) && bars.length > 0) {
      const idx = Math.round(logical);
      if (idx >= 0 && idx < bars.length) {
        time = bars[idx].time;
      } else {
        const tfSec = TIMEFRAME_SECONDS[activeParamsRef.current.timeframe];
        if (idx < 0) time = bars[0].time + idx * tfSec;
        else time = bars[bars.length - 1].time + (idx - (bars.length - 1)) * tfSec;
      }
    }
    if (price !== null && Number.isFinite(price) && time !== null) {
      chart.setCrosshairPosition(price, time as Time, series);
    }
    const chartEl = chart.chartElement();
    chartEl.dispatchEvent(
      new CustomEvent("tsh:touch-cross-move", {
        detail: { x: localX, y: localY },
      }),
    );
  };

  const positionTouchCrossAt = (clientX: number, clientY: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    applyTouchCrossLocal(clientX - rect.left, clientY - rect.top);
  };

  const setTouchCrossMode = (active: boolean) => {
    const chart = chartRef.current;
    const chartEl = chart?.chartElement();
    touchCrossActiveRef.current = active;
    setTouchCrossActive(active);
    if (!active) {
      touchCrossPosRef.current = null;
      touchCrossDragLastRef.current = null;
      setTouchCrossGrabLabel(null);
    }
    if (chartEl) {
      if (active) chartEl.dataset.touchCross = "active";
      else {
        chartEl.dispatchEvent(new CustomEvent("tsh:touch-cross-exit"));
        delete chartEl.dataset.touchCross;
      }
    }
    if (chart) {
      chart.applyOptions({
        handleScroll: {
          mouseWheel: true,
          pressedMouseMove: true,
          horzTouchDrag: !active,
          vertTouchDrag: !active,
        },
      });
      if (!active) {
        chart.clearCrosshairPosition();
      }
    }
  };

  const handlePlotPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    lastPointerTypeRef.current = e.pointerType || "mouse";
    if (e.pointerType !== "touch") return;

    touchCrossPointerCountRef.current += 1;
    if (touchCrossPointerCountRef.current > 1) {
      cancelLongPressTimer();
      touchDownRef.current = null;
      return;
    }

    if (!isInsidePlotArea(e.clientX, e.clientY)) {
      cancelLongPressTimer();
      touchDownRef.current = null;
      lastTouchTapRef.current = null;
      const axis = getTouchAxisZone(e.clientX, e.clientY);
      if (axis) {
        axisTouchDownRef.current = {
          id: e.pointerId,
          axis,
          time: Date.now(),
          x: e.clientX,
          y: e.clientY,
        };
      } else {
        axisTouchDownRef.current = null;
        lastAxisTapRef.current = null;
      }
      return;
    }

    axisTouchDownRef.current = null;
    lastAxisTapRef.current = null;

    const downX = e.clientX;
    const downY = e.clientY;
    touchDownRef.current = {
      id: e.pointerId,
      time: Date.now(),
      x: downX,
      y: downY,
    };

    if (touchCrossActiveRef.current) {
      // MT5-style relative trackpad drag: record starting finger position,
      // DO NOT teleport the crosshair under the user's thumb.
      touchCrossDragLastRef.current = { x: downX, y: downY };
      return;
    }

    const chartDataset = chartRef.current?.chartElement().dataset;
    if (
      chartDataset?.drawingInteraction === "active" ||
      chartDataset?.drawingToolActive === "true" ||
      chartDataset?.drawingSelected === "true"
    ) {
      cancelLongPressTimer();
      return;
    }

    cancelLongPressTimer();
    touchLongPressTimerRef.current = window.setTimeout(() => {
      touchLongPressTimerRef.current = null;
      if (touchCrossPointerCountRef.current !== 1) return;
      const ds = chartRef.current?.chartElement().dataset;
      if (
        ds?.drawingInteraction === "active" ||
        ds?.drawingToolActive === "true" ||
        ds?.drawingSelected === "true"
      ) {
        return;
      }
      setTouchCrossMode(true);
      positionTouchCrossAt(downX, downY);
      try {
        navigator.vibrate?.(15);
      } catch {
        // Ignore if vibration unsupported
      }
    }, 450);
  };

  const handlePlotPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") return;
    if (touchCrossActiveRef.current) {
      if (touchCrossPointerCountRef.current === 1) {
        const last = touchCrossDragLastRef.current;
        const pos = touchCrossPosRef.current;
        if (last && pos) {
          const dx = e.clientX - last.x;
          const dy = e.clientY - last.y;
          touchCrossDragLastRef.current = { x: e.clientX, y: e.clientY };
          if (dx !== 0 || dy !== 0) {
            applyTouchCrossLocal(pos.x + dx, pos.y + dy);
          }
        }
      }
      return;
    }
    const down = touchDownRef.current;
    if (down && down.id === e.pointerId) {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) {
        cancelLongPressTimer();
      }
    }
  };

  const handlePlotPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") return;
    touchCrossPointerCountRef.current = Math.max(
      0,
      touchCrossPointerCountRef.current - 1,
    );
    cancelLongPressTimer();
    touchDownRef.current = null;
    axisTouchDownRef.current = null;
  };

  const handlePlotPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") return;
    touchCrossPointerCountRef.current = Math.max(
      0,
      touchCrossPointerCountRef.current - 1,
    );
    cancelLongPressTimer();

    const down = touchDownRef.current;
    const axisDown = axisTouchDownRef.current;
    touchDownRef.current = null;
    axisTouchDownRef.current = null;
    touchCrossDragLastRef.current = null;

    // Handle double-tap on Price Axis (right) or Time Axis (bottom)
    if (!isInsidePlotArea(e.clientX, e.clientY)) {
      lastTouchTapRef.current = null;
      const axis = getTouchAxisZone(e.clientX, e.clientY);
      if (
        axis &&
        axisDown &&
        axisDown.id === e.pointerId &&
        axisDown.axis === axis &&
        Date.now() - axisDown.time <= 320 &&
        Math.hypot(e.clientX - axisDown.x, e.clientY - axisDown.y) <= 14
      ) {
        const now = Date.now();
        const prevAxisTap = lastAxisTapRef.current;
        if (
          prevAxisTap &&
          prevAxisTap.axis === axis &&
          now - prevAxisTap.time < 350 &&
          Math.hypot(e.clientX - prevAxisTap.x, e.clientY - prevAxisTap.y) < 32
        ) {
          lastAxisTapRef.current = null;
          const chart = chartRef.current;
          if (chart) {
            if (axis === "price") {
              chart.priceScale("right").applyOptions({ autoScale: true });
              setAutoScale(true);
            } else {
              chart.timeScale().applyOptions({
                barSpacing: DEFAULT_BAR_SPACING,
                rightOffset: DEFAULT_RIGHT_OFFSET,
              });
              scrollToLatestBar(
                chart,
                futureCountRef.current,
                barsRef.current.length,
              );
              setShowJumpPresent(false);
            }
          }
        } else {
          lastAxisTapRef.current = {
            axis,
            time: now,
            x: e.clientX,
            y: e.clientY,
          };
        }
      } else {
        lastAxisTapRef.current = null;
      }
      return;
    }

    // Ignore long holds or drags
    if (
      !down ||
      Date.now() - down.time > 300 ||
      Math.hypot(e.clientX - down.x, e.clientY - down.y) > 14
    ) {
      lastTouchTapRef.current = null;
      return;
    }

    const now = Date.now();
    const prev = lastTouchTapRef.current;
    if (
      prev &&
      now - prev.time < 320 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 28
    ) {
      lastTouchTapRef.current = null;
      if (touchCrossActiveRef.current) {
        // When cross cursor is active, double-tap ONLY exits cross mode (no context menu)
        setTouchCrossMode(false);
      } else if (
        chartRef.current?.chartElement().dataset.drawingInteraction !== "active"
      ) {
        openContextMenuAt(e.clientX, e.clientY);
      }
      return;
    }
    lastTouchTapRef.current = { time: now, x: e.clientX, y: e.clientY };

    // Single tap while CROSS is active toggles grabbing/dropping a drawing or handle under the cross center
    if (touchCrossActiveRef.current && touchCrossPosRef.current) {
      const chartEl = chartRef.current?.chartElement();
      if (chartEl) {
        const tapDetail = {
          x: touchCrossPosRef.current.x,
          y: touchCrossPosRef.current.y,
          grabLabel: null as string | null,
        };
        chartEl.dispatchEvent(
          new CustomEvent("tsh:touch-cross-tap", { detail: tapDetail }),
        );
        setTouchCrossGrabLabel(tapDetail.grabLabel);
      }
    }
  };

  const changePct =
    hudBar && hudBar.open > 0
      ? ((hudBar.close - hudBar.open) / hudBar.open) * 100
      : 0;

  const chartContextValue = useMemo<ChartContextValue>(
    () => ({
      chart: timelineChart,
      candleSeries: timelineSeries,
      paneId,
      symbol,
      timeframe,
      theme,
      rightRailHost,
    }),
    [
      timelineChart,
      timelineSeries,
      paneId,
      symbol,
      timeframe,
      theme,
      rightRailHost,
    ],
  );

  return (
    <ChartContext.Provider value={chartContextValue}>
      <div
        data-chart-root
        className="relative flex flex-col w-full h-full min-h-0"
      >
        <div className="relative flex flex-1 min-h-0 w-full">
          <div
            onContextMenu={handleContextMenu}
            onPointerDownCapture={(e) => {
              const chart = chartRef.current;
              const container = containerRef.current;
              if (chart && container) {
                const rect = container.getBoundingClientRect();
                const lx = e.clientX - rect.left;
                const ly = e.clientY - rect.top;
                const psW = chart.priceScale("right").width();
                const tsH = chart.timeScale().height();
                if (ly >= rect.height - tsH) {
                  axisDragRef.current = { axis: "time", x: e.clientX, y: e.clientY };
                } else if (lx >= rect.width - psW) {
                  axisDragRef.current = { axis: "price", x: e.clientX, y: e.clientY };
                } else {
                  axisDragRef.current = null;
                }
              }
              handlePlotPointerDown(e);
            }}
            onPointerMove={(e) => {
              const drag = axisDragRef.current;
              if (drag && (e.buttons & 1 || e.pointerType === "touch")) {
                const delta = drag.axis === "price" ? Math.abs(e.clientY - drag.y) : Math.abs(e.clientX - drag.x);
                if (delta >= 6) {
                  drag.x = e.clientX;
                  drag.y = e.clientY;
                  triggerRatchet();
                }
              }
              handlePlotPointerMove(e);
            }}
            onPointerUp={(e) => {
              axisDragRef.current = null;
              handlePlotPointerUp(e);
            }}
            onPointerCancel={(e) => {
              axisDragRef.current = null;
              handlePlotPointerCancel(e);
            }}
            onWheelCapture={(e) => {
              const chart = chartRef.current;
              const container = containerRef.current;
              if (!chart || !container) return;
              const rect = container.getBoundingClientRect();
              const lx = e.clientX - rect.left;
              const ly = e.clientY - rect.top;
              const psW = chart.priceScale("right").width();
              const tsH = chart.timeScale().height();
              if (ly >= rect.height - tsH || lx >= rect.width - psW) {
                triggerRatchet();
              }
            }}
            className="relative flex-1 min-h-0 min-w-0"
          >
            {touchCrossActive && (
              <div style={{ right: `${axisWidth + 8}px` }} className="pointer-events-none absolute top-2 z-20 border border-(--tsh-border) bg-(--tsh-elevated) px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-(--tsh-text-primary)">
                {touchCrossGrabLabel ? `CROSS · ${touchCrossGrabLabel}` : "CROSS"}
              </div>
            )}
            <div ref={containerRef} className="w-full h-full" />

            {hudBar && (
              <div
                data-chart-hud
                style={{ right: `${axisWidth + 6}px` }}
                className={`pointer-events-none absolute top-2 left-2 z-10 flex flex-wrap items-center font-mono ${
                  isPortraitMobile
                    ? "gap-x-1.5 gap-y-0.5 text-[10px] leading-tight"
                    : "left-2.5 gap-x-2.5 gap-y-0.5 text-[11px]"
                }`}
              >
                <span className="text-(--tsh-text-primary) font-semibold">
                  {symbol} · {timeframe.toUpperCase()}
                </span>
                <span className="text-(--tsh-text-muted)">
                  O{" "}
                  <span className="text-(--tsh-highlight-text)">
                    {hudBar.open.toFixed(precision)}
                  </span>
                </span>
                <span className="text-(--tsh-text-muted)">
                  H{" "}
                  <span className="text-(--tsh-highlight-text)">
                    {hudBar.high.toFixed(precision)}
                  </span>
                </span>
                <span className="text-(--tsh-text-muted)">
                  L{" "}
                  <span className="text-(--tsh-highlight-text)">
                    {hudBar.low.toFixed(precision)}
                  </span>
                </span>
                <span className="text-(--tsh-text-muted)">
                  C{" "}
                  <span className="text-(--tsh-highlight-text)">
                    {hudBar.close.toFixed(precision)}
                  </span>
                </span>
                <span className="text-(--tsh-highlight-text)">
                  {changePct >= 0 ? "+" : ""}
                  {changePct.toFixed(2)}%
                </span>
                <span className="text-(--tsh-text-muted)">
                  V{" "}
                  <span className="text-(--tsh-highlight-text)">
                    {hudBar.volume.toFixed(2)}
                  </span>
                </span>
              </div>
            )}

            {showJumpPresent && (
              <button
                type="button"
                onClick={handleJumpToPresent}
                title="Jump to latest candle"
                style={{ right: `${axisWidth + 10}px` }}
                className="absolute bottom-8 z-20 flex items-center justify-center w-7 h-7 border border-(--tsh-border) bg-(--tsh-surface) text-(--tsh-text-secondary) hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated) transition-colors cursor-pointer"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <polyline points="13 17 18 12 13 7" />
                  <polyline points="6 17 11 12 6 7" />
                </svg>
              </button>
            )}

            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
              <div
                ref={customLastLineElRef}
                data-chart-custom-last-line
                style={{ display: "none", top: 0, left: 0 }}
                className="absolute will-change-transform"
              />
              <div
                ref={askLineElRef}
                data-chart-ask-line
                style={{ display: "none", top: 0, left: 0 }}
                className="absolute border-t border-dotted will-change-transform"
              />
              <div
                ref={bidLineElRef}
                data-chart-bid-line
                style={{ display: "none", top: 0, left: 0 }}
                className="absolute border-t border-dotted will-change-transform"
              />
            </div>

            <div className="pointer-events-none absolute inset-y-0 right-0 z-20">
              <div
                ref={askBadgeElRef}
                data-chart-ask-badge
                style={{ display: "none", top: 0, height: "18px" }}
                className="absolute right-0 items-center font-mono text-[10px] font-medium leading-none tabular-nums will-change-transform"
              >
                <span
                  data-badge-tag
                  className="flex h-full items-center border-r border-current/20 px-1.5 text-[9px] font-semibold tracking-tight"
                >
                  Ask
                </span>
                <span
                  ref={askPriceRef}
                  data-badge-price
                  className="flex h-full items-center px-2"
                />
              </div>
              <div
                ref={bidBadgeElRef}
                data-chart-bid-badge
                style={{ display: "none", top: 0, height: "18px" }}
                className="absolute right-0 items-center font-mono text-[10px] font-medium leading-none tabular-nums will-change-transform"
              >
                <span
                  data-badge-tag
                  className="flex h-full items-center border-r border-current/20 px-1.5 text-[9px] font-semibold tracking-tight"
                >
                  Bid
                </span>
                <span
                  ref={bidPriceRef}
                  data-badge-price
                  className="flex h-full items-center px-2"
                />
              </div>
              <div
                ref={badgeElRef}
                data-chart-badge
                style={{
                  display: "none",
                  top: 0,
                  height: "32px",
                  backgroundColor: theme.priceLineColor,
                  color: getContrastTextColor(theme.priceLineColor),
                }}
                className="absolute right-0 flex-col justify-center px-2 font-mono text-[11px] leading-none tabular-nums will-change-transform"
              >
                <span ref={badgePriceRef} className="font-semibold" />
                <span
                  ref={badgeTimerRef}
                  className="mt-0.5 text-[10px] opacity-85"
                />
              </div>
            </div>

            <AsyncState
              status={chartLoadState}
              label={`Loading ${symbol} ${timeframe}...`}
              emptyLabel={`No candles for ${symbol} ${timeframe}`}
              errorMessage={chartLoadError}
              onRetry={() => setChartRetryTick((n) => n + 1)}
              overlay
            />

            <ChartContextMenu
              menu={contextMenu}
              symbol={symbol}
              timeframe={timeframe}
              statusLabel={statusLabel}
              autoScale={autoScale}
              onResetView={resetChartView}
              onToggleAutoScale={handleToggleAutoScale}
              onJumpToPresent={handleJumpToPresent}
              onOpenSettings={onOpenSettings}
              onClose={() => setContextMenu(null)}
            />
          </div>

          <div
            ref={setRightRailHost}
            data-chart-right-rail-host
            className="relative shrink-0 h-full flex"
          />
        </div>

        <TimelineStrip chart={timelineChart} series={timelineSeries} />
        {children}
      </div>
    </ChartContext.Provider>
  );
}
