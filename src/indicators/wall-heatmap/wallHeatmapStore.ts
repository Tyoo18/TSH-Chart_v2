import type { DomSyncSnapshot } from "../../panels/dom/domSync";
import type { WallTrailLevel, WallTrailSnapshot } from "./types";
import {
  deleteWallTrailFromCache,
  loadWallTrailFromCache,
  saveWallTrailToCache,
} from "./wallHeatmapCache";

const MAX_SNAPSHOTS_PER_SYMBOL = 1200;
const PERSIST_FLUSH_INTERVAL_MS = 10_000;

interface SymbolTrailState {
  snapshots: WallTrailSnapshot[];
  version: number;
  lastSampleMs: number;
  latestWalls: WallTrailLevel[];
  latestTickStep: number;
  latestThresholdUsdt: number;
  latestTimeSec: number;
  hydrated: boolean;
  hydrating: boolean;
  dirty: boolean;
  lastFlushMs: number;
}

const trails = new Map<string, SymbolTrailState>();
const listeners = new Set<() => void>();
let flushTimerId: number | null = null;
let unloadBound = false;

function notify(): void {
  for (const fn of listeners) fn();
}

function trimSnapshots(
  snapshots: WallTrailSnapshot[],
  cutoffMs: number,
): void {
  while (
    snapshots.length > 0 &&
    (snapshots[0].timestampMs < cutoffMs ||
      snapshots.length > MAX_SNAPSHOTS_PER_SYMBOL)
  ) {
    snapshots.shift();
  }
}

function flushSymbol(sym: string, state: SymbolTrailState): void {
  if (!state.dirty) return;
  state.dirty = false;
  state.lastFlushMs = Date.now();
  saveWallTrailToCache({
    symbol: sym,
    snapshots: state.snapshots.slice(),
    lastSampleMs: state.lastSampleMs,
    latestTickStep: state.latestTickStep,
    latestThresholdUsdt: state.latestThresholdUsdt,
    latestTimeSec: state.latestTimeSec,
    updatedAtMs: state.lastFlushMs,
  });
}

export function flushAllWallTrails(): void {
  for (const [sym, state] of trails.entries()) {
    if (state.dirty) {
      flushSymbol(sym, state);
    }
  }
}

function ensureFlushTimer(): void {
  if (typeof window === "undefined") return;
  if (!unloadBound) {
    unloadBound = true;
    const handleFlush = () => flushAllWallTrails();
    window.addEventListener("pagehide", handleFlush);
    window.addEventListener("beforeunload", handleFlush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        handleFlush();
      }
    });
  }
  if (flushTimerId !== null) return;
  flushTimerId = window.setTimeout(() => {
    flushTimerId = null;
    flushAllWallTrails();
  }, PERSIST_FLUSH_INTERVAL_MS);
}

