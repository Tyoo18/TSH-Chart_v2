import { useEffect, useState } from "react";
import type { CandleBar, PairSymbol, SymbolSpec } from "../../core/types";
import {
  fetchKlines,
  getCachedSymbolSpec,
  getSymbolSpec,
  subscribeKlineStream,
} from "../../data/binance";

function mergeCandle(bars: CandleBar[], incoming: CandleBar): CandleBar[] {
  const len = bars.length;
  if (len === 0) return [incoming];
  const last = bars[len - 1];
  if (incoming.time === last.time) {
    const next = bars.slice();
    next[len - 1] = incoming;
    return next;
  }
  if (incoming.time > last.time) {
    return [...bars, incoming];
  }
  const byTime = new Map<number, CandleBar>();
  for (const b of bars) byTime.set(b.time, b);
  byTime.set(incoming.time, incoming);
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

function mergeCandlesBatch(base: CandleBar[], incoming: CandleBar[]): CandleBar[] {
  if (incoming.length === 0) return base;
  const byTime = new Map<number, CandleBar>();
  for (const b of base) byTime.set(b.time, b);
  for (const b of incoming) byTime.set(b.time, b);
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

export interface TpoFeedState {
  bars: CandleBar[];
  spec: SymbolSpec;
  loading: boolean;
  error: string | null;
  nowSec: number;
}

export function useTpoFeed(symbol: PairSymbol, historySessions: number): TpoFeedState {
  const sym = symbol.toUpperCase();
  const limit = Math.min(1000, Math.max(96, (historySessions + 1) * 48));

  const [bars, setBars] = useState<CandleBar[]>([]);
  const [spec, setSpec] = useState<SymbolSpec>(() => getCachedSymbolSpec(sym));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    setLoading(true);
    setError(null);
    setBars([]);
    setSpec(getCachedSymbolSpec(sym));

    const loadInitial = async () => {
      try {
        const [nextSpec, klines] = await Promise.all([
          getSymbolSpec(sym),
          fetchKlines(sym, "30m", undefined, limit, undefined, controller.signal),
        ]);
        if (cancelled || controller.signal.aborted) return;
        setSpec(nextSpec);
        setBars((prev) => mergeCandlesBatch(prev, klines));
        setNowSec(Math.floor(Date.now() / 1000));
        setLoading(false);
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to load 30m candles");
        setLoading(false);
      }
    };

    const tailResync = async () => {
      try {
        const latest = await fetchKlines(
          sym,
          "30m",
          undefined,
          48,
          undefined,
          controller.signal,
        );
        if (cancelled || controller.signal.aborted) return;
        setBars((prev) => mergeCandlesBatch(prev, latest));
        setNowSec(Math.floor(Date.now() / 1000));
      } catch {
        // Keep existing bars; live stream will retry
      }
    };

    void loadInitial();

    const unsub = subscribeKlineStream(sym, "30m", {
      onCandle: (bar) => {
        if (cancelled) return;
        setBars((prev) => mergeCandle(prev, bar));
        setNowSec(Math.floor(Date.now() / 1000));
      },
      onStatus: () => {
        // Handled globally by primary chart feed
      },
      onReconnect: () => {
        if (cancelled) return;
        void tailResync();
      },
    });

    return () => {
      cancelled = true;
      controller.abort();
      unsub();
    };
  }, [sym, limit]);

  return { bars, spec, loading, error, nowSec };
}
