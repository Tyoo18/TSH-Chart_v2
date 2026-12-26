import type { ConnectionStatus } from "../../core/types";
import type { GroupedLevel } from "./orderbook";

export interface DomSyncSnapshot {
  symbol: string;
  midPrice: number | null;
  tickStep: number;
  wallEnabled: boolean;
  wallThresholdUsdt: number;
  rowCount: number;
  status: ConnectionStatus;
  bids: GroupedLevel[];
  asks: GroupedLevel[];
  updatedAt: number;
}

const snapshotsBySymbol = new Map<string, DomSyncSnapshot>();
const listeners = new Set<() => void>();

export function setDomSyncSnapshot(next: DomSyncSnapshot): void {
  const sym = next.symbol.toUpperCase();
  snapshotsBySymbol.set(sym, { ...next, symbol: sym });
  for (const listener of listeners) {
    listener();
  }
}

export function clearDomSyncSnapshot(symbol: string): void {
  const sym = symbol.toUpperCase();
  if (!snapshotsBySymbol.delete(sym)) return;
  for (const listener of listeners) {
    listener();
  }
}

export function getDomSyncSnapshot(symbol: string): DomSyncSnapshot | null {
  return snapshotsBySymbol.get(symbol.toUpperCase()) ?? null;
}

export function subscribeDomSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
