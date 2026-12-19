import type { AggTrade } from "../../core/types";

export const NOTABLE_RETENTION_MS = 30 * 86_400_000;
export const MAX_MEM_NOTABLE_TRADES = 50_000;
export const MAX_MEM_RAW_TRADES = 20_000;
export const BACKFILL_WINDOW_MS = 20 * 60_000;

const DB_NAME = "tsh_chart_v2_big_trades";
const DB_VERSION = 1;
const STORE_BUCKETS = "buckets";
const STORE_COVERAGE = "coverage";
const MAX_CACHED_SYMBOLS = 3;

export interface CoverageRange {
  fromTime: number;
  toTime: number;
}

export interface SymbolTradeCache {
  symbol: string;
  hydrated: boolean;
  notable: AggTrade[];
  raw: AggTrade[];
  coverage: CoverageRange[];
  highestId: number;
  lowestTime: number;
}

interface BucketRecord {
  key: string;
  symbol: string;
  bucketStartMs: number;
  trades: AggTrade[];
}

interface CoverageRecord {
  symbol: string;
  ranges: CoverageRange[];
}

const memoryCaches = new Map<string, SymbolTradeCache>();
const cacheListeners = new Map<string, Set<() => void>>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let persistChain: Promise<void> = Promise.resolve();

export function getNotableMinUsd(symbol: string): number {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) return 50_000;
  if (sym.startsWith("ETH") || sym.startsWith("SOL") || sym.startsWith("XAU")) {
    return 25_000;
  }
  return 10_000;
}

export function notifyBigTradesCache(symbol: string): void {
  const listeners = cacheListeners.get(symbol.toUpperCase());
  if (!listeners) return;
  listeners.forEach((fn) => fn());
}

export function subscribeBigTradesCache(
  symbol: string,
  listener: () => void,
): () => void {
  const sym = symbol.toUpperCase();
  let set = cacheListeners.get(sym);
  if (!set) {
    set = new Set();
    cacheListeners.set(sym, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      cacheListeners.delete(sym);
    }
  };
}

