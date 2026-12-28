import { useSyncExternalStore } from "react";
import {
  ALERTS_STORAGE_KEY,
  createAlertId,
  type AlertDirection,
  type AlertsPersistedState,
  type AlertToastItem,
  type PriceAlert,
} from "./types";

export const EMPTY_ALERTS: PriceAlert[] = [];

interface AlertsStoreSnapshot {
  state: AlertsPersistedState;
  toasts: AlertToastItem[];
  selectedAlertId: string | null;
  hoveredAlertId: string | null;
  placementMode: boolean;
}

const DEFAULT_STATE: AlertsPersistedState = {
  version: 1,
  bySymbol: {},
  soundEnabled: true,
  desktopNotifEnabled: true,
};

function sanitizeAlert(raw: unknown): PriceAlert | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const symbol = typeof r.symbol === "string" ? r.symbol.toUpperCase() : "";
  const price = Number(r.price);
  if (!symbol || !Number.isFinite(price) || price <= 0) return null;
  const direction: AlertDirection =
    r.direction === "cross_above" ||
    r.direction === "cross_below" ||
    r.direction === "both"
      ? r.direction
      : "both";
  return {
    id: typeof r.id === "string" && r.id ? r.id : createAlertId(),
    symbol,
    price,
    direction,
    enabled: typeof r.enabled === "boolean" ? r.enabled : true,
    triggered: typeof r.triggered === "boolean" ? r.triggered : false,
    triggeredAt: typeof r.triggeredAt === "number" ? r.triggeredAt : undefined,
    triggeredPrice:
      typeof r.triggeredPrice === "number" ? r.triggeredPrice : undefined,
    createdAt: typeof r.createdAt === "number" ? r.createdAt : Date.now(),
    note: typeof r.note === "string" && r.note.trim() ? r.note.trim() : undefined,
  };
}

