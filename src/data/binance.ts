import type { UTCTimestamp } from "lightweight-charts";
import type {
  AggTrade,
  BinanceMarketItem,
  BookTicker,
  CandleBar,
  ConnectionStatus,
  DepthDiffEvent,
  OrderBookSnapshot,
  PairSymbol,
  SymbolSpec,
  Timeframe,
} from "../core/types";

const REST_BASE = "https://fapi.binance.com/fapi/v1";
const WS_MARKET_BASE = "wss://fstream.binance.com/market/ws";
const WS_PUBLIC_BASE = "wss://fstream.binance.com/public/ws";

const KNOWN_SPECS: Record<string, SymbolSpec> = {
  XAUUSDT: { tickSize: 0.01, precision: 2 },
  XAGUSDT: { tickSize: 0.001, precision: 3 },
  BTCUSDT: { tickSize: 0.1, precision: 1 },
  ETHUSDT: { tickSize: 0.01, precision: 2 },
  SOLUSDT: { tickSize: 0.01, precision: 2 },
};

const KNOWN_DESCRIPTIONS: Record<string, string> = {
  XAUUSDT: "Gold / TetherUS PERPETUAL CONTRACT",
  XAGUSDT: "Silver / TetherUS PERPETUAL CONTRACT",
  BTCUSDT: "Bitcoin / TetherUS PERPETUAL CONTRACT",
  ETHUSDT: "Ethereum / TetherUS PERPETUAL CONTRACT",
  SOLUSDT: "Solana / TetherUS PERPETUAL CONTRACT",
};

const FALLBACK_MARKETS: BinanceMarketItem[] = [
  {
    symbol: "XAUUSDT",
    baseAsset: "XAU",
    quoteAsset: "USDT",
    description: KNOWN_DESCRIPTIONS.XAUUSDT,
  },
  {
    symbol: "XAGUSDT",
    baseAsset: "XAG",
    quoteAsset: "USDT",
    description: KNOWN_DESCRIPTIONS.XAGUSDT,
  },
  {
    symbol: "BTCUSDT",
    baseAsset: "BTC",
    quoteAsset: "USDT",
    description: KNOWN_DESCRIPTIONS.BTCUSDT,
  },
  {
    symbol: "ETHUSDT",
    baseAsset: "ETH",
    quoteAsset: "USDT",
    description: KNOWN_DESCRIPTIONS.ETHUSDT,
  },
  {
    symbol: "SOLUSDT",
    baseAsset: "SOL",
    quoteAsset: "USDT",
    description: KNOWN_DESCRIPTIONS.SOLUSDT,
  },
];

const PINNED_TOP = new Set([
  "BTCUSDT",
  "ETHUSDT",
  "SOLUSDT",
  "BNBUSDT",
  "XRPUSDT",
  "DOGEUSDT",
]);

const cachedSpecs = new Map<string, SymbolSpec>();
let cachedMarkets: BinanceMarketItem[] | null = null;
let exchangeInfoPromise: Promise<unknown> | null = null;

let serverClockOffsetMs = 0;
let hasClockSync = false;

export function getServerNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}

function updateServerClock(serverEventMs: number): void {
  if (!Number.isFinite(serverEventMs) || serverEventMs <= 0) return;
  const sampleOffset = serverEventMs - Date.now();
  if (!hasClockSync) {
    serverClockOffsetMs = sampleOffset;
    hasClockSync = true;
  } else {
    serverClockOffsetMs = serverClockOffsetMs * 0.9 + sampleOffset * 0.1;
  }
}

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

async function fetchExchangeInfoOnce(): Promise<unknown> {
  if (!exchangeInfoPromise) {
    exchangeInfoPromise = fetch(`${REST_BASE}/exchangeInfo`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
        return data;
      })
      .catch((err) => {
        exchangeInfoPromise = null;
        throw err;
      });
  }
  return exchangeInfoPromise;
}

export function getCachedSymbolSpec(symbol: PairSymbol): SymbolSpec {
  const sym = symbol.toUpperCase();
  return (
    cachedSpecs.get(sym) ??
    KNOWN_SPECS[sym] ?? { tickSize: 0.01, precision: 2 }
  );
}