export function getCachedTradesDesc(
  symbol: string,
  matcher: (trade: AggTrade) => boolean,
  limit: number,
): AggTrade[] {
  const cache = memoryCaches.get(symbol.toUpperCase());
  if (!cache || limit <= 0) return [];

  const out: AggTrade[] = [];
  let i = cache.notable.length - 1;
  let j = cache.raw.length - 1;

  while ((i >= 0 || j >= 0) && out.length < limit) {
    let candidate: AggTrade;
    if (i >= 0 && j >= 0) {
      const n = cache.notable[i];
      const r = cache.raw[j];
      if (n.id > r.id) {
        candidate = n;
        i -= 1;
      } else if (r.id > n.id) {
        candidate = r;
        j -= 1;
      } else {
        candidate = n;
        i -= 1;
        j -= 1;
      }
    } else if (i >= 0) {
      candidate = cache.notable[i];
      i -= 1;
    } else {
      candidate = cache.raw[j];
      j -= 1;
    }

    if (matcher(candidate)) {
      out.push(candidate);
    }
  }

  return out;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_BUCKETS)) {
          const buckets = db.createObjectStore(STORE_BUCKETS, {
            keyPath: "key",
          });
          buckets.createIndex("by_symbol", "symbol", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_COVERAGE)) {
          db.createObjectStore(STORE_COVERAGE, { keyPath: "symbol" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function makeBucketKey(symbol: string, bucketStartMs: number): string {
  return `${symbol}:${bucketStartMs}`;
}

function hasTradeId(sortedAsc: AggTrade[], id: number): boolean {
  let lo = 0;
  let hi = sortedAsc.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const midId = sortedAsc[mid].id;
    if (midId === id) return true;
    if (midId < id) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return false;
}

export function getOrCreateSymbolCache(symbol: string): SymbolTradeCache {
  const sym = symbol.toUpperCase();
  const existing = memoryCaches.get(sym);
  if (existing) {
    memoryCaches.delete(sym);
    memoryCaches.set(sym, existing);
    return existing;
  }

  const created: SymbolTradeCache = {
    symbol: sym,
    hydrated: false,
    notable: [],
    raw: [],
    coverage: [],
    highestId: 0,
    lowestTime: 0,
  };
  memoryCaches.set(sym, created);

  while (memoryCaches.size > MAX_CACHED_SYMBOLS) {
    const oldestKey = memoryCaches.keys().next().value;
    if (!oldestKey) break;
    memoryCaches.delete(oldestKey);
  }
  return created;
}

export function mergeCoverageRanges(ranges: CoverageRange[]): CoverageRange[] {
  if (ranges.length <= 1) return ranges.slice();
  const sorted = ranges
    .filter(
      (r) =>
        Number.isFinite(r.fromTime) &&
        Number.isFinite(r.toTime) &&
        r.toTime >= r.fromTime,
    )
    .sort((a, b) => a.fromTime - b.fromTime);
  if (sorted.length === 0) return [];

  const merged: CoverageRange[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    const prev = merged[merged.length - 1];
    if (cur.fromTime <= prev.toTime + 1000) {
      if (cur.toTime > prev.toTime) prev.toTime = cur.toTime;
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

export function clampCoverageToMinTime(
  ranges: CoverageRange[],
  minTime: number,
): CoverageRange[] {
  const kept: CoverageRange[] = [];
  for (let i = 0; i < ranges.length; i += 1) {
    const r = ranges[i];
    if (r.toTime < minTime) continue;
    kept.push({
      fromTime: Math.max(r.fromTime, minTime),
      toTime: r.toTime,
    });
  }
  return mergeCoverageRanges(kept);
}

export function mergeSortedTradesById(
  a: AggTrade[],
  b: AggTrade[],
): AggTrade[] {
  if (a.length === 0) return b.slice();
  if (b.length === 0) return a.slice();

  const out: AggTrade[] = [];
  let i = 0;
  let j = 0;

  while (i < a.length && j < b.length) {
    if (a[i].id < b[j].id) {
      out.push(a[i]);
      i += 1;
    } else if (a[i].id > b[j].id) {
      out.push(b[j]);
      j += 1;
    } else {
      out.push(a[i]);
      i += 1;
      j += 1;
    }
  }

  while (i < a.length) {
    out.push(a[i]);
    i += 1;
  }
  while (j < b.length) {
    out.push(b[j]);
    j += 1;
  }
  return out;
}

export function addTradesToCache(
  cache: SymbolTradeCache,
  incomingAsc: AggTrade[],
  includeInRaw: boolean,
): AggTrade[] {
  if (incomingAsc.length === 0) return [];

  const minUsd = getNotableMinUsd(cache.symbol);
  const notableIncoming: AggTrade[] = [];
  const newlyAddedNotable: AggTrade[] = [];
  let prevId = -1;

  for (let i = 0; i < incomingAsc.length; i += 1) {
    const t = incomingAsc[i];
    if (t.id > cache.highestId) {
      cache.highestId = t.id;
    }
    if (t.notional >= minUsd && t.id !== prevId) {
      prevId = t.id;
      notableIncoming.push(t);
      if (!hasTradeId(cache.notable, t.id)) {
        newlyAddedNotable.push(t);
      }
    }
  }

  if (notableIncoming.length > 0) {
    let merged = mergeSortedTradesById(cache.notable, notableIncoming);
    if (merged.length > MAX_MEM_NOTABLE_TRADES) {
      merged = merged.slice(merged.length - MAX_MEM_NOTABLE_TRADES);
      const minTime = merged[0]?.time ?? 0;
      cache.coverage = clampCoverageToMinTime(cache.coverage, minTime);
    }
    cache.notable = merged;
  }

  if (includeInRaw) {
    let mergedRaw = mergeSortedTradesById(cache.raw, incomingAsc);
    if (mergedRaw.length > MAX_MEM_RAW_TRADES) {
      mergedRaw = mergedRaw.slice(mergedRaw.length - MAX_MEM_RAW_TRADES);
    }
    cache.raw = mergedRaw;
  }

  const oldestNotable = cache.notable[0]?.time ?? 0;
  const oldestRaw = cache.raw[0]?.time ?? 0;
  if (oldestNotable > 0 && oldestRaw > 0) {
    cache.lowestTime = Math.min(oldestNotable, oldestRaw);
  } else {
    cache.lowestTime = oldestNotable || oldestRaw;
  }

  return newlyAddedNotable;
}

export function buildCombinedTrades(cache: SymbolTradeCache): AggTrade[] {
  return mergeSortedTradesById(cache.notable, cache.raw);
}

export function resolveUncoveredSegment(
  ranges: CoverageRange[],
  winStartMs: number,
  cursorEndMs: number,
):
  | { action: "skip"; nextCursorEnd: number }
  | { action: "fetch"; from: number; to: number } {
  let effectiveStart = winStartMs;

  for (let i = 0; i < ranges.length; i += 1) {
    const r = ranges[i];
    if (r.fromTime <= effectiveStart && r.toTime >= cursorEndMs) {
      return { action: "skip", nextCursorEnd: r.fromTime - 1 };
    }
    if (
      r.fromTime > effectiveStart &&
      r.fromTime <= cursorEndMs &&
      r.toTime >= cursorEndMs
    ) {
      return { action: "skip", nextCursorEnd: r.fromTime - 1 };
    }
    if (
      r.fromTime <= effectiveStart &&
      r.toTime >= effectiveStart &&
      r.toTime < cursorEndMs
    ) {
      effectiveStart = r.toTime + 1;
    }
  }

  if (effectiveStart >= cursorEndMs) {
    return { action: "skip", nextCursorEnd: winStartMs - 1 };
  }
  return { action: "fetch", from: effectiveStart, to: cursorEndMs };
}

export async function hydrateSymbolCache(
  symbol: string,
): Promise<SymbolTradeCache> {
  const sym = symbol.toUpperCase();
  const cache = getOrCreateSymbolCache(sym);
  if (cache.hydrated) return cache;

  const db = await openDb();
  if (!db) {
    cache.hydrated = true;
    return cache;
  }

  const cutoffMs = Date.now() - NOTABLE_RETENTION_MS;
  const minUsd = getNotableMinUsd(sym);

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_BUCKETS, STORE_COVERAGE], "readwrite");
      const bucketStore = tx.objectStore(STORE_BUCKETS);
      const coverageStore = tx.objectStore(STORE_COVERAGE);
      const index = bucketStore.index("by_symbol");
      const loadedTrades: AggTrade[] = [];

      const cursorReq = index.openCursor(IDBKeyRange.only(sym));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const record = cursor.value as BucketRecord;
        if (record.bucketStartMs + BACKFILL_WINDOW_MS < cutoffMs) {
          cursor.delete();
        } else if (Array.isArray(record.trades)) {
          const kept = record.trades.filter((t) => t.notional >= minUsd);
          if (kept.length === 0) {
            cursor.delete();
          } else {
            if (kept.length < record.trades.length) {
              cursor.update({ ...record, trades: kept });
            }
            for (let i = 0; i < kept.length; i += 1) {
              loadedTrades.push(kept[i]);
            }
          }
        }
        cursor.continue();
      };

      let loadedRanges: CoverageRange[] = [];
      const covReq = coverageStore.get(sym);
      covReq.onsuccess = () => {
        const rec = covReq.result as CoverageRecord | undefined;
        if (rec && Array.isArray(rec.ranges)) {
          loadedRanges = clampCoverageToMinTime(rec.ranges, cutoffMs);
        }
      };

      tx.oncomplete = () => {
        if (loadedTrades.length > 0) {
          loadedTrades.sort((a, b) => a.id - b.id);
          addTradesToCache(cache, loadedTrades, false);
        }
        if (loadedRanges.length > 0) {
          const minMemTime =
            cache.notable.length >= MAX_MEM_NOTABLE_TRADES
              ? (cache.notable[0]?.time ?? cutoffMs)
              : cutoffMs;
          cache.coverage = clampCoverageToMinTime(
            mergeCoverageRanges(cache.coverage.concat(loadedRanges)),
            minMemTime,
          );
        }
        cache.hydrated = true;
        if (loadedTrades.length > 0) {
          notifyBigTradesCache(sym);
        }
        resolve();
      };
      tx.onerror = () => {
        cache.hydrated = true;
        resolve();
      };
    } catch {
      cache.hydrated = true;
      resolve();
    }
  });

  return cache;
}

