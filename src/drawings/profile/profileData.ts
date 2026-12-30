import { useEffect, useMemo, useRef, useState } from "react";
import type { ISeriesApi } from "lightweight-charts";
import type { CandleBar, PairSymbol } from "../../core/types";
import { fetchKlines } from "../../data/binance";
import { acquireOrderflowFeed } from "../../data/orderflowFeedCoordinator";
import {
  getDefaultVolumeProfileParams,
  type VolumeProfileParams,
  type VpFallbackTimeframe,
  type VpPeriodBounds,
  type VpPeriodProfile,
} from "../../indicators/volume-profile/types";
import { buildPeriodProfile } from "../../indicators/volume-profile/vpMath";
import {
  isFrvpDrawing,
  isProfileDrawing,
  type AvpDrawing,
  type Drawing,
  type FrvpDrawing,
} from "../types";

type OrderflowFeedHandle = ReturnType<typeof acquireOrderflowFeed>;

const RETENTION_SEC = 7 * 24 * 3600;
const SHORT_RANGE_THRESHOLD_SEC = 36 * 3600;
const FETCH_LIMIT = 500;
const MAX_FETCH_PAGES = 4;
const MAX_CACHED_BARS = 4000;
const TAIL_REFETCH_MS = 60_000;
const FAIL_COOLDOWN_MS = 30_000;
const RECOMPUTE_THROTTLE_MS = 220;
const NETWORK_DEBOUNCE_MS = 220;
const AVP_LIVE_TICK_MS = 15_000;

const FALLBACK_TF_SEC: Record<VpFallbackTimeframe, number> = {
  "5m": 300,
  "15m": 900,
};

interface TimeSpan {
  startSec: number;
  endSec: number;
}

interface KlineCacheEntry {
  byTime: Map<number, CandleBar>;
  sorted: CandleBar[];
  coveredRanges: TimeSpan[];
  lastTailFetchMs: number;
  lastFailMs: number;
  inFlight: boolean;
}

const klineCache = new Map<string, KlineCacheEntry>();

function getCacheEntry(
  symbol: PairSymbol,
  tf: VpFallbackTimeframe,
): KlineCacheEntry {
  const key = `${symbol}:${tf}`;
  let entry = klineCache.get(key);
  if (!entry) {
    entry = {
      byTime: new Map(),
      sorted: [],
      coveredRanges: [],
      lastTailFetchMs: 0,
      lastFailMs: 0,
      inFlight: false,
    };
    klineCache.set(key, entry);
  }
  return entry;
}

