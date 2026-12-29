import {
  BUCKET_STRIDE,
  ORDERFLOW_DB_NAME,
  ORDERFLOW_DB_VERSION,
  ORDERFLOW_RETENTION_SEC,
  clampCoverageRanges,
  decodeMinuteBuffer,
  floorMinuteFromSec,
  normalizeCoverageRanges,
  type OrderflowCoverageRecord,
  type OrderflowMinuteEntry,
  type OrderflowMinuteRecord,
  type OrderflowStorageStats,
} from "./orderflowBucketTypes";

const STORE_MINUTES = "minutes";
const STORE_COVERAGE = "coverage";
const INDEX_MINUTE = "by_minute";
const MAX_MINUTE_SEC = 9_999_999_999;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(ORDERFLOW_DB_NAME, ORDERFLOW_DB_VERSION);

      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_MINUTES)) {
          const minutes = db.createObjectStore(STORE_MINUTES, {
            keyPath: ["symbol", "minuteSec"],
          });
          minutes.createIndex(INDEX_MINUTE, "minuteSec", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_COVERAGE)) {
          db.createObjectStore(STORE_COVERAGE, { keyPath: "symbol" });
        }
      };

      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };

      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function toOwnedArrayBuffer(arr: Float64Array): ArrayBuffer {
  const usableBytes =
    arr.byteLength - (arr.byteLength % Float64Array.BYTES_PER_ELEMENT);
  if (
    arr.byteOffset === 0 &&
    usableBytes === arr.buffer.byteLength &&
    arr.buffer instanceof ArrayBuffer
  ) {
    return arr.buffer;
  }
  const copy = new ArrayBuffer(usableBytes);
  new Uint8Array(copy).set(
    new Uint8Array(arr.buffer, arr.byteOffset, usableBytes),
  );
  return copy;
}

function recordToEntry(record: OrderflowMinuteRecord): OrderflowMinuteEntry {
  return {
    minuteSec: record.minuteSec,
    baseTick: record.baseTick,
    tradeCount: record.tradeCount,
    minTradeId: record.minTradeId,
    maxTradeId: record.maxTradeId,
    idRanges: Array.isArray(record.idRanges)
      ? record.idRanges.map((r) => ({ start: r.start, end: r.end }))
      : undefined,
    data: decodeMinuteBuffer(record.data),
    updatedAt: record.updatedAt,
  };
}

function normalizeSymbolKey(symbol: string): string {
  return symbol.trim().toUpperCase();
}

