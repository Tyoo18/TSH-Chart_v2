import type { OiPeriod, OiPoint } from "./types";

const DB_NAME = "tsh_chart_v2_open_interest";
const DB_VERSION = 1;
const STORE_NAME = "points";
const INDEX_SYM_PERIOD = "by_sym_period";

interface StoredOiRecord {
  symbol: string;
  period: OiPeriod;
  time: number;
  contracts: number;
  valueUsdt: number | null;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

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
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, {
            keyPath: ["symbol", "period", "time"],
          });
          store.createIndex(INDEX_SYM_PERIOD, ["symbol", "period"], {
            unique: false,
          });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function loadOiPointsFromCache(
  symbol: string,
  period: OiPeriod,
): Promise<OiPoint[]> {
  const db = await openDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index(INDEX_SYM_PERIOD);
      const req = index.getAll(IDBKeyRange.only([symbol.toUpperCase(), period]));

      req.onsuccess = () => {
        const rows = (req.result ?? []) as StoredOiRecord[];
        const points: OiPoint[] = rows.map((r) => ({
          time: r.time,
          contracts: r.contracts,
          valueUsdt: r.valueUsdt,
        }));
        points.sort((a, b) => a.time - b.time);
        resolve(points);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveOiPointsToCache(
  symbol: string,
  period: OiPeriod,
  points: OiPoint[],
): Promise<void> {
  if (points.length === 0) return;
  const db = await openDb();
  if (!db) return;

  const sym = symbol.toUpperCase();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      for (const p of points) {
        if (p.isLive) continue;
        const record: StoredOiRecord = {
          symbol: sym,
          period,
          time: p.time,
          contracts: p.contracts,
          valueUsdt: p.valueUsdt,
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
