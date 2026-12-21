import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEventParams, Time } from "lightweight-charts";
import { attachChartPrimitive } from "../../chart/ChartContext";
import { TIMEFRAME_SECONDS } from "../../core/types";
import type { IndicatorRendererProps } from "../types";
import {
  AbsorptionSignalEngine,
  formatStepPrice,
  resolveAbsorptionColors,
} from "./absorptionMath";
import { AbsorptionPrimitive } from "./absorptionPrimitive";
import {
  formatCompactUsd,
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

interface PaneAnchor {
  left: number;
  top: number;
}

function formatClock(secOrMs: number, isMs = false): string {
  const d = new Date(isMs ? secOrMs : secOrMs * 1000);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function AbsorptionRenderer({
  chart,
  candleSeries,
  symbol,
  timeframe,
  theme,
  params: rawParams,
}: IndicatorRendererProps) {
  const params = useMemo(
    () => normalizeAbsorptionParams(rawParams, symbol),
    [rawParams, symbol],
  );
  const colors = useMemo(() => {
    void theme;
    return resolveAbsorptionColors(params);
  }, [params, theme]);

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

  const primitiveRef = useRef<AbsorptionPrimitive | null>(null);
  const lastHoveredIdRef = useRef<string | null>(null);
  const [hovered, setHovered] = useState<HoveredState | null>(null);
  const [paneAnchor, setPaneAnchor] = useState<PaneAnchor | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setPinnedIds(new Set());
  }, [symbol, timeframe]);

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

  useEffect(() => {
    const primitive = new AbsorptionPrimitive(chart, candleSeries, {
      signals,
      zoneLengthMode: params.zoneLengthMode,
      minZoneHeightPx: ZONE_HEIGHT_PX[params.zoneHeight],
      showMarkers: params.showMarkers,
      pinnedIds,
      colors,
    });
    primitiveRef.current = primitive;
    const detach = attachChartPrimitive(candleSeries, primitive);

    return () => {
      detach();
      primitiveRef.current = null;
      lastHoveredIdRef.current = null;
      setHovered(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, candleSeries]);

  useEffect(() => {
    primitiveRef.current?.update({
      signals,
      zoneLengthMode: params.zoneLengthMode,
      minZoneHeightPx: ZONE_HEIGHT_PX[params.zoneHeight],
      showMarkers: params.showMarkers,
      pinnedIds,
      colors,
    });
  }, [
    signals,
    params.zoneLengthMode,
    params.zoneHeight,
    params.showMarkers,
    pinnedIds,
    colors,
  ]);

  useEffect(() => {
    let cursorTarget: HTMLElement | null = null;
    let prevCursor = "";

    const setPointerCursor = (
      enabled: boolean,
      point?: { x: number; y: number },
    ) => {
      if (!enabled) {
        if (cursorTarget) {
          cursorTarget.style.cursor = prevCursor;
          cursorTarget = null;
          prevCursor = "";
        }
        return;
      }
      if (!point) return;
      const chartEl = chart.chartElement();
      const rect = chartEl.getBoundingClientRect();
      const el = document.elementFromPoint(
        rect.left + point.x,
        rect.top + point.y,
      );
      const nextTarget =
        el instanceof HTMLElement && chartEl.contains(el) ? el : chartEl;
      if (cursorTarget === nextTarget) return;
      if (cursorTarget) {
        cursorTarget.style.cursor = prevCursor;
      }
      cursorTarget = nextTarget;
      prevCursor = nextTarget.style.cursor;
      nextTarget.style.cursor = "pointer";
    };

    const handleCrosshair = (param: MouseEventParams<Time>) => {
      const primitive = primitiveRef.current;
      if (
        !primitive ||
        !param.point ||
        param.point.x < 0 ||
        param.point.y < 0
      ) {
        setPointerCursor(false);
        if (lastHoveredIdRef.current !== null) {
          lastHoveredIdRef.current = null;
          setHovered(null);
        }
        return;
      }

      const markerHit = primitive.findMarkerAt(param.point.x, param.point.y);
      setPointerCursor(markerHit !== null, param.point);

      const hit =
        markerHit ?? primitive.findSignalAt(param.point.x, param.point.y);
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
      const clientY = Math.min(window.innerHeight - 150, Math.max(8, rawY));

      lastHoveredIdRef.current = hit.id;
      setHovered({ signal: hit, clientX, clientY });
    };

    const handleClick = (param: MouseEventParams<Time>) => {
      const primitive = primitiveRef.current;
      if (
        !primitive ||
        !param.point ||
        param.point.x < 0 ||
        param.point.y < 0
      ) {
        return;
      }

      const markerHit = primitive.findMarkerAt(param.point.x, param.point.y);
      if (!markerHit) return;

      setPinnedIds((prev) => {
        const next = new Set(prev);
        if (next.has(markerHit.id)) {
          next.delete(markerHit.id);
        } else {
          next.add(markerHit.id);
        }
        return next;
      });
    };

    chart.subscribeCrosshairMove(handleCrosshair);
    chart.subscribeClick(handleClick);
    return () => {
      setPointerCursor(false);
      chart.unsubscribeCrosshairMove(handleCrosshair);
      chart.unsubscribeClick(handleClick);
    };
  }, [chart]);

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
          <div className="mb-1 flex items-center justify-between gap-2 border-b border-(--tsh-border) pb-1">
            <span className="font-semibold">
              {hovered.signal.side === "bull"
                ? "Bullish Absorption"
                : "Bearish Absorption"}
            </span>
            <span className="text-[9px] uppercase text-(--tsh-text-muted)">
              {hovered.signal.broken
                ? "Broken"
                : hovered.signal.isLiveBar
                  ? "Live"
                  : "Holding"}
              {(hovered.signal.touchCount ?? 1) >= 2
                ? ` · ${hovered.signal.touchCount}x`
                : ""}
              {pinnedIds.has(hovered.signal.id) ? " · Pin" : ""}
            </span>
          </div>
          <div className="flex flex-col gap-0.5 tabular-nums">
            <div className="flex justify-between">
              <span className="text-(--tsh-text-muted)">
                {hovered.signal.side === "bull"
                  ? "Passive buy"
                  : "Passive sell"}
              </span>
              <span className="text-(--tsh-highlight)">
                {formatStepPrice(
                  hovered.signal.bucketLow,
                  spec,
                  hovered.signal.tickStep,
                )}{" "}
                -{" "}
                {formatStepPrice(
                  hovered.signal.bucketHigh,
                  spec,
                  hovered.signal.tickStep,
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-(--tsh-text-muted)">Aggr Sell / Buy</span>
              <span>
                {formatCompactUsd(hovered.signal.sellNotional)} /{" "}
                {formatCompactUsd(hovered.signal.buyNotional)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-(--tsh-text-muted)">Delta (ratio)</span>
              <span>
                {formatCompactUsd(hovered.signal.deltaNotional, true)} (
                {Math.round(Math.abs(hovered.signal.deltaRatio) * 100)}%)
              </span>
            </div>
            <div className="flex justify-between text-(--tsh-text-muted)">
              <span>
                {formatClock(hovered.signal.barTime)}
                {hovered.signal.lastTouchBarTime &&
                hovered.signal.lastTouchBarTime !== hovered.signal.barTime
                  ? `–${formatClock(hovered.signal.lastTouchBarTime)}`
                  : ""}
              </span>
              <span>{hovered.signal.fills.toLocaleString()} fills</span>
            </div>
            {params.showMarkers ? (
              <div className="mt-0.5 border-t border-(--tsh-border) pt-1 text-[9px] text-(--tsh-text-muted)">
                {pinnedIds.has(hovered.signal.id)
                  ? "Pinned · click marker to unpin"
                  : "Click marker to extend right"}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
