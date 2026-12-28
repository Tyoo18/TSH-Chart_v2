export type AlertDirection = "cross_above" | "cross_below" | "both";

export interface PriceAlert {
  id: string;
  symbol: string;
  price: number;
  direction: AlertDirection;
  enabled: boolean;
  triggered: boolean;
  triggeredAt?: number;
  triggeredPrice?: number;
  createdAt: number;
  note?: string;
}

export interface AlertsPersistedState {
  version: 1;
  bySymbol: Record<string, PriceAlert[]>;
  soundEnabled: boolean;
  desktopNotifEnabled: boolean;
}

export interface AlertToastItem {
  id: string;
  alertId: string;
  symbol: string;
  price: number;
  triggerPrice: number;
  direction: AlertDirection;
  timestamp: number;
  note?: string;
}

export const ALERTS_STORAGE_KEY = "tsh_chart_v2_alerts";

export const ALERT_DIRECTION_LABELS: Record<AlertDirection, string> = {
  cross_above: "Cross Above",
  cross_below: "Cross Below",
  both: "Both",
};

export const ALERT_DIRECTION_SHORT: Record<AlertDirection, string> = {
  cross_above: "ABOVE",
  cross_below: "BELOW",
  both: "BOTH",
};

export function createAlertId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `alr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function roundPriceToTick(
  price: number,
  tickSize: number,
  precision: number,
): number {
  if (!Number.isFinite(price) || price <= 0) return price;
  const safePrecision = Math.max(0, Math.min(12, Math.floor(precision)));
  if (!Number.isFinite(tickSize) || tickSize <= 0) {
    return Number(price.toFixed(safePrecision));
  }
  const steps = Math.round(price / tickSize);
  const rounded = steps * tickSize;
  return Number(rounded.toFixed(safePrecision));
}

export function formatAlertPrice(price: number, precision?: number): string {
  if (!Number.isFinite(price)) return "0";
  if (typeof precision === "number" && Number.isFinite(precision)) {
    return price.toFixed(Math.max(0, Math.min(12, Math.floor(precision))));
  }
  if (price >= 1000) return price.toFixed(2);
  if (price >= 10) return price.toFixed(3);
  if (price >= 1) return price.toFixed(4);
  return price.toFixed(6);
}
