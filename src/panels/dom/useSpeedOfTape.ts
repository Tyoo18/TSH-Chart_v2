import { useCallback, useEffect, useRef, useState } from "react";
import type { AggTrade, ConnectionStatus, PairSymbol } from "../../core/types";
import { subscribeAggTradeStream } from "../../data/binance";

export type SotMetric = "trades" | "notional";
export type SotWindowSec = 1 | 5 | 10;

export interface SotSettings {
  metric: SotMetric;
  windowSec: SotWindowSec;
  spikeMultiplier: number;
}

export interface SotSnapshot {
  buyRate: number;
  sellRate: number;
  totalRate: number;
  buyPct: number;
  sellPct: number;
  baselineRate: number;
  multiplier: number | null;
  isSpike: boolean;
  isWarmingUp: boolean;
  elapsedSec: number;
  hasTrades: boolean;
}

export const SOT_STORAGE_KEY = "tsh-chart:sot-settings:v1";
export const SOT_WINDOW_OPTIONS: SotWindowSec[] = [1, 5, 10];
export const SOT_BASELINE_SEC = 300;
export const SOT_WARMUP_SEC = 60;
const SOT_TICK_MS = 250;
const SOT_MIN_SPIKE = 1.1;
const SOT_MAX_SPIKE = 20;

export const DEFAULT_SOT_SETTINGS: SotSettings = {
  metric: "trades",
  windowSec: 5,
  spikeMultiplier: 2,
};

const EMPTY_SNAPSHOT: SotSnapshot = {
  buyRate: 0,
  sellRate: 0,
  totalRate: 0,
  buyPct: 50,
  sellPct: 50,
  baselineRate: 0,
  multiplier: null,
  isSpike: false,
  isWarmingUp: true,
  elapsedSec: 0,
  hasTrades: false,
};

function sanitizeSpikeMultiplier(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_SOT_SETTINGS.spikeMultiplier;
  return Math.min(SOT_MAX_SPIKE, Math.max(SOT_MIN_SPIKE, Math.round(num * 10) / 10));
}

function loadSotSettings(): SotSettings {
  try {
    const raw = window.localStorage.getItem(SOT_STORAGE_KEY);
    if (!raw) return DEFAULT_SOT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SotSettings>;
    const metric: SotMetric =
      parsed.metric === "notional" ? "notional" : "trades";
    const win = Number(parsed.windowSec);
    const windowSec: SotWindowSec =
      win === 1 || win === 5 || win === 10 ? win : DEFAULT_SOT_SETTINGS.windowSec;
    return {
      metric,
      windowSec,
      spikeMultiplier: sanitizeSpikeMultiplier(parsed.spikeMultiplier),
    };
  } catch {
    return DEFAULT_SOT_SETTINGS;
  }
}

interface RingState {
  sec: Int32Array;
  buyTrades: Float64Array;
  sellTrades: Float64Array;
  buyNotional: Float64Array;
  sellNotional: Float64Array;
  lastSec: number;
  startedAtSec: number;
  highestTradeId: number;
  hasTrades: boolean;
}

function createRingState(): RingState {
  return {
    sec: new Int32Array(SOT_BASELINE_SEC),
    buyTrades: new Float64Array(SOT_BASELINE_SEC),
    sellTrades: new Float64Array(SOT_BASELINE_SEC),
    buyNotional: new Float64Array(SOT_BASELINE_SEC),
    sellNotional: new Float64Array(SOT_BASELINE_SEC),
    lastSec: 0,
    startedAtSec: 0,
    highestTradeId: -1,
    hasTrades: false,
  };
}

function resetRingState(ring: RingState): void {
  ring.sec.fill(0);
  ring.buyTrades.fill(0);
  ring.sellTrades.fill(0);
  ring.buyNotional.fill(0);
  ring.sellNotional.fill(0);
  ring.lastSec = 0;
  ring.startedAtSec = 0;
  ring.highestTradeId = -1;
  ring.hasTrades = false;
}

function clearSlotIfStale(ring: RingState, sec: number, idx: number): void {
  if (ring.sec[idx] !== sec) {
    ring.sec[idx] = sec;
    ring.buyTrades[idx] = 0;
    ring.sellTrades[idx] = 0;
    ring.buyNotional[idx] = 0;
    ring.sellNotional[idx] = 0;
  }
}

function recordTrade(ring: RingState, trade: AggTrade, nowSec: number): void {
  if (trade.id <= ring.highestTradeId) return;
  ring.highestTradeId = trade.id;

  if (ring.startedAtSec === 0) {
    ring.startedAtSec = nowSec;
  }
  ring.lastSec = nowSec;
  ring.hasTrades = true;

  const idx = ((nowSec % SOT_BASELINE_SEC) + SOT_BASELINE_SEC) % SOT_BASELINE_SEC;
  clearSlotIfStale(ring, nowSec, idx);

  const count =
    typeof trade.tradeCount === "number" &&
    Number.isFinite(trade.tradeCount) &&
    trade.tradeCount > 0
      ? trade.tradeCount
      : 1;

  if (trade.isBuyerMaker) {
    ring.sellTrades[idx] += count;
    ring.sellNotional[idx] += trade.notional;
  } else {
    ring.buyTrades[idx] += count;
    ring.buyNotional[idx] += trade.notional;
  }
}

