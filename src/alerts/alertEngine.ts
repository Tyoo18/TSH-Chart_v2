import { useEffect, useRef } from "react";
import { subscribeBookTickerStream } from "../data/binance";
import type { PairSymbol } from "../core/types";
import { playAlertTone, sendPwaNotification } from "./notifications";
import {
  dismissAlertToast,
  getAlertsSnapshot,
  pushAlertToast,
  updateAlert,
  useAlertsStore,
} from "./storage";
import {
  createAlertId,
  formatAlertPrice,
  type AlertDirection,
} from "./types";

const latestPriceBySymbol = new Map<string, number>();

export function getLatestAlertPrice(symbol: string): number | undefined {
  return latestPriceBySymbol.get(symbol.toUpperCase());
}

export function didCrossAlert(
  prevPrice: number,
  nextPrice: number,
  targetPrice: number,
  direction: AlertDirection,
): "cross_above" | "cross_below" | null {
  if (
    !Number.isFinite(prevPrice) ||
    !Number.isFinite(nextPrice) ||
    !Number.isFinite(targetPrice)
  ) {
    return null;
  }

  const crossedAbove = prevPrice < targetPrice && nextPrice >= targetPrice;
  const crossedBelow = prevPrice > targetPrice && nextPrice <= targetPrice;

  if (direction === "cross_above") return crossedAbove ? "cross_above" : null;
  if (direction === "cross_below") return crossedBelow ? "cross_below" : null;
  if (crossedAbove) return "cross_above";
  if (crossedBelow) return "cross_below";
  return null;
}

export function useAlertMonitor(fallbackSymbols: readonly string[]): void {
  const { state } = useAlertsStore();
  const prevPricesRef = useRef<Map<string, number>>(new Map());

  const monitoredKey = (() => {
    const syms = new Set<string>();
    for (const sym of fallbackSymbols) {
      if (sym) syms.add(sym.toUpperCase());
    }
    for (const [sym, list] of Object.entries(state.bySymbol)) {
      if (list.some((a) => a.enabled && !a.triggered)) {
        syms.add(sym.toUpperCase());
      }
    }
    return Array.from(syms).sort().join(",");
  })();

  useEffect(() => {
    if (!monitoredKey) return;
    const symbols = monitoredKey.split(",");
    const unsubs: Array<() => void> = [];

    for (const sym of symbols) {
      const unsub = subscribeBookTickerStream(sym as PairSymbol, (ticker) => {
        const nextPrice = (ticker.bidPrice + ticker.askPrice) / 2;
        if (!Number.isFinite(nextPrice) || nextPrice <= 0) return;

        latestPriceBySymbol.set(sym, nextPrice);
        const prevPrice = prevPricesRef.current.get(sym);
        prevPricesRef.current.set(sym, nextPrice);

        if (prevPrice === undefined) return;

        const current = getAlertsSnapshot().state;
        const list = current.bySymbol[sym];
        if (!list || list.length === 0) return;

        for (const alert of list) {
          if (!alert.enabled || alert.triggered) continue;
          const hit = didCrossAlert(
            prevPrice,
            nextPrice,
            alert.price,
            alert.direction,
          );
          if (!hit) continue;

          const now = Date.now();
          updateAlert(sym, alert.id, {
            triggered: true,
            triggeredAt: now,
            triggeredPrice: nextPrice,
          });

          const toastId = createAlertId();
          pushAlertToast({
            id: toastId,
            alertId: alert.id,
            symbol: sym,
            price: alert.price,
            triggerPrice: nextPrice,
            direction: hit,
            timestamp: now,
            note: alert.note,
          });
          window.setTimeout(() => dismissAlertToast(toastId), 8000);

          if (current.soundEnabled) {
            playAlertTone();
          }

          if (current.desktopNotifEnabled) {
            const dirText =
              hit === "cross_above" ? "crossed above" : "crossed below";
            const body = alert.note
              ? `${sym} ${dirText} ${formatAlertPrice(alert.price)} — ${alert.note}`
              : `${sym} ${dirText} ${formatAlertPrice(alert.price)} (price: ${formatAlertPrice(nextPrice)})`;
            void sendPwaNotification(
              `TSH-Chart Alert · ${sym}`,
              body,
              `tsh-alert-${alert.id}`,
            );
          }
        }
      });
      unsubs.push(unsub);
    }

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [monitoredKey]);
}
