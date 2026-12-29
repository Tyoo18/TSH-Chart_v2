import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEventParams, Time } from "lightweight-charts";
import { attachChartPrimitive } from "../../chart/ChartContext";
import { TIMEFRAME_SECONDS } from "../../core/types";
import type { IndicatorRendererProps } from "../types";
import { FootprintEngine, formatLevelPrice } from "./footprintMath";
import {
  FootprintPrimitive,
  resolveFootprintColors,
} from "./footprintPrimitive";
import { FootprintSummaryPrimitive } from "./footprintSummaryPrimitive";
import {
  clearFootprintPinnedBar,
  clearFootprintSnapshot,
  publishFootprintSnapshot,
  requestOpenFootprintPanel,
  setFootprintCrosshair,
  toggleFootprintPinnedBar,
  useFootprintPinnedBar,
} from "./footprintSync";
import {
  FOOTPRINT_LOD_THRESHOLDS,
  formatCompactUsd,
  normalizeFootprintParams,
  type FootprintBar,
  type FootprintLevel,
  type FootprintMode,
  type StackedImbalanceZone,
} from "./types";
import {
  updateFootprintMeta,
  useFootprintFeed,
  useFootprintFeedMeta,
} from "./useFootprintFeed";

interface HoveredFootprint {
  bar: FootprintBar;
  level: FootprintLevel | null;
  clientX: number;
  clientY: number;
}

interface PaneAnchor {
  left: number;
  top: number;
}

type FootprintBarLookup = Map<number, FootprintBar>;

interface SavedCandleOptions {
  upColor: string;
  downColor: string;
  borderVisible: boolean;
  borderUpColor: string;
  borderDownColor: string;
  wickVisible: boolean;
  wickUpColor: string;
  wickDownColor: string;
}

const TRANSPARENT_CANDLE = "rgba(0, 0, 0, 0)";

function getModeMinBarSpacing(mode: FootprintMode): number {
  if (mode === "bid_ask") return FOOTPRINT_LOD_THRESHOLDS.bidAskMinBarSpacing;
  if (mode === "delta") return FOOTPRINT_LOD_THRESHOLDS.deltaMinBarSpacing;
  return FOOTPRINT_LOD_THRESHOLDS.profileMinBarSpacing;
}

