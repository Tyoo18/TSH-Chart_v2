import { useCallback, useEffect, useRef, useState } from "react";
import type { AggTrade, ConnectionStatus, SymbolSpec } from "../../core/types";
import {
  fetchRecentAggTrades,
  getSymbolSpec,
  subscribeAggTradeStream,
} from "../../data/binance";
import {
  getCachedTradesDesc,
  subscribeBigTradesCache,
} from "../../indicators/big-trades/bigTradesCache";
import { matchesBigTradeSync } from "../../indicators/big-trades/bigTradesSync";
import type { BigTradesUnitMode } from "../../indicators/big-trades/types";

export interface TimeAndSalesStats {
  buyUsdt: number;
  sellUsdt: number;
  deltaUsdt: number;
  buyPct: number;
  sellPct: number;
  maxNotional: number;
}

export interface TsBigFilterConfig {
  enabled: boolean;
  unitMode: BigTradesUnitMode;
  minThreshold: number;
  maxThreshold: number;
}

export interface UseTimeAndSalesResult {
  trades: AggTrade[];
  bigTrades: AggTrade[];
  stats: TimeAndSalesStats;
  bigStats: TimeAndSalesStats;
  spec: SymbolSpec;
  status: ConnectionStatus;
}

const DEFAULT_SPEC: SymbolSpec = { tickSize: 0.01, precision: 2 };
const INITIAL_FETCH_LIMIT = 500;
const HISTORY_CAP = 1000;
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
  bigFilter: TsBigFilterConfig | null = null,
): UseTimeAndSalesResult {
  const sym = symbol.toUpperCase();
  const bigEnabled = bigFilter?.enabled === true;
  const bigUnitMode = bigFilter?.unitMode ?? "notional";
  const bigMinThreshold = bigFilter?.minThreshold ?? 0;
  const bigMaxThreshold = bigFilter?.maxThreshold ?? 0;

  const [trades, setTrades] = useState<AggTrade[]>([]);
  const [bigTrades, setBigTrades] = useState<AggTrade[]>([]);
  const [stats, setStats] = useState<TimeAndSalesStats>(EMPTY_STATS);
  const [bigStats, setBigStats] = useState<TimeAndSalesStats>(EMPTY_STATS);
  const [spec, setSpec] = useState<SymbolSpec>(DEFAULT_SPEC);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");

  const allHistoryRef = useRef<AggTrade[]>([]);
  const highestIdRef = useRef(0);
  const bigDirtyRef = useRef(false);
  const bigFilterRef = useRef<TsBigFilterConfig | null>(null);

  const rebuildBigTrades = useCallback(
    (filter: TsBigFilterConfig | null) => {
      if (!filter || !filter.enabled || filter.minThreshold <= 0) {
        bigDirtyRef.current = false;
        setBigTrades([]);
        setBigStats(EMPTY_STATS);
        return;
      }

      const matcher = (trade: AggTrade) => matchesBigTradeSync(trade, filter);
      const fromCache = getCachedTradesDesc(sym, matcher, maxTrades);
      const byId = new Map<number, AggTrade>();

      for (let i = 0; i < fromCache.length; i += 1) {
        byId.set(fromCache[i].id, fromCache[i]);
      }
      for (let i = 0; i < allHistoryRef.current.length; i += 1) {
        const trade = allHistoryRef.current[i];
        if (matcher(trade)) {
          byId.set(trade.id, trade);
        }
      }

      const merged = Array.from(byId.values())
        .sort((a, b) => b.id - a.id)
        .slice(0, maxTrades);

      bigDirtyRef.current = false;
      setBigTrades(merged);
      setBigStats(computeStats(merged));
    },
    [sym, maxTrades],
  );

  useEffect(() => {
    let cancelled = false;
    let hasLoadedSnapshot = false;
    let dirty = false;
    let abortController: AbortController | null = null;

    allHistoryRef.current = [];
    highestIdRef.current = 0;
    bigDirtyRef.current = false;
    setTrades([]);
    setBigTrades([]);
    setStats(EMPTY_STATS);
    setBigStats(EMPTY_STATS);
    setStatus("connecting");

    const flushNow = () => {
      if (cancelled) return;
      dirty = false;
      const nextAll = allHistoryRef.current.slice(0, maxTrades);
      setTrades(nextAll);
      setStats(computeStats(nextAll));

      if (bigDirtyRef.current && bigFilterRef.current?.enabled) {
        rebuildBigTrades(bigFilterRef.current);
      }
    };

    const mergeTrades = (incoming: AggTrade[]) => {
      const byId = new Map<number, AggTrade>();
      for (let i = 0; i < allHistoryRef.current.length; i += 1) {
        const item = allHistoryRef.current[i];
        byId.set(item.id, item);
      }
      for (let i = 0; i < incoming.length; i += 1) {
        const item = incoming[i];
        byId.set(item.id, item);
      }

      const merged = Array.from(byId.values())
        .sort((a, b) => b.id - a.id)
        .slice(0, HISTORY_CAP);

      allHistoryRef.current = merged;
      highestIdRef.current = merged[0]?.id ?? 0;

      if (bigFilterRef.current?.enabled) {
        bigDirtyRef.current = true;
      }

      hasLoadedSnapshot = true;
      flushNow();
    };

    const loadSnapshot = async () => {
      abortController?.abort();
      const controller = new AbortController();
      abortController = controller;

      try {
        const [nextSpec, recentTrades] = await Promise.all([
          getSymbolSpec(sym),
          fetchRecentAggTrades(
            sym,
            INITIAL_FETCH_LIMIT,
            controller.signal,
          ).catch((err) => {
            if (controller.signal.aborted) throw err;
            return [] as AggTrade[];
          }),
        ]);
        if (cancelled || abortController !== controller) return;

        setSpec(nextSpec);
        mergeTrades(recentTrades);
      } catch {
        if (cancelled || controller.signal.aborted) return;
      }
    };

    const unsubscribe = subscribeAggTradeStream(sym, {
      onTrade: (trade) => {
        if (cancelled) return;

        if (!hasLoadedSnapshot) {
          allHistoryRef.current.push(trade);
          if (allHistoryRef.current.length > HISTORY_CAP) {
            allHistoryRef.current.splice(
              0,
              allHistoryRef.current.length - HISTORY_CAP,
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
        allHistoryRef.current.unshift(trade);
        if (allHistoryRef.current.length > HISTORY_CAP) {
          allHistoryRef.current.length = HISTORY_CAP;
        }

        const filter = bigFilterRef.current;
        if (filter?.enabled && matchesBigTradeSync(trade, filter)) {
          bigDirtyRef.current = true;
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
  }, [sym, maxTrades, rebuildBigTrades]);

  useEffect(() => {
    const active: TsBigFilterConfig | null =
      bigEnabled && bigMinThreshold > 0
        ? {
            enabled: true,
            unitMode: bigUnitMode,
            minThreshold: bigMinThreshold,
            maxThreshold: bigMaxThreshold,
          }
        : null;
    bigFilterRef.current = active;
    rebuildBigTrades(active);

    if (!active) return;

    return subscribeBigTradesCache(sym, () => {
      rebuildBigTrades(bigFilterRef.current);
    });
  }, [
    sym,
    bigEnabled,
    bigUnitMode,
    bigMinThreshold,
    bigMaxThreshold,
    rebuildBigTrades,
  ]);

  return { trades, bigTrades, stats, bigStats, spec, status };
}
