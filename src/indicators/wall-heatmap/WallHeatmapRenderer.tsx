import { useEffect, useMemo, useRef } from "react";
import { attachChartPrimitive } from "../../chart/ChartContext";
import {
  getDomSyncSnapshot,
  subscribeDomSync,
} from "../../panels/dom/domSync";
import type { Timeframe } from "../../core/types";
import type { IndicatorRendererProps } from "../types";
import { resolveWallHeatmapParams } from "./types";
import { WallHeatmapPrimitive } from "./wallHeatmapPrimitive";
import {
  getWallTrailState,
  hydrateWallTrail,
  recordDomWallSnapshot,
  subscribeWallTrail,
} from "./wallHeatmapStore";

const TF_TO_SEC: Record<Timeframe, number> = {
  "1m": 60,
  "3m": 180,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1h": 3600,
  "2h": 7200,
  "4h": 14400,
  "1d": 86400,
};

function isDomSynced(dom: ReturnType<typeof getDomSyncSnapshot>): boolean {
  return Boolean(dom && (dom.bids.length > 0 || dom.asks.length > 0));
}

export function WallHeatmapRenderer({
  candleSeries,
  symbol,
  timeframe,
  theme,
  params,
}: IndicatorRendererProps) {
  const resolved = useMemo(() => resolveWallHeatmapParams(params), [params]);
  const resolvedRef = useRef(resolved);
  resolvedRef.current = resolved;

  const primitiveRef = useRef<WallHeatmapPrimitive | null>(null);

  useEffect(() => {
    const primitive = new WallHeatmapPrimitive();
    primitiveRef.current = primitive;
    const detach = attachChartPrimitive(candleSeries, primitive);

    hydrateWallTrail(symbol, resolvedRef.current.historyMinutes);

    let rafId: number | null = null;

    const pushToPrimitive = () => {
      const dom = getDomSyncSnapshot(symbol);
      const trail = getWallTrailState(symbol);
      primitive.setData({
        snapshots: trail?.snapshots ?? [],
        snapshotVersion: trail?.version ?? 0,
        latestWalls: trail?.latestWalls ?? [],
        latestTickStep: trail?.latestTickStep ?? dom?.tickStep ?? 1,
        activeThresholdUsdt:
          dom?.wallThresholdUsdt ?? trail?.latestThresholdUsdt ?? 100_000,
        timeframeSec: TF_TO_SEC[timeframe] ?? 300,
        hasDomFeed: Boolean(dom),
        hasSyncedDomBook: isDomSynced(dom),
        params: resolvedRef.current,
        isLight: theme.uiMode === "light",
      });
    };

    const schedulePush = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        pushToPrimitive();
      });
    };

    const handleDomUpdate = () => {
      const dom = getDomSyncSnapshot(symbol);
      if (isDomSynced(dom)) {
        recordDomWallSnapshot(dom!, {
          maxDistancePct: resolvedRef.current.maxDistancePct,
          historyMinutes: resolvedRef.current.historyMinutes,
          sampleIntervalMs: resolvedRef.current.sampleIntervalMs,
        });
      } else {
        schedulePush();
      }
    };

    handleDomUpdate();
    const unsubDom = subscribeDomSync(handleDomUpdate);
    const unsubTrail = subscribeWallTrail(schedulePush);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      unsubDom();
      unsubTrail();
      detach();
      primitiveRef.current = null;
    };
  }, [
    candleSeries,
    symbol,
    timeframe,
    theme.uiMode,
    theme.buyColor,
    theme.sellColor,
    theme.uiSurface,
    theme.uiBorder,
    theme.uiTextPrimary,
  ]);

  useEffect(() => {
    const dom = getDomSyncSnapshot(symbol);
    const trail = getWallTrailState(symbol);
    primitiveRef.current?.setData({
      snapshots: trail?.snapshots ?? [],
      snapshotVersion: trail?.version ?? 0,
      latestWalls: trail?.latestWalls ?? [],
      latestTickStep: trail?.latestTickStep ?? dom?.tickStep ?? 1,
      activeThresholdUsdt:
        dom?.wallThresholdUsdt ?? trail?.latestThresholdUsdt ?? 100_000,
      timeframeSec: TF_TO_SEC[timeframe] ?? 300,
      hasDomFeed: Boolean(dom),
      hasSyncedDomBook: isDomSynced(dom),
      params: resolved,
      isLight: theme.uiMode === "light",
    });
  }, [
    resolved,
    symbol,
    timeframe,
    theme.uiMode,
    theme.buyColor,
    theme.sellColor,
    theme.uiSurface,
    theme.uiBorder,
    theme.uiTextPrimary,
  ]);

  return null;
}