function formatClock(secOrMs: number, isMs = false): string {
  const d = new Date(isMs ? secOrMs : secOrMs * 1000);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function FootprintRenderer({
  paneId,
  chart,
  candleSeries,
  symbol,
  timeframe,
  theme,
  params: rawParams,
}: IndicatorRendererProps) {
  const params = useMemo(
    () => normalizeFootprintParams(rawParams, symbol),
    [rawParams, symbol],
  );
  const colors = useMemo(() => {
    void theme;
    return resolveFootprintColors(params);
  }, [params, theme]);

  const { bars, version, spec, baseTick, feed, ensureRange } = useFootprintFeed(
    symbol,
    timeframe,
  );
  const feedMeta = useFootprintFeedMeta(symbol);
  const pinnedBarTime = useFootprintPinnedBar(paneId);
  const [engine] = useState(() => new FootprintEngine());

  useEffect(() => {
    const ts = chart.timeScale();
    const tfSec = TIMEFRAME_SECONDS[timeframe];
    let timer: number | null = null;
    let pending: { from: number; to: number } | null = null;

    const flushRange = () => {
      timer = null;
      if (!pending) return;
      const lookahead = Math.max(600, tfSec * 20);
      const forwardPad = Math.max(120, tfSec * 2);
      ensureRange(pending.from - lookahead, pending.to + forwardPad);
      pending = null;
    };

    const handleRange = (range: { from: Time; to: Time } | null) => {
      if (
        !range ||
        typeof range.from !== "number" ||
        typeof range.to !== "number"
      ) {
        return;
      }
      pending = { from: range.from, to: range.to };
      if (timer === null) {
        timer = window.setTimeout(flushRange, 200);
      }
    };

    handleRange(ts.getVisibleRange());
    ts.subscribeVisibleTimeRangeChange(handleRange);

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      ts.unsubscribeVisibleTimeRangeChange(handleRange);
    };
  }, [chart, timeframe, ensureRange]);

  const engineOut = useMemo(() => {
    void version;
    if (!feed) {
      engine.reset();
      return {
        bars: [] as FootprintBar[],
        stackedZones: [] as StackedImbalanceZone[],
        tickStep: 0,
        coveredBarCount: 0,
        revision: 0,
      };
    }
    return engine.compute({
      symbol,
      bars,
      timeframe,
      spec,
      baseTick,
      params,
      getMinuteEntry: feed.getMinuteEntry,
      getEntriesInRange: feed.getEntriesInRange,
    });
  }, [engine, feed, symbol, bars, version, timeframe, spec, baseTick, params]);

  const primitiveRef = useRef<FootprintPrimitive | null>(null);
  const summaryRef = useRef<FootprintSummaryPrimitive | null>(null);
  const barsByTimeRef = useRef<FootprintBarLookup>(new Map());

  const [hovered, setHovered] = useState<HoveredFootprint | null>(null);
  const [paneAnchor, setPaneAnchor] = useState<PaneAnchor | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const savedSeriesOptsRef = useRef<SavedCandleOptions | null>(null);
  const [isZoomedIn, setIsZoomedIn] = useState(() => {
    const spacing = chart.timeScale().options().barSpacing || 6;
    return spacing >= getModeMinBarSpacing(params.mode);
  });

  useEffect(() => {
    const ts = chart.timeScale();
    const minSpacing = getModeMinBarSpacing(params.mode);
    const checkZoom = () => {
      const next = (ts.options().barSpacing || 6) >= minSpacing;
      setIsZoomedIn((prev) => (prev === next ? prev : next));
    };
    checkZoom();
    ts.subscribeVisibleLogicalRangeChange(checkZoom);
    return () => {
      ts.unsubscribeVisibleLogicalRangeChange(checkZoom);
    };
  }, [chart, params.mode]);

  const hideBaseCandles =
    params.showCandleOverlay && isZoomedIn && engineOut.coveredBarCount > 0;

  useEffect(() => {
    const syncSeriesVisibility = () => {
      const cur = candleSeries.options();
      if (
        cur.upColor !== TRANSPARENT_CANDLE ||
        cur.downColor !== TRANSPARENT_CANDLE
      ) {
        savedSeriesOptsRef.current = {
          upColor: cur.upColor,
          downColor: cur.downColor,
          borderVisible: cur.borderVisible,
          borderUpColor: cur.borderUpColor,
          borderDownColor: cur.borderDownColor,
          wickVisible: cur.wickVisible,
          wickUpColor: cur.wickUpColor,
          wickDownColor: cur.wickDownColor,
        };
      }

      if (hideBaseCandles) {
        candleSeries.applyOptions({
          upColor: TRANSPARENT_CANDLE,
          downColor: TRANSPARENT_CANDLE,
          borderVisible: false,
          borderUpColor: TRANSPARENT_CANDLE,
          borderDownColor: TRANSPARENT_CANDLE,
          wickVisible: false,
          wickUpColor: TRANSPARENT_CANDLE,
          wickDownColor: TRANSPARENT_CANDLE,
        });
      } else if (savedSeriesOptsRef.current) {
        candleSeries.applyOptions(savedSeriesOptsRef.current);
      }
    };

    const raf = window.requestAnimationFrame(syncSeriesVisibility);
    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [candleSeries, hideBaseCandles, theme]);

  useEffect(() => {
    return () => {
      if (savedSeriesOptsRef.current) {
        candleSeries.applyOptions(savedSeriesOptsRef.current);
        savedSeriesOptsRef.current = null;
      }
    };
  }, [candleSeries]);

  useEffect(() => {
    const map: FootprintBarLookup = new Map();
    for (let i = 0; i < engineOut.bars.length; i += 1) {
      map.set(engineOut.bars[i].barTime, engineOut.bars[i]);
    }
    barsByTimeRef.current = map;
  }, [engineOut.bars]);

  useEffect(() => {
    updateFootprintMeta(symbol, {
      coveredBarCount: engineOut.coveredBarCount,
      resolvedTickStep: engineOut.tickStep,
    });
  }, [symbol, engineOut.coveredBarCount, engineOut.tickStep]);

  useEffect(() => {
    publishFootprintSnapshot({
      paneId,
      symbol,
      timeframe,
      spec,
      tickStep: engineOut.tickStep,
      bars: engineOut.bars,
      meta: {
        ...feedMeta,
        coveredBarCount: engineOut.coveredBarCount,
        resolvedTickStep: engineOut.tickStep,
      },
      params,
      revision: engineOut.revision,
    });
  }, [paneId, symbol, timeframe, spec, engineOut, feedMeta, params]);

  useEffect(() => {
    return () => {
      clearFootprintSnapshot(paneId);
    };
  }, [paneId]);

  useEffect(() => {
    if (feedMeta.backoffUntil <= Date.now()) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= feedMeta.backoffUntil) {
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [feedMeta.backoffUntil]);

  useEffect(() => {
    const fpPrimitive = new FootprintPrimitive(chart, candleSeries, {
      bars: engineOut.bars,
      stackedZones: engineOut.stackedZones,
      mode: params.mode,
      showCandleOverlay: params.showCandleOverlay,
      showPoc: params.showPoc,
      showImbalances: params.showImbalances,
      showStackedImbalances: params.showStackedImbalances,
      highlightAbsorption: params.highlightAbsorption,
      hideBaseCandles,
      pinnedBarTime,
      colors,
    });
    const sumPrimitive = new FootprintSummaryPrimitive(chart, candleSeries, {
      bars: engineOut.bars,
      show: params.showSummaryStrip,
      showMinMaxDelta: params.showMinMaxDelta,
      colors,
    });
    primitiveRef.current = fpPrimitive;
    summaryRef.current = sumPrimitive;

    const detachFp = attachChartPrimitive(candleSeries, fpPrimitive);
    const detachSum = attachChartPrimitive(candleSeries, sumPrimitive);

    return () => {
      detachFp();
      detachSum();
      primitiveRef.current = null;
      summaryRef.current = null;
      setHovered(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, candleSeries]);

  useEffect(() => {
    primitiveRef.current?.update({
      bars: engineOut.bars,
      stackedZones: engineOut.stackedZones,
      mode: params.mode,
      showCandleOverlay: params.showCandleOverlay,
      showPoc: params.showPoc,
      showImbalances: params.showImbalances,
      showStackedImbalances: params.showStackedImbalances,
      highlightAbsorption: params.highlightAbsorption,
      hideBaseCandles,
      pinnedBarTime,
      colors,
    });
  }, [
    engineOut.bars,
    engineOut.stackedZones,
    params.mode,
    params.showCandleOverlay,
    params.showPoc,
    params.showImbalances,
    params.showStackedImbalances,
    params.highlightAbsorption,
    hideBaseCandles,
    pinnedBarTime,
    colors,
  ]);

  useEffect(() => {
    summaryRef.current?.update({
      bars: engineOut.bars,
      show: params.showSummaryStrip,
      showMinMaxDelta: params.showMinMaxDelta,
      colors,
    });
  }, [engineOut.bars, params.showSummaryStrip, params.showMinMaxDelta, colors]);

  useEffect(() => {
    const priceScale = candleSeries.priceScale();
    const prevOpts = priceScale.options();
    const prevMargins = {
      top: prevOpts.scaleMargins?.top ?? 0.1,
      bottom: prevOpts.scaleMargins?.bottom ?? 0.1,
    };

    if (params.showSummaryStrip) {
      const targetBottom = params.showMinMaxDelta ? 0.24 : 0.18;
      if (prevMargins.bottom < targetBottom) {
        priceScale.applyOptions({
          scaleMargins: {
            top: prevMargins.top,
            bottom: targetBottom,
          },
        });
      }
    }

    return () => {
      priceScale.applyOptions({
        scaleMargins: prevMargins,
      });
    };
  }, [candleSeries, params.showSummaryStrip, params.showMinMaxDelta]);

  useEffect(() => {
    const handleCrosshair = (param: MouseEventParams<Time>) => {
      const primitive = primitiveRef.current;
      if (
        !primitive ||
        !param.point ||
        param.point.x < 0 ||
        param.point.y < 0
      ) {
        setFootprintCrosshair(paneId, null);
        setHovered((prev) => (prev === null ? prev : null));
        return;
      }

      const cellHit = params.showCandleOverlay
        ? primitive.findCellAt(param.point.x, param.point.y)
        : null;
      let paramTimeSec: number | null =
        typeof param.time === "number" ? param.time : null;
      if (paramTimeSec === null) {
        const coordTime = chart.timeScale().coordinateToTime(param.point.x);
        if (typeof coordTime === "number") paramTimeSec = coordTime;
      }
      const timeHit =
        paramTimeSec !== null
          ? (barsByTimeRef.current.get(paramTimeSec) ?? null)
          : null;
      const syncBarTime = cellHit?.bar.barTime ?? timeHit?.barTime ?? null;
      setFootprintCrosshair(paneId, syncBarTime);

      if (!params.showTooltip) {
        setHovered((prev) => (prev === null ? prev : null));
        return;
      }

      let resolvedBar: FootprintBar | null = cellHit?.bar ?? null;
      let resolvedLevel: FootprintLevel | null = cellHit?.level ?? null;

      if (!resolvedBar && timeHit && timeHit.hasData) {
        resolvedBar = timeHit;
        const price = candleSeries.coordinateToPrice(param.point.y);
        if (price !== null) {
          for (let i = 0; i < timeHit.levels.length; i += 1) {
            const lvl = timeHit.levels[i];
            if (price >= lvl.priceLow && price <= lvl.priceHigh) {
              resolvedLevel = lvl;
              break;
            }
          }
        }
      }

      if (!resolvedBar || !resolvedBar.hasData) {
        setHovered((prev) => (prev === null ? prev : null));
        return;
      }

      const rect = chart.chartElement().getBoundingClientRect();
      const rawX = rect.left + param.point.x + 14;
      const rawY = rect.top + param.point.y - 10;
      const clientX = Math.min(window.innerWidth - 224, Math.max(8, rawX));
      const clientY = Math.min(window.innerHeight - 165, Math.max(8, rawY));

      setHovered({
        bar: resolvedBar,
        level: resolvedLevel,
        clientX,
        clientY,
      });
    };

    chart.subscribeCrosshairMove(handleCrosshair);
    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshair);
      setFootprintCrosshair(paneId, null);
    };
  }, [
    chart,
    candleSeries,
    paneId,
    params.showCandleOverlay,
    params.showTooltip,
  ]);

  // Desktop double-click on a candle (footprint cell or zoomed-out candle) to pin/unpin in FP panel
  useEffect(() => {
    const chartEl = chart.chartElement();

    const handleDoubleClick = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const ds = chartEl.dataset;
      // Do not conflict with active drawing tools, drag/interaction, or touch cross mode
      if (
        ds.drawingToolActive === "true" ||
        ds.drawingInteraction === "active" ||
        ds.touchCross === "active"
      ) {
        return;
      }

      const rect = chartEl.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const plotW = chart.priceScale("right").width();
      const plotH = chart.timeScale().height();
      // Ignore price axis (right) and time axis (bottom) reserved for reset zoom/autoScale
      if (
        localX < 0 ||
        localY < 0 ||
        localX >= rect.width - plotW ||
        localY >= rect.height - plotH
      ) {
        return;
      }

      const cellHit = params.showCandleOverlay
        ? primitiveRef.current?.findCellAt(localX, localY)
        : null;
      let barTime: number | null = cellHit?.bar.barTime ?? null;
      if (barTime === null) {
        const coordTime = chart.timeScale().coordinateToTime(localX);
        if (typeof coordTime === "number") barTime = coordTime;
      }
      if (barTime === null) return;

      const pinned = toggleFootprintPinnedBar(paneId, barTime);
      if (pinned) {
        requestOpenFootprintPanel();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const ds = chartEl.dataset;
      if (
        ds.drawingToolActive === "true" ||
        ds.drawingInteraction === "active" ||
        ds.drawingSelected === "true"
      ) {
        return;
      }
      if (pinnedBarTime !== null) {
        clearFootprintPinnedBar(paneId);
      }
    };

    chartEl.addEventListener("dblclick", handleDoubleClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      chartEl.removeEventListener("dblclick", handleDoubleClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [chart, paneId, params.showCandleOverlay, pinnedBarTime]);

  const backoffSec =
    feedMeta.backoffUntil > nowMs
      ? Math.ceil((feedMeta.backoffUntil - nowMs) / 1000)
      : 0;
  const showZoomHint =
    params.showCandleOverlay && engineOut.coveredBarCount > 0 && !isZoomedIn;
  const showStatus =
    feedMeta.scanning ||
    feedMeta.paused ||
    backoffSec > 0 ||
    feedMeta.stoppedByError ||
    showZoomHint;

  useEffect(() => {
    if (!showStatus) {
      setPaneAnchor(null);
      return;
    }
    const updateAnchor = () => {
      const rect = chart.chartElement().getBoundingClientRect();
      setPaneAnchor({ left: rect.left + 8, top: rect.top + 44 });
    };
    updateAnchor();
    window.addEventListener("resize", updateAnchor);
    return () => {
      window.removeEventListener("resize", updateAnchor);
    };
  }, [chart, showStatus, feedMeta.oldestTimeMs]);

  const statusText =
    backoffSec > 0
      ? `FP backoff ${backoffSec}s`
      : feedMeta.scanning
        ? `FP loading${feedMeta.oldestTimeMs ? ` · since ${formatClock(feedMeta.oldestTimeMs, true)}` : "..."}`
        : feedMeta.stoppedByError
          ? "FP paused (error)"
          : feedMeta.paused
            ? "FP paused"
            : `FP · zoom in for ${
                params.mode === "bid_ask"
                  ? "Bid x Ask"
                  : params.mode === "delta"
                    ? "Delta"
                    : "Profile"
              }`;

  return (
    <>
      {showStatus && paneAnchor ? (
        <div
          style={{ left: paneAnchor.left, top: paneAnchor.top }}
          className="pointer-events-none fixed z-30 font-mono text-[9px] tabular-nums text-(--tsh-text-muted)"
        >
          {statusText}
        </div>
      ) : null}

      {params.showTooltip && hovered ? (
        <div
          style={{ left: hovered.clientX, top: hovered.clientY }}
          className="pointer-events-none fixed z-40 w-52 border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-2 font-mono text-[10px] leading-snug text-(--tsh-text-primary)"
        >
          <div className="mb-1 flex items-center justify-between gap-2 border-b border-(--tsh-border) pb-1">
            <span className="font-semibold">
              {hovered.level
                ? formatLevelPrice(
                    hovered.level.priceMid,
                    spec,
                    hovered.bar.tickStep,
                  )
                : `Bar ${formatClock(hovered.bar.barTime)}`}
            </span>
            <span className="text-[9px] uppercase text-(--tsh-text-muted)">
              {hovered.level?.isPoc
                ? "POC"
                : hovered.bar.isLiveBar
                  ? "Live"
                  : formatClock(hovered.bar.barTime)}
            </span>
          </div>

          {hovered.level ? (
            <div className="flex flex-col gap-0.5 tabular-nums">
              <div className="flex justify-between">
                <span className="text-(--tsh-text-muted)">Bid x Ask</span>
                <span>
                  {formatCompactUsd(hovered.level.sellNotional)} x{" "}
                  {formatCompactUsd(hovered.level.buyNotional)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-(--tsh-text-muted)">Level Delta</span>
                <span>
                  {formatCompactUsd(hovered.level.deltaNotional, true)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-(--tsh-text-muted)">Total / Fills</span>
                <span>
                  {formatCompactUsd(hovered.level.totalNotional)} /{" "}
                  {hovered.level.fills.toLocaleString()}
                </span>
              </div>
              {hovered.level.buyImbalance ||
              hovered.level.sellImbalance ||
              hovered.level.absorptionSide ? (
                <div className="flex justify-between text-(--tsh-highlight)">
                  <span>Signal</span>
                  <span className="uppercase">
                    {[
                      hovered.level.buyImbalance ? "Buy Imb" : "",
                      hovered.level.sellImbalance ? "Sell Imb" : "",
                      hovered.level.absorptionSide === "bull"
                        ? "Bull Abs"
                        : hovered.level.absorptionSide === "bear"
                          ? "Bear Abs"
                          : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          <div
            className={`flex flex-col gap-0.5 tabular-nums ${
              hovered.level ? "mt-1 border-t border-(--tsh-border) pt-1" : ""
            }`}
          >
            <div className="flex justify-between">
              <span className="text-(--tsh-text-muted)">Bar Vol</span>
              <span>{formatCompactUsd(hovered.bar.totalVolume)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-(--tsh-text-muted)">Bar Delta</span>
              <span>
                {formatCompactUsd(hovered.bar.deltaNotional, true)} (
                {hovered.bar.deltaRatio > 0 ? "+" : ""}
                {Math.round(hovered.bar.deltaRatio * 100)}%)
              </span>
            </div>
            <div className="flex justify-between text-(--tsh-text-muted)">
              <span>Min / Max D</span>
              <span>
                {formatCompactUsd(hovered.bar.minDelta, true)} /{" "}
                {formatCompactUsd(hovered.bar.maxDelta, true)}
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