function computeSnapshot(
  ring: RingState,
  nowSec: number,
  settings: SotSettings,
): SotSnapshot {
  if (ring.startedAtSec === 0) {
    return EMPTY_SNAPSHOT;
  }

  const buyArr = settings.metric === "trades" ? ring.buyTrades : ring.buyNotional;
  const sellArr = settings.metric === "trades" ? ring.sellTrades : ring.sellNotional;

  let winBuy = 0;
  let winSell = 0;
  const windowSec = settings.windowSec;
  for (let offset = 0; offset < windowSec; offset += 1) {
    const s = nowSec - offset;
    const idx = ((s % SOT_BASELINE_SEC) + SOT_BASELINE_SEC) % SOT_BASELINE_SEC;
    if (ring.sec[idx] === s) {
      winBuy += buyArr[idx];
      winSell += sellArr[idx];
    }
  }

  const buyRate = winBuy / windowSec;
  const sellRate = winSell / windowSec;
  const totalRate = buyRate + sellRate;
  const buyPct = totalRate > 0 ? Math.round((buyRate / totalRate) * 100) : 50;
  const sellPct = 100 - buyPct;

  const rawElapsed = Math.max(1, nowSec - ring.startedAtSec + 1);
  const elapsedSec = Math.min(SOT_BASELINE_SEC, rawElapsed);
  const isWarmingUp = elapsedSec < SOT_WARMUP_SEC;

  let baselineRate = 0;
  let multiplier: number | null = null;
  let isSpike = false;

  if (!isWarmingUp) {
    let baseSum = 0;
    for (let offset = 0; offset < elapsedSec; offset += 1) {
      const s = nowSec - offset;
      const idx = ((s % SOT_BASELINE_SEC) + SOT_BASELINE_SEC) % SOT_BASELINE_SEC;
      if (ring.sec[idx] === s) {
        baseSum += buyArr[idx] + sellArr[idx];
      }
    }
    baselineRate = baseSum / elapsedSec;
    if (baselineRate > 0) {
      multiplier = totalRate / baselineRate;
      isSpike = multiplier >= settings.spikeMultiplier;
    }
  }

  return {
    buyRate,
    sellRate,
    totalRate,
    buyPct,
    sellPct,
    baselineRate,
    multiplier,
    isSpike,
    isWarmingUp,
    elapsedSec,
    hasTrades: ring.hasTrades,
  };
}

export function useSpeedOfTape(symbol: PairSymbol) {
  const sym = symbol.toUpperCase();
  const [settings, setSettings] = useState<SotSettings>(loadSotSettings);
  const [snapshotState, setSnapshotState] = useState<{
    symbol: string;
    snapshot: SotSnapshot;
  }>({ symbol: sym, snapshot: EMPTY_SNAPSHOT });
  const [statusState, setStatusState] = useState<{
    symbol: string;
    status: ConnectionStatus;
  }>({ symbol: sym, status: "connecting" });

  const settingsRef = useRef<SotSettings>(settings);
  const ringRef = useRef<RingState>(createRingState());

  useEffect(() => {
    settingsRef.current = settings;
    try {
      window.localStorage.setItem(SOT_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Abaikan jika storage penuh atau diblokir
    }
  }, [settings]);

  const updateSettings = useCallback(
    (patch: Partial<SotSettings>) => {
      const prev = settingsRef.current;
      const next: SotSettings = {
        metric:
          patch.metric === "notional" || patch.metric === "trades"
            ? patch.metric
            : prev.metric,
        windowSec:
          patch.windowSec === 1 || patch.windowSec === 5 || patch.windowSec === 10
            ? patch.windowSec
            : prev.windowSec,
        spikeMultiplier:
          patch.spikeMultiplier !== undefined
            ? sanitizeSpikeMultiplier(patch.spikeMultiplier)
            : prev.spikeMultiplier,
      };
      settingsRef.current = next;
      setSettings(next);
      setSnapshotState({
        symbol: sym,
        snapshot: computeSnapshot(
          ringRef.current,
          Math.floor(Date.now() / 1000),
          next,
        ),
      });
    },
    [sym],
  );

  useEffect(() => {
    let cancelled = false;
    const ring = ringRef.current;

    resetRingState(ring);

    const unsubscribe = subscribeAggTradeStream(sym, {
      onTrade: (trade) => {
        if (cancelled) return;
        recordTrade(ring, trade, Math.floor(Date.now() / 1000));
      },
      onStatus: (wsStatus) => {
        if (cancelled) return;
        setStatusState({ symbol: sym, status: wsStatus });
      },
      onReconnect: () => {
        if (cancelled) return;
        resetRingState(ring);
        setSnapshotState({ symbol: sym, snapshot: EMPTY_SNAPSHOT });
      },
    });

    const timer = window.setInterval(() => {
      if (cancelled) return;
      const nowSec = Math.floor(Date.now() / 1000);
      setSnapshotState({
        symbol: sym,
        snapshot: computeSnapshot(ring, nowSec, settingsRef.current),
      });
    }, SOT_TICK_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      unsubscribe();
    };
  }, [sym]);

  return {
    snapshot:
      snapshotState.symbol === sym ? snapshotState.snapshot : EMPTY_SNAPSHOT,
    settings,
    updateSettings,
    status: statusState.symbol === sym ? statusState.status : "connecting",
  };
}
