import { useEffect, useState, useSyncExternalStore } from "react";
import type { AggTrade, SymbolSpec } from "../../core/types";
import {
  fetchAggTradesPage,
  getSymbolSpec,
  subscribeAggTradeStream,
} from "../../data/binance";
import {
  addTradesToCache,
  BACKFILL_WINDOW_MS,
  buildCombinedTrades,
  getOrCreateSymbolCache,
  hydrateSymbolCache,
  MAX_MEM_NOTABLE_TRADES,
  mergeCoverageRanges,
  notifyBigTradesCache,
  persistNotableAndCoverage,
  resolveUncoveredSegment,
  type CoverageRange,
} from "./bigTradesCache";

const PAGE_LIMIT = 1000;
const MAX_PAGES_PER_WINDOW = 30;
const BACKFILL_DELAY_MS = 220;
const ERROR_RETRY_DELAY_MS = 1500;
const BACKOFF_429_MS = 15_000;
const BACKOFF_418_MS = 60_000;
const BACKOFF_POLL_MS = 800;
const MAX_CONSECUTIVE_ERRORS = 4;
const WINDOWS_PER_FLUSH = 3;
const LIVE_FLUSH_INTERVAL_MS = 250;
const LIVE_PERSIST_INTERVAL_MS = 10_000;
const COMPLETED_WINDOW_SAFETY_MS = 60_000;
const DEFAULT_SPEC: SymbolSpec = { tickSize: 0.01, precision: 2 };

export interface BigTradesFeedMeta {
  symbol: string;
  notableCount: number;
  oldestTime: number | null;
  cursorTime: number | null;
  targetStartMs: number;
  backfilling: boolean;
  reachedTarget: boolean;
  exhausted: boolean;
  capped: boolean;
  backoffUntil: number;
  stoppedByError: boolean;
}

const metaBySymbol = new Map<string, BigTradesFeedMeta>();
const metaListeners = new Set<() => void>();
const retryListeners = new Map<string, Set<() => void>>();
let sharedBackoffUntil = 0;

const EMPTY_META: BigTradesFeedMeta = {
  symbol: "",
  notableCount: 0,
  oldestTime: null,
  cursorTime: null,
  targetStartMs: 0,
  backfilling: false,
  reachedTarget: false,
  exhausted: false,
  capped: false,
  backoffUntil: 0,
  stoppedByError: false,
};

function notifyMeta() {
  metaListeners.forEach((fn) => fn());
}

function setFeedMeta(symbol: string, meta: BigTradesFeedMeta) {
  metaBySymbol.set(symbol, meta);
  notifyMeta();
}

export function requestRetryBigTrades(symbol: string): void {
  const sym = symbol.toUpperCase();
  const listeners = retryListeners.get(sym);
  if (!listeners) return;
  listeners.forEach((fn) => fn());
}

