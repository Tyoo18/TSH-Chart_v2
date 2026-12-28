import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  TIMEFRAME_SECONDS,
  type CandleBar,
  type PairSymbol,
  type SymbolSpec,
  type Timeframe,
} from "../../core/types";
import {
  fetchKlines,
  getServerNowMs,
  getSymbolSpec,
  subscribeAggTradeStream,
  subscribeKlineStream,
} from "../../data/binance";
import {
  ORDERFLOW_RETENTION_SEC,
  findMissingCoverageRanges,
  type CoverageRange,
} from "../../data/orderflowBucketTypes";
import { acquireOrderflowFeed } from "../../data/orderflowFeedCoordinator";
import type { OrderflowFeedHandle } from "../../data/orderflowFeedTypes";
import type { FootprintFeedMeta } from "./types";

const PRIMARY_BAR_LIMIT = 500;
const ROLLOVER_CHECK_INTERVAL_MS = 1_000;
const ROLLOVER_GRACE_SEC = 10;
const ROLLOVER_RESYNC_COOLDOWN_MS = 20_000;
const ROLLOVER_RESYNC_LIMIT = 10;
const SCAN_OLDER_SEC = 6 * 60 * 60;
const DEFAULT_SPEC: SymbolSpec = { tickSize: 0.01, precision: 2 };

const metaBySymbol = new Map<string, FootprintFeedMeta>();
const metaListeners = new Set<() => void>();
const scanOlderListeners = new Map<string, Set<() => void>>();
const pauseListeners = new Map<string, Set<() => void>>();
const resumeListeners = new Map<string, Set<() => void>>();
const retryListeners = new Map<string, Set<() => void>>();

const EMPTY_META: FootprintFeedMeta = {
  symbol: "",
  minuteCount: 0,
  tradeCount: 0,
  oldestTimeMs: null,
  barCount: 0,
  coveredBarCount: 0,
  resolvedTickStep: 0,
  scanning: false,
  paused: false,
  reachedChartStart: false,
  backoffUntil: 0,
  stoppedByError: false,
  errorMessage: null,
};

function emitMeta(): void {
  metaListeners.forEach((fn) => fn());
}

function addSymbolListener(
  map: Map<string, Set<() => void>>,
  symbol: string,
  fn: () => void,
): () => void {
  let set = map.get(symbol);
  if (!set) {
    set = new Set();
    map.set(symbol, set);
  }
  set.add(fn);
  return () => {
    set?.delete(fn);
    if (set && set.size === 0) {
      map.delete(symbol);
    }
  };
}

function mergeCandleIntoList(list: CandleBar[], candle: CandleBar): boolean {
  if (list.length === 0) {
    list.push(candle);
    return true;
  }
  const last = list[list.length - 1];
  if (candle.time < last.time) return false;
  if (candle.time === last.time) {
    list[list.length - 1] = candle;
    return true;
  }
  list.push(candle);
  if (list.length > PRIMARY_BAR_LIMIT) {
    list.shift();
  }
  return true;
}

function countCoveredBars(
  bars: readonly CandleBar[],
  ranges: readonly CoverageRange[],
  tfSec: number,
): number {
  if (bars.length === 0 || ranges.length === 0) return 0;
  let count = 0;
  let rIdx = 0;

  for (let i = 0; i < bars.length && rIdx < ranges.length; i += 1) {
    const start = bars[i].time;
    const end = start + tfSec;
    while (rIdx < ranges.length && ranges[rIdx].endSec < start) {
      rIdx += 1;
    }
    if (rIdx < ranges.length && ranges[rIdx].startSec < end) {
      count += 1;
    }
  }
  return count;
}

export function updateFootprintMeta(
  symbol: string,
  patch: Partial<FootprintFeedMeta>,
): void {
  const sym = symbol.toUpperCase();
  const prev = metaBySymbol.get(sym) ?? { ...EMPTY_META, symbol: sym };
  metaBySymbol.set(sym, { ...prev, ...patch, symbol: sym });
  emitMeta();
}

export function useFootprintFeedMeta(symbol: string): FootprintFeedMeta {
  const sym = symbol.toUpperCase();
  return useSyncExternalStore(
    (listener) => {
      metaListeners.add(listener);
      return () => {
        metaListeners.delete(listener);
      };
    },
    () => metaBySymbol.get(sym) ?? EMPTY_META,
    () => EMPTY_META,
  );
}

export function requestScanOlderFootprint(symbol: string): void {
  scanOlderListeners.get(symbol.toUpperCase())?.forEach((fn) => fn());
}

export function requestPauseFootprintScan(symbol: string): void {
  pauseListeners.get(symbol.toUpperCase())?.forEach((fn) => fn());
}

export function requestResumeFootprintScan(symbol: string): void {
  resumeListeners.get(symbol.toUpperCase())?.forEach((fn) => fn());
}

export function requestRetryFootprintScan(symbol: string): void {
  retryListeners.get(symbol.toUpperCase())?.forEach((fn) => fn());
}

