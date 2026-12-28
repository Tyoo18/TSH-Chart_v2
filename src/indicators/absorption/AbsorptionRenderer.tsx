import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { createPortal } from "react-dom";
import type { MouseEventParams, Time } from "lightweight-charts";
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

interface HoveredState {
  signal: AbsorptionSignal;
  clientX: number;
  clientY: number;
}

interface HoveredRailState {
  cluster: RailCluster;
  clientX: number;
  clientY: number;
}

interface PaneAnchor {
  left: number;
  top: number;
}

const EMPTY_ID_SET: ReadonlySet<string> = new Set();
const ABS_PINS_STORAGE_KEY = "tsh_chart_v2_absorption_pins";
const pinnedIdsCache = new Map<string, Set<string>>();
let pinnedIdsLoaded = false;

function makePinKey(symbol: string, timeframe: string): string {
  return `${symbol.toUpperCase()}:${timeframe}`;
}

function loadPinnedIdsCache(): void {
  if (pinnedIdsLoaded || typeof window === "undefined") return;
  pinnedIdsLoaded = true;
  try {
    const raw = window.localStorage.getItem(ABS_PINS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return;
    for (const [k, v] of Object.entries(parsed)) {
      if (!Array.isArray(v)) continue;
      const ids = v.filter((id): id is string => typeof id === "string" && id.length > 0);
      if (ids.length > 0) {
        pinnedIdsCache.set(k, new Set(ids));
      }
    }
  } catch {
    // Ignore storage read errors
  }
}

function savePinnedIdsCache(): void {
  if (typeof window === "undefined") return;
  try {
    const payload: Record<string, string[]> = {};
    for (const [k, set] of pinnedIdsCache.entries()) {
      if (set.size > 0) {
        payload[k] = Array.from(set);
      }
    }
    window.localStorage.setItem(ABS_PINS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage write errors
  }
}

function getCachedPinnedIds(symbol: string, timeframe: string): Set<string> {
  loadPinnedIdsCache();
  const saved = pinnedIdsCache.get(makePinKey(symbol, timeframe));
  return saved ? new Set(saved) : new Set();
}

function setCachedPinnedIds(symbol: string, timeframe: string, next: Set<string>): void {
  loadPinnedIdsCache();
  const key = makePinKey(symbol, timeframe);
  if (next.size === 0) {
    pinnedIdsCache.delete(key);
  } else {
    pinnedIdsCache.set(key, new Set(next));
  }
  savePinnedIdsCache();
}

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

function SignalTooltipCard({
  signal,
  spec,
  isPinned,
  hint,
}: {
  signal: AbsorptionSignal;
  spec: SymbolSpec;
  isPinned: boolean;
  hint: string | null;
}) {
  return (
    <>
      <div className="mb-1 flex items-center justify-between gap-2 border-b border-(--tsh-border) pb-1">
        <span className="font-semibold">
          {signal.side === "bull" ? "Bullish Absorption" : "Bearish Absorption"}
        </span>
        <span className="text-[9px] uppercase text-(--tsh-text-muted)">
          {signal.broken ? "Broken" : signal.isLiveBar ? "Live" : "Holding"}
          {(signal.touchCount ?? 1) >= 2 ? ` · ${signal.touchCount}x` : ""}
          {isPinned ? " · Pin" : ""}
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
        {hint ? (
          <div className="mt-0.5 border-t border-(--tsh-border) pt-1 text-[9px] text-(--tsh-text-muted)">
            {hint}
          </div>
        ) : null}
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
  const lastHoveredIdRef = useRef<string | null>(null);
  const prevProxRadiusRef = useRef<number>(params.proximityRadiusPct);

  const [hovered, setHovered] = useState<HoveredState | null>(null);
  const [hoveredRail, setHoveredRail] = useState<HoveredRailState | null>(null);
  const [paneAnchor, setPaneAnchor] = useState<PaneAnchor | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(() =>
    getCachedPinnedIds(symbol, timeframe),
  );
  const [proximityIds, setProximityIds] = useState<Set<string>>(
    () => new Set(),
  );

  useEffect(() => {
    setPinnedIds(getCachedPinnedIds(symbol, timeframe));
    setProximityIds(new Set());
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
        if (sig.broken && params.hideBrokenInRail) continue;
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
  }, [
    signals,
    livePrice,
    params.zoneDisplay,
    params.proximityRadiusPct,
    params.hideBrokenInRail,
  ]);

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
        primitiveRef.current?.setHoveredRailIds(EMPTY_ID_SET);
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
        hideBrokenInRail: params.hideBrokenInRail,
        proximityIds,
        pinnedIds,
        colors,
      },
      handleRailUpdate,
    );
    primitiveRef.current = primitive;
    const detach = attachChartPrimitive(candleSeries, primitive);

    return () => {
      detach();
      primitiveRef.current = null;
      lastHoveredIdRef.current = null;
      hoveredRailIdRef.current = null;
      setHovered(null);
      setHoveredRail(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, candleSeries]);

  useEffect(() => {
    if (!showRail && hoveredRailIdRef.current !== null) {
      hoveredRailIdRef.current = null;
      setHoveredRail(null);
      primitiveRef.current?.setHoveredRailIds(EMPTY_ID_SET);
    }

    primitiveRef.current?.update({
      signals,
      zoneLengthMode: params.zoneLengthMode,
      minZoneHeightPx: ZONE_HEIGHT_PX[params.zoneHeight],
      zoneDisplay: params.zoneDisplay,
      hideBrokenInRail: params.hideBrokenInRail,
      proximityIds,
      pinnedIds,
      colors,
    });
  }, [
    signals,
    params.zoneLengthMode,
    params.zoneHeight,
    params.zoneDisplay,
    params.hideBrokenInRail,
    proximityIds,
    pinnedIds,
    colors,
    showRail,
  ]);

  useEffect(() => {
    const handleCrosshair = (param: MouseEventParams<Time>) => {
      const primitive = primitiveRef.current;
      if (
        !primitive ||
        !param.point ||
        param.point.x < 0 ||
        param.point.y < 0
      ) {
        if (lastHoveredIdRef.current !== null) {
          lastHoveredIdRef.current = null;
          setHovered(null);
        }
        return;
      }

      const hit = primitive.findSignalAt(param.point.x, param.point.y);
      if (!hit) {
        if (lastHoveredIdRef.current !== null) {
          lastHoveredIdRef.current = null;
          setHovered(null);
        }
        return;
      }

      const rect = chart.chartElement().getBoundingClientRect();
      const rawX = rect.left + param.point.x + 14;
      const rawY = rect.top + param.point.y - 10;
      const clientX = Math.min(window.innerWidth - 224, Math.max(8, rawX));
      const clientY = Math.min(window.innerHeight - 160, Math.max(8, rawY));

      lastHoveredIdRef.current = hit.id;
      setHovered({ signal: hit, clientX, clientY });
    };

    chart.subscribeCrosshairMove(handleCrosshair);
    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshair);
    };
  }, [chart]);

  const clearRailHover = useCallback(() => {
    if (hoveredRailIdRef.current === null) return;
    hoveredRailIdRef.current = null;
    setHoveredRail(null);
    primitiveRef.current?.setHoveredRailIds(EMPTY_ID_SET);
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
      const clientX = Math.max(8, rect.left - 224);
      const clientY = Math.min(
        window.innerHeight - 180,
        Math.max(8, rect.top + cluster.yCenter - 20),
      );

      if (hoveredRailIdRef.current !== cluster.id) {
        hoveredRailIdRef.current = cluster.id;
        primitiveRef.current?.setHoveredRailIds(new Set(cluster.ids));
        drawAbsorptionRailCanvas(
          railCanvasRef.current,
          railPlotHeightRef.current,
          railClustersRef.current,
          cluster.id,
          colorsRef.current,
        );
      }
      setHoveredRail({ cluster, clientX, clientY });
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

      setPinnedIds((prev) => {
        const next = new Set(prev);
        const allPinned = cluster.ids.every((id) => next.has(id));
        if (allPinned) {
          for (const id of cluster.ids) next.delete(id);
        } else {
          for (const id of cluster.ids) next.add(id);
        }
        setCachedPinnedIds(symbol, timeframe, next);
        return next;
      });
    },
    [symbol, timeframe],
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

      {hovered ? (
        <div
          style={{ left: hovered.clientX, top: hovered.clientY }}
          className="pointer-events-none fixed z-40 w-52 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-2 font-mono text-[10px] leading-snug text-(--tsh-text-primary)"
        >
          <SignalTooltipCard
            signal={hovered.signal}
            spec={spec}
            isPinned={pinnedIds.has(hovered.signal.id)}
            hint={
              showRail
                ? pinnedIds.has(hovered.signal.id)
                  ? "Pinned · unpin from rail diamond"
                  : "Pin/unpin via rail diamond"
                : null
            }
          />
        </div>
      ) : null}

      {hoveredRail ? (
        <div
          style={{ left: hoveredRail.clientX, top: hoveredRail.clientY }}
          className="pointer-events-none fixed z-40 w-52 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-2 font-mono text-[10px] leading-snug text-(--tsh-text-primary)"
        >
          {hoveredRail.cluster.signals.length === 1 ? (
            <SignalTooltipCard
              signal={hoveredRail.cluster.signals[0]}
              spec={spec}
              isPinned={pinnedIds.has(hoveredRail.cluster.signals[0].id)}
              hint={
                pinnedIds.has(hoveredRail.cluster.signals[0].id)
                  ? "Pinned · click diamond to unpin"
                  : "Click diamond to pin zone"
              }
            />
          ) : (
            <>
              <div className="mb-1 flex items-center justify-between gap-2 border-b border-(--tsh-border) pb-1">
                <span className="font-semibold">
                  {hoveredRail.cluster.signals.length} Absorption Zones
                </span>
                <span className="text-[9px] uppercase text-(--tsh-text-muted)">
                  {hoveredRail.cluster.allBroken ? "Broken" : "Stacked"}
                </span>
              </div>
              <div className="flex flex-col gap-1 tabular-nums">
                {hoveredRail.cluster.signals.slice(0, 5).map((sig) => {
                  const isPin = pinnedIds.has(sig.id);
                  return (
                    <div
                      key={sig.id}
                      className="flex items-center justify-between gap-1.5 text-[9.5px]"
                    >
                      <span
                        style={{
                          color:
                            sig.side === "bull" ? colors.bull : colors.bear,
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
                        {(sig.touchCount ?? 1) >= 2
                          ? `${sig.touchCount}x `
                          : ""}
                        {isPin ? "PIN" : formatClock(sig.barTime)}
                      </span>
                    </div>
                  );
                })}
                {hoveredRail.cluster.signals.length > 5 ? (
                  <div className="text-[9px] text-(--tsh-text-muted)">
                    +{hoveredRail.cluster.signals.length - 5} more in cluster
                  </div>
                ) : null}
                <div className="mt-0.5 border-t border-(--tsh-border) pt-1 text-[9px] text-(--tsh-text-muted)">
                  {hoveredRail.cluster.ids.every((id) => pinnedIds.has(id))
                    ? "All pinned · click to unpin all"
                    : "Click diamond to pin all"}
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}
    </>
  );
}