function mergeRanges(ranges: readonly TimeSpan[]): TimeSpan[] {
  if (ranges.length <= 1) return ranges.slice();
  const sorted = ranges.slice().sort((a, b) => a.startSec - b.startSec);
  const merged: TimeSpan[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.startSec <= prev.endSec + 60) {
      prev.endSec = Math.max(prev.endSec, curr.endSec);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function getMissingRanges(
  covered: readonly TimeSpan[],
  startSec: number,
  endSec: number,
): TimeSpan[] {
  if (endSec <= startSec) return [];
  const missing: TimeSpan[] = [];
  let cursor = startSec;

  for (const span of covered) {
    if (span.endSec < cursor) continue;
    if (span.startSec > endSec) break;
    if (span.startSec > cursor) {
      missing.push({
        startSec: cursor,
        endSec: Math.min(endSec, span.startSec),
      });
    }
    cursor = Math.max(cursor, span.endSec);
    if (cursor >= endSec) break;
  }

  if (cursor < endSec) {
    missing.push({ startSec: cursor, endSec });
  }
  return missing;
}

function rebuildSortedBars(entry: KlineCacheEntry): void {
  const arr = Array.from(entry.byTime.values()).sort((a, b) => a.time - b.time);
  if (arr.length > MAX_CACHED_BARS) {
    const dropped = arr.length - MAX_CACHED_BARS;
    for (let i = 0; i < dropped; i += 1) {
      entry.byTime.delete(arr[i].time);
    }
    entry.sorted = arr.slice(dropped);
  } else {
    entry.sorted = arr;
  }
}

function sliceBarsForRange(
  bars: readonly CandleBar[],
  startSec: number,
  endSec: number,
  tfSec: number,
): CandleBar[] {
  if (bars.length === 0) return [];
  const minT = startSec - tfSec;
  const maxT = endSec + tfSec;
  const out: CandleBar[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    if (b.time < minT) continue;
    if (b.time > maxT) break;
    out.push(b);
  }
  return out;
}

async function fetchMissingKlines(
  symbol: PairSymbol,
  tf: VpFallbackTimeframe,
  reqStartSec: number,
  reqEndSec: number,
  nowSec: number,
  signal: AbortSignal,
): Promise<boolean> {
  const entry = getCacheEntry(symbol, tf);
  if (entry.inFlight) return false;

  const nowMs = Date.now();
  if (nowMs - entry.lastFailMs < FAIL_COOLDOWN_MS) return false;

  const tfSec = FALLBACK_TF_SEC[tf];
  const clampedStart = Math.floor(reqStartSec / tfSec) * tfSec;
  const clampedEnd = Math.min(Math.ceil(reqEndSec / tfSec) * tfSec, nowSec);
  if (clampedEnd <= clampedStart) return false;

  const missing = getMissingRanges(
    entry.coveredRanges,
    clampedStart,
    clampedEnd,
  );
  const needsTail =
    clampedEnd >= nowSec - tfSec * 2 &&
    nowMs - entry.lastTailFetchMs >= TAIL_REFETCH_MS;

  if (missing.length === 0 && !needsTail) return false;

  const targets =
    missing.length > 0
      ? missing
      : [
          {
            startSec: Math.max(clampedStart, nowSec - tfSec * 6),
            endSec: nowSec,
          },
        ];

  entry.inFlight = true;
  let updated = false;

  try {
    for (const span of targets) {
      let cursorEndMs = Math.min(span.endSec * 1000, Date.now());
      const spanStartMs = span.startSec * 1000;
      let pages = 0;
      let reachedStart = false;

      while (pages < MAX_FETCH_PAGES && cursorEndMs >= spanStartMs) {
        if (signal.aborted) return false;
        const batch = await fetchKlines(
          symbol,
          tf,
          cursorEndMs,
          FETCH_LIMIT,
          spanStartMs,
          signal,
        );
        pages += 1;

        if (batch.length === 0) {
          reachedStart = true;
          break;
        }

        let oldestSec = Infinity;
        for (const bar of batch) {
          const prev = entry.byTime.get(bar.time);
          if (
            !prev ||
            prev.close !== bar.close ||
            prev.high !== bar.high ||
            prev.low !== bar.low ||
            prev.volume !== bar.volume
          ) {
            entry.byTime.set(bar.time, bar);
            updated = true;
          }
          if (bar.time < oldestSec) oldestSec = bar.time;
        }

        if (batch.length < FETCH_LIMIT || oldestSec <= span.startSec) {
          reachedStart = true;
          break;
        }

        const nextEndMs = oldestSec * 1000 - 1;
        if (nextEndMs >= cursorEndMs) {
          reachedStart = true;
          break;
        }
        cursorEndMs = nextEndMs;
      }

      if (reachedStart) {
        entry.coveredRanges = mergeRanges([
          ...entry.coveredRanges,
          { startSec: span.startSec, endSec: span.endSec },
        ]);
      } else {
        const coveredStart = Math.max(
          span.startSec,
          Math.floor(cursorEndMs / 1000),
        );
        if (span.endSec > coveredStart) {
          entry.coveredRanges = mergeRanges([
            ...entry.coveredRanges,
            { startSec: coveredStart, endSec: span.endSec },
          ]);
        }
      }
    }

    if (needsTail || clampedEnd >= nowSec - tfSec * 2) {
      entry.lastTailFetchMs = Date.now();
    }

    if (updated) {
      rebuildSortedBars(entry);
    }
    return updated;
  } catch {
    if (!signal.aborted) {
      entry.lastFailMs = Date.now();
    }
    return false;
  } finally {
    entry.inFlight = false;
  }
}

function resolveBaseTick(
  feed: OrderflowFeedHandle | null,
  candleSeries: ISeriesApi<"Candlestick"> | null,
  fallbackBars: readonly CandleBar[],
): number {
  const fromFeed = feed?.getMeta().baseTick ?? 0;
  if (Number.isFinite(fromFeed) && fromFeed > 0) return fromFeed;

  if (candleSeries) {
    try {
      const pf = candleSeries.options().priceFormat;
      if (
        pf.type === "price" &&
        Number.isFinite(pf.minMove) &&
        pf.minMove > 0
      ) {
        return pf.minMove;
      }
    } catch {
      // Ignore detached series
    }
  }

  const sample = fallbackBars[fallbackBars.length - 1]?.close ?? 0;
  if (sample >= 10_000) return 0.1;
  if (sample >= 100) return 0.01;
  if (sample >= 1) return 0.001;
  return 0.0001;
}

function pickFallbackTf(startSec: number, endSec: number): VpFallbackTimeframe {
  return endSec - startSec <= SHORT_RANGE_THRESHOLD_SEC ? "5m" : "15m";
}

function buildDrawingBounds(
  drawing: FrvpDrawing | AvpDrawing,
  nowSec: number,
): VpPeriodBounds | null {
  if (isFrvpDrawing(drawing)) {
    const rawA = Math.floor(drawing.points[0].time);
    const rawB = Math.floor(drawing.points[1].time);
    const startSec = Math.min(rawA, rawB);
    const endSec = Math.max(rawA, rawB);
    if (endSec <= startSec) return null;
    return {
      id: drawing.id,
      kind: "daily",
      sessionId: null,
      label: "FRVP",
      startTimeSec: startSec,
      endTimeSec: endSec,
      isDeveloping: endSec >= nowSec,
    };
  }

  const startSec = Math.floor(drawing.points[0].time);
  const endSec = Math.ceil(nowSec);
  if (endSec <= startSec) return null;
  return {
    id: drawing.id,
    kind: "daily",
    sessionId: null,
    label: "AVP",
    startTimeSec: startSec,
    endTimeSec: endSec,
    isDeveloping: true,
  };
}

function buildDrawingParams(
  drawing: FrvpDrawing | AvpDrawing,
  fallbackTf: VpFallbackTimeframe,
): VolumeProfileParams {
  const base = getDefaultVolumeProfileParams();
  const ns = drawing.nodeSettings;
  const nodeOverrides = {
    nodeSmoothWindow: ns?.nodeSmoothWindow ?? base.nodeSmoothWindow,
    nodeMinProminencePct: ns?.nodeMinProminencePct ?? base.nodeMinProminencePct,
  };
  if (isFrvpDrawing(drawing)) {
    return {
      ...base,
      ...nodeOverrides,
      profileMode: drawing.profileMode ?? "vol_delta",
      histogramSide: drawing.histogramSide ?? "right",
      useKlineFallback: true,
      fallbackTimeframe: fallbackTf,
    };
  }
  return {
    ...base,
    ...nodeOverrides,
    profileMode: "volume",
    histogramSide: drawing.histogramSide ?? "right",
    useKlineFallback: true,
    fallbackTimeframe: fallbackTf,
  };
}

export interface RangeProfileState {
  byId: Record<string, VpPeriodProfile | null>;
  loadingIds: Record<string, boolean>;
  revision: number;
}

const EMPTY_STATE: RangeProfileState = {
  byId: {},
  loadingIds: {},
  revision: 0,
};

export function useRangeProfiles(
  symbol: PairSymbol,
  drawings: readonly Drawing[],
  candleSeries: ISeriesApi<"Candlestick"> | null,
): RangeProfileState {
  const profileDrawings = useMemo(
    () => drawings.filter(isProfileDrawing),
    [drawings],
  );
  const hasProfiles = profileDrawings.length > 0;
  const hasAvp = useMemo(
    () => profileDrawings.some((d) => d.type === "avp"),
    [profileDrawings],
  );

  const rangeKey = useMemo(
    () =>
      profileDrawings
        .map((d) => {
          const nsKey = `${d.nodeSettings?.nodeSmoothWindow ?? 5}:${d.nodeSettings?.nodeMinProminencePct ?? 10}`;
          if (isFrvpDrawing(d)) {
            const a = Math.floor(Math.min(d.points[0].time, d.points[1].time));
            const b = Math.floor(Math.max(d.points[0].time, d.points[1].time));
            return `${d.id}:frvp:${a}:${b}:${d.profileMode ?? "vol_delta"}:${nsKey}`;
          }
          return `${d.id}:avp:${Math.floor(d.points[0].time)}:${nsKey}`;
        })
        .join("|"),
    [profileDrawings],
  );

  const [state, setState] = useState<RangeProfileState>(EMPTY_STATE);
  const feedRef = useRef<OrderflowFeedHandle | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recomputeTimerRef = useRef<number | null>(null);
  const networkTimerRef = useRef<number | null>(null);
  const revisionRef = useRef(0);
  const latestRef = useRef({ symbol, profileDrawings, candleSeries });
  latestRef.current = { symbol, profileDrawings, candleSeries };

  const computeNow = useMemo(() => {
    return () => {
      const {
        symbol: sym,
        profileDrawings: list,
        candleSeries: series,
      } = latestRef.current;
      if (list.length === 0) {
        setState((prev) =>
          Object.keys(prev.byId).length === 0 ? prev : EMPTY_STATE,
        );
        return;
      }

      const feed = feedRef.current;
      const nowSec = Math.floor(Date.now() / 1000);
      const retentionFloorSec = Math.floor(nowSec / 60) * 60 - RETENTION_SEC;
      const getMinuteEntry = (minuteSec: number) =>
        feed ? feed.getMinuteEntry(minuteSec) : null;

      const byId: Record<string, VpPeriodProfile | null> = {};
      const loadingIds: Record<string, boolean> = {};
      const meta = feed?.getMeta();

      for (const drawing of list) {
        const bounds = buildDrawingBounds(drawing, nowSec);
        if (!bounds) {
          byId[drawing.id] = null;
          continue;
        }

        const fallbackTf = pickFallbackTf(
          bounds.startTimeSec,
          bounds.endTimeSec,
        );
        const tfSec = FALLBACK_TF_SEC[fallbackTf];
        const cache = getCacheEntry(sym, fallbackTf);
        const bars = sliceBarsForRange(
          cache.sorted,
          bounds.startTimeSec,
          bounds.endTimeSec,
          tfSec,
        );
        const baseTick = resolveBaseTick(feed, series, bars);
        const params = buildDrawingParams(drawing, fallbackTf);

        const profile = buildPeriodProfile(
          bounds,
          bars,
          tfSec,
          baseTick,
          params,
          nowSec,
          retentionFloorSec,
          getMinuteEntry,
        );

        byId[drawing.id] = profile;
        const stillScanning = Boolean(meta?.scanning) || !meta?.hydrated;
        if (profile.rows.length === 0 && (stillScanning || cache.inFlight)) {
          loadingIds[drawing.id] = true;
        }
      }

      revisionRef.current += 1;
      setState({ byId, loadingIds, revision: revisionRef.current });
    };
  }, []);

  const scheduleRecompute = useMemo(() => {
    return () => {
      if (recomputeTimerRef.current !== null) return;
      recomputeTimerRef.current = window.setTimeout(() => {
        recomputeTimerRef.current = null;
        computeNow();
      }, RECOMPUTE_THROTTLE_MS);
    };
  }, [computeNow]);

  useEffect(() => {
    if (!hasProfiles) {
      feedRef.current?.release();
      feedRef.current = null;
      return;
    }

    const handle = acquireOrderflowFeed(symbol, scheduleRecompute);
    feedRef.current = handle;

    return () => {
      if (feedRef.current === handle) {
        feedRef.current = null;
      }
      handle.release();
    };
  }, [symbol, hasProfiles, scheduleRecompute]);

  useEffect(() => {
    if (!hasProfiles) {
      abortRef.current?.abort();
      abortRef.current = null;
      setState(EMPTY_STATE);
      return;
    }

    computeNow();

    if (networkTimerRef.current !== null) {
      window.clearTimeout(networkTimerRef.current);
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    networkTimerRef.current = window.setTimeout(() => {
      networkTimerRef.current = null;
      const feed = feedRef.current;
      const { symbol: sym, profileDrawings: list } = latestRef.current;
      if (list.length === 0 || controller.signal.aborted) return;

      const nowSec = Math.floor(Date.now() / 1000);
      const retentionFloorSec = Math.floor(nowSec / 60) * 60 - RETENTION_SEC;
      let minTickStart = Infinity;
      let maxTickEnd = -Infinity;

      for (const drawing of list) {
        const bounds = buildDrawingBounds(drawing, nowSec);
        if (!bounds) continue;

        const clampedStart = Math.max(bounds.startTimeSec, retentionFloorSec);
        const clampedEnd = Math.min(bounds.endTimeSec, nowSec);
        if (clampedEnd > clampedStart) {
          if (clampedStart < minTickStart) minTickStart = clampedStart;
          if (clampedEnd > maxTickEnd) maxTickEnd = clampedEnd;
        }
      }

      if (feed && Number.isFinite(minTickStart) && maxTickEnd > minTickStart) {
        feed.ensureRange(minTickStart, maxTickEnd);
      }

      const hydrated = Boolean(feed?.getMeta().hydrated);
      for (const drawing of list) {
        const bounds = buildDrawingBounds(drawing, nowSec);
        if (!bounds) continue;

        const fallbackTf = pickFallbackTf(
          bounds.startTimeSec,
          bounds.endTimeSec,
        );
        const tfSec = FALLBACK_TF_SEC[fallbackTf];
        const predatingTick = bounds.startTimeSec < retentionFloorSec;

        let needsFallback = predatingTick;
        if (!needsFallback && feed && hydrated) {
          const checkStart = Math.floor(bounds.startTimeSec / 60) * 60;
          const checkEnd = Math.min(bounds.endTimeSec, nowSec);
          for (let t = checkStart; t < checkEnd; t += 60) {
            if (!feed.getMinuteEntry(t)) {
              needsFallback = true;
              break;
            }
          }
        }

        if (needsFallback) {
          const reqStart = bounds.startTimeSec - tfSec;
          const reqEnd = Math.min(bounds.endTimeSec, nowSec);
          void fetchMissingKlines(
            sym,
            fallbackTf,
            reqStart,
            reqEnd,
            nowSec,
            controller.signal,
          ).then((changed) => {
            if (changed && !controller.signal.aborted) {
              scheduleRecompute();
            }
          });
        }
      }
    }, NETWORK_DEBOUNCE_MS);

    return () => {
      if (networkTimerRef.current !== null) {
        window.clearTimeout(networkTimerRef.current);
        networkTimerRef.current = null;
      }
      controller.abort();
    };
  }, [symbol, hasProfiles, rangeKey, computeNow, scheduleRecompute]);

  useEffect(() => {
    if (!hasAvp) return;
    const id = window.setInterval(() => {
      computeNow();
    }, AVP_LIVE_TICK_MS);
    return () => window.clearInterval(id);
  }, [hasAvp, computeNow]);

  useEffect(() => {
    return () => {
      if (recomputeTimerRef.current !== null) {
        window.clearTimeout(recomputeTimerRef.current);
        recomputeTimerRef.current = null;
      }
      if (networkTimerRef.current !== null) {
        window.clearTimeout(networkTimerRef.current);
        networkTimerRef.current = null;
      }
      abortRef.current?.abort();
    };
  }, []);

  return state;
}
