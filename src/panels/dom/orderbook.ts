import type {
  DepthDiffEvent,
  OrderBookLevelTuple,
  OrderBookSnapshot,
} from "../../core/types";

export interface OrderBookBuffer {
  bids: Map<number, number>;
  asks: Map<number, number>;
  lastUpdateId: number;
  hasSnapshot: boolean;
  synced: boolean;
}

export interface GroupedLevel {
  price: number;
  qty: number;
  notional: number;
  cumQty: number;
  cumNotional: number;
}

export interface AggregatedOrderBook {
  asks: GroupedLevel[];
  bids: GroupedLevel[];
  bestBid: number | null;
  bestAsk: number | null;
  spread: number | null;
  spreadPct: number | null;
  bidTotalUsdt: number;
  askTotalUsdt: number;
  maxLevelUsdt: number;
}

export interface StepOption {
  multiplier: number;
  step: number;
  precision: number;
  label: string;
}

const STEP_MULTIPLIERS = [1, 5, 10, 50, 100, 500, 1000];

export function createEmptyOrderBook(): OrderBookBuffer {
  return {
    bids: new Map(),
    asks: new Map(),
    lastUpdateId: 0,
    hasSnapshot: false,
    synced: false,
  };
}

export function getDecimalPrecision(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 2;
  const text = value.toString();
  if (text.includes("e-")) {
    return Number(text.split("e-")[1]) || 2;
  }
  const dotIndex = text.indexOf(".");
  if (dotIndex === -1) return 0;
  return text.replace(/0+$/, "").length - dotIndex - 1;
}

export function buildStepOptions(
  tickSize: number,
  fallbackPrecision: number,
): StepOption[] {
  const safeTick =
    Number.isFinite(tickSize) && tickSize > 0
      ? tickSize
      : Math.pow(10, -fallbackPrecision);

  return STEP_MULTIPLIERS.map((multiplier) => {
    const step = Number((safeTick * multiplier).toPrecision(10));
    const precision = getDecimalPrecision(step);
    return {
      multiplier,
      step,
      precision,
      label: step.toFixed(precision),
    };
  });
}

function applyLevels(
  map: Map<number, number>,
  levels: OrderBookLevelTuple[],
): void {
  for (let i = 0; i < levels.length; i += 1) {
    const price = Number(levels[i][0]);
    const qty = Number(levels[i][1]);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(qty)) {
      continue;
    }
    if (qty <= 0) {
      map.delete(price);
    } else {
      map.set(price, qty);
    }
  }
}

export function applyOrderBookSnapshot(
  book: OrderBookBuffer,
  snapshot: OrderBookSnapshot,
): void {
  book.bids.clear();
  book.asks.clear();
  applyLevels(book.bids, snapshot.bids);
  applyLevels(book.asks, snapshot.asks);
  book.lastUpdateId = snapshot.lastUpdateId;
  book.hasSnapshot = true;
  book.synced = false;
}

export function applyDepthDiff(
  book: OrderBookBuffer,
  event: DepthDiffEvent,
): void {
  applyLevels(book.bids, event.b);
  applyLevels(book.asks, event.a);
  book.lastUpdateId = event.u;
}

export function syncBufferedEvents(
  book: OrderBookBuffer,
  events: DepthDiffEvent[],
): { status: "synced" | "waiting" | "resync"; remaining: DepthDiffEvent[] } {
  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];

    if (book.synced) {
      if (ev.u <= book.lastUpdateId) continue;
      if (ev.pu !== book.lastUpdateId) {
        book.hasSnapshot = false;
        book.synced = false;
        return { status: "resync", remaining: events.slice(i) };
      }
      applyDepthDiff(book, ev);
    } else {
      if (ev.u < book.lastUpdateId) continue;
      const bridges =
        (ev.U <= book.lastUpdateId && ev.u >= book.lastUpdateId) ||
        ev.pu === book.lastUpdateId;
      if (!bridges) {
        book.hasSnapshot = false;
        book.synced = false;
        return { status: "resync", remaining: events.slice(i) };
      }
      applyDepthDiff(book, ev);
      book.synced = true;
    }
  }

  return {
    status: book.synced ? "synced" : "waiting",
    remaining: [],
  };
}

function groupSide(
  raw: Map<number, number>,
  side: "bid" | "ask",
  step: number,
  stepPrecision: number,
  useRawTick: boolean,
  rowCount: number,
): GroupedLevel[] {
  const buckets = new Map<number, { qty: number; notional: number }>();

  raw.forEach((qty, price) => {
    let bucketPrice = price;
    if (!useRawTick && step > 0) {
      const ratio = price / step;
      const bucketIdx =
        side === "ask" ? Math.ceil(ratio - 1e-8) : Math.floor(ratio + 1e-8);
      bucketPrice = Number((bucketIdx * step).toFixed(stepPrecision));
    }

    const prev = buckets.get(bucketPrice);
    const notional = price * qty;
    if (prev) {
      prev.qty += qty;
      prev.notional += notional;
    } else {
      buckets.set(bucketPrice, { qty, notional });
    }
  });

  const sorted = Array.from(buckets.entries()).sort((a, b) =>
    side === "ask" ? a[0] - b[0] : b[0] - a[0],
  );

  const limited = sorted.slice(0, rowCount);
  let cumQty = 0;
  let cumNotional = 0;

  return limited.map(([price, agg]) => {
    cumQty += agg.qty;
    cumNotional += agg.notional;
    return {
      price,
      qty: agg.qty,
      notional: agg.notional,
      cumQty,
      cumNotional,
    };
  });
}

export function aggregateOrderBook(
  book: OrderBookBuffer,
  tickSize: number,
  stepMultiplier: number,
  rowCount: number,
): AggregatedOrderBook {
  let bestBid: number | null = null;
  book.bids.forEach((_qty, price) => {
    if (bestBid === null || price > bestBid) bestBid = price;
  });

  let bestAsk: number | null = null;
  book.asks.forEach((_qty, price) => {
    if (bestAsk === null || price < bestAsk) bestAsk = price;
  });

  const spread =
    bestBid !== null && bestAsk !== null ? bestAsk - bestBid : null;
  const mid =
    bestBid !== null && bestAsk !== null ? (bestBid + bestAsk) / 2 : 0;
  const spreadPct = spread !== null && mid > 0 ? (spread / mid) * 100 : null;

  const useRawTick = stepMultiplier <= 1;
  const step = Number((tickSize * Math.max(1, stepMultiplier)).toPrecision(10));
  const stepPrecision = getDecimalPrecision(step);

  const asks = groupSide(
    book.asks,
    "ask",
    step,
    stepPrecision,
    useRawTick,
    rowCount,
  );
  const bids = groupSide(
    book.bids,
    "bid",
    step,
    stepPrecision,
    useRawTick,
    rowCount,
  );

  let maxLevelUsdt = 0;
  let askTotalUsdt = 0;
  let bidTotalUsdt = 0;

  for (let i = 0; i < asks.length; i += 1) {
    askTotalUsdt += asks[i].notional;
    if (asks[i].notional > maxLevelUsdt) maxLevelUsdt = asks[i].notional;
  }
  for (let i = 0; i < bids.length; i += 1) {
    bidTotalUsdt += bids[i].notional;
    if (bids[i].notional > maxLevelUsdt) maxLevelUsdt = bids[i].notional;
  }

  return {
    asks,
    bids,
    bestBid,
    bestAsk,
    spread,
    spreadPct,
    bidTotalUsdt,
    askTotalUsdt,
    maxLevelUsdt,
  };
}