export async function loadOrderflowMinuteRange(
  symbol: string,
  startSec: number,
  endSec: number,
): Promise<OrderflowMinuteEntry[]> {
  const db = await openDb();
  if (!db) return [];

  const sym = normalizeSymbolKey(symbol);
  const startMin = floorMinuteFromSec(startSec);
  const endMin = floorMinuteFromSec(endSec);
  if (endMin < startMin) return [];

  return new Promise<OrderflowMinuteEntry[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_MINUTES, "readonly");
      const store = tx.objectStore(STORE_MINUTES);
      const range = IDBKeyRange.bound([sym, startMin], [sym, endMin]);
      const req = store.getAll(range);

      req.onsuccess = () => {
        const rows = Array.isArray(req.result)
          ? (req.result as OrderflowMinuteRecord[])
          : [];
        resolve(rows.map(recordToEntry));
      };

      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function putOrderflowMinutes(
  symbol: string,
  entries: readonly OrderflowMinuteEntry[],
): Promise<void> {
  if (entries.length === 0) return;

  const db = await openDb();
  if (!db) return;

  const sym = normalizeSymbolKey(symbol);

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_MINUTES, "readwrite");
      const store = tx.objectStore(STORE_MINUTES);

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (!Number.isFinite(entry.minuteSec) || entry.baseTick <= 0) continue;
        if (entry.data.length === 0 && entry.tradeCount === 0) continue;

        const record: OrderflowMinuteRecord = {
          symbol: sym,
          minuteSec: floorMinuteFromSec(entry.minuteSec),
          baseTick: entry.baseTick,
          tradeCount: entry.tradeCount,
          minTradeId: entry.minTradeId,
          maxTradeId: entry.maxTradeId,
          ...(entry.idRanges && entry.idRanges.length > 0
            ? {
                idRanges: entry.idRanges.map((r) => ({
                  start: r.start,
                  end: r.end,
                })),
              }
            : {}),
          data: toOwnedArrayBuffer(entry.data),
          updatedAt: entry.updatedAt,
        };
        store.put(record);
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadOrderflowCoverage(
  symbol: string,
): Promise<OrderflowCoverageRecord | null> {
  const db = await openDb();
  if (!db) return null;

  const sym = normalizeSymbolKey(symbol);

  return new Promise<OrderflowCoverageRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_COVERAGE, "readonly");
      const store = tx.objectStore(STORE_COVERAGE);
      const req = store.get(sym);

      req.onsuccess = () => {
        const row = req.result as OrderflowCoverageRecord | undefined;
        if (!row) {
          resolve(null);
          return;
        }
        resolve({
          ...row,
          ranges: normalizeCoverageRanges(row.ranges),
        });
      };

      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveOrderflowCoverage(
  record: OrderflowCoverageRecord,
): Promise<void> {
  const db = await openDb();
  if (!db) return;

  const normalized: OrderflowCoverageRecord = {
    ...record,
    symbol: normalizeSymbolKey(record.symbol),
    ranges: normalizeCoverageRanges(record.ranges),
  };

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_COVERAGE, "readwrite");
      tx.objectStore(STORE_COVERAGE).put(normalized);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function pruneExpiredOrderflowBuckets(
  nowSec = Math.floor(Date.now() / 1000),
): Promise<number> {
  const db = await openDb();
  if (!db) return 0;

  const cutoffMinSec = floorMinuteFromSec(nowSec - ORDERFLOW_RETENTION_SEC);
  let deletedCount = 0;

  return new Promise<number>((resolve) => {
    try {
      const tx = db.transaction([STORE_MINUTES, STORE_COVERAGE], "readwrite");
      const minutes = tx.objectStore(STORE_MINUTES);
      const byMinute = minutes.index(INDEX_MINUTE);
      const minuteCursorReq = byMinute.openKeyCursor(
        IDBKeyRange.upperBound(cutoffMinSec, true),
      );

      minuteCursorReq.onsuccess = () => {
        const cursor = minuteCursorReq.result;
        if (!cursor) return;
        minutes.delete(cursor.primaryKey);
        deletedCount += 1;
        cursor.continue();
      };

      const coverage = tx.objectStore(STORE_COVERAGE);
      const covCursorReq = coverage.openCursor();

      covCursorReq.onsuccess = () => {
        const cursor = covCursorReq.result;
        if (!cursor) return;
        const row = cursor.value as OrderflowCoverageRecord;
        const nextRanges = clampCoverageRanges(row.ranges, cutoffMinSec);

        if (nextRanges.length === 0) {
          cursor.delete();
        } else if (
          nextRanges.length !== row.ranges.length ||
          nextRanges[0].startSec !== row.ranges[0]?.startSec
        ) {
          cursor.update({
            ...row,
            ranges: nextRanges,
            updatedAt: nowSec * 1000,
          });
        }
        cursor.continue();
      };

      tx.oncomplete = () => resolve(deletedCount);
      tx.onerror = () => resolve(deletedCount);
      tx.onabort = () => resolve(deletedCount);
    } catch {
      resolve(0);
    }
  });
}

export async function getOrderflowStorageStats(
  symbol?: string,
): Promise<OrderflowStorageStats> {
  const empty: OrderflowStorageStats = {
    minuteCount: 0,
    totalLevels: 0,
    payloadBytes: 0,
    oldestMinuteSec: null,
    newestMinuteSec: null,
  };

  const db = await openDb();
  if (!db) return empty;

  const range = symbol
    ? IDBKeyRange.bound(
        [normalizeSymbolKey(symbol), 0],
        [normalizeSymbolKey(symbol), MAX_MINUTE_SEC],
      )
    : undefined;

  return new Promise<OrderflowStorageStats>((resolve) => {
    let minuteCount = 0;
    let totalLevels = 0;
    let payloadBytes = 0;
    let oldestMinuteSec: number | null = null;
    let newestMinuteSec: number | null = null;

    try {
      const tx = db.transaction(STORE_MINUTES, "readonly");
      const req = tx.objectStore(STORE_MINUTES).openCursor(range);

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const row = cursor.value as OrderflowMinuteRecord;
        minuteCount += 1;
        payloadBytes += row.data.byteLength;
        totalLevels += Math.floor(
          row.data.byteLength /
            (BUCKET_STRIDE * Float64Array.BYTES_PER_ELEMENT),
        );
        if (oldestMinuteSec === null || row.minuteSec < oldestMinuteSec) {
          oldestMinuteSec = row.minuteSec;
        }
        if (newestMinuteSec === null || row.minuteSec > newestMinuteSec) {
          newestMinuteSec = row.minuteSec;
        }
        cursor.continue();
      };

      tx.oncomplete = () => {
        resolve({
          minuteCount,
          totalLevels,
          payloadBytes,
          oldestMinuteSec,
          newestMinuteSec,
        });
      };
      tx.onerror = () => resolve(empty);
    } catch {
      resolve(empty);
    }
  });
}

export async function clearOrderflowSymbol(symbol: string): Promise<void> {
  const db = await openDb();
  if (!db) return;

  const sym = normalizeSymbolKey(symbol);

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_MINUTES, STORE_COVERAGE], "readwrite");
      tx.objectStore(STORE_MINUTES).delete(
        IDBKeyRange.bound([sym, 0], [sym, MAX_MINUTE_SEC]),
      );
      tx.objectStore(STORE_COVERAGE).delete(sym);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
