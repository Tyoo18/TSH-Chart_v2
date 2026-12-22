import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEventParams, Time } from "lightweight-charts";
import { attachChartPrimitive } from "../../chart/ChartContext";
import { TIMEFRAME_SECONDS } from "../../core/types";
import type { IndicatorRendererProps } from "../types";
import {
  formatVpCompactUsd,
  normalizeVolumeProfileParams,
  type VpPeriodProfile,
  type VpRow,
} from "./types";
import {
  updateVolumeProfileMeta,
  useVolumeProfileFeed,
  useVolumeProfileFeedMeta,
} from "./useVolumeProfileFeed";
import { VolumeProfileEngine } from "./vpMath";
import { resolveVpColors, VolumeProfilePrimitive } from "./vpPrimitive";

interface HoverState {
  period: VpPeriodProfile;
  row: VpRow;
  clientX: number;
  clientY: number;
}

interface PaneRect {
  left: number;
  bottom: number;
}

function formatSourceLabel(source: VpPeriodProfile["source"]): string {
  if (source === "tick") return "TICK";
  if (source === "kline_est") return "EST";
  if (source === "mixed") return "MIX";
  return "EMPTY";
}

function formatPrice(price: number, precision: number): string {
  const p = Math.max(0, Math.min(8, Math.round(precision)));
  return price.toFixed(p);
}

