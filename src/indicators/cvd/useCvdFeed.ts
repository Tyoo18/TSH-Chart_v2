import { useEffect, useRef, useSyncExternalStore } from "react";
import type { IChartApi } from "lightweight-charts";
import {
  TIMEFRAME_SECONDS,
  type CandleBar,
  type PairSymbol,
  type Timeframe,
} from "../../core/types";
import {
  fetchKlines,
  subscribeAggTradeStream,
  subscribeKlineStream,
} from "../../data/binance";
import {
  buildCvdSeriesPoints,
  buildSingleCvdPoint,
  calcBarDelta,
  foldSubBarsIntoWicks,
  getSubTimeframe,
  mergeBarsAsc,
  mergeWickRange,
} from "./cvdMath";
import type {
  CvdCandlePoint,
  CvdFeedMeta,
  CvdParams,
  CvdWickRange,
} from "./types";

const INITIAL_PRIMARY_LIMIT = 500;
const LAZY_PRIMARY_LIMIT = 500;
const MAX_PRIMARY_BARS = 2000;
const SUB_PAGE_LIMIT = 1000;
const MAX_SUB_PAGES = 3;
const SUB_PAGE_DELAY_MS = 160;
const LIVE_FLUSH_INTERVAL_MS = 150;
const MAX_FROZEN_CACHE_KEYS = 4;
const MAX_FROZEN_BARS_PER_KEY = 500;

interface LiveWickTracker {
  barTime: number;
  runBase: number;
  minRelBase: number;
  maxRelBase: number;
  runQuote: number;
  minRelQuote: number;
  maxRelQuote: number;
}

const frozenWickCaches = new Map<string, Map<number, CvdWickRange>>();
const metaByKey = new Map<string, CvdFeedMeta>();
const metaListeners = new Set<() => void>();

const EMPTY_META: CvdFeedMeta = {
  key: "",
  barCount: 0,
  subTimeframe: null,
  subBarCoveredCount: 0,
  loadingBars: false,
  loadingSubBars: false,
  liveActive: false,
  error: null,
};

function makeFeedKey(symbol: string, timeframe: Timeframe): string {
  return `${symbol.toUpperCase()}:${timeframe}`;
}

function getFrozenWickMap(key: string): Map<number, CvdWickRange> {
  const existing = frozenWickCaches.get(key);
  if (existing) {
    frozenWickCaches.delete(key);
    frozenWickCaches.set(key, existing);
    return existing;
  }
  const created = new Map<number, CvdWickRange>();
  frozenWickCaches.set(key, created);
  while (frozenWickCaches.size > MAX_FROZEN_CACHE_KEYS) {
    const oldest = frozenWickCaches.keys().next().value;
    if (!oldest) break;
    frozenWickCaches.delete(oldest);
  }
  return created;
}

function saveFrozenWick(
  key: string,
  barTime: number,
  wick: CvdWickRange,
): void {
  const map = getFrozenWickMap(key);
  map.set(barTime, wick);
  if (map.size > MAX_FROZEN_BARS_PER_KEY) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
}

function emitMeta() {
  metaListeners.forEach((fn) => fn());
}

function setFeedMeta(key: string, next: CvdFeedMeta) {
  metaByKey.set(key, next);
  emitMeta();
}

export function useCvdFeedMeta(
  symbol: string,
  timeframe: Timeframe,
): CvdFeedMeta {
  const key = makeFeedKey(symbol, timeframe);
  return useSyncExternalStore(
    (listener) => {
      metaListeners.add(listener);
      return () => {
        metaListeners.delete(listener);
      };
    },
    () => metaByKey.get(key) ?? EMPTY_META,
    () => EMPTY_META,
  );
}

