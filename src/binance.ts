import type { UTCTimestamp } from "lightweight-charts";
import type {
  CandleBar,
  ConnectionStatus,
  PairSymbol,
  Timeframe,
} from "./types";

const REST_BASE = "https://fapi.binance.com/fapi/v1/klines";
const WS_BASE = "wss://fstream.binance.com/ws";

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

  const res = await fetch(`${REST_BASE}?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Binance REST error: ${res.status}`);
  }

  const raw: unknown[][] = await res.json();
  return raw.map((row) => ({
    time: Math.floor(Number(row[0]) / 1000) as UTCTimestamp,
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
  }));
}

export function subscribeKlineStream(
  symbol: PairSymbol,
  timeframe: Timeframe,
  onCandle: (bar: CandleBar) => void,
  onStatus: (status: ConnectionStatus) => void,
): () => void {
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let closed = false;

  const connect = () => {
    if (closed) return;
    onStatus("connecting");

    const streamName = `${symbol.toLowerCase()}@kline_${timeframe}`;
    ws = new WebSocket(`${WS_BASE}/${streamName}`);

    ws.onopen = () => {
      if (!closed) onStatus("live");
    };

    ws.onmessage = (event) => {
      if (closed) return;
      const payload = JSON.parse(event.data);
      const k = payload.k;
      if (!k) return;

      onCandle({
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
        onStatus("disconnected");
        return;
      }
      onStatus("reconnecting");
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