export async function getSymbolSpec(symbol: PairSymbol): Promise<SymbolSpec> {
  const existing = cachedSpecs.get(symbol);
  if (existing) return existing;

  try {
    await fetchExchangeInfoOnce();
  } catch {
    // Gunakan fallback jika exchangeInfo sedang tidak terjangkau
  }

  return (
    cachedSpecs.get(symbol) ??
    KNOWN_SPECS[symbol] ?? { tickSize: 0.01, precision: 2 }
  );
}

export async function fetchBinanceMarkets(): Promise<BinanceMarketItem[]> {
  if (cachedMarkets) return cachedMarkets;

  const [infoData, tickerData] = await Promise.all([
    fetchExchangeInfoOnce().catch(() => null),
    fetch(`${REST_BASE}/ticker/24hr`)
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
  ]);

  const tickerMap = new Map<
    string,
    { lastPrice: number; priceChangePercent: number; quoteVolume: number }
  >();

  if (Array.isArray(tickerData)) {
    for (const t of tickerData) {
      if (t?.symbol) {
        tickerMap.set(t.symbol, {
          lastPrice: Number(t.lastPrice),
          priceChangePercent: Number(t.priceChangePercent),
          quoteVolume: Number(t.quoteVolume),
        });
      }
    }
  }

  const rawSymbols = Array.isArray(
    (infoData as { symbols?: unknown[] })?.symbols,
  )
    ? (infoData as { symbols: Array<Record<string, unknown>> }).symbols
    : [];

  const mapBySymbol = new Map<string, BinanceMarketItem>();

  for (const s of rawSymbols) {
    const contractType = String(s.contractType ?? "");
    const quoteAsset = String(s.quoteAsset ?? "");
    const status = String(s.status ?? "");
    if (
      !contractType.includes("PERPETUAL") ||
      quoteAsset !== "USDT" ||
      status !== "TRADING"
    ) {
      continue;
    }

    const sym = String(s.symbol);
    const base = String(s.baseAsset ?? sym.replace("USDT", ""));
    const tick = tickerMap.get(sym);

    mapBySymbol.set(sym, {
      symbol: sym,
      baseAsset: base,
      quoteAsset: "USDT",
      description:
        KNOWN_DESCRIPTIONS[sym] ?? `${base} / TetherUS PERPETUAL CONTRACT`,
      lastPrice: tick?.lastPrice,
      priceChangePercent: tick?.priceChangePercent,
      quoteVolume: tick?.quoteVolume ?? 0,
    });
  }

  for (const fallback of FALLBACK_MARKETS) {
    if (!mapBySymbol.has(fallback.symbol)) {
      const tick = tickerMap.get(fallback.symbol);
      mapBySymbol.set(fallback.symbol, {
        ...fallback,
        lastPrice: tick?.lastPrice,
        priceChangePercent: tick?.priceChangePercent,
        quoteVolume: tick?.quoteVolume ?? 0,
      });
    }
  }

  const list = Array.from(mapBySymbol.values()).sort((a, b) => {
    const aPin =
      a.symbol === "XAUUSDT" || a.symbol === "XAGUSDT"
        ? 2
        : PINNED_TOP.has(a.symbol)
          ? 1
          : 0;
    const bPin =
      b.symbol === "XAUUSDT" || b.symbol === "XAGUSDT"
        ? 2
        : PINNED_TOP.has(b.symbol)
          ? 1
          : 0;
    if (aPin !== bPin) return bPin - aPin;
    return (b.quoteVolume ?? 0) - (a.quoteVolume ?? 0);
  });

  if (rawSymbols.length > 0) {
    cachedMarkets = list;
  }

  return list;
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
  startTimeMs?: number,
  signal?: AbortSignal,
): Promise<CandleBar[]> {
  const params = new URLSearchParams({
    symbol,
    interval: timeframe,
    limit: String(limit),
  });

  if (startTimeMs !== undefined) {
    params.set("startTime", String(startTimeMs));
  }
  if (endTimeMs !== undefined) {
    params.set("endTime", String(endTimeMs));
  }

  const res = await fetch(`${REST_BASE}/klines?${params.toString()}`, {
    signal,
  });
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
    quoteVolume: row[7] !== undefined ? Number(row[7]) : undefined,
    takerBuyVolume: row[9] !== undefined ? Number(row[9]) : undefined,
    takerBuyQuoteVolume: row[10] !== undefined ? Number(row[10]) : undefined,
  }));

  return normalizeBars(mapped);
}

