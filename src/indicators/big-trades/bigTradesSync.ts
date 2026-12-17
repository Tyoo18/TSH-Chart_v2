import { useSyncExternalStore } from "react";

export interface BigTradesSyncState {
  symbol: string;
  enabled: boolean;
  minNotional: number;
  activeCount: number;
}

const EMPTY_SYNC: BigTradesSyncState = {
  symbol: "",
  enabled: false,
  minNotional: 0,
  activeCount: 0,
};

let currentSync: BigTradesSyncState = EMPTY_SYNC;
const listeners = new Set<() => void>();

export function setActiveBigTradesSync(next: BigTradesSyncState): void {
  const normalizedSymbol = next.symbol.toUpperCase();
  if (
    currentSync.symbol === normalizedSymbol &&
    currentSync.enabled === next.enabled &&
    currentSync.minNotional === next.minNotional &&
    currentSync.activeCount === next.activeCount
  ) {
    return;
  }

  currentSync = {
    symbol: normalizedSymbol,
    enabled: next.enabled,
    minNotional: next.minNotional,
    activeCount: next.activeCount,
  };

  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): BigTradesSyncState {
  return currentSync;
}

export function useBigTradesSync(symbol: string): BigTradesSyncState {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const target = symbol.toUpperCase();
  if (state.symbol !== target) {
    return { symbol: target, enabled: false, minNotional: 0, activeCount: 0 };
  }
  return state;
}
