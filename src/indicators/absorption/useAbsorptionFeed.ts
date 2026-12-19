import { useEffect, useState, useSyncExternalStore } from "react";
import type {
  AggTrade,
  CandleBar,
  PairSymbol,
  SymbolSpec,
  Timeframe,
} from "../../core/types";
import {
  fetchAggTradesPage,
  fetchKlines,
  getSymbolSpec,
  subscribeAggTradeStream,
  subscribeKlineStream,
} from "../../data/binance";
import {
  foldTradesIntoMinutes,
  pruneOldestMinutes,
  type MinuteBucketMap,
} from "./absorptionMath";
import type { AbsorptionFeedMeta } from "./types";

const PAGE_LIMIT = 1000;
const AUTO_BACKFILL_PAGES = 25;
const SCAN_MORE_PAGES = 30;
const MAX_FOLDED_MINUTES = 2880;
const MAX_CACHED_SYMBOLS = 2;
const BACKFILL_DELAY_MS = 350;
const BACKOFF_429_MS = 15_000;
const BACKOFF_418_MS = 60_000;
const BACKOFF_POLL_MS = 800;
const LIVE_FLUSH_INTERVAL_MS = 250;
const PRIMARY_BAR_LIMIT = 500;
const DEFAULT_SPEC: SymbolSpec = { tickSize: 0.01, precision: 2 };

interface SymbolAbsCache {
  minuteBuckets: MinuteBucketMap;
  baseTick: number;
  oldestId: number;
  highestId: number;
  oldestTimeMs: number | null;
  foldedTradeCount: number;
  didAutoBackfill: boolean;
}

const caches = new Map<string, SymbolAbsCache>();
const metaBySymbol = new Map<string, AbsorptionFeedMeta>();
const metaListeners = new Set<() => void>();
const scanOlderListeners = new Map<string, Set<() => void>>();
const stopScanListeners = new Map<string, Set<() => void>>();
let sharedBackoffUntil = 0;

const EMPTY_META: AbsorptionFeedMeta = {
  symbol: "",
  tradeCount: 0,
  minuteCount: 0,
  oldestTimeMs: null,
  barCount: 0,
  signalCount: 0,
  scanning: false,
  reachedChartStart: false,
  backoffUntil: 0,
  stoppedByError: false,
};

function emitMeta(): void {
  metaListeners.forEach((fn) => fn());
}

export function updateAbsorptionMeta(
  symbol: string,
  patch: Partial<AbsorptionFeedMeta>,
): void {
  const sym = symbol.toUpperCase();
  const prev = metaBySymbol.get(sym) ?? { ...EMPTY_META, symbol: sym };
  metaBySymbol.set(sym, { ...prev, ...patch, symbol: sym });
  emitMeta();
}