export interface UseFootprintFeedResult {
  bars: CandleBar[];
  version: number;
  spec: SymbolSpec;
  baseTick: number;
  feed: OrderflowFeedHandle | null;
  ensureRange: (startSec: number, endSec: number) => void;
}

export function useFootprintFeed(
  symbol: PairSymbol,
  timeframe: Timeframe,
): UseFootprintFeedResult {
  const sym = symbol.toUpperCase() as PairSymbol;
  const [bars, setBars] = useState<CandleBar[]>([]);
  const [version, setVersion] = useState(0);
  const [spec, setSpec] = useState<SymbolSpec>(DEFAULT_SPEC);
  const [baseTick, setBaseTick] = useState<number>(DEFAULT_SPEC.tickSize);
  const [feed, setFeed] = useState<OrderflowFeedHandle | null>(null);

  const feedRef = useRef<OrderflowFeedHandle | null>(null);
  const hasVisibleRangeRef = useRef(false);
  const lastRangeRef = useRef<{
    symbol: string;
    timeframe: Timeframe;
    startSec: number;
    endSec: number;
  } | null>(null);

  const ensureRange = useCallback(
    (startSec: number, endSec: number) => {
      if (!Number.isFinite(startSec) || !Number.isFinite(endSec)) return;
      const s = Math.floor(Math.min(startSec, endSec));
      const e = Math.floor(Math.max(startSec, endSec));
      const prev = lastRangeRef.current;
      if (
        prev &&
        prev.symbol === sym &&
        prev.timeframe === timeframe &&
        prev.startSec === s &&
        prev.endSec === e
      ) {
        return;
      }

      hasVisibleRangeRef.current = true;
      lastRangeRef.current = { symbol: sym, timeframe, startSec: s, endSec: e };
      const active = feedRef.current;
      if (active && active.symbol === sym) {
        active.ensureRange(s, e);
      }
    },
    [sym, timeframe],
  );

  useEffect(() => {
    let cancelled = false;
    let barsDirty = false;
    let feedDirty = false;
    let flushRaf: number | null = null;
    let initDone = false;
    let resyncInFlight = false;
    let lastResyncAt = 0;
    let barList: CandleBar[] = [];
    const controller = new AbortController();
    const tfSec = TIMEFRAME_SECONDS[timeframe];

    const prevRange = lastRangeRef.current;
    const pendingRange =
      prevRange && prevRange.symbol === sym && prevRange.timeframe === timeframe
        ? prevRange
        : null;

    if (!pendingRange) {
      hasVisibleRangeRef.current = false;
      lastRangeRef.current = null;
    }
    setBars([]);

    let handle: OrderflowFeedHandle | null = null;

    const pushMeta = () => {
      if (!handle) return;
      const fm = handle.getMeta();
      const nowSec = Math.floor(getServerNowMs() / 1000);
      const minAllowed = nowSec - ORDERFLOW_RETENTION_SEC;
      let reachedChartStart = fm.reachedHistoryStart;
      let tradeCount = 0;
      let coveredBarCount = 0;

      if (barList.length > 0) {
        const startSec = Math.max(minAllowed, barList[0].time);
        const checkEndSec = Math.max(startSec, nowSec - 10);
        if (!reachedChartStart && fm.hydrated && fm.coverageRanges.length > 0) {
          const missing = findMissingCoverageRanges(
            fm.coverageRanges,
            startSec,
            checkEndSec,
          );
          reachedChartStart = missing.length === 0;
        }
        coveredBarCount = countCoveredBars(barList, fm.coverageRanges, tfSec);
        const entries = handle.getEntriesInRange(startSec, nowSec);
        for (let i = 0; i < entries.length; i += 1) {
          tradeCount += entries[i].tradeCount;
        }
      }

      updateFootprintMeta(sym, {
        minuteCount: fm.minuteCount,
        tradeCount,
        oldestTimeMs: fm.oldestTimeMs,
        barCount: barList.length,
        coveredBarCount,
        scanning: fm.scanning || !fm.hydrated,
        paused: fm.paused,
        reachedChartStart,
        backoffUntil: fm.backoffUntil,
        stoppedByError: fm.stoppedByError,
        errorMessage: fm.errorMessage,
      });
    };

    const flush = () => {
      if (cancelled || !handle) return;
      const fm = handle.getMeta();
      if (fm.baseTick > 0) {
        setBaseTick((prev) => (prev === fm.baseTick ? prev : fm.baseTick));
      }
      if (barsDirty) {
        barsDirty = false;
        setBars(barList.slice());
      }
      if (feedDirty) {
        feedDirty = false;
        setVersion((v) => v + 1);
      }
      pushMeta();
    };

    const scheduleFlush = () => {
      if (cancelled || flushRaf !== null) return;
      flushRaf = window.requestAnimationFrame(() => {
        flushRaf = null;
        flush();
      });
    };

    const resyncTail = async () => {
      if (cancelled || resyncInFlight || barList.length === 0) return;
      resyncInFlight = true;
      lastResyncAt = Date.now();
      try {
        const tail = await fetchKlines(
          sym,
          timeframe,
          undefined,
          ROLLOVER_RESYNC_LIMIT,
          undefined,
          controller.signal,
        );
        if (cancelled || controller.signal.aborted || tail.length === 0) return;
        let changed = false;
        for (let i = 0; i < tail.length; i += 1) {
          if (mergeCandleIntoList(barList, tail[i])) {
            changed = true;
          }
        }
        if (changed) {
          barsDirty = true;
          flush();
        }
      } catch {
        // Retry on next cooldown cycle if still behind
      } finally {
        resyncInFlight = false;
      }
    };

    handle = acquireOrderflowFeed(sym, () => {
      if (cancelled) return;
      feedDirty = true;
      scheduleFlush();
    });
    feedRef.current = handle;
    setFeed(handle);
    handle.setAutoBackfill(true);

    if (pendingRange) {
      handle.ensureRange(pendingRange.startSec, pendingRange.endSec);
    }

    pushMeta();

    const runInit = async () => {
      const [nextSpec, klines] = await Promise.all([
        getSymbolSpec(sym).catch(() => DEFAULT_SPEC),
        fetchKlines(
          sym,
          timeframe,
          undefined,
          PRIMARY_BAR_LIMIT,
          undefined,
          controller.signal,
        ).catch(() => [] as CandleBar[]),
      ]);
      if (cancelled || controller.signal.aborted) return;

      setSpec(nextSpec);
      if (nextSpec.tickSize > 0) {
        setBaseTick((prev) => {
          const feedTick = handle?.getMeta().baseTick ?? 0;
          if (feedTick > 0) return feedTick;
          return prev === nextSpec.tickSize ? prev : nextSpec.tickSize;
        });
      }

      const prevLive = barList;
      barList = klines.slice();
      for (let i = 0; i < prevLive.length; i += 1) {
        mergeCandleIntoList(barList, prevLive[i]);
      }
      initDone = true;
      barsDirty = true;

      if (handle && barList.length > 0 && !hasVisibleRangeRef.current) {
        handle.ensureRange(
          barList[0].time,
          Math.floor(getServerNowMs() / 1000),
        );
      }

      flush();
    };

    const offScan = addSymbolListener(scanOlderListeners, sym, () => {
      if (!cancelled && handle) handle.requestOlder(SCAN_OLDER_SEC);
    });
    const offPause = addSymbolListener(pauseListeners, sym, () => {
      handle?.pause();
    });
    const offResume = addSymbolListener(resumeListeners, sym, () => {
      handle?.resume();
    });
    const offRetry = addSymbolListener(retryListeners, sym, () => {
      handle?.retry();
    });

    const unsubscribeKline = subscribeKlineStream(sym, timeframe, {
      onStatus: () => {
        // Handled globally
      },
      onCandle: (candle) => {
        if (cancelled) return;
        if (mergeCandleIntoList(barList, candle)) {
          barsDirty = true;
          scheduleFlush();
        }
      },
    });

    const unsubscribeAggTrade = subscribeAggTradeStream(sym, {
      onStatus: () => {
        // Handled by orderflow coordinator
      },
      onTrade: (trade) => {
        if (cancelled || barList.length === 0) return;
        const lastBar = barList[barList.length - 1];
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
        barList[barList.length - 1] = {
          ...lastBar,
          high: nextHigh,
          low: nextLow,
          close: trade.price,
        };
        barsDirty = true;
        scheduleFlush();
      },
    });

    const timer = window.setInterval(() => {
      if (initDone && !resyncInFlight && barList.length > 0) {
        const nowSec = Math.floor(getServerNowMs() / 1000);
        const expectedBarTime = Math.floor(nowSec / tfSec) * tfSec;
        const lastBar = barList[barList.length - 1];
        if (
          expectedBarTime > lastBar.time &&
          nowSec - expectedBarTime >= ROLLOVER_GRACE_SEC &&
          Date.now() - lastResyncAt >= ROLLOVER_RESYNC_COOLDOWN_MS
        ) {
          void resyncTail();
        }
      }
    }, ROLLOVER_CHECK_INTERVAL_MS);

    void runInit();

    return () => {
      cancelled = true;
      controller.abort();
      if (flushRaf !== null) {
        window.cancelAnimationFrame(flushRaf);
        flushRaf = null;
      }
      window.clearInterval(timer);
      unsubscribeAggTrade();
      unsubscribeKline();
      offScan();
      offPause();
      offResume();
      offRetry();
      if (feedRef.current === handle) {
        feedRef.current = null;
      }
      handle?.release();
      handle = null;
      hasVisibleRangeRef.current = false;
      lastRangeRef.current = null;
    };
  }, [sym, timeframe]);

  const activeFeed = feed && feed.symbol === sym ? feed : null;
  return { bars, version, spec, baseTick, feed: activeFeed, ensureRange };
}