export function persistNotableAndCoverage(
  symbol: string,
  notableTrades: AggTrade[],
  coverageRanges: CoverageRange[],
): void {
  const sym = symbol.toUpperCase();
  const minUsd = getNotableMinUsd(sym);
  const grouped = new Map<number, AggTrade[]>();

  for (let i = 0; i < notableTrades.length; i += 1) {
    const t = notableTrades[i];
    if (t.notional < minUsd) continue;
    const bucketStartMs =
      Math.floor(t.time / BACKFILL_WINDOW_MS) * BACKFILL_WINDOW_MS;
    let list = grouped.get(bucketStartMs);
    if (!list) {
      list = [];
      grouped.set(bucketStartMs, list);
    }
    list.push(t);
  }

  const snapshotRanges = coverageRanges.slice();

  persistChain = persistChain
    .then(async () => {
      const db = await openDb();
      if (!db) return;

      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(
            [STORE_BUCKETS, STORE_COVERAGE],
            "readwrite",
          );
          const bucketStore = tx.objectStore(STORE_BUCKETS);
          const coverageStore = tx.objectStore(STORE_COVERAGE);

          grouped.forEach((incoming, bucketStartMs) => {
            const key = makeBucketKey(sym, bucketStartMs);
            const getReq = bucketStore.get(key);
            getReq.onsuccess = () => {
              const existing = getReq.result as BucketRecord | undefined;
              const prevTrades = Array.isArray(existing?.trades)
                ? existing.trades.filter((t) => t.notional >= minUsd)
                : [];
              const merged = mergeSortedTradesById(
                prevTrades.slice().sort((a, b) => a.id - b.id),
                incoming.slice().sort((a, b) => a.id - b.id),
              );
              const nextRecord: BucketRecord = {
                key,
                symbol: sym,
                bucketStartMs,
                trades: merged,
              };
              bucketStore.put(nextRecord);
            };
          });

          const cutoffMs = Date.now() - NOTABLE_RETENTION_MS;
          const covRecord: CoverageRecord = {
            symbol: sym,
            ranges: clampCoverageToMinTime(snapshotRanges, cutoffMs),
          };
          coverageStore.put(covRecord);

          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    })
    .catch(() => {
      // Abaikan error penyimpanan sementara
    });
}