export async function fetchBookTicker(
  symbol: PairSymbol,
): Promise<BookTicker | null> {
  const params = new URLSearchParams({ symbol });
  const res = await fetch(
    `${REST_BASE}/ticker/bookTicker?${params.toString()}`,
  );
  if (!res.ok) return null;

  const data = await res.json();
  const bidPrice = Number(data?.bidPrice);
  const askPrice = Number(data?.askPrice);
  if (!Number.isFinite(bidPrice) || !Number.isFinite(askPrice)) return null;
  if (bidPrice <= 0 || askPrice <= 0) return null;

  return { bidPrice, askPrice };
}

export async function fetch24hOpenPrice(
  symbol: PairSymbol,
): Promise<number | null> {
  const params = new URLSearchParams({ symbol: symbol.toUpperCase() });
  const res = await fetch(`${REST_BASE}/ticker/24hr?${params.toString()}`);
  if (!res.ok) return null;

  const data = await res.json();
  const openPrice = Number(data?.openPrice);
  if (!Number.isFinite(openPrice) || openPrice <= 0) return null;
  return openPrice;
}

interface SharedBookTickerPoolEntry {
  listeners: Set<(ticker: BookTicker) => void>;
  ws: WebSocket | null;
  reconnectTimer: number | null;
  closed: boolean;
  lastTicker: BookTicker | null;
}

const bookTickerPool = new Map<string, SharedBookTickerPoolEntry>();

export function subscribeBookTickerStream(
  symbol: PairSymbol,
  onTicker: (ticker: BookTicker) => void,
): () => void {
  const key = symbol.toUpperCase();
  let entry = bookTickerPool.get(key);

  if (!entry) {
    entry = {
      listeners: new Set(),
      ws: null,
      reconnectTimer: null,
      closed: false,
      lastTicker: null,
    };
    bookTickerPool.set(key, entry);

    const active = entry;
    const connect = () => {
      if (active.closed) return;
      const streamName = `${key.toLowerCase()}@bookTicker`;
      const socket = new WebSocket(`${WS_PUBLIC_BASE}/${streamName}`);
      active.ws = socket;

      socket.onmessage = (event) => {
        if (active.closed || active.ws !== socket) return;
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
        const bidPrice = Number(payload?.b);
        const askPrice = Number(payload?.a);
        if (
          Number.isFinite(bidPrice) &&
          Number.isFinite(askPrice) &&
          bidPrice > 0 &&
          askPrice > 0
        ) {
          const ticker = { bidPrice, askPrice };
          active.lastTicker = ticker;
          active.listeners.forEach((fn) => fn(ticker));
        }
      };

      socket.onclose = () => {
        if (active.closed || active.ws !== socket) return;
        active.reconnectTimer = window.setTimeout(connect, 2000);
      };

      socket.onerror = () => {
        if (active.ws !== socket) return;
        socket.close();
      };
    };

    connect();
  }

  entry.listeners.add(onTicker);
  if (entry.lastTicker) {
    onTicker(entry.lastTicker);
  }

  const poolEntry = entry;
  return () => {
    poolEntry.listeners.delete(onTicker);
    if (poolEntry.listeners.size > 0) return;
    poolEntry.closed = true;
    if (poolEntry.reconnectTimer !== null) {
      window.clearTimeout(poolEntry.reconnectTimer);
      poolEntry.reconnectTimer = null;
    }
    poolEntry.ws?.close();
    poolEntry.ws = null;
    bookTickerPool.delete(key);
  };
}

