export const ORDERFLOW_DB_NAME = "tsh_chart_v2_orderflow_buckets";
export const ORDERFLOW_DB_VERSION = 1;
export const ORDERFLOW_RETENTION_SEC = 7 * 24 * 60 * 60;

/** Stride Float64Array: [priceIdx, buyNotional, sellNotional, fills] */
export const BUCKET_STRIDE = 4;
export const BUCKET_BYTES_PER_LEVEL =
  BUCKET_STRIDE * Float64Array.BYTES_PER_ELEMENT;

export interface CoverageRange {
  startSec: number;
  endSec: number;
}

export interface TradeIdRange {
  start: number;
  end: number;
}

export interface OrderflowMinuteEntry {
  minuteSec: number;
  baseTick: number;
  tradeCount: number;
  minTradeId: number | null;
  maxTradeId: number | null;
  idRanges?: TradeIdRange[];
  data: Float64Array;
  updatedAt: number;
}

export interface OrderflowMinuteRecord {
  symbol: string;
  minuteSec: number;
  baseTick: number;
  tradeCount: number;
  minTradeId: number | null;
  maxTradeId: number | null;
  idRanges?: TradeIdRange[];
  data: ArrayBuffer;
  updatedAt: number;
}

export interface OrderflowCoverageRecord {
  symbol: string;
  baseTick: number;
  ranges: CoverageRange[];
  minTradeId: number | null;
  maxTradeId: number | null;
  updatedAt: number;
}

export interface OrderflowStorageStats {
  minuteCount: number;
  totalLevels: number;
  payloadBytes: number;
  oldestMinuteSec: number | null;
  newestMinuteSec: number | null;
}

export type MinuteBucketTuple = [
  buyNotional: number,
  sellNotional: number,
  fills: number,
];

export function floorMinuteSec(timeMs: number): number {
  return Math.floor(timeMs / 60_000) * 60;
}

export function floorMinuteFromSec(timeSec: number): number {
  return Math.floor(timeSec / 60) * 60;
}

export function priceToIdx(price: number, baseTick: number): number {
  return Math.round(price / baseTick);
}

export function idxToPrice(priceIdx: number, baseTick: number): number {
  return priceIdx * baseTick;
}

export function isSameTickSize(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) {
    return false;
  }
  return Math.abs(a - b) <= Math.max(a, b) * 1e-9;
}

export function packMinuteMap(
  buckets: ReadonlyMap<number, MinuteBucketTuple>,
): Float64Array {
  if (buckets.size === 0) return new Float64Array(0);

  const sortedIndices = Array.from(buckets.keys()).sort((a, b) => a - b);
  const packed = new Float64Array(sortedIndices.length * BUCKET_STRIDE);

  let offset = 0;
  for (let i = 0; i < sortedIndices.length; i++) {
    const priceIdx = sortedIndices[i];
    const tuple = buckets.get(priceIdx);
    if (!tuple) continue;
    packed[offset] = priceIdx;
    packed[offset + 1] = tuple[0];
    packed[offset + 2] = tuple[1];
    packed[offset + 3] = tuple[2];
    offset += BUCKET_STRIDE;
  }

  return offset === packed.length ? packed : packed.subarray(0, offset);
}

export function unpackMinuteArray(
  data: Float64Array,
): Map<number, MinuteBucketTuple> {
  const map = new Map<number, MinuteBucketTuple>();
  const usableLen = data.length - (data.length % BUCKET_STRIDE);

  for (let i = 0; i < usableLen; i += BUCKET_STRIDE) {
    map.set(data[i], [data[i + 1], data[i + 2], data[i + 3]]);
  }
  return map;
}

export function decodeMinuteBuffer(buffer: ArrayBuffer): Float64Array {
  const usableBytes =
    buffer.byteLength - (buffer.byteLength % BUCKET_BYTES_PER_LEVEL);
  if (usableBytes <= 0) return new Float64Array(0);
  return new Float64Array(
    buffer,
    0,
    usableBytes / Float64Array.BYTES_PER_ELEMENT,
  );
}

export function normalizeCoverageRanges(
  ranges: readonly CoverageRange[],
): CoverageRange[] {
  const valid: CoverageRange[] = [];
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    const startSec = Math.floor(r.startSec);
    const endSec = Math.floor(r.endSec);
    if (
      !Number.isFinite(startSec) ||
      !Number.isFinite(endSec) ||
      endSec < startSec
    ) {
      continue;
    }
    valid.push({ startSec, endSec });
  }

  if (valid.length <= 1) return valid;

  valid.sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
  const merged: CoverageRange[] = [valid[0]];

  for (let i = 1; i < valid.length; i++) {
    const cur = valid[i];
    const prev = merged[merged.length - 1];
    if (cur.startSec <= prev.endSec + 1) {
      if (cur.endSec > prev.endSec) {
        prev.endSec = cur.endSec;
      }
    } else {
      merged.push(cur);
    }
  }

  return merged;
}

export function addCoverageRange(
  ranges: readonly CoverageRange[],
  startSec: number,
  endSec: number,
): CoverageRange[] {
  return normalizeCoverageRanges([...ranges, { startSec, endSec }]);
}

export function clampCoverageRanges(
  ranges: readonly CoverageRange[],
  minSec: number,
): CoverageRange[] {
  const floor = Math.floor(minSec);
  const clamped: CoverageRange[] = [];

  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (r.endSec < floor) continue;
    clamped.push({
      startSec: Math.max(r.startSec, floor),
      endSec: r.endSec,
    });
  }

  return normalizeCoverageRanges(clamped);
}

export function findMissingCoverageRanges(
  ranges: readonly CoverageRange[],
  targetStartSec: number,
  targetEndSec: number,
): CoverageRange[] {
  const start = Math.floor(targetStartSec);
  const end = Math.floor(targetEndSec);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return [];
  }

  const normalized = normalizeCoverageRanges(ranges);
  const missing: CoverageRange[] = [];
  let cursor = start;

  for (let i = 0; i < normalized.length; i++) {
    const r = normalized[i];
    if (r.endSec < cursor) continue;
    if (r.startSec > end) break;
    if (r.startSec > cursor) {
      missing.push({
        startSec: cursor,
        endSec: Math.min(r.startSec - 1, end),
      });
    }
    cursor = Math.max(cursor, r.endSec + 1);
    if (cursor > end) break;
  }

  if (cursor <= end) {
    missing.push({ startSec: cursor, endSec: end });
  }

  return missing;
}

export function getCoverageStats(ranges: readonly CoverageRange[]): {
  oldestSec: number | null;
  newestSec: number | null;
  coveredSec: number;
} {
  const normalized = normalizeCoverageRanges(ranges);
  if (normalized.length === 0) {
    return { oldestSec: null, newestSec: null, coveredSec: 0 };
  }

  let coveredSec = 0;
  for (let i = 0; i < normalized.length; i++) {
    coveredSec += normalized[i].endSec - normalized[i].startSec + 1;
  }

  return {
    oldestSec: normalized[0].startSec,
    newestSec: normalized[normalized.length - 1].endSec,
    coveredSec,
  };
}
