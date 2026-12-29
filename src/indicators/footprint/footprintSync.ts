import { useSyncExternalStore } from "react";
import type { PairSymbol, SymbolSpec, Timeframe } from "../../core/types";
import type { FootprintBar, FootprintFeedMeta, FootprintParams } from "./types";

export interface FootprintSyncSnapshot {
  paneId: string;
  symbol: PairSymbol;
  timeframe: Timeframe;
  spec: SymbolSpec;
  tickStep: number;
  bars: FootprintBar[];
  meta: FootprintFeedMeta;
  params: FootprintParams;
  revision: number;
  updatedAt: number;
  active: boolean;
}

const snapshotsByPane = new Map<string, FootprintSyncSnapshot>();
const crosshairByPane = new Map<string, number | null>();
let lastCrosshairPaneId: string | null = null;
const syncListeners = new Set<() => void>();
const crosshairListeners = new Set<() => void>();
let activePaneId: string | null = null;

function emitSync(): void {
  syncListeners.forEach((fn) => fn());
}

function emitCrosshair(): void {
  crosshairListeners.forEach((fn) => fn());
}

function resolvePaneId(requested?: string): string | null {
  if (requested && snapshotsByPane.has(requested)) return requested;
  if (activePaneId && snapshotsByPane.has(activePaneId)) return activePaneId;
  const first = snapshotsByPane.keys().next();
  return first.done ? null : first.value;
}

export function publishFootprintSnapshot(
  payload: Omit<FootprintSyncSnapshot, "active" | "updatedAt">,
): void {
  snapshotsByPane.set(payload.paneId, {
    ...payload,
    active: true,
    updatedAt: Date.now(),
  });
  if (activePaneId === null) {
    activePaneId = payload.paneId;
  }
  emitSync();
}

export function clearFootprintSnapshot(paneId: string): void {
  const hadSnapshot = snapshotsByPane.delete(paneId);
  const hadCrosshair = crosshairByPane.delete(paneId);

  if (activePaneId === paneId) {
    const first = snapshotsByPane.keys().next();
    activePaneId = first.done ? null : first.value;
  }

  if (hadSnapshot) emitSync();
  if (hadCrosshair) emitCrosshair();
}

export function setActiveFootprintPane(paneId: string | null): void {
  if (activePaneId === paneId) return;
  activePaneId = paneId;
  emitSync();
  emitCrosshair();
}

export function setFootprintCrosshair(
  paneId: string,
  barTime: number | null,
): void {
  const prev = crosshairByPane.get(paneId) ?? null;
  if (barTime !== null) {
    lastCrosshairPaneId = paneId;
  } else if (lastCrosshairPaneId === paneId) {
    lastCrosshairPaneId = null;
  }
  if (prev === barTime) return;
  crosshairByPane.set(paneId, barTime);
  emitCrosshair();
}

export function getFootprintSnapshot(
  paneId?: string,
): FootprintSyncSnapshot | null {
  const resolved = resolvePaneId(paneId);
  return resolved ? (snapshotsByPane.get(resolved) ?? null) : null;
}

export function getFootprintCrosshair(
  paneId?: string,
  symbol?: PairSymbol,
  timeframe?: Timeframe,
): number | null {
  // Prefer the pane currently under the cursor if it matches pair & TF
  if (symbol && timeframe) {
    if (lastCrosshairPaneId) {
      const snap = snapshotsByPane.get(lastCrosshairPaneId);
      const t = crosshairByPane.get(lastCrosshairPaneId) ?? null;
      if (snap && snap.symbol === symbol && snap.timeframe === timeframe && t !== null) {
        return t;
      }
    }
    for (const [id, t] of crosshairByPane.entries()) {
      if (t === null) continue;
      const snap = snapshotsByPane.get(id);
      if (snap && snap.symbol === symbol && snap.timeframe === timeframe) {
        return t;
      }
    }
  }
  const resolved = resolvePaneId(paneId);
  if (!resolved) return null;
  return crosshairByPane.get(resolved) ?? null;
}

export function subscribeFootprintSync(listener: () => void): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

export function subscribeFootprintCrosshair(listener: () => void): () => void {
  crosshairListeners.add(listener);
  return () => {
    crosshairListeners.delete(listener);
  };
}

export function useFootprintSyncSnapshot(
  paneId?: string,
): FootprintSyncSnapshot | null {
  return useSyncExternalStore(
    subscribeFootprintSync,
    () => getFootprintSnapshot(paneId),
    () => null,
  );
}

export function useFootprintCrosshair(
  paneId?: string,
  symbol?: PairSymbol,
  timeframe?: Timeframe,
): number | null {
  return useSyncExternalStore(
    subscribeFootprintCrosshair,
    () => getFootprintCrosshair(paneId, symbol, timeframe),
    () => null,
  );
}
