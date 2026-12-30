import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { createPortal } from "react-dom";
import type { Time } from "lightweight-charts";
import {
  attachChartPrimitive,
  useChartContext,
} from "../../chart/ChartContext";
import { TIMEFRAME_SECONDS, type SymbolSpec } from "../../core/types";
import type { IndicatorRendererProps } from "../types";
import {
  AbsorptionSignalEngine,
  formatStepPrice,
  resolveAbsorptionColors,
} from "./absorptionMath";
import { AbsorptionPrimitive } from "./absorptionPrimitive";
import {
  clusterRailEntries,
  drawAbsorptionRailCanvas,
  findRailClusterAt,
  RAIL_CLUSTER_BUCKET_PX,
  RAIL_WIDTH_PX,
  type RailCluster,
  type RailSignalEntry,
} from "./absorptionRail";
import {
  formatCompactUsd,
  getProximityExitPct,
  normalizeAbsorptionParams,
  ZONE_HEIGHT_PX,
  type AbsorptionSignal,
} from "./types";
import {
  updateAbsorptionMeta,
  useAbsorptionFeed,
  useAbsorptionFeedMeta,
} from "./useAbsorptionFeed";

interface RailHoverState {
  cluster: RailCluster;
  clientX: number;
  clientY: number;
  anchorY: number;
  railLeft: number;
}

interface PaneAnchor {
  left: number;
  top: number;
}

const TOOLTIP_WIDTH_PX = 216;
const TOOLTIP_GAP_PX = 6;
const TOOLTIP_HEIGHT_EST_PX = 140;
const VIEWPORT_PAD_PX = 8;

