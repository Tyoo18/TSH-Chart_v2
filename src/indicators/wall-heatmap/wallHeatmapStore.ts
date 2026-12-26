import type { DomSyncSnapshot } from "../../panels/dom/domSync";
import type { WallTrailLevel, WallTrailSnapshot } from "./types";

const MAX_SNAPSHOTS_PER_SYMBOL = 1200;

interface SymbolTrailState {
  snapshots: WallTrailSnapshot[];
  version: number;
  lastSampleMs: number;
  latestWalls: WallTrailLevel[];
  latestTickStep: number;
  latestThresholdUsdt: number;
  latestTimeSec: number;
}

const trails = new Map<string, SymbolTrailState>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const fn of listeners) fn();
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

export function clearWallTrail(symbol: string): void {
  trails.delete(symbol.toUpperCase());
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
    while (
      state.snapshots.length > 0 &&
      (state.snapshots[0].timestampMs < cutoffMs ||
        state.snapshots.length > MAX_SNAPSHOTS_PER_SYMBOL)
    ) {
      state.snapshots.shift();
    }
    state.version += 1;
  }

  notify();
}