export function useAbsorptionFeedMeta(symbol: string): AbsorptionFeedMeta {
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

export function requestScanOlderAbsorption(symbol: string): void {
  scanOlderListeners.get(symbol.toUpperCase())?.forEach((fn) => fn());
}

export function requestStopAbsorptionScan(symbol: string): void {
  stopScanListeners.get(symbol.toUpperCase())?.forEach((fn) => fn());
}

function getOrCreateCache(symbol: string): SymbolAbsCache {
  const sym = symbol.toUpperCase();
  const existing = caches.get(sym);
  if (existing) {
    caches.delete(sym);
    caches.set(sym, existing);
    return existing;
  }
  const created: SymbolAbsCache = {
    minuteBuckets: new Map(),
    baseTick: 0,
    oldestId: 0,
    highestId: 0,
    oldestTimeMs: null,
    foldedTradeCount: 0,
    didAutoBackfill: false,
  };
  caches.set(sym, created);
  while (caches.size > MAX_CACHED_SYMBOLS) {
    const oldest = caches.keys().next().value;
    if (!oldest) break;
    caches.delete(oldest);
  }
  return created;
}

function foldNewerBatch(cache: SymbolAbsCache, batchAsc: AggTrade[]): boolean {
  if (batchAsc.length === 0 || cache.baseTick <= 0) return false;
  if (cache.highestId === 0) {
    foldTradesIntoMinutes(cache.minuteBuckets, batchAsc, cache.baseTick);
    cache.oldestId = batchAsc[0].id;
    cache.highestId = batchAsc[batchAsc.length - 1].id;
    cache.oldestTimeMs = batchAsc[0].time;
    cache.foldedTradeCount += batchAsc.length;
    pruneOldestMinutes(cache.minuteBuckets, MAX_FOLDED_MINUTES);
    return true;
  }

  const newer = batchAsc.filter((t) => t.id > cache.highestId);
  if (newer.length === 0) return false;

  foldTradesIntoMinutes(cache.minuteBuckets, newer, cache.baseTick);
  cache.highestId = newer[newer.length - 1].id;
  cache.foldedTradeCount += newer.length;
  pruneOldestMinutes(cache.minuteBuckets, MAX_FOLDED_MINUTES);
  return true;
}

function foldOlderBatch(cache: SymbolAbsCache, batchAsc: AggTrade[]): number {
  if (batchAsc.length === 0 || cache.baseTick <= 0) return 0;
  const older = batchAsc.filter((t) => t.id < cache.oldestId);
  if (older.length === 0) return 0;

  foldTradesIntoMinutes(cache.minuteBuckets, older, cache.baseTick);
  cache.oldestId = older[0].id;
  cache.oldestTimeMs = older[0].time;
  cache.foldedTradeCount += older.length;
  return older.length;
}

function waitMs(ms: number, signal: AbortSignal): Promise<boolean> {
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

function getErrorStatus(err: unknown): number | undefined {
  return (err as { status?: number })?.status;
}

function registerBackoff(status: number | undefined): void {
  if (status === 418) {
    sharedBackoffUntil = Math.max(
      sharedBackoffUntil,
      Date.now() + BACKOFF_418_MS,
    );
  } else if (status === 429) {
    sharedBackoffUntil = Math.max(
      sharedBackoffUntil,
      Date.now() + BACKOFF_429_MS,
    );
  }
}

export interface UseAbsorptionFeedResult {
  bars: CandleBar[];
  minuteBuckets: MinuteBucketMap;
  version: number;
  spec: SymbolSpec;
  baseTick: number;
}

export function useAbsorptionFeed(
  symbol: PairSymbol,
  timeframe: Timeframe,
): UseAbsorptionFeedResult {
  const sym = symbol.toUpperCase();
  const [bars, setBars] = useState<CandleBar[]>([]);
  const [version, setVersion] = useState(0);
  const [spec, setSpec] = useState<SymbolSpec>(DEFAULT_SPEC);
  const [baseTick, setBaseTick] = useState<number>(
    () => getOrCreateCache(sym).baseTick || DEFAULT_SPEC.tickSize,
  );
  const [minuteBuckets, setMinuteBuckets] = useState<MinuteBucketMap>(
    () => getOrCreateCache(sym).minuteBuckets,
  );

  useEffect(() => {
    let cancelled = false;
    let readyForLive = false;
    let bucketsDirty = false;
    let barsDirty = false;
    let scanInFlight = false;
    let stopRequested = false;
    let stoppedByError = false;
    let reachedChartStart = false;
    const controller = new AbortController();
    const cache = getOrCreateCache(sym);
    const pendingLive: AggTrade[] = [];
    let barList: CandleBar[] = [];

    setMinuteBuckets(cache.minuteBuckets);
    if (cache.baseTick > 0) {
      setBaseTick(cache.baseTick);
    }

    const pushMeta = (scanning: boolean) => {
      updateAbsorptionMeta(sym, {
        tradeCount: cache.foldedTradeCount,
        minuteCount: cache.minuteBuckets.size,
        oldestTimeMs: cache.oldestTimeMs,
        barCount: barList.length,
        scanning,
        reachedChartStart,
        backoffUntil: sharedBackoffUntil,
        stoppedByError,
      });
    };

    const flush = (scanning: boolean) => {
      if (cancelled) return;
      if (barsDirty) {
        barsDirty = false;
        setBars(barList.slice());
      }
      if (bucketsDirty) {
        bucketsDirty = false;
        setVersion((v) => v + 1);
      }
      pushMeta(scanning);
    };

    const waitOutBackoff = async (): Promise<boolean> => {
      while (
        !cancelled &&
        !stopRequested &&
        !controller.signal.aborted &&
        Date.now() < sharedBackoffUntil
      ) {
        pushMeta(true);
        const ok = await waitMs(BACKOFF_POLL_MS, controller.signal);
        if (!ok) return false;
      }
      return !cancelled && !stopRequested && !controller.signal.aborted;
    };

    const backfillPages = async (maxPages: number) => {
      if (scanInFlight || cache.baseTick <= 0) return;
      scanInFlight = true;
      stopRequested = false;
      stoppedByError = false;
      pushMeta(true);

      let consecutiveErrors = 0;
      for (
        let p = 0;
        p < maxPages &&
        !cancelled &&
        !stopRequested &&
        !controller.signal.aborted &&
        cache.oldestId > 0 &&
        cache.minuteBuckets.size < MAX_FOLDED_MINUTES;
        p += 1
      ) {
        if (
          barList.length > 0 &&
          cache.oldestTimeMs !== null &&
          cache.oldestTimeMs / 1000 <= barList[0].time
        ) {
          reachedChartStart = true;
          break;
        }

        const okBackoff = await waitOutBackoff();
        if (!okBackoff) break;

        const okDelay = await waitMs(BACKFILL_DELAY_MS, controller.signal);
        if (!okDelay) break;

        const fromId = Math.max(0, cache.oldestId - PAGE_LIMIT);

        try {
          const batch = await fetchAggTradesPage(
            sym,
            { fromId, limit: PAGE_LIMIT },
            controller.signal,
          );
          if (cancelled || stopRequested || controller.signal.aborted) break;
          consecutiveErrors = 0;

          const added = foldOlderBatch(cache, batch);
          if (added === 0) break;

          bucketsDirty = true;
          if (p % 2 === 1) {
            flush(true);
          }
          if (fromId === 0) {
            reachedChartStart = true;
            break;
          }
        } catch (err) {
          if (cancelled || stopRequested || controller.signal.aborted) break;
          const status = getErrorStatus(err);
          consecutiveErrors += 1;
          if (status === 429 || status === 418) {
            registerBackoff(status);
            p -= 1;
          }
          if (consecutiveErrors >= 3) {
            stoppedByError = true;
            break;
          }
        }
      }

      scanInFlight = false;
      flush(false);
    };

    const runInit = async () => {
      pushMeta(true);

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
      if (cache.baseTick <= 0) {
        cache.baseTick = nextSpec.tickSize > 0 ? nextSpec.tickSize : 0.01;
      }
      setBaseTick(cache.baseTick);
      barList = klines;
      barsDirty = true;

      try {
        const latest = await fetchAggTradesPage(
          sym,
          { limit: PAGE_LIMIT },
          controller.signal,
        );
        if (cancelled || controller.signal.aborted) return;
        if (foldNewerBatch(cache, latest)) {
          bucketsDirty = true;
        }
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        registerBackoff(getErrorStatus(err));
      }

      if (pendingLive.length > 0) {
        const drained = pendingLive
          .splice(0, pendingLive.length)
          .sort((a, b) => a.id - b.id);
        if (foldNewerBatch(cache, drained)) {
          bucketsDirty = true;
        }
      }
      readyForLive = true;
      flush(!cache.didAutoBackfill);

      if (!cache.didAutoBackfill && cache.oldestId > 0) {
        cache.didAutoBackfill = true;
        await backfillPages(AUTO_BACKFILL_PAGES);
      } else {
        pushMeta(false);
      }
    };

    const onScanOlder = () => {
      if (cancelled) return;
      void backfillPages(SCAN_MORE_PAGES);
    };
    const onStopScan = () => {
      stopRequested = true;
    };

    let scanSet = scanOlderListeners.get(sym);
    if (!scanSet) {
      scanSet = new Set();
      scanOlderListeners.set(sym, scanSet);
    }
    scanSet.add(onScanOlder);

    let stopSet = stopScanListeners.get(sym);
    if (!stopSet) {
      stopSet = new Set();
      stopScanListeners.set(sym, stopSet);
    }
    stopSet.add(onStopScan);

    const unsubscribeKline = subscribeKlineStream(sym, timeframe, {
      onStatus: () => {
        // Handled globally
      },
      onCandle: (candle) => {
        if (cancelled) return;
        if (barList.length === 0) {
          barList = [candle];
          barsDirty = true;
          return;
        }
        const last = barList[barList.length - 1];
        if (candle.time < last.time) return;
        if (candle.time === last.time) {
          barList[barList.length - 1] = candle;
        } else {
          barList.push(candle);
          if (barList.length > PRIMARY_BAR_LIMIT) {
            barList.shift();
          }
        }
        barsDirty = true;
      },
    });

    const unsubscribeTrades = subscribeAggTradeStream(sym, {
      onStatus: () => {
        // Handled globally
      },
      onTrade: (trade) => {
        if (cancelled) return;
        if (!readyForLive) {
          pendingLive.push(trade);
          if (pendingLive.length > PAGE_LIMIT * 2) {
            pendingLive.splice(0, pendingLive.length - PAGE_LIMIT);
          }
          return;
        }
        if (foldNewerBatch(cache, [trade])) {
          bucketsDirty = true;
        }
      },
      onReconnect: () => {
        if (cancelled) return;
        void fetchAggTradesPage(sym, { limit: PAGE_LIMIT }, controller.signal)
          .then((recent) => {
            if (cancelled || recent.length === 0) return;
            if (foldNewerBatch(cache, recent)) {
              bucketsDirty = true;
              flush(scanInFlight);
            }
          })
          .catch(() => {
            // Ignore transient reconnect error
          });
      },
    });

    const timer = window.setInterval(() => {
      if (barsDirty || bucketsDirty) {
        flush(scanInFlight);
      }
    }, LIVE_FLUSH_INTERVAL_MS);

    void runInit();

    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(timer);
      unsubscribeKline();
      unsubscribeTrades();
      scanSet?.delete(onScanOlder);
      if (scanSet && scanSet.size === 0) scanOlderListeners.delete(sym);
      stopSet?.delete(onStopScan);
      if (stopSet && stopSet.size === 0) stopScanListeners.delete(sym);
    };
  }, [sym, timeframe]);

  return { bars, minuteBuckets, version, spec, baseTick };
}