function formatClock(secOrMs: number, isMs = false): string {
  const d = new Date(isMs ? secOrMs : secOrMs * 1000);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function priceDistPct(price: number, low: number, high: number): number {
  if (price <= 0) return Number.POSITIVE_INFINITY;
  if (price >= low && price <= high) return 0;
  const dist = price < low ? low - price : price - high;
  return (dist / price) * 100;
}

function computeTooltipCoords(
  railLeft: number,
  anchorY: number,
  tooltipH: number,
): { clientX: number; clientY: number } {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;

  const clientX = Math.max(
    VIEWPORT_PAD_PX,
    Math.min(vw - TOOLTIP_WIDTH_PX - VIEWPORT_PAD_PX, railLeft - TOOLTIP_WIDTH_PX - TOOLTIP_GAP_PX),
  );
  const clientY = Math.max(
    VIEWPORT_PAD_PX,
    Math.min(vh - tooltipH - VIEWPORT_PAD_PX, anchorY - tooltipH * 0.5),
  );
  return { clientX, clientY };
}

function SignalTooltipCard({
  signal,
  spec,
}: {
  signal: AbsorptionSignal;
  spec: SymbolSpec;
}) {
  return (
    <>
      <div className="mb-1 flex items-center justify-between gap-2 border-b border-(--tsh-border) pb-1">
        <span className="font-semibold">
          {signal.side === "bull" ? "Bullish Absorption" : "Bearish Absorption"}
        </span>
        <span className="text-[9px] uppercase text-(--tsh-text-muted)">
          {signal.isLiveBar ? "Live" : "Holding"}
          {(signal.touchCount ?? 1) >= 2 ? ` · ${signal.touchCount}x` : ""}
        </span>
      </div>
      <div className="flex flex-col gap-0.5 tabular-nums">
        <div className="flex justify-between">
          <span className="text-(--tsh-text-muted)">
            {signal.side === "bull" ? "Passive buy" : "Passive sell"}
          </span>
          <span className="text-(--tsh-highlight)">
            {formatStepPrice(signal.bucketLow, spec, signal.tickStep)} -{" "}
            {formatStepPrice(signal.bucketHigh, spec, signal.tickStep)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-(--tsh-text-muted)">Aggr Sell / Buy</span>
          <span>
            {formatCompactUsd(signal.sellNotional)} /{" "}
            {formatCompactUsd(signal.buyNotional)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-(--tsh-text-muted)">Delta (ratio)</span>
          <span>
            {formatCompactUsd(signal.deltaNotional, true)} (
            {Math.round(Math.abs(signal.deltaRatio) * 100)}%)
          </span>
        </div>
        <div className="flex justify-between text-(--tsh-text-muted)">
          <span>
            {formatClock(signal.barTime)}
            {signal.lastTouchBarTime &&
            signal.lastTouchBarTime !== signal.barTime
              ? `–${formatClock(signal.lastTouchBarTime)}`
              : ""}
          </span>
          <span>{signal.fills.toLocaleString()} fills</span>
        </div>
      </div>
    </>
  );
}

export function AbsorptionRenderer({
  chart,
  candleSeries,
  symbol,
  timeframe,
  theme,
  params: rawParams,
}: IndicatorRendererProps) {
  const { rightRailHost } = useChartContext();
  const params = useMemo(
    () => normalizeAbsorptionParams(rawParams, symbol),
    [rawParams, symbol],
  );
  const colors = useMemo(() => {
    void theme;
    return resolveAbsorptionColors(params);
  }, [params, theme]);
  const colorsRef = useRef(colors);
  colorsRef.current = colors;

  const { bars, version, spec, baseTick, feed, ensureRange } =
    useAbsorptionFeed(symbol, timeframe);
  const feedMeta = useAbsorptionFeedMeta(symbol);
  const [engine] = useState(() => new AbsorptionSignalEngine());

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

  const signals = useMemo(() => {
    void version;
    if (!feed) {
      engine.reset();
      return [];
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

  const livePrice = bars.length > 0 ? bars[bars.length - 1].close : null;
  const showRail =
    (params.zoneDisplay === "proximity_rail" ||
      params.zoneDisplay === "rail_only") &&
    Boolean(rightRailHost);

  const primitiveRef = useRef<AbsorptionPrimitive | null>(null);
  const railCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const railClustersRef = useRef<RailCluster[]>([]);
  const railPlotHeightRef = useRef<number>(0);
  const hoveredRailIdRef = useRef<string | null>(null);
  const tooltipElRef = useRef<HTMLDivElement | null>(null);
  const prevProxRadiusRef = useRef<number>(params.proximityRadiusPct);

  const [hoveredRail, setHoveredRail] = useState<RailHoverState | null>(null);
  const [paneAnchor, setPaneAnchor] = useState<PaneAnchor | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [proximityIds, setProximityIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [shownIds, setShownIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setHoveredRail(null);
    hoveredRailIdRef.current = null;
    setProximityIds(new Set());
    setShownIds(new Set());
  }, [symbol, timeframe]);

  useEffect(() => {
    if (
      params.zoneDisplay !== "proximity_rail" ||
      !livePrice ||
      livePrice <= 0
    ) {
      setProximityIds((prev) => (prev.size === 0 ? prev : new Set()));
      prevProxRadiusRef.current = params.proximityRadiusPct;
      return;
    }

    const enterPct = params.proximityRadiusPct;
    const exitPct = getProximityExitPct(enterPct);
    const radiusChanged = prevProxRadiusRef.current !== enterPct;
    prevProxRadiusRef.current = enterPct;

    setProximityIds((prev) => {
      const next = new Set<string>();
      for (let i = 0; i < signals.length; i += 1) {
        const sig = signals[i];
        const dPct = priceDistPct(livePrice, sig.bucketLow, sig.bucketHigh);
        const wasActive = !radiusChanged && prev.has(sig.id);
        if (wasActive ? dPct <= exitPct : dPct <= enterPct) {
          next.add(sig.id);
        }
      }
      if (next.size !== prev.size) return next;
      for (const id of next) {
        if (!prev.has(id)) return next;
      }
      return prev;
    });
  }, [signals, livePrice, params.zoneDisplay, params.proximityRadiusPct]);

  useEffect(() => {
    updateAbsorptionMeta(symbol, { signalCount: signals.length });
  }, [symbol, signals.length]);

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

  const handleRailUpdate = useCallback(
    (entries: RailSignalEntry[], plotHeight: number) => {
      const clusters = clusterRailEntries(entries, RAIL_CLUSTER_BUCKET_PX);
      railClustersRef.current = clusters;
      railPlotHeightRef.current = plotHeight;

      if (
        hoveredRailIdRef.current !== null &&
        !clusters.some((c) => c.id === hoveredRailIdRef.current)
      ) {
        hoveredRailIdRef.current = null;
        queueMicrotask(() => setHoveredRail(null));
      }

      drawAbsorptionRailCanvas(
        railCanvasRef.current,
        plotHeight,
        clusters,
        hoveredRailIdRef.current,
        colorsRef.current,
      );
    },
    [],
  );

  useEffect(() => {
    const primitive = new AbsorptionPrimitive(
      chart,
      candleSeries,
      {
        signals,
        zoneLengthMode: params.zoneLengthMode,
        minZoneHeightPx: ZONE_HEIGHT_PX[params.zoneHeight],
        zoneDisplay: params.zoneDisplay,
        proximityIds,
        shownIds,
        colors,
      },
      handleRailUpdate,
    );
    primitiveRef.current = primitive;
    const detach = attachChartPrimitive(candleSeries, primitive);

    return () => {
      detach();
      primitiveRef.current = null;
      hoveredRailIdRef.current = null;
      setHoveredRail(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, candleSeries]);

  useEffect(() => {
    if (!showRail && hoveredRailIdRef.current !== null) {
      hoveredRailIdRef.current = null;
      setHoveredRail(null);
    }

    primitiveRef.current?.update({
      signals,
      zoneLengthMode: params.zoneLengthMode,
      minZoneHeightPx: ZONE_HEIGHT_PX[params.zoneHeight],
      zoneDisplay: params.zoneDisplay,
      proximityIds,
      shownIds,
      colors,
    });
  }, [
    signals,
    params.zoneLengthMode,
    params.zoneHeight,
    params.zoneDisplay,
    proximityIds,
    shownIds,
    colors,
    showRail,
  ]);

  // Adjust vertical position using actual rendered tooltip height so it never clips near top/bottom
  useLayoutEffect(() => {
    if (!hoveredRail || !tooltipElRef.current) return;
    const measuredH = tooltipElRef.current.getBoundingClientRect().height;
    if (measuredH <= 0) return;
    const next = computeTooltipCoords(
      hoveredRail.railLeft,
      hoveredRail.anchorY,
      measuredH,
    );
    if (
      Math.abs(next.clientX - hoveredRail.clientX) > 0.5 ||
      Math.abs(next.clientY - hoveredRail.clientY) > 0.5
    ) {
      setHoveredRail((prev) =>
        prev ? { ...prev, clientX: next.clientX, clientY: next.clientY } : null,
      );
    }
  }, [hoveredRail]);

  const clearRailHover = useCallback(() => {
    if (hoveredRailIdRef.current === null) {
      setHoveredRail((prev) => (prev === null ? prev : null));
      return;
    }
    hoveredRailIdRef.current = null;
    setHoveredRail(null);
    drawAbsorptionRailCanvas(
      railCanvasRef.current,
      railPlotHeightRef.current,
      railClustersRef.current,
      null,
      colorsRef.current,
    );
  }, []);

  const handleRailMouseMove = useCallback(
    (e: ReactMouseEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const localY = e.clientY - rect.top;
      if (localY > railPlotHeightRef.current + 4) {
        e.currentTarget.style.cursor = "default";
        clearRailHover();
        return;
      }

      const cluster = findRailClusterAt(railClustersRef.current, localY);
      if (!cluster) {
        e.currentTarget.style.cursor = "default";
        clearRailHover();
        return;
      }

      e.currentTarget.style.cursor = "pointer";
      const anchorY = rect.top + cluster.yCenter;
      const estH =
        tooltipElRef.current?.getBoundingClientRect().height ??
        TOOLTIP_HEIGHT_EST_PX;
      const { clientX, clientY } = computeTooltipCoords(
        rect.left,
        anchorY,
        estH,
      );

      if (hoveredRailIdRef.current !== cluster.id) {
        hoveredRailIdRef.current = cluster.id;
        drawAbsorptionRailCanvas(
          railCanvasRef.current,
          railPlotHeightRef.current,
          railClustersRef.current,
          cluster.id,
          colorsRef.current,
        );
      }
      setHoveredRail({
        cluster,
        clientX,
        clientY,
        anchorY,
        railLeft: rect.left,
      });
    },
    [clearRailHover],
  );

  const handleRailClick = useCallback(
    (e: ReactMouseEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const localY = e.clientY - rect.top;
      if (localY > railPlotHeightRef.current + 4) return;

      const cluster = findRailClusterAt(railClustersRef.current, localY);
      if (!cluster) return;

      setShownIds((prev) => {
        const next = new Set(prev);
        const allShown = cluster.ids.every((id) => next.has(id));
        if (allShown) {
          for (const id of cluster.ids) next.delete(id);
        } else {
          for (const id of cluster.ids) next.add(id);
        }
        return next;
      });
    },
    [],
  );

  const backoffSec =
    feedMeta.backoffUntil > nowMs
      ? Math.ceil((feedMeta.backoffUntil - nowMs) / 1000)
      : 0;
  const showStatus =
    feedMeta.scanning || backoffSec > 0 || feedMeta.stoppedByError;

  useEffect(() => {
    if (!showStatus) {
      setPaneAnchor(null);
      return;
    }
    const updateAnchor = () => {
      const rect = chart.chartElement().getBoundingClientRect();
      setPaneAnchor({ left: rect.left + 8, top: rect.top + 30 });
    };
    updateAnchor();
    window.addEventListener("resize", updateAnchor);
    return () => {
      window.removeEventListener("resize", updateAnchor);
    };
  }, [chart, showStatus, feedMeta.oldestTimeMs]);

  const statusText =
    backoffSec > 0
      ? `ABS backoff ${backoffSec}s`
      : feedMeta.scanning
        ? `ABS loading${feedMeta.oldestTimeMs ? ` · since ${formatClock(feedMeta.oldestTimeMs, true)}` : "..."}`
        : "ABS paused (error)";

  return (
    <>
      {showRail && rightRailHost
        ? createPortal(
            <div
              data-absorption-rail
              style={{ width: `${RAIL_WIDTH_PX}px` }}
              className="relative h-full shrink-0 border-l border-(--tsh-border) bg-(--tsh-surface) select-none"
            >
              <canvas
                ref={railCanvasRef}
                onMouseMove={handleRailMouseMove}
                onMouseLeave={clearRailHover}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={handleRailClick}
                className="block h-full w-full"
              />
            </div>,
            rightRailHost,
          )
        : null}

      {showStatus && paneAnchor ? (
        <div
          style={{ left: paneAnchor.left, top: paneAnchor.top }}
          className="pointer-events-none fixed z-30 font-mono text-[9px] tabular-nums text-(--tsh-text-muted)"
        >
          {statusText}
        </div>
      ) : null}

      {hoveredRail && showRail ? (
        <div
          ref={tooltipElRef}
          style={{
            left: hoveredRail.clientX,
            top: hoveredRail.clientY,
            width: `${TOOLTIP_WIDTH_PX}px`,
          }}
          className="pointer-events-none fixed z-40 border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-2 font-mono text-[10px] leading-snug text-(--tsh-text-primary)"
        >
          {hoveredRail.cluster.signals.length === 1 ? (
            <SignalTooltipCard
              signal={hoveredRail.cluster.signals[0]}
              spec={spec}
            />
          ) : (
            <>
              <div className="mb-1 flex items-center justify-between gap-2 border-b border-(--tsh-border) pb-1">
                <span className="font-semibold">
                  {hoveredRail.cluster.signals.length} Absorption Zones
                </span>
                <span className="text-[9px] uppercase text-(--tsh-text-muted)">
                  Stacked
                </span>
              </div>
              <div className="flex flex-col gap-1 tabular-nums">
                {hoveredRail.cluster.signals.slice(0, 5).map((sig) => (
                  <div
                    key={sig.id}
                    className="flex items-center justify-between gap-1.5 text-[9.5px]"
                  >
                    <span
                      style={{
                        color: sig.side === "bull" ? colors.bull : colors.bear,
                      }}
                      className="font-semibold uppercase shrink-0"
                    >
                      {sig.side === "bull" ? "B" : "S"}
                    </span>
                    <span className="truncate text-(--tsh-text-primary)">
                      {formatStepPrice(sig.bucketLow, spec, sig.tickStep)}-
                      {formatStepPrice(sig.bucketHigh, spec, sig.tickStep)}
                    </span>
                    <span className="shrink-0 text-(--tsh-text-muted)">
                      {(sig.touchCount ?? 1) >= 2 ? `${sig.touchCount}x ` : ""}
                      {formatClock(sig.barTime)}
                    </span>
                  </div>
                ))}
                {hoveredRail.cluster.signals.length > 5 ? (
                  <div className="text-[9px] text-(--tsh-text-muted)">
                    +{hoveredRail.cluster.signals.length - 5} more in cluster
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}
    </>
  );
}
