import {
  useEffect,
  useMemo,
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
  subscribeKlineStream,
} from "../../data/binance";
import {
  ORDERFLOW_RETENTION_SEC,
  findMissingCoverageRanges,
  floorMinuteFromSec,
} from "../../data/orderflowBucketTypes";
import { acquireOrderflowFeed } from "../../data/orderflowFeedCoordinator";
import type { OrderflowFeedHandle } from "../../data/orderflowFeedTypes";
import type { VolumeProfileFeedMeta, VolumeProfileParams } from "./types";
import { buildVpPeriods } from "./vpMath";

const PRIMARY_BAR_LIMIT = 500;
const FALLBACK_PAGE_LIMIT = 1000;
const FALLBACK_MAX_PAGES = 16;
const FALLBACK_PAGE_DELAY_MS = 120;
const LIVE_FLUSH_INTERVAL_MS = 250;
const ROLLOVER_GRACE_SEC = 10;
const ROLLOVER_RESYNC_COOLDOWN_MS = 20_000;
const ROLLOVER_RESYNC_LIMIT = 10;
const SCAN_OLDER_SEC = 24 * 60 * 60;
const DEFAULT_SPEC: SymbolSpec = { tickSize: 0.01, precision: 2 };

const metaBySymbol = new Map<string, VolumeProfileFeedMeta>();
const metaListeners = new Set<() => void>();
const scanOlderListeners = new Map<string, Set<() => void>>();
const pauseListeners = new Map<string, Set<() => void>>();
const resumeListeners = new Map<string, Set<() => void>>();
const retryListeners = new Map<string, Set<() => void>>();

