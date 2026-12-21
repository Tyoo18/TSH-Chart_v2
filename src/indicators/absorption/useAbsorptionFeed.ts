import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  CandleBar,
  PairSymbol,
  SymbolSpec,
  Timeframe,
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
} from "../../data/orderflowBucketTypes";
import { acquireOrderflowFeed } from "../../data/orderflowFeedCoordinator";
import type { OrderflowFeedHandle } from "../../data/orderflowFeedTypes";
import type { AbsorptionFeedMeta } from "./types";

const PRIMARY_BAR_LIMIT = 500;
const LIVE_FLUSH_INTERVAL_MS = 250;
const SCAN_OLDER_SEC = 6 * 60 * 60;
const DEFAULT_SPEC: SymbolSpec = { tickSize: 0.01, precision: 2 };

const metaBySymbol = new Map<string, AbsorptionFeedMeta>();
const metaListeners = new Set<() => void>();
const scanOlderListeners = new Map<string, Set<() => void>>();
const stopScanListeners = new Map<string, Set<() => void>>();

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

export interface UseAbsorptionFeedResult {
  bars: CandleBar[];
  version: number;
  spec: SymbolSpec;
  baseTick: number;
  feed: OrderflowFeedHandle | null;
  ensureRange: (startSec: number, endSec: number) => void;
}

export function useAbsorptionFeed(
  symbol: PairSymbol,
  timeframe: Timeframe,
): UseAbsorptionFeedResult {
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
    let barList: CandleBar[] = [];
    const controller = new AbortController();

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
        const entries = handle.getEntriesInRange(startSec, nowSec);
        for (let i = 0; i < entries.length; i += 1) {
          tradeCount += entries[i].tradeCount;
        }
      }

      updateAbsorptionMeta(sym, {
        tradeCount,
        minuteCount: fm.minuteCount,
        oldestTimeMs: fm.oldestTimeMs,
        barCount: barList.length,
        scanning: fm.scanning || !fm.hydrated,
        reachedChartStart,
        backoffUntil: fm.backoffUntil,
        stoppedByError: fm.stoppedByError,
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

    handle = acquireOrderflowFeed(sym, () => {
      if (cancelled) return;
      feedDirty = true;
      flush();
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

      barList = klines;
      barsDirty = true;

      if (handle && klines.length > 0 && !hasVisibleRangeRef.current) {
        handle.ensureRange(klines[0].time, Math.floor(getServerNowMs() / 1000));
      }

      flush();
    };

    const onScanOlder = () => {
      if (cancelled || !handle) return;
      handle.requestOlder(SCAN_OLDER_SEC);
    };
    const onStopScan = () => {
      handle?.pause();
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

    const timer = window.setInterval(() => {
      if (barsDirty || feedDirty) {
        flush();
      }
    }, LIVE_FLUSH_INTERVAL_MS);

    void runInit();

    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(timer);
      unsubscribeKline();
      scanSet?.delete(onScanOlder);
      if (scanSet && scanSet.size === 0) scanOlderListeners.delete(sym);
      stopSet?.delete(onStopScan);
      if (stopSet && stopSet.size === 0) stopScanListeners.delete(sym);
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
