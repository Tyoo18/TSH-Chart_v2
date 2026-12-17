import { useEffect, useRef, useState } from "react";
import type { AggTrade, ConnectionStatus, SymbolSpec } from "../../core/types";
import {
  fetchRecentAggTrades,
  getSymbolSpec,
  subscribeAggTradeStream,
} from "../../data/binance";

export interface TimeAndSalesStats {
  buyUsdt: number;
  sellUsdt: number;
  deltaUsdt: number;
  buyPct: number;
  sellPct: number;
  maxNotional: number;
}

export interface UseTimeAndSalesResult {
  trades: AggTrade[];
  stats: TimeAndSalesStats;
  spec: SymbolSpec;
  status: ConnectionStatus;
}

const DEFAULT_SPEC: SymbolSpec = { tickSize: 0.01, precision: 2 };
const EMPTY_STATS: TimeAndSalesStats = {
  buyUsdt: 0,
  sellUsdt: 0,
  deltaUsdt: 0,
  buyPct: 50,
  sellPct: 50,
  maxNotional: 0,
};

function computeStats(trades: AggTrade[]): TimeAndSalesStats {
  let buyUsdt = 0;
  let sellUsdt = 0;
  let maxNotional = 0;

  for (let i = 0; i < trades.length; i += 1) {
    const trade = trades[i];
    if (trade.isBuyerMaker) {
      sellUsdt += trade.notional;
    } else {
      buyUsdt += trade.notional;
    }
    if (trade.notional > maxNotional) {
      maxNotional = trade.notional;
    }
  }

  const total = buyUsdt + sellUsdt;
  const buyPct = total > 0 ? Math.round((buyUsdt / total) * 100) : 50;

  return {
    buyUsdt,
    sellUsdt,
    deltaUsdt: buyUsdt - sellUsdt,
    buyPct,
    sellPct: 100 - buyPct,
    maxNotional,
  };
}

export function useTimeAndSales(
  symbol: string,
  maxTrades = 150,
): UseTimeAndSalesResult {
  const [trades, setTrades] = useState<AggTrade[]>([]);
  const [stats, setStats] = useState<TimeAndSalesStats>(EMPTY_STATS);
  const [spec, setSpec] = useState<SymbolSpec>(DEFAULT_SPEC);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");

  const bufferRef = useRef<AggTrade[]>([]);
  const highestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let hasLoadedSnapshot = false;
    let dirty = false;
    let abortController: AbortController | null = null;

    bufferRef.current = [];
    highestIdRef.current = 0;
    setTrades([]);
    setStats(EMPTY_STATS);
    setStatus("connecting");

    const flushNow = () => {
      if (cancelled) return;
      dirty = false;
      const next = bufferRef.current.slice(0, maxTrades);
      setTrades(next);
      setStats(computeStats(next));
    };

    const mergeTrades = (incoming: AggTrade[]) => {
      const byId = new Map<number, AggTrade>();
      for (let i = 0; i < bufferRef.current.length; i += 1) {
        const item = bufferRef.current[i];
        byId.set(item.id, item);
      }
      for (let i = 0; i < incoming.length; i += 1) {
        const item = incoming[i];
        byId.set(item.id, item);
      }

      const merged = Array.from(byId.values())
        .sort((a, b) => b.id - a.id)
        .slice(0, maxTrades);

      bufferRef.current = merged;
      highestIdRef.current = merged[0]?.id ?? 0;
      hasLoadedSnapshot = true;
      flushNow();
    };

    const loadSnapshot = async () => {
      abortController?.abort();
      const controller = new AbortController();
      abortController = controller;

      try {
        const [nextSpec, recentTrades] = await Promise.all([
          getSymbolSpec(symbol),
          fetchRecentAggTrades(symbol, maxTrades, controller.signal).catch(
            (err) => {
              if (controller.signal.aborted) throw err;
              return [] as AggTrade[];
            },
          ),
        ]);
        if (cancelled || abortController !== controller) return;

        setSpec(nextSpec);
        mergeTrades(recentTrades);
      } catch {
        if (cancelled || controller.signal.aborted) return;
      }
    };

    const unsubscribe = subscribeAggTradeStream(symbol, {
      onTrade: (trade) => {
        if (cancelled) return;

        if (!hasLoadedSnapshot) {
          bufferRef.current.push(trade);
          if (bufferRef.current.length > maxTrades * 2) {
            bufferRef.current.splice(0, bufferRef.current.length - maxTrades);
          }
          if (trade.id > highestIdRef.current) {
            highestIdRef.current = trade.id;
          }
          dirty = true;
          return;
        }

        if (trade.id <= highestIdRef.current) return;

        highestIdRef.current = trade.id;
        bufferRef.current.unshift(trade);
        if (bufferRef.current.length > maxTrades) {
          bufferRef.current.length = maxTrades;
        }
        dirty = true;
      },
      onStatus: (wsStatus) => {
        if (cancelled) return;
        setStatus(wsStatus);
      },
      onReconnect: () => {
        if (cancelled) return;
        void loadSnapshot();
      },
    });

    void loadSnapshot();

    const flushTimer = window.setInterval(() => {
      if (dirty) flushNow();
    }, 120);

    return () => {
      cancelled = true;
      abortController?.abort();
      window.clearInterval(flushTimer);
      unsubscribe();
    };
  }, [symbol, maxTrades]);

  return { trades, stats, spec, status };
}