const EMPTY_META: VolumeProfileFeedMeta = {
  symbol: "" as PairSymbol,
  minuteCount: 0,
  tradeCount: 0,
  oldestTimeMs: null,
  periodCount: 0,
  tickPeriodCount: 0,
  fallbackPeriodCount: 0,
  resolvedRowStep: 0,
  scanning: false,
  paused: false,
  reachedHistoryLimit: false,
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

function delayAbortable(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function updateVolumeProfileMeta(
  symbol: string,
  patch: Partial<VolumeProfileFeedMeta>,
): void {
  const sym = symbol.toUpperCase() as PairSymbol;
  const prev = metaBySymbol.get(sym) ?? { ...EMPTY_META, symbol: sym };
  metaBySymbol.set(sym, { ...prev, ...patch, symbol: sym });
  emitMeta();
}

export function useVolumeProfileFeedMeta(
  symbol: string,
): VolumeProfileFeedMeta {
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

export function requestScanOlderVolumeProfile(symbol: string): void {
  scanOlderListeners.get(symbol.toUpperCase())?.forEach((fn) => fn());
}

export function requestPauseVolumeProfileScan(symbol: string): void {
  pauseListeners.get(symbol.toUpperCase())?.forEach((fn) => fn());
}

export function requestResumeVolumeProfileScan(symbol: string): void {
  resumeListeners.get(symbol.toUpperCase())?.forEach((fn) => fn());
}

export function requestRetryVolumeProfileScan(symbol: string): void {
  retryListeners.get(symbol.toUpperCase())?.forEach((fn) => fn());
}

export interface UseVolumeProfileFeedResult {
  bars: CandleBar[];
  fallbackBars: CandleBar[];
  fallbackTimeframeSec: number;
  nowSec: number;
  version: number;
  spec: SymbolSpec;
  baseTick: number;
  feed: OrderflowFeedHandle | null;
}

interface FallbackCacheEntry {
  key: string;
  startSec: number;
  endSec: number;
  bars: CandleBar[];
}

export function useVolumeProfileFeed(
  symbol: PairSymbol,
  timeframe: Timeframe,
  params: VolumeProfileParams,
): UseVolumeProfileFeedResult {
  const sym = symbol.toUpperCase() as PairSymbol;
  const [bars, setBars] = useState<CandleBar[]>([]);
  const [fallbackBars, setFallbackBars] = useState<CandleBar[]>([]);
  const [version, setVersion] = useState(0);
  const [nowMinuteSec, setNowMinuteSec] = useState(() =>
    floorMinuteFromSec(Math.floor(getServerNowMs() / 1000)),
  );
  const [spec, setSpec] = useState<SymbolSpec>(DEFAULT_SPEC);
  const [baseTick, setBaseTick] = useState<number>(DEFAULT_SPEC.tickSize);
  const [feed, setFeed] = useState<OrderflowFeedHandle | null>(null);

  const feedRef = useRef<OrderflowFeedHandle | null>(null);
  const earliestStartRef = useRef<number>(nowMinuteSec - 86_400);
  const fallbackCacheRef = useRef<FallbackCacheEntry | null>(null);

  const earliestPeriodStartSec = useMemo(() => {
    const periods = buildVpPeriods(nowMinuteSec, params);
    return periods.length > 0 ? periods[0].startTimeSec : nowMinuteSec - 86_400;
  }, [
    nowMinuteSec,
    params.period,
    params.dayAnchor,
    params.sessionFilter,
    params.historyPeriods,
    params.showDeveloping,
  ]);

  earliestStartRef.current = earliestPeriodStartSec;

  const fallbackTfSec = TIMEFRAME_SECONDS[params.fallbackTimeframe];

  // Shared 1m orderflow feed per symbol (tanpa duplikasi WS/REST @aggTrade)
  useEffect(() => {
    let cancelled = false;
    let feedDirty = false;
    const controller = new AbortController();

    const pushMeta = (handle: OrderflowFeedHandle) => {
      const fm = handle.getMeta();
      const nowSec = Math.floor(getServerNowMs() / 1000);
      const minAllowed = nowSec - ORDERFLOW_RETENTION_SEC;
      const startSec = Math.max(minAllowed, earliestStartRef.current);
      const checkEndSec = Math.max(startSec, nowSec - 10);

      let reachedHistoryLimit = fm.reachedHistoryStart;
      if (!reachedHistoryLimit && fm.hydrated && fm.coverageRanges.length > 0) {
        const missing = findMissingCoverageRanges(
          fm.coverageRanges,
          startSec,
          checkEndSec,
        );
        reachedHistoryLimit = missing.length === 0;
      }

      let tradeCount = 0;
      const entries = handle.getEntriesInRange(startSec, nowSec);
      for (let i = 0; i < entries.length; i += 1) {
        tradeCount += entries[i].tradeCount;
      }

      updateVolumeProfileMeta(sym, {
        minuteCount: fm.minuteCount,
        tradeCount,
        oldestTimeMs: fm.oldestTimeMs,
        scanning: fm.scanning || !fm.hydrated,
        paused: fm.paused,
        reachedHistoryLimit,
        backoffUntil: fm.backoffUntil,
        stoppedByError: fm.stoppedByError,
        errorMessage: fm.errorMessage,
      });
    };

    const handle = acquireOrderflowFeed(sym, () => {
      if (cancelled) return;
      feedDirty = true;
    });
    feedRef.current = handle;
    setFeed(handle);
    handle.setAutoBackfill(true);

    const nowInit = Math.floor(getServerNowMs() / 1000);
    handle.ensureRange(
      Math.max(nowInit - ORDERFLOW_RETENTION_SEC, earliestStartRef.current),
      nowInit,
    );
    pushMeta(handle);

    void getSymbolSpec(sym)
      .then((nextSpec) => {
        if (cancelled || controller.signal.aborted) return;
        setSpec(nextSpec);
        if (nextSpec.tickSize > 0) {
          setBaseTick((prev) => {
            const feedTick = handle.getMeta().baseTick;
            if (feedTick > 0) return feedTick;
            return prev === nextSpec.tickSize ? prev : nextSpec.tickSize;
          });
        }
      })
      .catch(() => {
        // Fallback ke DEFAULT_SPEC
      });

    const offScan = addSymbolListener(scanOlderListeners, sym, () => {
      if (!cancelled) handle.requestOlder(SCAN_OLDER_SEC);
    });
    const offPause = addSymbolListener(pauseListeners, sym, () => {
      handle.pause();
    });
    const offResume = addSymbolListener(resumeListeners, sym, () => {
      handle.resume();
    });
    const offRetry = addSymbolListener(retryListeners, sym, () => {
      handle.retry();
    });

    const timer = window.setInterval(() => {
      if (cancelled) return;
      const curNowSec = Math.floor(getServerNowMs() / 1000);
      const curMinSec = floorMinuteFromSec(curNowSec);
      setNowMinuteSec((prev) => (prev === curMinSec ? prev : curMinSec));

      const fm = handle.getMeta();
      if (fm.baseTick > 0) {
        setBaseTick((prev) => (prev === fm.baseTick ? prev : fm.baseTick));
      }
      if (feedDirty) {
        feedDirty = false;
        setVersion((v) => v + 1);
        pushMeta(handle);
      }
    }, LIVE_FLUSH_INTERVAL_MS);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(timer);
      offScan();
      offPause();
      offResume();
      offRetry();
      if (feedRef.current === handle) {
        feedRef.current = null;
      }
      handle.release();
    };
  }, [sym]);

  // Sinkron rentang kebutuhan tick ke orderflow coordinator saat setting periode berubah
  useEffect(() => {
    const active = feedRef.current;
    if (!active || active.symbol !== sym) return;
    const nowSec = Math.floor(getServerNowMs() / 1000);
    active.ensureRange(
      Math.max(nowSec - ORDERFLOW_RETENTION_SEC, earliestPeriodStartSec),
      nowSec,
    );
  }, [sym, earliestPeriodStartSec]);

  // Klines chart aktif untuk deteksi touched level (until_touched)
  useEffect(() => {
    let cancelled = false;
    let barsDirty = false;
    let initDone = false;
    let resyncInFlight = false;
    let lastResyncAt = 0;
    let barList: CandleBar[] = [];
    const controller = new AbortController();
    const tfSec = TIMEFRAME_SECONDS[timeframe];

    setBars([]);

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
        }
      } catch {
        // Coba lagi pada cooldown berikutnya
      } finally {
        resyncInFlight = false;
      }
    };

    void fetchKlines(
      sym,
      timeframe,
      undefined,
      PRIMARY_BAR_LIMIT,
      undefined,
      controller.signal,
    )
      .then((klines) => {
        if (cancelled || controller.signal.aborted) return;
        const prevLive = barList;
        barList = klines.slice();
        for (let i = 0; i < prevLive.length; i += 1) {
          mergeCandleIntoList(barList, prevLive[i]);
        }
        initDone = true;
        barsDirty = true;
        setBars(barList.slice());
      })
      .catch(() => {
        initDone = true;
      });

    const unsubscribeKline = subscribeKlineStream(sym, timeframe, {
      onStatus: () => {
        // Dikelola global
      },
      onCandle: (candle) => {
        if (cancelled) return;
        if (mergeCandleIntoList(barList, candle)) {
          barsDirty = true;
        }
      },
    });

    const timer = window.setInterval(() => {
      if (cancelled) return;
      if (barsDirty) {
        barsDirty = false;
        setBars(barList.slice());
      }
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
    }, LIVE_FLUSH_INTERVAL_MS);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(timer);
      unsubscribeKline();
    };
  }, [sym, timeframe]);

  // Tier 2: Kline fallback (> 7 hari) saat useKlineFallback aktif
  useEffect(() => {
    if (!params.useKlineFallback) {
      setFallbackBars([]);
      return;
    }

    const retentionFloorSec = floorMinuteFromSec(
      nowMinuteSec - ORDERFLOW_RETENTION_SEC,
    );
    if (earliestPeriodStartSec >= retentionFloorSec) {
      setFallbackBars([]);
      return;
    }

    const cacheKey = `${sym}|${params.fallbackTimeframe}`;
    const cached = fallbackCacheRef.current;
    if (
      cached &&
      cached.key === cacheKey &&
      cached.startSec <= earliestPeriodStartSec + fallbackTfSec &&
      cached.endSec >= retentionFloorSec - fallbackTfSec
    ) {
      setFallbackBars(cached.bars);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const loadFallback = async () => {
      const collected: CandleBar[] = [];
      let cursorMs = earliestPeriodStartSec * 1000;
      const endMs = retentionFloorSec * 1000;
      let lastTime = -1;

      for (let pageIdx = 0; pageIdx < FALLBACK_MAX_PAGES; pageIdx += 1) {
        if (cancelled || controller.signal.aborted || cursorMs >= endMs) break;

        let page: CandleBar[];
        try {
          page = await fetchKlines(
            sym,
            params.fallbackTimeframe,
            endMs,
            FALLBACK_PAGE_LIMIT,
            cursorMs,
            controller.signal,
          );
        } catch {
          break;
        }
        if (cancelled || controller.signal.aborted || page.length === 0) break;

        for (let i = 0; i < page.length; i += 1) {
          if (page[i].time > lastTime) {
            collected.push(page[i]);
            lastTime = page[i].time;
          }
        }

        if (page.length < FALLBACK_PAGE_LIMIT) break;
        const nextCursorMs =
          (page[page.length - 1].time + fallbackTfSec) * 1000;
        if (nextCursorMs <= cursorMs) break;
        cursorMs = nextCursorMs;

        await delayAbortable(FALLBACK_PAGE_DELAY_MS, controller.signal);
      }

      if (cancelled || controller.signal.aborted || collected.length === 0) {
        return;
      }

      fallbackCacheRef.current = {
        key: cacheKey,
        startSec: earliestPeriodStartSec,
        endSec: retentionFloorSec,
        bars: collected,
      };
      setFallbackBars(collected);
    };

    void loadFallback();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    sym,
    params.useKlineFallback,
    params.fallbackTimeframe,
    earliestPeriodStartSec,
    fallbackTfSec,
    nowMinuteSec,
  ]);

  const activeFeed = feed && feed.symbol === sym ? feed : null;
  return {
    bars,
    fallbackBars: params.useKlineFallback ? fallbackBars : [],
    fallbackTimeframeSec: fallbackTfSec,
    nowSec: nowMinuteSec,
    version,
    spec,
    baseTick,
    feed: activeFeed,
  };
}