export async function fetchOrderBookSnapshot(
  symbol: PairSymbol,
  limit = 1000,
  signal?: AbortSignal,
): Promise<OrderBookSnapshot> {
  const params = new URLSearchParams({
    symbol,
    limit: String(limit),
  });

  const res = await fetch(`${REST_BASE}/depth?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`Binance depth REST error: ${res.status}`);
  }

  const data = await res.json();
  const lastUpdateId = Number(data?.lastUpdateId);
  const bids: Array<[string, string]> = Array.isArray(data?.bids)
    ? data.bids
    : [];
  const asks: Array<[string, string]> = Array.isArray(data?.asks)
    ? data.asks
    : [];

  if (!Number.isFinite(lastUpdateId)) {
    throw new Error("Invalid depth snapshot payload");
  }

  return { lastUpdateId, bids, asks };
}

interface DepthStreamHandlers {
  onDiff: (event: DepthDiffEvent) => void;
  onStatus: (status: ConnectionStatus) => void;
  onReconnect?: () => void;
}

export function subscribeDepthStream(
  symbol: PairSymbol,
  handlers: DepthStreamHandlers,
): () => void {
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let watchdogTimer: number | null = null;
  let closed = false;
  let hasConnectedOnce = false;
  let lastActivityAt = Date.now();

  const scheduleReconnect = (delayMs = 2000) => {
    if (closed || reconnectTimer !== null) return;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delayMs);
  };

  const connect = () => {
    if (closed) return;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    handlers.onStatus(hasConnectedOnce ? "reconnecting" : "connecting");

    const streamName = `${symbol.toLowerCase()}@depth@100ms`;
    const socket = new WebSocket(`${WS_PUBLIC_BASE}/${streamName}`);
    ws = socket;
    lastActivityAt = Date.now();

    socket.onopen = () => {
      if (closed || ws !== socket) return;
      const isReconnect = hasConnectedOnce;
      hasConnectedOnce = true;
      lastActivityAt = Date.now();
      handlers.onStatus("live");
      if (isReconnect) {
        handlers.onReconnect?.();
      }
    };

    socket.onmessage = (event) => {
      if (closed || ws !== socket) return;
      lastActivityAt = Date.now();
      const payload = JSON.parse(event.data);
      if (typeof payload?.E === "number") {
        updateServerClock(payload.E);
      }

      const U = Number(payload?.U);
      const u = Number(payload?.u);
      const pu = Number(payload?.pu);
      if (!Number.isFinite(U) || !Number.isFinite(u) || !Number.isFinite(pu)) {
        return;
      }

      handlers.onDiff({
        E: typeof payload?.E === "number" ? payload.E : Date.now(),
        U,
        u,
        pu,
        b: Array.isArray(payload?.b) ? payload.b : [],
        a: Array.isArray(payload?.a) ? payload.a : [],
      });
    };

    socket.onclose = () => {
      if (closed) {
        handlers.onStatus("disconnected");
        return;
      }
      if (ws !== socket) return;
      ws = null;
      handlers.onStatus("reconnecting");
      scheduleReconnect(2000);
    };

    socket.onerror = () => {
      if (closed || ws !== socket) return;
      socket.close();
    };
  };

  watchdogTimer = window.setInterval(() => {
    if (closed || !ws) return;
    const idleMs = Date.now() - lastActivityAt;
    if (
      (ws.readyState === WebSocket.OPEN && idleMs > 12000) ||
      (ws.readyState === WebSocket.CONNECTING && idleMs > 15000)
    ) {
      handlers.onStatus("reconnecting");
      ws.close();
    }
  }, 3000);

  connect();

  return () => {
    closed = true;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }
    if (watchdogTimer !== null) {
      window.clearInterval(watchdogTimer);
    }
    ws?.close();
  };
}

export async function fetchRecentAggTrades(
  symbol: PairSymbol,
  limit = 150,
  signal?: AbortSignal,
): Promise<AggTrade[]> {
  const params = new URLSearchParams({
    symbol,
    limit: String(limit),
  });

  const res = await fetch(`${REST_BASE}/aggTrades?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`Binance aggTrades REST error: ${res.status}`);
  }

  const raw: unknown[] = await res.json();
  if (!Array.isArray(raw)) return [];

  const trades: AggTrade[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const row = raw[i] as Record<string, unknown>;
    const id = Number(row?.a);
    const price = Number(row?.p);
    const qty = Number(row?.q);
    const time = Number(row?.T);
    if (
      !Number.isFinite(id) ||
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isFinite(qty) ||
      qty <= 0 ||
      !Number.isFinite(time)
    ) {
      continue;
    }

    trades.push({
      id,
      price,
      qty,
      notional: price * qty,
      time,
      isBuyerMaker: row?.m === true,
      tradeCount: parseAggTradeCount(row?.f, row?.l),
    });
  }

  return trades.sort((a, b) => a.id - b.id);
}

