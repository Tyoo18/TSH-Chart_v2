import { useEffect, useRef } from "react";
import type { ConnectionStatus, PairSymbol } from "./types";
import {
  fetch24hOpenPrice,
  getSymbolSpec,
  subscribeBookTickerStream,
} from "../data/binance";

const DEFAULT_APP_TITLE = "TSH-Chart";
const TITLE_THROTTLE_MS = 1000;
const OPEN_PRICE_REFRESH_MS = 60_000;

function formatPriceWithCommas(price: number, precision: number): string {
  return price.toLocaleString("en-US", {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });
}

function formatTabTitle(
  symbol: string,
  price: number,
  precision: number,
  openPrice24h: number | null,
): string {
  const priceText = formatPriceWithCommas(price, precision);
  if (openPrice24h === null || openPrice24h <= 0) {
    return `${symbol} ${priceText}`;
  }
  const pct = ((price - openPrice24h) / openPrice24h) * 100;
  const arrow = pct >= 0 ? "▲" : "▼";
  const sign = pct >= 0 ? "+" : "";
  return `${symbol} ${priceText} ${arrow} ${sign}${pct.toFixed(2)}%`;
}

export function useLiveTabTitle(
  symbol: PairSymbol,
  status: ConnectionStatus,
): void {
  const latestPriceRef = useRef<number | null>(null);
  const openPriceRef = useRef<number | null>(null);
  const precisionRef = useRef<number>(2);
  const statusRef = useRef<ConnectionStatus>(status);
  const lastWrittenAtRef = useRef<number>(0);
  const pendingTimerRef = useRef<number | null>(null);

  statusRef.current = status;

  useEffect(() => {
    if (typeof document === "undefined") return;
    const upperSymbol = symbol.toUpperCase();
    let cancelled = false;

    latestPriceRef.current = null;
    openPriceRef.current = null;
    precisionRef.current = 2;
    lastWrittenAtRef.current = 0;

    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }

    const fallbackTitle = `${upperSymbol} — ${DEFAULT_APP_TITLE}`;
    document.title = fallbackTitle;

    const writeTitleNow = () => {
      if (cancelled) return;
      if (statusRef.current !== "live" || latestPriceRef.current === null) {
        document.title = fallbackTitle;
        return;
      }
      document.title = formatTabTitle(
        upperSymbol,
        latestPriceRef.current,
        precisionRef.current,
        openPriceRef.current,
      );
      lastWrittenAtRef.current = Date.now();
    };

    const scheduleTitleWrite = (immediate = false) => {
      if (cancelled) return;
      if (statusRef.current !== "live" || latestPriceRef.current === null) {
        if (pendingTimerRef.current !== null) {
          window.clearTimeout(pendingTimerRef.current);
          pendingTimerRef.current = null;
        }
        document.title = fallbackTitle;
        return;
      }

      const elapsed = Date.now() - lastWrittenAtRef.current;
      if (immediate || elapsed >= TITLE_THROTTLE_MS) {
        if (pendingTimerRef.current !== null) {
          window.clearTimeout(pendingTimerRef.current);
          pendingTimerRef.current = null;
        }
        writeTitleNow();
        return;
      }

      if (pendingTimerRef.current === null) {
        pendingTimerRef.current = window.setTimeout(() => {
          pendingTimerRef.current = null;
          writeTitleNow();
        }, TITLE_THROTTLE_MS - elapsed);
      }
    };

    void getSymbolSpec(upperSymbol)
      .then((spec) => {
        if (cancelled) return;
        precisionRef.current = Math.max(0, spec.precision);
        if (latestPriceRef.current !== null) {
          scheduleTitleWrite(true);
        }
      })
      .catch(() => {
        // Keep fallback precision
      });

    const loadOpenPrice = () => {
      void fetch24hOpenPrice(upperSymbol)
        .then((openPrice) => {
          if (cancelled || openPrice === null) return;
          openPriceRef.current = openPrice;
          if (latestPriceRef.current !== null) {
            scheduleTitleWrite(true);
          }
        })
        .catch(() => {
          // Keep previous openPrice if refresh fails
        });
    };

    loadOpenPrice();
    const openPriceInterval = window.setInterval(
      loadOpenPrice,
      OPEN_PRICE_REFRESH_MS,
    );

    const unsubscribe = subscribeBookTickerStream(upperSymbol, (ticker) => {
      if (cancelled) return;
      const mid = (ticker.bidPrice + ticker.askPrice) / 2;
      if (!Number.isFinite(mid) || mid <= 0) return;
      const isFirstTick = latestPriceRef.current === null;
      latestPriceRef.current = mid;
      scheduleTitleWrite(isFirstTick);
    });

    return () => {
      cancelled = true;
      unsubscribe();
      window.clearInterval(openPriceInterval);
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };
  }, [symbol]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const upperSymbol = symbol.toUpperCase();
    if (status !== "live" || latestPriceRef.current === null) {
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
      document.title = `${upperSymbol} — ${DEFAULT_APP_TITLE}`;
      return;
    }
    document.title = formatTabTitle(
      upperSymbol,
      latestPriceRef.current,
      precisionRef.current,
      openPriceRef.current,
    );
    lastWrittenAtRef.current = Date.now();
  }, [symbol, status]);
}