export function useBigTradesFeedMeta(symbol: string): BigTradesFeedMeta {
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

export interface UseBigTradesFeedResult {
  trades: AggTrade[];
  spec: SymbolSpec;
}

export function useBigTradesFeed(
  symbol: string,
  targetStartMs: number,
): UseBigTradesFeedResult {
  const sym = symbol.toUpperCase();
  const [trades, setTrades] = useState<AggTrade[]>(() =>
    buildCombinedTrades(getOrCreateSymbolCache(sym)),
  );
  const [spec, setSpec] = useState<SymbolSpec>(DEFAULT_SPEC);
  const [retrySeq, setRetrySeq] = useState(0);

  useEffect(() => {
    let set = retryListeners.get(sym);
    if (!set) {
      set = new Set();
      retryListeners.set(sym, set);
    }
    const trigger = () => setRetrySeq((n) => n + 1);
    set.add(trigger);
    return () => {
      set?.delete(trigger);
      if (set && set.size === 0) {
        retryListeners.delete(sym);
      }
    };
  }, [sym]);

  useEffect(() => {
    let cancelled = false;
    let liveDirty = false;
    let coverageDirty = false;
    let cacheNotifyDirty = false;
    const controller = new AbortController();
    const cache = getOrCreateSymbolCache(sym);
    const pendingLive: AggTrade[] = [];
    const pendingPersistNotable: AggTrade[] = [];
    let isReadyForLive = false;
    let exhausted = false;
    let capped = false;
    let stoppedByError = false;

    const enqueuePersist = (items: AggTrade[]) => {
      for (let i = 0; i < items.length; i += 1) {
        pendingPersistNotable.push(items[i]);
      }
    };

    const ingest = (items: AggTrade[], includeInRaw: boolean) => {
      const prevCoverage = cache.coverage;
      const added = addTradesToCache(cache, items, includeInRaw);
      if (cache.coverage !== prevCoverage) {
        coverageDirty = true;
      }
      if (added.length > 0) {
        enqueuePersist(added);
        cacheNotifyDirty = true;
      } else if (includeInRaw && items.length > 0) {
        cacheNotifyDirty = true;
      }
    };

    const pushMeta = (backfilling: boolean, cursorTime: number | null) => {
      const oldest =
        cache.notable[0]?.time ??
        (cache.lowestTime > 0 ? cache.lowestTime : null);
      const reachedTarget =
        cache.coverage.some(
          (r) =>
            r.fromTime <= targetStartMs + 1000 &&
            r.toTime >= Date.now() - BACKFILL_WINDOW_MS,
        ) ||
        (oldest !== null && oldest <= targetStartMs);

      setFeedMeta(sym, {
        symbol: sym,
        notableCount: cache.notable.length,
        oldestTime: oldest,
        cursorTime,
        targetStartMs,
        backfilling,
        reachedTarget,
        exhausted,
        capped,
        backoffUntil: sharedBackoffUntil,
        stoppedByError,
      });
    };

    const flushUi = (backfilling: boolean, cursorTime: number | null) => {
      if (cancelled) return;
      liveDirty = false;
      setTrades(buildCombinedTrades(cache));
      pushMeta(backfilling, cursorTime);
      if (cacheNotifyDirty) {
        cacheNotifyDirty = false;
        notifyBigTradesCache(sym);
      }
    };

    const flushPersist = () => {
      if (pendingPersistNotable.length === 0 && !coverageDirty) {
        return;
      }
      const batch = pendingPersistNotable.splice(
        0,
        pendingPersistNotable.length,
      );
      coverageDirty = false;
      persistNotableAndCoverage(sym, batch, cache.coverage);
    };

    const waitOutBackoff = async (
      cursorTime: number | null,
    ): Promise<boolean> => {
      while (
        !cancelled &&
        !controller.signal.aborted &&
        Date.now() < sharedBackoffUntil
      ) {
        pushMeta(true, cursorTime);
        const ok = await waitMs(BACKOFF_POLL_MS, controller.signal);
        if (!ok) return false;
      }
      return !cancelled && !controller.signal.aborted;
    };

    const runPipeline = async () => {
      try {
        const nextSpec = await getSymbolSpec(sym);
        if (cancelled) return;
        setSpec(nextSpec);
      } catch {
        // Keep fallback spec
      }

      await hydrateSymbolCache(sym);
      if (cancelled || controller.signal.aborted) return;

      if (cache.notable.length > 0) {
        flushUi(true, null);
      } else {
        pushMeta(true, null);
      }

      let cursorEndMs = Date.now() - COMPLETED_WINDOW_SAFETY_MS;
      try {
        const latest = await fetchAggTradesPage(
          sym,
          { limit: PAGE_LIMIT },
          controller.signal,
        );
        if (cancelled || controller.signal.aborted) return;

        if (latest.length > 0) {
          ingest(latest, true);
          cursorEndMs = latest[0].time - 1;
        }
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        registerBackoff(getErrorStatus(err));
      }

      if (pendingLive.length > 0) {
        const sortedLive = pendingLive
          .splice(0, pendingLive.length)
          .sort((a, b) => a.id - b.id);
        ingest(sortedLive, true);
      }
      isReadyForLive = true;
      flushUi(cursorEndMs > targetStartMs, cursorEndMs);
      flushPersist();

      let windowsSinceFlush = 0;
      let consecutiveErrors = 0;

      while (
        !cancelled &&
        !controller.signal.aborted &&
        cursorEndMs > targetStartMs
      ) {
        if (
          cache.notable.length >= MAX_MEM_NOTABLE_TRADES &&
          (cache.notable[0]?.time ?? 0) > targetStartMs
        ) {
          capped = true;
          break;
        }

        const winStartMs = Math.max(
          targetStartMs,
          cursorEndMs - BACKFILL_WINDOW_MS,
        );
        const segment = resolveUncoveredSegment(
          cache.coverage,
          winStartMs,
          cursorEndMs,
        );
        if (segment.action === "skip") {
          cursorEndMs = segment.nextCursorEnd;
          continue;
        }

        const backoffOk = await waitOutBackoff(segment.to);
        if (!backoffOk) break;

        const pacedOk = await waitMs(BACKFILL_DELAY_MS, controller.signal);
        if (!pacedOk) break;

        let firstPage: AggTrade[];
        try {
          firstPage = await fetchAggTradesPage(
            sym,
            {
              startTime: segment.from,
              endTime: segment.to,
              limit: PAGE_LIMIT,
            },
            controller.signal,
          );
          if (cancelled || controller.signal.aborted) break;
          consecutiveErrors = 0;
        } catch (err) {
          if (cancelled || controller.signal.aborted) break;
          const status = getErrorStatus(err);
          consecutiveErrors += 1;
          if (status === 429 || status === 418) {
            registerBackoff(status);
          } else {
            await waitMs(ERROR_RETRY_DELAY_MS, controller.signal);
          }
          if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
            stoppedByError = true;
            break;
          }
          continue;
        }

        if (firstPage.length === 0) {
          if (segment.to < Date.now() - COMPLETED_WINDOW_SAFETY_MS) {
            cache.coverage = mergeCoverageRanges(
              cache.coverage.concat([
                { fromTime: segment.from, toTime: segment.to },
              ]),
            );
            coverageDirty = true;
          }
          cursorEndMs = segment.from - 1;
          windowsSinceFlush += 1;
          if (windowsSinceFlush >= WINDOWS_PER_FLUSH) {
            windowsSinceFlush = 0;
            flushUi(true, cursorEndMs);
            flushPersist();
          }
          continue;
        }

        const windowTrades: AggTrade[] = [];
        for (let i = 0; i < firstPage.length; i += 1) {
          if (firstPage[i].time <= segment.to) {
            windowTrades.push(firstPage[i]);
          }
        }

        let lastId = firstPage[firstPage.length - 1].id;
        let lastTime = firstPage[firstPage.length - 1].time;
        let completedWindow =
          firstPage.length < PAGE_LIMIT || lastTime >= segment.to;
        let innerFailed = false;

        for (
          let pageIdx = 1;
          pageIdx < MAX_PAGES_PER_WINDOW &&
          !completedWindow &&
          !cancelled &&
          !controller.signal.aborted;
          pageIdx += 1
        ) {
          const okBackoff = await waitOutBackoff(segment.to);
          if (!okBackoff) break;

          const okDelay = await waitMs(BACKFILL_DELAY_MS, controller.signal);
          if (!okDelay) break;

          try {
            const batch = await fetchAggTradesPage(
              sym,
              { fromId: lastId + 1, limit: PAGE_LIMIT },
              controller.signal,
            );
            if (cancelled || controller.signal.aborted) break;

            if (batch.length === 0 || batch[batch.length - 1].id <= lastId) {
              completedWindow = true;
              break;
            }

            for (let i = 0; i < batch.length; i += 1) {
              if (batch[i].time <= segment.to) {
                windowTrades.push(batch[i]);
              }
            }

            lastId = batch[batch.length - 1].id;
            lastTime = batch[batch.length - 1].time;
            if (batch.length < PAGE_LIMIT || lastTime >= segment.to) {
              completedWindow = true;
            }
            consecutiveErrors = 0;
          } catch (err) {
            if (cancelled || controller.signal.aborted) break;
            const status = getErrorStatus(err);
            consecutiveErrors += 1;
            if (status === 429 || status === 418) {
              registerBackoff(status);
              pageIdx -= 1;
            } else {
              await waitMs(ERROR_RETRY_DELAY_MS, controller.signal);
            }
            if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
              innerFailed = true;
              stoppedByError = true;
              break;
            }
          }
        }

        if (windowTrades.length > 0) {
          ingest(windowTrades, false);
        }

        const safeCutoff = Date.now() - COMPLETED_WINDOW_SAFETY_MS;
        const coveredTo = completedWindow
          ? segment.to
          : Math.min(lastTime, segment.to);
        if (coveredTo >= segment.from && coveredTo < safeCutoff) {
          const nextRange: CoverageRange = {
            fromTime: segment.from,
            toTime: coveredTo,
          };
          cache.coverage = mergeCoverageRanges(
            cache.coverage.concat([nextRange]),
          );
          coverageDirty = true;
        }

        if (innerFailed) {
          break;
        }

        cursorEndMs = segment.from - 1;
        windowsSinceFlush += 1;
        if (windowsSinceFlush >= WINDOWS_PER_FLUSH) {
          windowsSinceFlush = 0;
          flushUi(true, cursorEndMs);
          flushPersist();
        }
      }

      if (cursorEndMs <= targetStartMs) {
        exhausted = false;
      }
      flushPersist();
      flushUi(false, null);
    };

    const unsubscribe = subscribeAggTradeStream(sym, {
      onTrade: (trade) => {
        if (cancelled) return;
        if (!isReadyForLive) {
          pendingLive.push(trade);
          if (pendingLive.length > PAGE_LIMIT * 2) {
            pendingLive.splice(0, pendingLive.length - PAGE_LIMIT);
          }
          return;
        }
        if (trade.id <= cache.highestId) return;
        ingest([trade], true);
        liveDirty = true;
      },
      onStatus: () => {
        // Status koneksi sudah ditangani feed utama chart
      },
      onReconnect: () => {
        if (cancelled) return;
        void fetchAggTradesPage(sym, { limit: PAGE_LIMIT }, controller.signal)
          .then((recent) => {
            if (cancelled || recent.length === 0) return;
            ingest(recent, true);
            flushPersist();
            flushUi(false, null);
          })
          .catch(() => {
            // Abaikan error sementara saat reconnect
          });
      },
    });

    const handlePageHide = () => {
      flushPersist();
    };
    window.addEventListener("pagehide", handlePageHide);

    void runPipeline();

    const flushTimer = window.setInterval(() => {
      if (liveDirty) {
        const meta = metaBySymbol.get(sym);
        flushUi(meta?.backfilling ?? false, meta?.cursorTime ?? null);
      }
    }, LIVE_FLUSH_INTERVAL_MS);

    const persistTimer = window.setInterval(() => {
      flushPersist();
    }, LIVE_PERSIST_INTERVAL_MS);

    return () => {
      cancelled = true;
      controller.abort();
      window.removeEventListener("pagehide", handlePageHide);
      window.clearInterval(flushTimer);
      window.clearInterval(persistTimer);
      unsubscribe();
      flushPersist();
    };
  }, [sym, targetStartMs, retrySeq]);

  return { trades, spec };
}