function loadInitialState(): AlertsPersistedState {
  if (typeof window === "undefined") return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(ALERTS_STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<AlertsPersistedState>;
    const bySymbol: Record<string, PriceAlert[]> = {};
    if (parsed.bySymbol && typeof parsed.bySymbol === "object") {
      for (const [sym, list] of Object.entries(parsed.bySymbol)) {
        if (!Array.isArray(list)) continue;
        const clean = list
          .map(sanitizeAlert)
          .filter((item): item is PriceAlert => item !== null);
        if (clean.length > 0) {
          bySymbol[sym.toUpperCase()] = clean;
        }
      }
    }
    return {
      version: 1,
      bySymbol,
      soundEnabled:
        typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : true,
      desktopNotifEnabled:
        typeof parsed.desktopNotifEnabled === "boolean"
          ? parsed.desktopNotifEnabled
          : true,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

let snapshot: AlertsStoreSnapshot = {
  state: loadInitialState(),
  toasts: [],
  selectedAlertId: null,
  hoveredAlertId: null,
  placementMode: false,
};

let suppressInteractionUntil = 0;

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function persist(nextState: AlertsPersistedState): void {
  try {
    window.localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(nextState));
  } catch {
    // Abaikan jika storage penuh atau diblokir
  }
}

function updateState(nextState: AlertsPersistedState, save = true): void {
  snapshot = { ...snapshot, state: nextState };
  if (save) persist(nextState);
  emit();
}

export function subscribeAlerts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAlertsSnapshot(): AlertsStoreSnapshot {
  return snapshot;
}

export function useAlertsStore(): AlertsStoreSnapshot {
  return useSyncExternalStore(
    subscribeAlerts,
    getAlertsSnapshot,
    getAlertsSnapshot,
  );
}

export function getAlertsForSymbol(symbol: string): PriceAlert[] {
  return snapshot.state.bySymbol[symbol.toUpperCase()] ?? EMPTY_ALERTS;
}

export function setAlertPlacementMode(active: boolean): void {
  if (snapshot.placementMode === active) return;
  snapshot = { ...snapshot, placementMode: active };
  emit();
}

export function toggleAlertPlacementMode(): void {
  setAlertPlacementMode(!snapshot.placementMode);
}

export function suppressAlertPlacementInteraction(ms = 350): void {
  suppressInteractionUntil = Math.max(suppressInteractionUntil, Date.now() + ms);
}

export function isAlertPlacementBlocking(): boolean {
  return snapshot.placementMode || Date.now() < suppressInteractionUntil;
}

export function addAlert(
  symbol: string,
  price: number,
  direction: AlertDirection = "both",
  note?: string,
): PriceAlert | null {
  const sym = symbol.toUpperCase();
  if (!sym || !Number.isFinite(price) || price <= 0) return null;

  const created: PriceAlert = {
    id: createAlertId(),
    symbol: sym,
    price,
    direction,
    enabled: true,
    triggered: false,
    createdAt: Date.now(),
    note: note?.trim() ? note.trim() : undefined,
  };

  const prevList = snapshot.state.bySymbol[sym] ?? [];
  updateState({
    ...snapshot.state,
    bySymbol: {
      ...snapshot.state.bySymbol,
      [sym]: [created, ...prevList],
    },
  });
  snapshot = { ...snapshot, selectedAlertId: created.id };
  emit();
  return created;
}

export function updateAlert(
  symbol: string,
  alertId: string,
  patch: Partial<Omit<PriceAlert, "id" | "symbol" | "createdAt">>,
  save = true,
): void {
  const sym = symbol.toUpperCase();
  const list = snapshot.state.bySymbol[sym];
  if (!list) return;

  let changed = false;
  const nextList = list.map((item) => {
    if (item.id !== alertId) return item;
    changed = true;
    return { ...item, ...patch };
  });
  if (!changed) return;

  updateState(
    {
      ...snapshot.state,
      bySymbol: { ...snapshot.state.bySymbol, [sym]: nextList },
    },
    save,
  );
}

export function commitAlertsPersist(): void {
  persist(snapshot.state);
}

export function deleteAlert(symbol: string, alertId: string): void {
  const sym = symbol.toUpperCase();
  const list = snapshot.state.bySymbol[sym];
  if (!list) return;

  const nextList = list.filter((item) => item.id !== alertId);
  const nextBySymbol = { ...snapshot.state.bySymbol };
  if (nextList.length > 0) {
    nextBySymbol[sym] = nextList;
  } else {
    delete nextBySymbol[sym];
  }

  snapshot = {
    ...snapshot,
    selectedAlertId:
      snapshot.selectedAlertId === alertId ? null : snapshot.selectedAlertId,
    hoveredAlertId:
      snapshot.hoveredAlertId === alertId ? null : snapshot.hoveredAlertId,
    state: { ...snapshot.state, bySymbol: nextBySymbol },
  };
  persist(snapshot.state);
  emit();
}

export function resetAlert(symbol: string, alertId: string): void {
  updateAlert(symbol, alertId, {
    triggered: false,
    enabled: true,
    triggeredAt: undefined,
    triggeredPrice: undefined,
  });
}

export function toggleAlertEnabled(symbol: string, alertId: string): void {
  const sym = symbol.toUpperCase();
  const found = snapshot.state.bySymbol[sym]?.find((a) => a.id === alertId);
  if (!found) return;
  updateAlert(sym, alertId, { enabled: !found.enabled });
}

export function setAlertPreferences(patch: {
  soundEnabled?: boolean;
  desktopNotifEnabled?: boolean;
}): void {
  updateState({
    ...snapshot.state,
    ...patch,
  });
}

export function setSelectedAlertId(alertId: string | null): void {
  if (snapshot.selectedAlertId === alertId) return;
  snapshot = { ...snapshot, selectedAlertId: alertId };
  emit();
}

export function setHoveredAlertId(alertId: string | null): void {
  if (snapshot.hoveredAlertId === alertId) return;
  snapshot = { ...snapshot, hoveredAlertId: alertId };
  emit();
}

export function pushAlertToast(toast: AlertToastItem): void {
  snapshot = {
    ...snapshot,
    toasts: [toast, ...snapshot.toasts].slice(0, 5),
  };
  emit();
}

export function dismissAlertToast(toastId: string): void {
  snapshot = {
    ...snapshot,
    toasts: snapshot.toasts.filter((t) => t.id !== toastId),
  };
  emit();
}
