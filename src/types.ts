import type { UTCTimestamp } from "lightweight-charts";

export type PairSymbol = string;

export type Timeframe =
  | "1m"
  | "3m"
  | "5m"
  | "15m"
  | "30m"
  | "1h"
  | "2h"
  | "4h"
  | "1d";

export const ALL_TIMEFRAMES: Timeframe[] = [
  "1m",
  "3m",
  "5m",
  "15m",
  "30m",
  "1h",
  "2h",
  "4h",
  "1d",
];

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "3m": 180,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1h": 3600,
  "2h": 7200,
  "4h": 14400,
  "1d": 86400,
};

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

export interface BinanceMarketItem {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  description: string;
  lastPrice?: number;
  priceChangePercent?: number;
  quoteVolume?: number;
}

export type LayoutPreset = "1x1" | "2x1" | "1x2" | "1+2" | "2+1" | "2x2";

export type DockPosition = "left" | "right" | "bottom";

export type DockPanelId = "dom" | "ts";

export interface ChartPaneConfig {
  id: string;
  symbol: string;
  timeframe: Timeframe;
}

export interface PanelDockConfig {
  visible: boolean;
  position: DockPosition;
  size: number;
  order: number;
}

export interface WorkspaceState {
  version: 1;
  layout: LayoutPreset;
  activePaneId: string;
  panes: ChartPaneConfig[];
  favoriteSymbols: string[];
  favoriteTimeframes: Timeframe[];
  splitRatios: [number, number];
  panelDocks: Record<DockPanelId, PanelDockConfig>;
}