export function VolumeProfileRenderer({
  chart,
  candleSeries,
  symbol,
  timeframe,
  theme,
  params: rawParams,
}: IndicatorRendererProps) {
  const params = useMemo(
    () => normalizeVolumeProfileParams(rawParams),
    [rawParams],
  );
  const colors = useMemo(() => {
    void theme;
    return resolveVpColors(params);
  }, [params, theme]);

  const {
    bars,
    fallbackBars,
    fallbackTimeframeSec,
    nowSec,
    version,
    spec,
    baseTick,
    feed,
  } = useVolumeProfileFeed(symbol, timeframe, params);
  const feedMeta = useVolumeProfileFeedMeta(symbol);
  const [engine] = useState(() => new VolumeProfileEngine());
  const [hovered, setHovered] = useState<HoverState | null>(null);
  const [paneRect, setPaneRect] = useState<PaneRect | null>(null);

  const primitiveRef = useRef<VolumeProfilePrimitive | null>(null);
  const barIntervalSec = TIMEFRAME_SECONDS[timeframe];

  const engineOut = useMemo(() => {
    void version;
    if (!feed) {
      engine.reset();
      return {
        periods: [],
        extendedLevels: [],
        resolvedRowStep: 0,
        tickPeriodCount: 0,
        fallbackPeriodCount: 0,
        revision: 0,
      };
    }
    return engine.compute({
      symbol,
      bars,
      fallbackBars,
      fallbackTimeframeSec,
      baseTick,
      params,
      nowSec,
      getMinuteEntry: feed.getMinuteEntry,
      getEntriesInRange: feed.getEntriesInRange,
    });
  }, [
    engine,
    feed,
    symbol,
    bars,
    fallbackBars,
    fallbackTimeframeSec,
    baseTick,
    params,
    nowSec,
    version,
  ]);

  useEffect(() => {
    updateVolumeProfileMeta(symbol, {
      periodCount: engineOut.periods.length,
      tickPeriodCount: engineOut.tickPeriodCount,
      fallbackPeriodCount: engineOut.fallbackPeriodCount,
      resolvedRowStep: engineOut.resolvedRowStep,
    });
  }, [
    symbol,
    engineOut.periods.length,
    engineOut.tickPeriodCount,
    engineOut.fallbackPeriodCount,
    engineOut.resolvedRowStep,
  ]);

  useEffect(() => {
    const primitive = new VolumeProfilePrimitive(chart, candleSeries, {
      periods: engineOut.periods,
      extendedLevels: engineOut.extendedLevels,
      params,
      colors,
      precision: spec.precision,
      barIntervalSec,
    });
    primitiveRef.current = primitive;
    const detach = attachChartPrimitive(candleSeries, primitive);

    return () => {
      detach();
      primitiveRef.current = null;
      setHovered(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, candleSeries]);

  useEffect(() => {
    primitiveRef.current?.update({
      periods: engineOut.periods,
      extendedLevels: engineOut.extendedLevels,
      params,
      colors,
      precision: spec.precision,
      barIntervalSec,
    });
  }, [
    engineOut.periods,
    engineOut.extendedLevels,
    params,
    colors,
    spec.precision,
    barIntervalSec,
  ]);

  useEffect(() => {
    const handleCrosshair = (param: MouseEventParams<Time>) => {
      if (!params.showTooltip) {
        setHovered((prev) => (prev === null ? prev : null));
        return;
      }

      const primitive = primitiveRef.current;
      if (
        !primitive ||
        !param.point ||
        param.point.x < 0 ||
        param.point.y < 0
      ) {
        setHovered((prev) => (prev === null ? prev : null));
        return;
      }

      const hit = primitive.findRowAt(param.point.x, param.point.y);
      if (!hit) {
        setHovered((prev) => (prev === null ? prev : null));
        return;
      }

      const rect = chart.chartElement().getBoundingClientRect();
      const rawX = rect.left + param.point.x + 14;
      const rawY = rect.top + param.point.y - 10;
      const clientX = Math.min(window.innerWidth - 232, Math.max(8, rawX));
      const clientY = Math.min(window.innerHeight - 196, Math.max(8, rawY));

      setHovered({
        period: hit.period,
        row: hit.row,
        clientX,
        clientY,
      });
    };

    chart.subscribeCrosshairMove(handleCrosshair);
    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshair);
    };
  }, [chart, params.showTooltip]);

  const statusText = useMemo(() => {
    if (feedMeta.stoppedByError) return "VP error";
    if (feedMeta.paused) return "VP paused";
    if (feedMeta.scanning && engineOut.tickPeriodCount === 0) {
      return "VP loading";
    }
    return null;
  }, [
    feedMeta.stoppedByError,
    feedMeta.paused,
    feedMeta.scanning,
    engineOut.tickPeriodCount,
  ]);

  useEffect(() => {
    if (!statusText) {
      setPaneRect(null);
      return;
    }
    const updateRect = () => {
      const r = chart.chartElement().getBoundingClientRect();
      setPaneRect({
        left: r.left + 8,
        bottom: window.innerHeight - r.bottom + 30,
      });
    };
    updateRect();
    window.addEventListener("resize", updateRect);
    return () => {
      window.removeEventListener("resize", updateRect);
    };
  }, [chart, statusText]);

  const showVaPoc = params.profileMode !== "delta";

  return (
    <>
      {statusText && paneRect ? (
        <div
          className="pointer-events-none fixed z-30 border border-(--tsh-border) bg-(--tsh-surface) px-1.5 py-0.5 font-mono text-[10px] text-(--tsh-text-muted)"
          style={{ left: paneRect.left, bottom: paneRect.bottom }}
        >
          {statusText}
        </div>
      ) : null}

      {hovered ? (
        <div
          className="pointer-events-none fixed z-40 w-55 border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-2 text-[11px] leading-snug text-(--tsh-text-primary)"
          style={{ left: hovered.clientX, top: hovered.clientY }}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-(--tsh-border) pb-1">
            <span className="truncate font-medium">
              {hovered.period.label}
              {hovered.period.isDeveloping ? " (live)" : ""}
            </span>
            <span
              className="font-mono text-[10px]"
              style={{
                color:
                  hovered.period.source === "kline_est"
                    ? colors.poc
                    : colors.labelMuted,
              }}
            >
              {formatSourceLabel(hovered.period.source)}
            </span>
          </div>

          <div className="space-y-0.5 font-mono text-[10px]">
            <div className="flex justify-between gap-2">
              <span className="text-(--tsh-text-muted)">Range</span>
              <span>
                {formatPrice(hovered.row.priceLow, spec.precision)} -{" "}
                {formatPrice(hovered.row.priceHigh, spec.precision)}
              </span>
            </div>

            <div className="flex justify-between gap-2">
              <span className="text-(--tsh-text-muted)">
                {hovered.period.source === "kline_est" ? "Est vol" : "Row vol"}
              </span>
              <span>{formatVpCompactUsd(hovered.row.totalNotional)}</span>
            </div>

            {hovered.period.source !== "kline_est" ? (
              <>
                <div className="flex justify-between gap-2">
                  <span className="text-(--tsh-text-muted)">Ask / Bid</span>
                  <span>
                    {formatVpCompactUsd(hovered.row.buyNotional)} /{" "}
                    {formatVpCompactUsd(hovered.row.sellNotional)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-(--tsh-text-muted)">Row D</span>
                  <span
                    style={{
                      color:
                        hovered.row.deltaNotional >= 0
                          ? colors.deltaPos
                          : colors.deltaNeg,
                    }}
                  >
                    {formatVpCompactUsd(hovered.row.deltaNotional, true)}
                  </span>
                </div>
              </>
            ) : null}

            {(hovered.row.isPoc || hovered.row.inValueArea) && showVaPoc ? (
              <div className="pt-0.5 text-[10px] text-(--tsh-text-secondary)">
                {hovered.row.isPoc ? "POC" : "Value Area"}
              </div>
            ) : null}
          </div>

          <div className="mt-1.5 space-y-0.5 border-t border-(--tsh-border) pt-1 font-mono text-[10px]">
            <div className="flex justify-between gap-2">
              <span className="text-(--tsh-text-muted)">Period vol</span>
              <span>{formatVpCompactUsd(hovered.period.totalVolume)}</span>
            </div>
            {hovered.period.source !== "kline_est" ? (
              <div className="flex justify-between gap-2">
                <span className="text-(--tsh-text-muted)">Period D</span>
                <span
                  style={{
                    color:
                      hovered.period.deltaNotional >= 0
                        ? colors.deltaPos
                        : colors.deltaNeg,
                  }}
                >
                  {formatVpCompactUsd(hovered.period.deltaNotional, true)}
                </span>
              </div>
            ) : null}
            {showVaPoc && hovered.period.pocPrice !== null ? (
              <div className="flex justify-between gap-2">
                <span className="text-(--tsh-text-muted)">POC</span>
                <span style={{ color: colors.poc }}>
                  {formatPrice(hovered.period.pocPrice, spec.precision)}
                </span>
              </div>
            ) : null}
            {showVaPoc &&
            hovered.period.vahPrice !== null &&
            hovered.period.valPrice !== null ? (
              <div className="flex justify-between gap-2">
                <span className="text-(--tsh-text-muted)">VAH / VAL</span>
                <span>
                  {formatPrice(hovered.period.vahPrice, spec.precision)} /{" "}
                  {formatPrice(hovered.period.valPrice, spec.precision)}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
