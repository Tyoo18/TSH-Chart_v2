import { useEffect, useRef, useState } from "react";
import type { AggTrade, SymbolSpec } from "../../core/types";
import {
  fetchRecentAggTrades,
  getSymbolSpec,
  subscribeAggTradeStream,
} from "../../data/binance";

const INITIAL_REST_LIMIT = 1000;
const MAX_RAW_TRADES = 4000;
const FLUSH_INTERVAL_MS = 150;
const DEFAULT_SPEC: SymbolSpec = { tickSize: 0.01, precision: 2 };

export interface UseBigTradesFeedResult {
  trades: AggTrade[];
  spec: SymbolSpec;
}

export function useBigTradesFeed(symbol: string): UseBigTradesFeedResult {
  const [trades, setTrades] = useState<AggTrade[]>([]);
  const [spec, setSpec] = useState<SymbolSpec>(DEFAULT_SPEC);

  const bufferRef = useRef<AggTrade[]>([]);
  const highestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let hasLoadedSnapshot = false;
    let dirty = false;
    let abortController: AbortController | null = null;

    bufferRef.current = [];
    highestIdRef.current = 0;

    const flush = () => {
      if (cancelled) return;
      dirty = false;
      setTrades(bufferRef.current.slice());
    };

    const mergeSnapshot = (incoming: AggTrade[]) => {
      const byId = new Map<number, AggTrade>();
      for (let i = 0; i < bufferRef.current.length; i += 1) {
        const t = bufferRef.current[i];
        byId.set(t.id, t);
      }
      for (let i = 0; i < incoming.length; i += 1) {
        const t = incoming[i];
        byId.set(t.id, t);
      }

      const merged = Array.from(byId.values()).sort((a, b) => a.id - b.id);
      if (merged.length > MAX_RAW_TRADES) {
        merged.splice(0, merged.length - MAX_RAW_TRADES);
      }

      bufferRef.current = merged;
      highestIdRef.current = merged[merged.length - 1]?.id ?? 0;
      hasLoadedSnapshot = true;
      flush();
    };

    const loadSnapshot = async () => {
      abortController?.abort();
      const controller = new AbortController();
      abortController = controller;

      try {
        const [nextSpec, recentTrades] = await Promise.all([
          getSymbolSpec(symbol),
          fetchRecentAggTrades(
            symbol,
            INITIAL_REST_LIMIT,
            controller.signal,
          ).catch((err) => {
            if (controller.signal.aborted) throw err;
            return [] as AggTrade[];
          }),
        ]);
        if (cancelled || abortController !== controller) return;

        setSpec(nextSpec);
        mergeSnapshot(recentTrades);
      } catch {
        if (cancelled || controller.signal.aborted) return;
      }
    };

    const unsubscribe = subscribeAggTradeStream(symbol, {
      onTrade: (trade) => {
        if (cancelled) return;

        if (!hasLoadedSnapshot) {
          bufferRef.current.push(trade);
          if (bufferRef.current.length > MAX_RAW_TRADES) {
            bufferRef.current.splice(
              0,
              bufferRef.current.length - MAX_RAW_TRADES,
            );
          }
          if (trade.id > highestIdRef.current) {
            highestIdRef.current = trade.id;
          }
          dirty = true;
          return;
        }

        if (trade.id <= highestIdRef.current) return;

        highestIdRef.current = trade.id;
        bufferRef.current.push(trade);
        if (bufferRef.current.length > MAX_RAW_TRADES) {
          bufferRef.current.splice(
            0,
            bufferRef.current.length - MAX_RAW_TRADES,
          );
        }
        dirty = true;
      },
      onStatus: () => {
        // Status koneksi sudah ditangani feed utama chart
      },
      onReconnect: () => {
        if (cancelled) return;
        void loadSnapshot();
      },
    });

    void loadSnapshot();

    const flushTimer = window.setInterval(() => {
      if (dirty) flush();
    }, FLUSH_INTERVAL_MS);

    return () => {
      cancelled = true;
      abortController?.abort();
      window.clearInterval(flushTimer);
      unsubscribe();
    };
  }, [symbol]);

  return { trades, spec };
}