function delayMs(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function trackerToWick(t: LiveWickTracker): CvdWickRange {
  return {
    minRelBase: t.minRelBase,
    maxRelBase: t.maxRelBase,
    minRelQuote: t.minRelQuote,
    maxRelQuote: t.maxRelQuote,
  };
}

export interface UseCvdFeedCallbacks {
  onFullData: (points: CvdCandlePoint[]) => void;
  onLivePoint: (
    point: CvdCandlePoint,
    prevBarPoint: CvdCandlePoint | null,
  ) => void;
}

export function useCvdFeed(
  chart: IChartApi,
  symbol: PairSymbol,
  timeframe: Timeframe,
  params: CvdParams,
  callbacks: UseCvdFeedCallbacks,
): void {
  const callbacksRef = useRef(callbacks);
  const paramsRef = useRef(params);
  const primaryBarsRef = useRef<CandleBar[]>([]);
  const subWicksRef = useRef(new Map<number, CvdWickRange>());
  const pointsRef = useRef<CvdCandlePoint[]>([]);
  const liveTrackerRef = useRef<LiveWickTracker | null>(null);
  const feedKeyRef = useRef("");

  useEffect(() => {
    callbacksRef.current = callbacks;
  }, [callbacks]);

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  const rebuildAndEmit = (key: string) => {
    const p = paramsRef.current;
    const bars = primaryBarsRef.current;
    const frozenMap = getFrozenWickMap(key);
    const combinedLive = new Map<number, CvdWickRange>(frozenMap);
    const tracker = liveTrackerRef.current;
    if (tracker) {
      combinedLive.set(
        tracker.barTime,
        mergeWickRange(
          combinedLive.get(tracker.barTime),
          trackerToWick(tracker),
        )!,
      );
    }

    const nextPoints = buildCvdSeriesPoints(
      bars,
      p.resetMode,
      p.unitMode,
      subWicksRef.current,
      combinedLive,
      p.enableSubBarWicks,
      p.enableLiveWicks,
    );
    pointsRef.current = nextPoints;
    callbacksRef.current.onFullData(nextPoints);
  };

  // Re-compute immediately when display/reset/unit/wick flags change
  useEffect(() => {
    const key = makeFeedKey(symbol, timeframe);
    if (feedKeyRef.current !== key || primaryBarsRef.current.length === 0) {
      return;
    }
    rebuildAndEmit(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    symbol,
    timeframe,
    params.resetMode,
    params.unitMode,
    params.enableSubBarWicks,
    params.enableLiveWicks,
    params.displayMode,
  ]);

  // Main data loader: primary klines, lazy-load older, and kline WS
  useEffect(() => {
    const key = makeFeedKey(symbol, timeframe);
    const tfSec = TIMEFRAME_SECONDS[timeframe];
    const subTf = getSubTimeframe(timeframe);
    const controller = new AbortController();
    let cancelled = false;
    let lazyLoading = false;
    let noMoreOlder = false;
    let liveDirty = false;
    let lastUpdatedWasRollover = false;
    let prevBarOnRollover: CvdCandlePoint | null = null;

    feedKeyRef.current = key;
    primaryBarsRef.current = [];
    subWicksRef.current = new Map();
    pointsRef.current = [];
    liveTrackerRef.current = null;
    callbacksRef.current.onFullData([]);

    const pushMeta = (patch: Partial<CvdFeedMeta>) => {
      const prev = metaByKey.get(key) ?? {
        ...EMPTY_META,
        key,
        subTimeframe: subTf,
      };
      setFeedMeta(key, {
        ...prev,
        ...patch,
        key,
        subTimeframe: subTf,
      });
    };

    const countSubCovered = (bars: CandleBar[]) => {
      let count = 0;
      const map = subWicksRef.current;
      for (let i = 0; i < bars.length; i += 1) {
        if (map.has(bars[i].time)) count += 1;
      }
      return count;
    };

    const flushLive = () => {
      if (cancelled || !liveDirty) return;
      liveDirty = false;
      const bars = primaryBarsRef.current;
      const pts = pointsRef.current;
      if (bars.length === 0) return;

      const lastIdx = bars.length - 1;
      const lastBar = bars[lastIdx];
      const p = paramsRef.current;
      const frozenMap = getFrozenWickMap(key);
      const tracker = liveTrackerRef.current;
      const liveWick =
        tracker && tracker.barTime === lastBar.time
          ? mergeWickRange(frozenMap.get(lastBar.time), trackerToWick(tracker))
          : frozenMap.get(lastBar.time);
      const wick = mergeWickRange(
        p.enableSubBarWicks ? subWicksRef.current.get(lastBar.time) : undefined,
        p.enableLiveWicks ? liveWick : undefined,
      );

      const prevPt = lastIdx > 0 ? pts[lastIdx - 1] : null;
      const nextLastPt = buildSingleCvdPoint(
        lastBar,
        prevPt ? prevPt.close : null,
        prevPt ? prevPt.time : null,
        p.resetMode,
        p.unitMode,
        wick,
      );

      if (pts.length === bars.length) {
        pts[lastIdx] = nextLastPt;
      } else {
        rebuildAndEmit(key);
        return;
      }

      callbacksRef.current.onLivePoint(
        nextLastPt,
        lastUpdatedWasRollover ? prevBarOnRollover : null,
      );
      lastUpdatedWasRollover = false;
      prevBarOnRollover = null;
    };

    const loadInitial = async () => {
      pushMeta({
        barCount: 0,
        subBarCoveredCount: 0,
        loadingBars: true,
        error: null,
      });

      try {
        const bars = await fetchKlines(
          symbol,
          timeframe,
          undefined,
          INITIAL_PRIMARY_LIMIT,
          undefined,
          controller.signal,
        );
        if (cancelled || controller.signal.aborted) return;

        primaryBarsRef.current = bars;
        rebuildAndEmit(key);
        pushMeta({
          barCount: bars.length,
          subBarCoveredCount: countSubCovered(bars),
          loadingBars: false,
          error: null,
        });
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        pushMeta({
          loadingBars: false,
          error: err instanceof Error ? err.message : "Failed to fetch klines",
        });
      }
    };

    const loadOlder = async () => {
      if (lazyLoading || noMoreOlder || cancelled) return;
      const bars = primaryBarsRef.current;
      if (bars.length === 0 || bars.length >= MAX_PRIMARY_BARS) return;

      lazyLoading = true;
      const oldestMs = bars[0].time * 1000 - 1;
      try {
        const older = await fetchKlines(
          symbol,
          timeframe,
          oldestMs,
          LAZY_PRIMARY_LIMIT,
          undefined,
          controller.signal,
        );
        if (cancelled || controller.signal.aborted) return;
        if (older.length === 0) {
          noMoreOlder = true;
          return;
        }
        const merged = mergeBarsAsc(older, primaryBarsRef.current);
        if (merged.length <= primaryBarsRef.current.length) {
          noMoreOlder = true;
          return;
        }
        primaryBarsRef.current =
          merged.length > MAX_PRIMARY_BARS
            ? merged.slice(merged.length - MAX_PRIMARY_BARS)
            : merged;
        rebuildAndEmit(key);
        pushMeta({
          barCount: primaryBarsRef.current.length,
          subBarCoveredCount: countSubCovered(primaryBarsRef.current),
        });
      } catch {
        // Ignore transient lazy-load errors
      } finally {
        lazyLoading = false;
      }
    };

    const unsubscribeRange = (range: { from: number; to: number } | null) => {
      if (!range) return;
      if (range.from <= 25) {
        void loadOlder();
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(unsubscribeRange);

    const unsubscribeKline = subscribeKlineStream(symbol, timeframe, {
      onStatus: () => {
        // Connection status is already tracked by main chart
      },
      onCandle: (candle) => {
        if (cancelled) return;
        const bars = primaryBarsRef.current;
        if (bars.length === 0) return;

        const last = bars[bars.length - 1];
        if (candle.time < last.time) return;

        if (candle.time === last.time) {
          bars[bars.length - 1] = candle;
          liveDirty = true;
          return;
        }

        // New bar rolled over: freeze previous live tracker if any
        const prevTracker = liveTrackerRef.current;
        if (prevTracker && prevTracker.barTime === last.time) {
          const prevBase = calcBarDelta(last, "base");
          const prevQuote = calcBarDelta(last, "quote");
          saveFrozenWick(key, last.time, {
            minRelBase: Math.min(prevTracker.minRelBase, prevBase, 0),
            maxRelBase: Math.max(prevTracker.maxRelBase, prevBase, 0),
            minRelQuote: Math.min(prevTracker.minRelQuote, prevQuote, 0),
            maxRelQuote: Math.max(prevTracker.maxRelQuote, prevQuote, 0),
          });
          liveTrackerRef.current = null;
        }

        const p = paramsRef.current;
        const frozenMap = getFrozenWickMap(key);
        const prevPtBefore =
          bars.length >= 2 ? pointsRef.current[bars.length - 2] : null;
        const prevWick = mergeWickRange(
          p.enableSubBarWicks ? subWicksRef.current.get(last.time) : undefined,
          p.enableLiveWicks ? frozenMap.get(last.time) : undefined,
        );
        const finalizedPrev = buildSingleCvdPoint(
          last,
          prevPtBefore ? prevPtBefore.close : null,
          prevPtBefore ? prevPtBefore.time : null,
          p.resetMode,
          p.unitMode,
          prevWick,
        );

        bars.push(candle);
        if (bars.length > MAX_PRIMARY_BARS) {
          bars.shift();
          rebuildAndEmit(key);
          pushMeta({ barCount: bars.length });
          return;
        }

        pointsRef.current[bars.length - 2] = finalizedPrev;
        const nextBarPt = buildSingleCvdPoint(
          candle,
          finalizedPrev.close,
          finalizedPrev.time,
          p.resetMode,
          p.unitMode,
          undefined,
        );
        pointsRef.current.push(nextBarPt);
        prevBarOnRollover = finalizedPrev;
        lastUpdatedWasRollover = true;
        liveDirty = true;
        pushMeta({ barCount: bars.length });
      },
      onReconnect: () => {
        if (cancelled) return;
        void fetchKlines(
          symbol,
          timeframe,
          undefined,
          100,
          undefined,
          controller.signal,
        )
          .then((recent) => {
            if (cancelled || recent.length === 0) return;
            primaryBarsRef.current = mergeBarsAsc(
              primaryBarsRef.current,
              recent,
            );
            rebuildAndEmit(key);
            pushMeta({
              barCount: primaryBarsRef.current.length,
              subBarCoveredCount: countSubCovered(primaryBarsRef.current),
            });
          })
          .catch(() => {
            // Keep existing bars on transient reconnect failure
          });
      },
    });

    // Expose liveDirty setter for aggTrade effect via window timer loop
    const flushTimer = window.setInterval(() => {
      if (liveDirty) flushLive();
    }, LIVE_FLUSH_INTERVAL_MS);

    void loadInitial();

    // Keep track of timeframe seconds for sanity
    void tfSec;

    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(flushTimer);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(unsubscribeRange);
      unsubscribeKline();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, symbol, timeframe]);

  // Sub-bar historical wick fold effect
  useEffect(() => {
    const key = makeFeedKey(symbol, timeframe);
    const subTf = getSubTimeframe(timeframe);
    const tfSec = TIMEFRAME_SECONDS[timeframe];

    if (!params.enableSubBarWicks || !subTf) {
      subWicksRef.current = new Map();
      const prev = metaByKey.get(key) ?? { ...EMPTY_META, key };
      setFeedMeta(key, {
        ...prev,
        key,
        subTimeframe: subTf,
        subBarCoveredCount: 0,
        loadingSubBars: false,
      });
      if (primaryBarsRef.current.length > 0) {
        rebuildAndEmit(key);
      }
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    const loadSubBars = async () => {
      // Wait briefly for primary bars to load first
      for (let attempt = 0; attempt < 25 && !cancelled; attempt += 1) {
        if (primaryBarsRef.current.length > 0) break;
        const ok = await delayMs(120, controller.signal);
        if (!ok) return;
      }
      if (cancelled || primaryBarsRef.current.length === 0) return;

      const prev = metaByKey.get(key) ?? { ...EMPTY_META, key };
      setFeedMeta(key, {
        ...prev,
        key,
        subTimeframe: subTf,
        loadingSubBars: true,
      });

      const oldestTargetSec = primaryBarsRef.current[0].time;
      let cursorEndMs: number | undefined = undefined;
      let collected: CandleBar[] = [];

      for (let page = 0; page < MAX_SUB_PAGES && !cancelled; page += 1) {
        if (page > 0) {
          const ok = await delayMs(SUB_PAGE_DELAY_MS, controller.signal);
          if (!ok) return;
        }
        try {
          const batch = await fetchKlines(
            symbol,
            subTf,
            cursorEndMs,
            SUB_PAGE_LIMIT,
            undefined,
            controller.signal,
          );
          if (cancelled || controller.signal.aborted) return;
          if (batch.length === 0) break;

          collected = mergeBarsAsc(batch, collected);
          const oldestBatchSec = batch[0].time;
          if (
            oldestBatchSec <= oldestTargetSec ||
            batch.length < SUB_PAGE_LIMIT
          ) {
            break;
          }
          cursorEndMs = oldestBatchSec * 1000 - 1;
        } catch {
          break;
        }
      }

      if (cancelled || collected.length === 0) {
        const latestMeta = metaByKey.get(key) ?? { ...EMPTY_META, key };
        setFeedMeta(key, { ...latestMeta, loadingSubBars: false });
        return;
      }

      const folded = foldSubBarsIntoWicks(collected, tfSec);
      subWicksRef.current = folded;

      let covered = 0;
      const bars = primaryBarsRef.current;
      for (let i = 0; i < bars.length; i += 1) {
        if (folded.has(bars[i].time)) covered += 1;
      }

      const latestMeta = metaByKey.get(key) ?? { ...EMPTY_META, key };
      setFeedMeta(key, {
        ...latestMeta,
        key,
        subTimeframe: subTf,
        subBarCoveredCount: covered,
        loadingSubBars: false,
      });
      rebuildAndEmit(key);
    };

    void loadSubBars();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, timeframe, params.enableSubBarWicks]);

  // Live @aggTrade intra-bar wick tracking effect
  useEffect(() => {
    const key = makeFeedKey(symbol, timeframe);
    const tfSec = TIMEFRAME_SECONDS[timeframe];

    if (!params.enableLiveWicks) {
      const prev = metaByKey.get(key) ?? { ...EMPTY_META, key };
      setFeedMeta(key, { ...prev, key, liveActive: false });
      return;
    }

    let cancelled = false;
    let lastTradeId = 0;
    let dirty = false;

    const prevMeta = metaByKey.get(key) ?? { ...EMPTY_META, key };
    setFeedMeta(key, { ...prevMeta, key, liveActive: true });

    const unsubscribe = subscribeAggTradeStream(symbol, {
      onStatus: () => {
        // Handled globally
      },
      onTrade: (trade) => {
        if (cancelled || trade.id <= lastTradeId) return;
        lastTradeId = trade.id;

        const bars = primaryBarsRef.current;
        if (bars.length === 0) return;

        const barTime =
          Math.floor(Math.floor(trade.time / 1000) / tfSec) * tfSec;
        const latestBar = bars[bars.length - 1];
        if (barTime < latestBar.time) return;

        const sign = trade.isBuyerMaker ? -1 : 1;
        const deltaBase = sign * trade.qty;
        const deltaQuote = sign * trade.notional;

        let tracker = liveTrackerRef.current;
        if (!tracker || tracker.barTime !== barTime) {
          if (tracker && tracker.barTime < barTime) {
            saveFrozenWick(key, tracker.barTime, trackerToWick(tracker));
          }
          if (barTime === latestBar.time) {
            const seedBase = calcBarDelta(latestBar, "base");
            const seedQuote = calcBarDelta(latestBar, "quote");
            const existingSub = subWicksRef.current.get(barTime);
            tracker = {
              barTime,
              runBase: seedBase,
              minRelBase: Math.min(0, seedBase, existingSub?.minRelBase ?? 0),
              maxRelBase: Math.max(0, seedBase, existingSub?.maxRelBase ?? 0),
              runQuote: seedQuote,
              minRelQuote: Math.min(
                0,
                seedQuote,
                existingSub?.minRelQuote ?? 0,
              ),
              maxRelQuote: Math.max(
                0,
                seedQuote,
                existingSub?.maxRelQuote ?? 0,
              ),
            };
          } else {
            tracker = {
              barTime,
              runBase: 0,
              minRelBase: 0,
              maxRelBase: 0,
              runQuote: 0,
              minRelQuote: 0,
              maxRelQuote: 0,
            };
          }
          liveTrackerRef.current = tracker;
        }

        tracker.runBase += deltaBase;
        if (tracker.runBase < tracker.minRelBase) {
          tracker.minRelBase = tracker.runBase;
        }
        if (tracker.runBase > tracker.maxRelBase) {
          tracker.maxRelBase = tracker.runBase;
        }

        tracker.runQuote += deltaQuote;
        if (tracker.runQuote < tracker.minRelQuote) {
          tracker.minRelQuote = tracker.runQuote;
        }
        if (tracker.runQuote > tracker.maxRelQuote) {
          tracker.maxRelQuote = tracker.runQuote;
        }

        dirty = true;
      },
    });

    const timer = window.setInterval(() => {
      if (cancelled || !dirty) return;
      dirty = false;
      const bars = primaryBarsRef.current;
      const pts = pointsRef.current;
      const tracker = liveTrackerRef.current;
      if (bars.length === 0 || pts.length !== bars.length || !tracker) return;

      const lastIdx = bars.length - 1;
      const lastBar = bars[lastIdx];
      if (tracker.barTime !== lastBar.time) return;

      const p = paramsRef.current;
      const frozenMap = getFrozenWickMap(key);
      const liveWick = mergeWickRange(
        frozenMap.get(lastBar.time),
        trackerToWick(tracker),
      );
      const wick = mergeWickRange(
        p.enableSubBarWicks ? subWicksRef.current.get(lastBar.time) : undefined,
        liveWick,
      );
      const prevPt = lastIdx > 0 ? pts[lastIdx - 1] : null;
      const nextPt = buildSingleCvdPoint(
        lastBar,
        prevPt ? prevPt.close : null,
        prevPt ? prevPt.time : null,
        p.resetMode,
        p.unitMode,
        wick,
      );
      pts[lastIdx] = nextPt;
      callbacksRef.current.onLivePoint(nextPt, null);
    }, LIVE_FLUSH_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      unsubscribe();
      const latestMeta = metaByKey.get(key) ?? { ...EMPTY_META, key };
      setFeedMeta(key, { ...latestMeta, liveActive: false });
    };
  }, [symbol, timeframe, params.enableLiveWicks]);
}
