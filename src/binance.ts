import type { UTCTimestamp } from "lightweight-charts";
import type {
  CandleBar,
  ConnectionStatus,
  PairSymbol,
  SymbolSpec,
  Timeframe,
} from "./types";

const REST_BASE = "https://fapi.binance.com/fapi/v1";
const WS_BASE = "wss://fstream.binance.com/ws";

const FALLBACK_SPECS: Record<PairSymbol, SymbolSpec> = {
  XAUUSDT: { tickSize: 0.01, precision: 2 },
  BTCUSDT: { tickSize: 0.1, precision: 1 },
  ETHUSDT: { tickSize: 0.01, precision: 2 },
  SOLUSDT: { tickSize: 0.01, precision: 2 },
};

const cachedSpecs = new Map<string, SymbolSpec>();
let exchangeInfoPromise: Promise<void> | null = null;

function tickSizeToPrecision(tickSize: number): number {
  if (!Number.isFinite(tickSize) || tickSize <= 0) return 2;
  const text = tickSize.toString();
  if (text.includes("e-")) {
    return Number(text.split("e-")[1]) || 2;
  }
  const dotIndex = text.indexOf(".");
  if (dotIndex === -1) return 0;
  return text.replace(/0+$/, "").length - dotIndex - 1;
}

export async function getSymbolSpec(symbol: PairSymbol): Promise<SymbolSpec> {
  const existing = cachedSpecs.get(symbol);
  if (existing) return existing;

  if (!exchangeInfoPromise) {
    exchangeInfoPromise = fetch(`${REST_BASE}/exchangeInfo`)
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        const symbols = Array.isArray(data?.symbols) ? data.symbols : [];
        for (const item of symbols) {
          const filters = Array.isArray(item?.filters) ? item.filters : [];
          const priceFilter = filters.find(
            (f: { filterType?: string; tickSize?: string }) =>
              f.filterType === "PRICE_FILTER",
          );
          const tick = Number(priceFilter?.tickSize);
          if (item?.symbol && tick > 0) {
            cachedSpecs.set(item.symbol, {
              tickSize: tick,
              precision: tickSizeToPrecision(tick),
            });
          }
        }
      })
      .catch(() => {
        exchangeInfoPromise = null;
      });
  }

  await exchangeInfoPromise;
  return cachedSpecs.get(symbol) ?? FALLBACK_SPECS[symbol];
}

export function normalizeBars(bars: CandleBar[]): CandleBar[] {
  const byTime = new Map<number, CandleBar>();
  for (const bar of bars) {
    if (Number.isFinite(bar.time) && Number.isFinite(bar.close)) {
      byTime.set(bar.time, bar);
    }
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

export async function fetchKlines(
  symbol: PairSymbol,
  timeframe: Timeframe,
  endTimeMs?: number,
  limit = 500,
): Promise<CandleBar[]> {
  const params = new URLSearchParams({
    symbol,
    interval: timeframe,
    limit: String(limit),
  });

  if (endTimeMs !== undefined) {
    params.set("endTime", String(endTimeMs));
  }

  const res = await fetch(`${REST_BASE}/klines?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Binance REST error: ${res.status}`);
  }

  const raw: unknown[][] = await res.json();
  const mapped: CandleBar[] = raw.map((row) => ({
    time: Math.floor(Number(row[0]) / 1000) as UTCTimestamp,
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
  }));

  return normalizeBars(mapped);
}

interface StreamHandlers {
  onCandle: (bar: CandleBar) => void;
  onStatus: (status: ConnectionStatus) => void;
  onReconnect?: () => void;
}

export function subscribeKlineStream(
  symbol: PairSymbol,
  timeframe: Timeframe,
  handlers: StreamHandlers,
): () => void {
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let closed = false;
  let hasConnectedOnce = false;

  const connect = () => {
    if (closed) return;
    handlers.onStatus(hasConnectedOnce ? "reconnecting" : "connecting");

    const streamName = `${symbol.toLowerCase()}@kline_${timeframe}`;
    ws = new WebSocket(`${WS_BASE}/${streamName}`);

    ws.onopen = () => {
      if (closed) return;
      const isReconnect = hasConnectedOnce;
      hasConnectedOnce = true;
      handlers.onStatus("live");
      if (isReconnect) {
        handlers.onReconnect?.();
      }
    };

    ws.onmessage = (event) => {
      if (closed) return;
      const payload = JSON.parse(event.data);
      const k = payload.k;
      if (!k) return;

      handlers.onCandle({
        time: Math.floor(Number(k.t) / 1000) as UTCTimestamp,
        open: Number(k.o),
        high: Number(k.h),
        low: Number(k.l),
        close: Number(k.c),
        volume: Number(k.v),
      });
    };

    ws.onclose = () => {
      if (closed) {
        handlers.onStatus("disconnected");
        return;
      }
      handlers.onStatus("reconnecting");
      reconnectTimer = window.setTimeout(connect, 2000);
    };

    ws.onerror = () => {
      ws?.close();
    };
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }
    ws?.close();
  };
}
