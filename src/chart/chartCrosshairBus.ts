import { useSyncExternalStore } from "react";
import type { PairSymbol, Timeframe } from "../core/types";

interface CrosshairEntry {
  paneId: string;
  symbol: PairSymbol;
  timeframe: Timeframe;
  barTime: number | null;
  updatedAt: number;
}

const byPane = new Map<string, CrosshairEntry>();
const listeners = new Set<() => void>();
let lastActivePaneId: string | null = null;

function emit(): void {
  listeners.forEach((fn) => fn());
}

export function publishChartCrosshair(
  paneId: string,
  symbol: PairSymbol,
  timeframe: Timeframe,
  barTime: number | null,
): void {
  const prev = byPane.get(paneId);
  if (
    prev &&
    prev.symbol === symbol &&
    prev.timeframe === timeframe &&
    prev.barTime === barTime
  ) {
    return;
  }

  byPane.set(paneId, {
    paneId,
    symbol,
    timeframe,
    barTime,
    updatedAt: Date.now(),
  });

  if (barTime !== null) {
    lastActivePaneId = paneId;
  } else if (lastActivePaneId === paneId) {
    lastActivePaneId = null;
  }

  emit();
}

export function clearChartCrosshair(paneId: string): void {
  const had = byPane.delete(paneId);
  if (lastActivePaneId === paneId) {
    lastActivePaneId = null;
  }
  if (had) emit();
}

export function getChartCrosshairForMarket(
  symbol?: PairSymbol,
  timeframe?: Timeframe,
): number | null {
  if (!symbol || !timeframe) return null;

  if (lastActivePaneId) {
    const active = byPane.get(lastActivePaneId);
    if (
      active &&
      active.symbol === symbol &&
      active.timeframe === timeframe &&
      active.barTime !== null
    ) {
      return active.barTime;
    }
  }

  let best: CrosshairEntry | null = null;
  for (const entry of byPane.values()) {
    if (
      entry.symbol === symbol &&
      entry.timeframe === timeframe &&
      entry.barTime !== null
    ) {
      if (!best || entry.updatedAt > best.updatedAt) {
        best = entry;
      }
    }
  }
  return best ? best.barTime : null;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useChartCrosshairForMarket(
  symbol?: PairSymbol,
  timeframe?: Timeframe,
): number | null {
  return useSyncExternalStore(
    subscribe,
    () => getChartCrosshairForMarket(symbol, timeframe),
    () => null,
  );
}