function parseAggTradeCount(first: unknown, last: unknown): number {
  const firstId = Number(first);
  const lastId = Number(last);
  if (
    Number.isFinite(firstId) &&
    Number.isFinite(lastId) &&
    lastId >= firstId
  ) {
    return lastId - firstId + 1;
  }
  return 1;
}

export interface AggTradesPageOptions {
  fromId?: number;
  startTime?: number;
  endTime?: number;
  limit?: number;
}

export async function fetchAggTradesPage(
  symbol: PairSymbol,
  options: AggTradesPageOptions = {},
  signal?: AbortSignal,
): Promise<AggTrade[]> {
  const limit = Math.min(1000, Math.max(1, Math.floor(options.limit ?? 1000)));
  const params = new URLSearchParams({
    symbol,
    limit: String(limit),
  });
  if (options.fromId !== undefined) {
    params.set("fromId", String(Math.floor(options.fromId)));
  }
  if (options.startTime !== undefined) {
    params.set("startTime", String(Math.floor(options.startTime)));
  }
  if (options.endTime !== undefined) {
    params.set("endTime", String(Math.floor(options.endTime)));
  }

  const res = await fetch(`${REST_BASE}/aggTrades?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    let detail = "";
    let code: number | undefined;
    try {
      const bodyText = await res.text();
      if (bodyText) {
        const parsed = JSON.parse(bodyText) as { code?: number; msg?: string };
        if (typeof parsed.code === "number") {
          code = parsed.code;
        }
        if (parsed.msg) {
          detail =
            code !== undefined
              ? ` (${code}: ${parsed.msg})`
              : ` (${parsed.msg})`;
        } else {
          detail = ` (${bodyText.slice(0, 120)})`;
        }
      }
    } catch {
      // Abaikan error parsing body respons
    }
    const err = new Error(
      `Binance aggTrades REST error: ${res.status}${detail}`,
    ) as Error & { status?: number; code?: number };
    err.status = res.status;
    err.code = code;
    throw err;
  }

  const raw: unknown[] = await res.json();
  if (!Array.isArray(raw)) return [];

  const trades: AggTrade[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const row = raw[i] as Record<string, unknown>;
    const id = Number(row?.a);
    const price = Number(row?.p);
    const qty = Number(row?.q);
    const time = Number(row?.T);
    if (
      !Number.isFinite(id) ||
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isFinite(qty) ||
      qty <= 0 ||
      !Number.isFinite(time)
    ) {
      continue;
    }

    trades.push({
      id,
      price,
      qty,
      notional: price * qty,
      time,
      isBuyerMaker: row?.m === true,
      tradeCount: parseAggTradeCount(row?.f, row?.l),
    });
  }

  return trades.sort((a, b) => a.id - b.id);
}

interface AggTradeStreamHandlers {
  onTrade: (trade: AggTrade) => void;
  onStatus: (status: ConnectionStatus) => void;
  onReconnect?: () => void;
}

interface SharedAggTradePoolEntry {
  listeners: Set<AggTradeStreamHandlers>;
  ws: WebSocket | null;
  reconnectTimer: number | null;
  watchdogTimer: number | null;
  closed: boolean;
  hasConnectedOnce: boolean;
  status: ConnectionStatus;
  lastActivityAt: number;
}

const aggTradePool = new Map<string, SharedAggTradePoolEntry>();

export function subscribeAggTradeStream(
  symbol: PairSymbol,
  handlers: AggTradeStreamHandlers,
): () => void {
  const key = symbol.toUpperCase();
  let entry = aggTradePool.get(key);

  if (!entry) {
    entry = {
      listeners: new Set(),
      ws: null,
      reconnectTimer: null,
      watchdogTimer: null,
      closed: false,
      hasConnectedOnce: false,
      status: "connecting",
      lastActivityAt: Date.now(),
    };
    aggTradePool.set(key, entry);

    const active = entry;
    const setStatus = (next: ConnectionStatus) => {
      active.status = next;
      active.listeners.forEach((h) => h.onStatus(next));
    };

    const scheduleReconnect = () => {
      if (active.closed || active.reconnectTimer !== null) return;
      active.reconnectTimer = window.setTimeout(() => {
        active.reconnectTimer = null;
        connect();
      }, 2000);
    };

    const connect = () => {
      if (active.closed) return;
      if (active.reconnectTimer !== null) {
        window.clearTimeout(active.reconnectTimer);
        active.reconnectTimer = null;
      }
      setStatus(active.hasConnectedOnce ? "reconnecting" : "connecting");

      const streamName = `${key.toLowerCase()}@aggTrade`;
      const socket = new WebSocket(`${WS_MARKET_BASE}/${streamName}`);
      active.ws = socket;
      active.lastActivityAt = Date.now();

      socket.onopen = () => {
        if (active.closed || active.ws !== socket) return;
        const isReconnect = active.hasConnectedOnce;
        active.hasConnectedOnce = true;
        active.lastActivityAt = Date.now();
        setStatus("live");
        if (isReconnect) {
          active.listeners.forEach((h) => h.onReconnect?.());
        }
      };

      socket.onmessage = (event) => {
        if (active.closed || active.ws !== socket) return;
        active.lastActivityAt = Date.now();
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
        if (typeof payload?.E === "number") {
          updateServerClock(payload.E);
        }

        const id = Number(payload?.a);
        const price = Number(payload?.p);
        const qty = Number(payload?.q);
        const time = Number(payload?.T);
        if (
          !Number.isFinite(id) ||
          !Number.isFinite(price) ||
          price <= 0 ||
          !Number.isFinite(qty) ||
          qty <= 0 ||
          !Number.isFinite(time)
        ) {
          return;
        }

        const trade: AggTrade = {
          id,
          price,
          qty,
          notional: price * qty,
          time,
          isBuyerMaker: payload?.m === true,
          tradeCount: parseAggTradeCount(payload?.f, payload?.l),
        };
        active.listeners.forEach((h) => h.onTrade(trade));
      };

      socket.onclose = () => {
        if (active.closed) {
          if (active.ws === socket) {
            setStatus("disconnected");
          }
          return;
        }
        if (active.ws !== socket) return;
        setStatus("reconnecting");
        scheduleReconnect();
      };

      socket.onerror = () => {
        if (active.ws !== socket) return;
        socket.close();
      };
    };

    active.watchdogTimer = window.setInterval(() => {
      if (active.closed || !active.ws) return;
      const idleMs = Date.now() - active.lastActivityAt;
      const limitMs = active.ws.readyState === WebSocket.OPEN ? 30000 : 15000;
      if (idleMs <= limitMs) return;

      const stale = active.ws;
      active.ws = null;
      try {
        stale.close();
      } catch {
        // Ignore close error on stuck socket
      }
      setStatus("reconnecting");
      scheduleReconnect();
    }, 5000);

    connect();
  }

  entry.listeners.add(handlers);
  handlers.onStatus(entry.status);

  const poolEntry = entry;
  return () => {
    poolEntry.listeners.delete(handlers);
    if (poolEntry.listeners.size > 0) return;
    poolEntry.closed = true;
    if (poolEntry.reconnectTimer !== null) {
      window.clearTimeout(poolEntry.reconnectTimer);
      poolEntry.reconnectTimer = null;
    }
    if (poolEntry.watchdogTimer !== null) {
      window.clearInterval(poolEntry.watchdogTimer);
      poolEntry.watchdogTimer = null;
    }
    poolEntry.ws?.close();
    poolEntry.ws = null;
    aggTradePool.delete(key);
  };
}

interface StreamHandlers {
  onCandle: (bar: CandleBar) => void;
  onStatus: (status: ConnectionStatus) => void;
  onReconnect?: () => void;
}

interface SharedKlinePoolEntry {
  listeners: Set<StreamHandlers>;
  ws: WebSocket | null;
  reconnectTimer: number | null;
  watchdogTimer: number | null;
  closed: boolean;
  hasConnectedOnce: boolean;
  status: ConnectionStatus;
  lastActivityAt: number;
}

const klinePool = new Map<string, SharedKlinePoolEntry>();

export function subscribeKlineStream(
  symbol: PairSymbol,
  timeframe: Timeframe,
  handlers: StreamHandlers,
): () => void {
  const sym = symbol.toUpperCase();
  const key = `${sym}:${timeframe}`;
  let entry = klinePool.get(key);

  if (!entry) {
    entry = {
      listeners: new Set(),
      ws: null,
      reconnectTimer: null,
      watchdogTimer: null,
      closed: false,
      hasConnectedOnce: false,
      status: "connecting",
      lastActivityAt: Date.now(),
    };
    klinePool.set(key, entry);

    const active = entry;
    const setStatus = (next: ConnectionStatus) => {
      active.status = next;
      active.listeners.forEach((h) => h.onStatus(next));
    };

    const scheduleReconnect = () => {
      if (active.closed || active.reconnectTimer !== null) return;
      active.reconnectTimer = window.setTimeout(() => {
        active.reconnectTimer = null;
        connect();
      }, 2000);
    };

    const connect = () => {
      if (active.closed) return;
      if (active.reconnectTimer !== null) {
        window.clearTimeout(active.reconnectTimer);
        active.reconnectTimer = null;
      }
      setStatus(active.hasConnectedOnce ? "reconnecting" : "connecting");

      const streamName = `${sym.toLowerCase()}@kline_${timeframe}`;
      const socket = new WebSocket(`${WS_MARKET_BASE}/${streamName}`);
      active.ws = socket;
      active.lastActivityAt = Date.now();

      socket.onopen = () => {
        if (active.closed || active.ws !== socket) return;
        const isReconnect = active.hasConnectedOnce;
        active.hasConnectedOnce = true;
        active.lastActivityAt = Date.now();
        setStatus("live");
        if (isReconnect) {
          active.listeners.forEach((h) => h.onReconnect?.());
        }
      };

      socket.onmessage = (event) => {
        if (active.closed || active.ws !== socket) return;
        active.lastActivityAt = Date.now();
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
        if (typeof payload?.E === "number") {
          updateServerClock(payload.E);
        }
        const k = payload?.k as Record<string, unknown> | undefined;
        if (!k) return;

        const bar: CandleBar = {
          time: Math.floor(Number(k.t) / 1000) as UTCTimestamp,
          open: Number(k.o),
          high: Number(k.h),
          low: Number(k.l),
          close: Number(k.c),
          volume: Number(k.v),
          quoteVolume: k.q !== undefined ? Number(k.q) : undefined,
          takerBuyVolume: k.V !== undefined ? Number(k.V) : undefined,
          takerBuyQuoteVolume: k.Q !== undefined ? Number(k.Q) : undefined,
        };
        active.listeners.forEach((h) => h.onCandle(bar));
      };

      socket.onclose = () => {
        if (active.closed) {
          if (active.ws === socket) {
            setStatus("disconnected");
          }
          return;
        }
        if (active.ws !== socket) return;
        setStatus("reconnecting");
        scheduleReconnect();
      };

      socket.onerror = () => {
        if (active.ws !== socket) return;
        socket.close();
      };
    };

    active.watchdogTimer = window.setInterval(() => {
      if (active.closed || !active.ws) return;
      const idleMs = Date.now() - active.lastActivityAt;
      const limitMs = active.ws.readyState === WebSocket.OPEN ? 12000 : 15000;
      if (idleMs <= limitMs) return;

      const stale = active.ws;
      active.ws = null;
      try {
        stale.close();
      } catch {
        // Ignore close error on stuck socket
      }
      setStatus("reconnecting");
      scheduleReconnect();
    }, 3000);

    connect();
  }

  entry.listeners.add(handlers);
  handlers.onStatus(entry.status);

  const poolEntry = entry;
  return () => {
    poolEntry.listeners.delete(handlers);
    if (poolEntry.listeners.size > 0) return;
    poolEntry.closed = true;
    if (poolEntry.reconnectTimer !== null) {
      window.clearTimeout(poolEntry.reconnectTimer);
      poolEntry.reconnectTimer = null;
    }
    if (poolEntry.watchdogTimer !== null) {
      window.clearInterval(poolEntry.watchdogTimer);
      poolEntry.watchdogTimer = null;
    }
    poolEntry.ws?.close();
    poolEntry.ws = null;
    klinePool.delete(key);
  };
}
