import type { AggTrade, ConnectionStatus, PairSymbol } from "../core/types";
import {
  packMinuteMap,
  priceToIdx,
  unpackMinuteArray,
  type CoverageRange,
  type MinuteBucketTuple,
  type OrderflowMinuteEntry,
} from "./orderflowBucketTypes";

export interface IdRange {
  start: number;
  end: number;
}

export interface HotMinuteBucket {
  minuteSec: number;
  baseTick: number;
  buckets: Map<number, MinuteBucketTuple>;
  idRanges: IdRange[];
  tradeCount: number;
  dirty: boolean;
  revision: number;
  updatedAt: number;
  packedCache: OrderflowMinuteEntry | null;
}

export interface OrderflowFeedMeta {
  symbol: PairSymbol;
  wsStatus: ConnectionStatus;
  baseTick: number;
  hydrated: boolean;
  minuteCount: number;
  oldestTimeMs: number | null;
  newestTimeMs: number | null;
  coveredSec: number;
  scanning: boolean;
  paused: boolean;
  reachedHistoryStart: boolean;
  backoffUntil: number;
  stoppedByError: boolean;
  errorMessage: string | null;
  coverageRanges: CoverageRange[];
}

export interface OrderflowFeedHandle {
  symbol: PairSymbol;
  ensureRange: (startSec: number, endSec: number) => void;
  setAutoBackfill: (enabled: boolean) => void;
  pause: () => void;
  resume: () => void;
  retry: () => void;
  requestOlder: (extraSec: number) => void;
  getMinuteEntry: (minuteSec: number) => OrderflowMinuteEntry | null;
  getEntriesInRange: (
    startSec: number,
    endSec: number,
  ) => OrderflowMinuteEntry[];
  getMeta: () => OrderflowFeedMeta;
  release: () => void;
}

export function containsTradeId(
  ranges: readonly IdRange[],
  id: number,
): boolean {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = ranges[mid];
    if (id < r.start) {
      hi = mid - 1;
    } else if (id > r.end) {
      lo = mid + 1;
    } else {
      return true;
    }
  }
  return false;
}

export function addTradeId(ranges: IdRange[], id: number): boolean {
  if (ranges.length === 0) {
    ranges.push({ start: id, end: id });
    return true;
  }

  const last = ranges[ranges.length - 1];
  if (id === last.end + 1) {
    last.end = id;
    return true;
  }
  if (id > last.end + 1) {
    ranges.push({ start: id, end: id });
    return true;
  }

  let lo = 0;
  let hi = ranges.length - 1;
  let insertAt = ranges.length;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = ranges[mid];
    if (id < r.start) {
      insertAt = mid;
      hi = mid - 1;
    } else if (id > r.end) {
      lo = mid + 1;
    } else {
      return false;
    }
  }

  const prev = insertAt > 0 ? ranges[insertAt - 1] : null;
  const next = insertAt < ranges.length ? ranges[insertAt] : null;
  const touchesPrev = prev !== null && id === prev.end + 1;
  const touchesNext = next !== null && id === next.start - 1;

  if (touchesPrev && touchesNext) {
    prev.end = next.end;
    ranges.splice(insertAt, 1);
  } else if (touchesPrev) {
    prev.end = id;
  } else if (touchesNext) {
    next.start = id;
  } else {
    ranges.splice(insertAt, 0, { start: id, end: id });
  }

  return true;
}

export function createHotMinute(
  minuteSec: number,
  baseTick: number,
  existing?: OrderflowMinuteEntry,
): HotMinuteBucket {
  if (existing) {
    const idRanges: IdRange[] =
      existing.idRanges && existing.idRanges.length > 0
        ? existing.idRanges.map((r) => ({ start: r.start, end: r.end }))
        : existing.minTradeId !== null && existing.maxTradeId !== null
          ? [{ start: existing.minTradeId, end: existing.maxTradeId }]
          : [];
    return {
      minuteSec,
      baseTick,
      buckets: unpackMinuteArray(existing.data),
      idRanges,
      tradeCount: existing.tradeCount,
      dirty: false,
      revision: 0,
      updatedAt: existing.updatedAt,
      packedCache: existing,
    };
  }

  return {
    minuteSec,
    baseTick,
    buckets: new Map<number, MinuteBucketTuple>(),
    idRanges: [],
    tradeCount: 0,
    dirty: false,
    revision: 0,
    updatedAt: Date.now(),
    packedCache: null,
  };
}

export function foldTradeIntoHotMinute(
  hot: HotMinuteBucket,
  trade: AggTrade,
): boolean {
  if (!addTradeId(hot.idRanges, trade.id)) {
    return false;
  }

  const priceIdx = priceToIdx(trade.price, hot.baseTick);
  let tuple = hot.buckets.get(priceIdx);
  if (!tuple) {
    tuple = [0, 0, 0];
    hot.buckets.set(priceIdx, tuple);
  }

  if (trade.isBuyerMaker) {
    tuple[1] += trade.notional;
  } else {
    tuple[0] += trade.notional;
  }
  tuple[2] += 1;

  hot.tradeCount += 1;
  hot.dirty = true;
  hot.revision += 1;
  hot.updatedAt = Date.now();
  hot.packedCache = null;
  return true;
}

export function packHotMinute(hot: HotMinuteBucket): OrderflowMinuteEntry {
  if (hot.packedCache) return hot.packedCache;

  const entry: OrderflowMinuteEntry = {
    minuteSec: hot.minuteSec,
    baseTick: hot.baseTick,
    tradeCount: hot.tradeCount,
    minTradeId: hot.idRanges.length > 0 ? hot.idRanges[0].start : null,
    maxTradeId:
      hot.idRanges.length > 0
        ? hot.idRanges[hot.idRanges.length - 1].end
        : null,
    idRanges: hot.idRanges.map((r) => ({ start: r.start, end: r.end })),
    data: packMinuteMap(hot.buckets),
    updatedAt: hot.updatedAt,
  };
  hot.packedCache = entry;
  return entry;
}
