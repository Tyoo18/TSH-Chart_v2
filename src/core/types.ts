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

export interface BookTicker {
  bidPrice: number;
  askPrice: number;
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

export type DockPanelId = "dom" | "ts" | "fp";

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

export type PriceLineLength = "full" | "current";

export type LineStyleType = "solid" | "dashed" | "dotted";

export type ThemeMode = "dark" | "light";

export interface ChartThemeSettings {
  uiMode: ThemeMode;

  // Symbol / Candles
  upColor: string;
  downColor: string;
  showBorders: boolean;
  borderUpColor: string;
  borderDownColor: string;
  showWicks: boolean;
  wickUpColor: string;
  wickDownColor: string;

  // Scales & Lines
  noOverlappingLabels: boolean;
  showLastPriceLine: boolean;
  priceLineColor: string;
  priceLineLength: PriceLineLength;
  priceLineStyle: LineStyleType;
  showBidAskLines: boolean;
  bidLineColor: string;
  askLineColor: string;
  showCountdown: boolean;

  // Canvas
  background: string;
  showVertGrid: boolean;
  showHorzGrid: boolean;
  gridColor: string;
  crosshairColor: string;

  // Overall UI Theme Tokens
  uiSurface: string;
  uiElevated: string;
  uiSubtle: string;
  uiBorder: string;
  uiBorderStrong: string;
  uiTextPrimary: string;
  uiTextSecondary: string;
  uiTextMuted: string;
  uiAccent: string;
  uiAccentForeground: string;

  // Orderflow Signal Colors (single source of truth for CSS & canvas)
  buyColor: string;
  sellColor: string;
  highlightColor: string;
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
  theme: ChartThemeSettings;
}

export type OrderBookLevelTuple = [string, string];

export interface OrderBookSnapshot {
  lastUpdateId: number;
  bids: OrderBookLevelTuple[];
  asks: OrderBookLevelTuple[];
}

export interface DepthDiffEvent {
  E: number;
  U: number;
  u: number;
  pu: number;
  b: OrderBookLevelTuple[];
  a: OrderBookLevelTuple[];
}

export interface AggTrade {
  id: number;
  price: number;
  qty: number;
  notional: number;
  time: number;
  isBuyerMaker: boolean;
  tradeCount?: number;
}

export type SessionId = "asia" | "london" | "ny";

export type TimelineMaxTimeframe = "1h" | "4h" | "1d";

export type NewsImpact = "high" | "medium";

export type NewsImpactFilter = "high" | "medium_high";

export type NewsCurrency = "USD" | "EUR" | "GBP" | "JPY";

export const ALL_NEWS_CURRENCIES: NewsCurrency[] = ["USD", "EUR", "GBP", "JPY"];

export interface EconomicNewsEvent {
  id: string;
  title: string;
  currency: NewsCurrency;
  impact: NewsImpact;
  timeSec: number;
  forecast?: string;
  previous?: string;
  actual?: string;
}

export interface TimelineSettings {
  stripEnabled: boolean;
  sessionsEnabled: boolean;
  showAsia: boolean;
  showLondon: boolean;
  showNy: boolean;
  highlightLondonNy: boolean;
  highlightAsiaLondon: boolean;
  showChartLines: boolean;
  maxTimeframe: TimelineMaxTimeframe;
  newsEnabled: boolean;
  newsImpactFilter: NewsImpactFilter;
  newsCurrencies: NewsCurrency[];
  newsEndpoint: string;
  hmrEnabled: boolean;
  hmrNewsEnabled: boolean;
  hmrNewsBeforeMin: number;
  hmrNewsAfterMin: number;
  hmrRolloverEnabled: boolean;
  hmrWeekendEnabled: boolean;
  hmrCustomEnabled: boolean;
  hmrCustomLabel: string;
  hmrCustomStart: string;
  hmrCustomEnd: string;
  hmrTopbarEnabled: boolean;
}

export interface CandleBar {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume?: number;
  takerBuyVolume?: number;
  takerBuyQuoteVolume?: number;
}