export function subscribeWallTrail(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getWallTrailState(symbol: string): SymbolTrailState | null {
  return trails.get(symbol.toUpperCase()) ?? null;
}

export function hydrateWallTrail(
  symbol: string,
  historyMinutes: number,
): void {
  const sym = symbol.toUpperCase();
  let state = trails.get(sym);
  if (state && (state.hydrated || state.hydrating)) return;

  if (!state) {
    state = {
      snapshots: [],
      version: 0,
      lastSampleMs: 0,
      latestWalls: [],
      latestTickStep: 1,
      latestThresholdUsdt: 100_000,
      latestTimeSec: 0,
      hydrated: false,
      hydrating: true,
      dirty: false,
      lastFlushMs: 0,
    };
    trails.set(sym, state);
  } else {
    state.hydrating = true;
  }

  void loadWallTrailFromCache(sym).then((record) => {
    const current = trails.get(sym);
    if (!current) return; // Trail was cleared while loading
    current.hydrating = false;
    current.hydrated = true;

    if (!record || record.snapshots.length === 0) return;

    const nowMs = Date.now();
    const cutoffMs = nowMs - Math.max(5, historyMinutes) * 60_000;

    // Merge persisted snapshots with any live snapshots recorded before hydration finished
    const byTime = new Map<number, WallTrailSnapshot>();
    for (const snap of record.snapshots) {
      if (
        snap &&
        Number.isFinite(snap.timestampMs) &&
        snap.timestampMs >= cutoffMs
      ) {
        byTime.set(snap.timestampMs, snap);
      }
    }
    for (const snap of current.snapshots) {
      byTime.set(snap.timestampMs, snap);
    }

    const merged = Array.from(byTime.values()).sort(
      (a, b) => a.timestampMs - b.timestampMs,
    );
    trimSnapshots(merged, cutoffMs);

    if (merged.length === 0) return;

    current.snapshots = merged;
    current.lastSampleMs = Math.max(
      current.lastSampleMs,
      merged[merged.length - 1].timestampMs,
    );
    if (current.latestWalls.length === 0) {
      const last = merged[merged.length - 1];
      current.latestWalls = last.levels;
      current.latestTickStep = record.latestTickStep || last.tickStep;
      current.latestThresholdUsdt =
        record.latestThresholdUsdt || last.thresholdUsdt;
      current.latestTimeSec = record.latestTimeSec || last.timeSec;
    }
    current.version += 1;
    notify();
  });
}

export function clearWallTrail(symbol: string): void {
  const sym = symbol.toUpperCase();
  trails.delete(sym);
  deleteWallTrailFromCache(sym);
  notify();
}

export function recordDomWallSnapshot(
  dom: DomSyncSnapshot,
  options: {
    maxDistancePct: number;
    historyMinutes: number;
    sampleIntervalMs: number;
  },
): void {
  // Ignore unsynced/empty DOM snapshots on initial mount so they do not wipe
  // latestWalls or break active persistence streaks after a page reload.
  if (dom.bids.length === 0 && dom.asks.length === 0) {
    return;
  }

  const sym = dom.symbol.toUpperCase();
  const mid = dom.midPrice;
  const threshold = dom.wallThresholdUsdt;
  const maxDistRatio = options.maxDistancePct / 100;

  const levels: WallTrailLevel[] = [];

  for (const b of dom.bids) {
    if (b.notional < threshold) continue;
    if (mid && Math.abs(b.price - mid) / mid > maxDistRatio) continue;
    levels.push({ price: b.price, notional: b.notional, side: "bid" });
  }

  for (const a of dom.asks) {
    if (a.notional < threshold) continue;
    if (mid && Math.abs(a.price - mid) / mid > maxDistRatio) continue;
    levels.push({ price: a.price, notional: a.notional, side: "ask" });
  }

  const nowMs = dom.updatedAt || Date.now();
  const timeSec = Math.floor(nowMs / 1000);

  let state = trails.get(sym);
  if (!state) {
    state = {
      snapshots: [],
      version: 1,
      lastSampleMs: 0,
      latestWalls: levels,
      latestTickStep: dom.tickStep,
      latestThresholdUsdt: threshold,
      latestTimeSec: timeSec,
      hydrated: false,
      hydrating: false,
      dirty: false,
      lastFlushMs: 0,
    };
    trails.set(sym, state);
  } else {
    state.latestWalls = levels;
    state.latestTickStep = dom.tickStep;
    state.latestThresholdUsdt = threshold;
    state.latestTimeSec = timeSec;
  }

  if (nowMs - state.lastSampleMs >= options.sampleIntervalMs) {
    state.lastSampleMs = nowMs;
    state.snapshots.push({
      timeSec,
      timestampMs: nowMs,
      tickStep: dom.tickStep,
      thresholdUsdt: threshold,
      levels,
    });

    const cutoffMs = nowMs - options.historyMinutes * 60_000;
    trimSnapshots(state.snapshots, cutoffMs);
    state.version += 1;
    state.dirty = true;
    ensureFlushTimer();
  }

  notify();
}
