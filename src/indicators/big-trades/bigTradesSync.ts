import { useSyncExternalStore } from "react";
import type { BigTradesUnitMode } from "./types";

export interface BigTradesSyncState {
  symbol: string;
  enabled: boolean;
  unitMode: BigTradesUnitMode;
  minThreshold: number;
  maxThreshold: number;
  activeCount: number;
}

const EMPTY_SYNC: BigTradesSyncState = {
  symbol: "",
  enabled: false,
  unitMode: "notional",
  minThreshold: 0,
  maxThreshold: 0,
  activeCount: 0,
};

let currentSync: BigTradesSyncState = EMPTY_SYNC;
const listeners = new Set<() => void>();

export function matchesBigTradeSync(
  trade: { qty: number; notional: number },
  sync: {
    enabled: boolean;
    unitMode: BigTradesUnitMode;
    minThreshold: number;
    maxThreshold: number;
  },
): boolean {
  if (!sync.enabled || sync.minThreshold <= 0) return false;
  const value = sync.unitMode === "qty" ? trade.qty : trade.notional;
  if (value < sync.minThreshold) return false;
  if (sync.maxThreshold > 0 && value > sync.maxThreshold) return false;
  return true;
}

export function setActiveBigTradesSync(next: BigTradesSyncState): void {
  const normalizedSymbol = next.symbol.toUpperCase();
  if (
    currentSync.symbol === normalizedSymbol &&
    currentSync.enabled === next.enabled &&
    currentSync.unitMode === next.unitMode &&
    currentSync.minThreshold === next.minThreshold &&
    currentSync.maxThreshold === next.maxThreshold &&
    currentSync.activeCount === next.activeCount
  ) {
    return;
  }

  currentSync = {
    symbol: normalizedSymbol,
    enabled: next.enabled,
    unitMode: next.unitMode,
    minThreshold: next.minThreshold,
    maxThreshold: next.maxThreshold,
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
    return {
      symbol: target,
      enabled: false,
      unitMode: "notional",
      minThreshold: 0,
      maxThreshold: 0,
      activeCount: 0,
    };
  }
  return state;
}
