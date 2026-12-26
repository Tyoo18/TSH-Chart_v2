import type { WallTrailSnapshot } from "./types";

const DB_NAME = "tsh_chart_v2_wall_heatmap";
const DB_VERSION = 1;
const STORE_TRAILS = "trails";

export interface PersistedWallTrailRecord {
  symbol: string;
  snapshots: WallTrailSnapshot[];
  lastSampleMs: number;
  latestTickStep: number;
  latestThresholdUsdt: number;
  latestTimeSec: number;
  updatedAtMs: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let writeChain: Promise<void> = Promise.resolve();

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_TRAILS)) {
            db.createObjectStore(STORE_TRAILS, { keyPath: "symbol" });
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
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

export async function loadWallTrailFromCache(
  symbol: string,
): Promise<PersistedWallTrailRecord | null> {
  const db = await openDb();
  if (!db) return null;
  const key = symbol.toUpperCase();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_TRAILS, "readonly");
      const req = tx.objectStore(STORE_TRAILS).get(key);
      req.onsuccess = () => {
        const result = req.result as PersistedWallTrailRecord | undefined;
        if (!result || !Array.isArray(result.snapshots)) {
          resolve(null);
          return;
        }
        resolve(result);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function saveWallTrailToCache(record: PersistedWallTrailRecord): void {
  writeChain = writeChain
    .then(async () => {
      const db = await openDb();
      if (!db) return;
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_TRAILS, "readwrite");
          tx.objectStore(STORE_TRAILS).put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    })
    .catch(() => {
      // Ignore storage failures (private mode / quota)
    });
}

export function deleteWallTrailFromCache(symbol: string): void {
  const key = symbol.toUpperCase();
  writeChain = writeChain
    .then(async () => {
      const db = await openDb();
      if (!db) return;
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_TRAILS, "readwrite");
          tx.objectStore(STORE_TRAILS).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    })
    .catch(() => {
      // Ignore storage failures
    });
}
