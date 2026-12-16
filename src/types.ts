import type { UTCTimestamp } from "lightweight-charts";

export type PairSymbol = "XAUUSDT" | "BTCUSDT" | "ETHUSDT" | "SOLUSDT";

export type Timeframe = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";

export type ConnectionStatus =
  | "connecting"
  | "live"
  | "reconnecting"
  | "disconnected";

export interface CandleBar {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SymbolSpec {
  tickSize: number;
  precision: number;
}
