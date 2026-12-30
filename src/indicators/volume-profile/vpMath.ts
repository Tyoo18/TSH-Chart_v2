import type { CandleBar, PairSymbol, SessionId } from "../../core/types";
import {
  BUCKET_STRIDE,
  ORDERFLOW_RETENTION_SEC,
  floorMinuteFromSec,
  idxToPrice,
  type OrderflowMinuteEntry,
} from "../../data/orderflowBucketTypes";
import {
  SESSION_DEFINITIONS,
  getTzParts,
  zonedLocalToUtcSec,
  type SessionDefinition,
} from "../../timeline/sessions";
import type {
  VolumeProfileParams,
  VpDataSource,
  VpDayAnchor,
  VpExtendedLevel,
  VpLevelKind,
  VpPeriodBounds,
  VpPeriodProfile,
  VpRow,
} from "./types";
import { computeVwapFromRows, detectVolumeNodes } from "./vpNodes";

const MAX_AUTO_BUCKETS = 400;
const MAX_MANUAL_BUCKETS = 2000;
const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const SESSION_ORDER: Record<SessionId, number> = {
  asia: 0,
  london: 1,
  ny: 2,
};

const ASIA_DEF = SESSION_DEFINITIONS.find((d) => d.id === "asia")!;

interface BucketAccum {
  buyNotional: number;
  sellNotional: number;
  estNotional: number;
  fills: number;
}

interface AnchorSpec {
  timeZone: string;
  hour: number;
  minute: number;
  labelEndDay: boolean;
}

export interface VolumeProfileEngineInput {
  symbol: PairSymbol;
  bars: readonly CandleBar[];
  fallbackBars: readonly CandleBar[];
  fallbackTimeframeSec: number;
  baseTick: number;
  params: VolumeProfileParams;
  nowSec: number;
  getMinuteEntry: (minuteSec: number) => OrderflowMinuteEntry | null;
  getEntriesInRange: (
    startSec: number,
    endSec: number,
  ) => OrderflowMinuteEntry[];
}

export interface VolumeProfileEngineOutput {
  periods: VpPeriodProfile[];
  extendedLevels: VpExtendedLevel[];
  resolvedRowStep: number;
  tickPeriodCount: number;
  fallbackPeriodCount: number;
  revision: number;
}

function resolveAnchorSpec(anchor: VpDayAnchor): AnchorSpec {
  if (anchor === "ny") {
    return {
      timeZone: "America/New_York",
      hour: 17,
      minute: 0,
      labelEndDay: true,
    };
  }
  if (anchor === "asia") {
    return {
      timeZone: ASIA_DEF.timeZone,
      hour: ASIA_DEF.startHour,
      minute: ASIA_DEF.startMinute,
      labelEndDay: false,
    };
  }
  return {
    timeZone: "UTC",
    hour: 0,
    minute: 0,
    labelEndDay: false,
  };
}

function stepCalendarDate(
  year: number,
  month: number,
  day: number,
  deltaDays: number,
): { year: number; month: number; day: number } {
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

function formatDayLabel(month: number, day: number): string {
  const m = MONTH_SHORT[Math.max(0, Math.min(11, month - 1))];
  return `${m} ${day}`;
}

export function buildVpPeriods(
  nowSec: number,
  params: VolumeProfileParams,
): VpPeriodBounds[] {
  const targetCompleted = Math.max(1, params.historyPeriods);
  const periods: VpPeriodBounds[] = [];

  if (params.period === "daily") {
    const anchor = resolveAnchorSpec(params.dayAnchor);
    const nowParts = getTzParts(nowSec, anchor.timeZone);
    const nowMinOfDay = nowParts.hour * 60 + nowParts.minute;
    const anchorMinOfDay = anchor.hour * 60 + anchor.minute;

    const activeStartDate =
      nowMinOfDay >= anchorMinOfDay
        ? { year: nowParts.year, month: nowParts.month, day: nowParts.day }
        : stepCalendarDate(nowParts.year, nowParts.month, nowParts.day, -1);

    const startOffset = params.showDeveloping ? 0 : 1;
    for (let i = targetCompleted; i >= startOffset; i -= 1) {
      const startDate = stepCalendarDate(
        activeStartDate.year,
        activeStartDate.month,
        activeStartDate.day,
        -i,
      );
      const endDate = stepCalendarDate(
        startDate.year,
        startDate.month,
        startDate.day,
        1,
      );
      const startTimeSec = zonedLocalToUtcSec(
        startDate.year,
        startDate.month,
        startDate.day,
        anchor.hour,
        anchor.minute,
        anchor.timeZone,
      );
      const endTimeSec = zonedLocalToUtcSec(
        endDate.year,
        endDate.month,
        endDate.day,
        anchor.hour,
        anchor.minute,
        anchor.timeZone,
      );
      const labelDate = anchor.labelEndDay ? endDate : startDate;

      periods.push({
        id: `daily:${params.dayAnchor}:${startTimeSec}`,
        kind: "daily",
        sessionId: null,
        label: formatDayLabel(labelDate.month, labelDate.day),
        startTimeSec,
        endTimeSec,
        isDeveloping: i === 0,
      });
    }
    return periods;
  }

  if (params.period === "weekly") {
    const anchor = resolveAnchorSpec(params.dayAnchor);
    const nowParts = getTzParts(nowSec, anchor.timeZone);
    const nowMinOfDay = nowParts.hour * 60 + nowParts.minute;
    const anchorMinOfDay = anchor.hour * 60 + anchor.minute;
    const activeDay =
      nowMinOfDay >= anchorMinOfDay
        ? { year: nowParts.year, month: nowParts.month, day: nowParts.day }
        : stepCalendarDate(nowParts.year, nowParts.month, nowParts.day, -1);

    const dow = new Date(
      Date.UTC(activeDay.year, activeDay.month - 1, activeDay.day),
    ).getUTCDay();
    const daysSinceMonday = (dow + 6) % 7;
    const activeWeekStart = stepCalendarDate(
      activeDay.year,
      activeDay.month,
      activeDay.day,
      -daysSinceMonday,
    );

    const startOffset = params.showDeveloping ? 0 : 1;
    for (let i = targetCompleted; i >= startOffset; i -= 1) {
      const startDate = stepCalendarDate(
        activeWeekStart.year,
        activeWeekStart.month,
        activeWeekStart.day,
        -i * 7,
      );
      const endDate = stepCalendarDate(
        startDate.year,
        startDate.month,
        startDate.day,
        7,
      );
      const startTimeSec = zonedLocalToUtcSec(
        startDate.year,
        startDate.month,
        startDate.day,
        anchor.hour,
        anchor.minute,
        anchor.timeZone,
      );
      const endTimeSec = zonedLocalToUtcSec(
        endDate.year,
        endDate.month,
        endDate.day,
        anchor.hour,
        anchor.minute,
        anchor.timeZone,
      );
      periods.push({
        id: `weekly:${params.dayAnchor}:${startTimeSec}`,
        kind: "weekly",
        sessionId: null,
        label: `W ${formatDayLabel(startDate.month, startDate.day)}`,
        startTimeSec,
        endTimeSec,
        isDeveloping: i === 0,
      });
    }
    return periods;
  }

  if (params.period === "monthly") {
    const anchor = resolveAnchorSpec(params.dayAnchor);
    const nowParts = getTzParts(nowSec, anchor.timeZone);
    const nowMinOfDay = nowParts.hour * 60 + nowParts.minute;
    const anchorMinOfDay = anchor.hour * 60 + anchor.minute;
    const activeDay =
      nowMinOfDay >= anchorMinOfDay
        ? { year: nowParts.year, month: nowParts.month, day: nowParts.day }
        : stepCalendarDate(nowParts.year, nowParts.month, nowParts.day, -1);

    const startOffset = params.showDeveloping ? 0 : 1;
    for (let i = targetCompleted; i >= startOffset; i -= 1) {
      const startDt = new Date(Date.UTC(activeDay.year, activeDay.month - 1 - i, 1));
      const endDt = new Date(Date.UTC(activeDay.year, activeDay.month - i, 1));
      const startY = startDt.getUTCFullYear();
      const startM = startDt.getUTCMonth() + 1;
      const endY = endDt.getUTCFullYear();
      const endM = endDt.getUTCMonth() + 1;

      const startTimeSec = zonedLocalToUtcSec(
        startY,
        startM,
        1,
        anchor.hour,
        anchor.minute,
        anchor.timeZone,
      );
      const endTimeSec = zonedLocalToUtcSec(
        endY,
        endM,
        1,
        anchor.hour,
        anchor.minute,
        anchor.timeZone,
      );
      const yy = String(startY).slice(-2);
      periods.push({
        id: `monthly:${params.dayAnchor}:${startTimeSec}`,
        kind: "monthly",
        sessionId: null,
        label: `${MONTH_SHORT[Math.max(0, Math.min(11, startM - 1))]} '${yy}`,
        startTimeSec,
        endTimeSec,
        isDeveloping: i === 0,
      });
    }
    return periods;
  }

  const defs: SessionDefinition[] =
    params.sessionFilter === "all"
      ? SESSION_DEFINITIONS
      : SESSION_DEFINITIONS.filter((d) => d.id === params.sessionFilter);
  if (defs.length === 0) return [];

  const utcParts = getTzParts(nowSec, "UTC");
  const maxLookbackDays = Math.max(45, targetCompleted * 4);
  const completed: VpPeriodBounds[] = [];
  const developing: VpPeriodBounds[] = [];

  for (let dayOffset = 1; dayOffset >= -maxLookbackDays; dayOffset -= 1) {
    const cal = stepCalendarDate(
      utcParts.year,
      utcParts.month,
      utcParts.day,
      dayOffset,
    );
    const weekday = new Date(
      Date.UTC(cal.year, cal.month - 1, cal.day),
    ).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;

    for (let i = 0; i < defs.length; i += 1) {
      const def = defs[i];
      const startTimeSec = zonedLocalToUtcSec(
        cal.year,
        cal.month,
        cal.day,
        def.startHour,
        def.startMinute,
        def.timeZone,
      );
      const endTimeSec = zonedLocalToUtcSec(
        cal.year,
        cal.month,
        cal.day,
        def.endHour,
        def.endMinute,
        def.timeZone,
      );
      if (startTimeSec > nowSec) continue;

      const isDeveloping = endTimeSec > nowSec;
      if (isDeveloping && !params.showDeveloping) continue;

      const bounds: VpPeriodBounds = {
        id: `session:${def.id}:${startTimeSec}`,
        kind: "session",
        sessionId: def.id,
        label: `${def.label} ${formatDayLabel(cal.month, cal.day)}`,
        startTimeSec,
        endTimeSec,
        isDeveloping,
      };
      if (isDeveloping) {
        developing.push(bounds);
      } else {
        completed.push(bounds);
      }
    }

    if (completed.length >= targetCompleted && dayOffset < -1) {
      break;
    }
  }

  completed.sort(
    (a, b) =>
      a.startTimeSec - b.startTimeSec ||
      SESSION_ORDER[a.sessionId ?? "asia"] -
        SESSION_ORDER[b.sessionId ?? "asia"],
  );
  const slicedCompleted = completed.slice(-targetCompleted);
  const merged = [...slicedCompleted, ...developing];
  merged.sort(
    (a, b) =>
      a.startTimeSec - b.startTimeSec ||
      SESSION_ORDER[a.sessionId ?? "asia"] -
        SESSION_ORDER[b.sessionId ?? "asia"],
  );
  return merged;
}

function roundToTickMultiple(step: number, baseTick: number): number {
  const safeTick = baseTick > 0 ? baseTick : 0.01;
  const mult = Math.max(1, Math.round(step / safeTick));
  return Number((mult * safeTick).toPrecision(12));
}

function niceStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1;
  const exp = Math.floor(Math.log10(rawStep));
  const base = 10 ** exp;
  const frac = rawStep / base;
  if (frac <= 1) return base;
  if (frac <= 2) return 2 * base;
  if (frac <= 2.5) return 2.5 * base;
  if (frac <= 5) return 5 * base;
  return 10 * base;
}

export function resolveVpRowStep(
  minPrice: number,
  maxPrice: number,
  baseTick: number,
  params: VolumeProfileParams,
): number {
  const safeTick = baseTick > 0 ? baseTick : 0.01;
  const span = maxPrice - minPrice;

  if (params.rowStepMode === "manual" && params.customRowStep > 0) {
    const minManualStep =
      Number.isFinite(span) && span > 0 ? span / MAX_MANUAL_BUCKETS : safeTick;
    return roundToTickMultiple(
      Math.max(safeTick, minManualStep, params.customRowStep),
      safeTick,
    );
  }

  if (!Number.isFinite(span) || span <= 0) {
    return roundToTickMultiple(safeTick * 10, safeTick);
  }

  const minAutoStep = span / MAX_AUTO_BUCKETS;
  const target = Math.max(10, params.targetRows);
  const raw = Math.max(safeTick, minAutoStep, span / target);
  return roundToTickMultiple(Math.max(minAutoStep, niceStep(raw)), safeTick);
}

function createEmptyPeriodProfile(
  bounds: VpPeriodBounds,
  tickStep: number,
  expectedMinuteCount: number,
): VpPeriodProfile {
  return {
    ...bounds,
    tickStep,
    rows: [],
    maxRowVolume: 0,
    maxRowAbsDelta: 0,
    totalBuyNotional: 0,
    totalSellNotional: 0,
    totalVolume: 0,
    deltaNotional: 0,
    pocPrice: null,
    pocBucketIdx: null,
    vahPrice: null,
    valPrice: null,
    vwapPrice: null,
    peakBucketIndices: [],
    valleyBucketIndices: [],
    totalFills: 0,
    source: "none",
    tickMinuteCount: 0,
    expectedMinuteCount,
    fallbackBarCount: 0,
  };
}

function hasAnyTickInWindow(
  startSec: number,
  endSec: number,
  getMinuteEntry: (minuteSec: number) => OrderflowMinuteEntry | null,
): boolean {
  const startMin = floorMinuteFromSec(startSec);
  const endMin = floorMinuteFromSec(endSec);
  for (let m = startMin; m <= endMin; m += 60) {
    const entry = getMinuteEntry(m);
    if (entry && entry.data.length > 0 && entry.baseTick > 0) return true;
  }
  return false;
}

function barQuoteNotional(bar: CandleBar): number {
  if (
    bar.quoteVolume !== undefined &&
    Number.isFinite(bar.quoteVolume) &&
    bar.quoteVolume >= 0
  ) {
    return bar.quoteVolume;
  }
  const vol = bar.volume ?? 0;
  if (!Number.isFinite(vol) || vol <= 0) return 0;
  return vol * ((bar.high + bar.low + bar.close) / 3);
}

function calculateValueArea(
  rows: VpRow[],
  pocIdx: number,
  totalVolume: number,
  valueAreaPct: number,
): { vahPrice: number; valPrice: number } {
  const targetVol = totalVolume * (valueAreaPct / 100);
  rows[pocIdx].inValueArea = true;

  let accVol = rows[pocIdx].totalNotional;
  let upIdx = pocIdx - 1;
  let downIdx = pocIdx + 1;
  let vaHighIdx = pocIdx;
  let vaLowIdx = pocIdx;

  while (accVol < targetVol && (upIdx >= 0 || downIdx < rows.length)) {
    const hasUp = upIdx >= 0;
    const hasDown = downIdx < rows.length;
    const upVol =
      (hasUp ? rows[upIdx].totalNotional : 0) +
      (upIdx - 1 >= 0 ? rows[upIdx - 1].totalNotional : 0);
    const downVol =
      (hasDown ? rows[downIdx].totalNotional : 0) +
      (downIdx + 1 < rows.length ? rows[downIdx + 1].totalNotional : 0);

    const pickUp = !hasDown || (hasUp && upVol >= downVol);
    if (pickUp) {
      for (
        let step = 0;
        step < 2 && upIdx >= 0 && accVol < targetVol;
        step += 1
      ) {
        rows[upIdx].inValueArea = true;
        accVol += rows[upIdx].totalNotional;
        vaHighIdx = upIdx;
        upIdx -= 1;
      }
    } else {
      for (
        let step = 0;
        step < 2 && downIdx < rows.length && accVol < targetVol;
        step += 1
      ) {
        rows[downIdx].inValueArea = true;
        accVol += rows[downIdx].totalNotional;
        vaLowIdx = downIdx;
        downIdx += 1;
      }
    }
  }

  return {
    vahPrice: rows[vaHighIdx].priceHigh,
    valPrice: rows[vaLowIdx].priceLow,
  };
}

export function buildPeriodProfile(
  bounds: VpPeriodBounds,
  fallbackBars: readonly CandleBar[],
  fallbackTfSec: number,
  baseTick: number,
  params: VolumeProfileParams,
  nowSec: number,
  retentionFloorSec: number,
  getMinuteEntry: (minuteSec: number) => OrderflowMinuteEntry | null,
): VpPeriodProfile {
  const effectiveEndSec = bounds.isDeveloping
    ? Math.min(bounds.endTimeSec, nowSec)
    : bounds.endTimeSec;
  const expectedMinuteCount = Math.max(
    1,
    Math.floor(
      (Math.max(bounds.startTimeSec, effectiveEndSec) - bounds.startTimeSec) /
        60,
    ),
  );

  const minStart = floorMinuteFromSec(bounds.startTimeSec);
  const minEnd = floorMinuteFromSec(
    Math.max(bounds.startTimeSec, effectiveEndSec - 60),
  );
  const scanTickStart = Math.max(minStart, retentionFloorSec);

  const tickEntries: OrderflowMinuteEntry[] = [];
  let minPrice = Number.POSITIVE_INFINITY;
  let maxPrice = Number.NEGATIVE_INFINITY;

  for (let m = scanTickStart; m <= minEnd; m += 60) {
    const entry = getMinuteEntry(m);
    if (!entry || entry.data.length === 0 || entry.baseTick <= 0) continue;
    tickEntries.push(entry);

    const data = entry.data;
    const usableLen = data.length - (data.length % BUCKET_STRIDE);
    if (usableLen >= BUCKET_STRIDE) {
      const lowP = idxToPrice(data[0], entry.baseTick);
      const highP = idxToPrice(data[usableLen - BUCKET_STRIDE], entry.baseTick);
      if (lowP < minPrice) minPrice = lowP;
      if (highP > maxPrice) maxPrice = highP;
    }
  }

  const periodFallback: CandleBar[] = [];
  if (
    params.useKlineFallback &&
    bounds.startTimeSec < retentionFloorSec &&
    fallbackBars.length > 0 &&
    fallbackTfSec > 0
  ) {
    for (let i = 0; i < fallbackBars.length; i += 1) {
      const bar = fallbackBars[i];
      if (bar.time >= bounds.endTimeSec) break;
      if (bar.time + fallbackTfSec <= bounds.startTimeSec) continue;
      if (bar.time >= retentionFloorSec) continue;
      if (
        hasAnyTickInWindow(
          Math.max(bounds.startTimeSec, bar.time),
          Math.min(bounds.endTimeSec - 60, bar.time + fallbackTfSec - 60),
          getMinuteEntry,
        )
      ) {
        continue;
      }
      if (barQuoteNotional(bar) <= 0) continue;
      periodFallback.push(bar);
      if (bar.low < minPrice) minPrice = bar.low;
      if (bar.high > maxPrice) maxPrice = bar.high;
    }
  }

  if (tickEntries.length === 0 && periodFallback.length === 0) {
    return createEmptyPeriodProfile(bounds, baseTick, expectedMinuteCount);
  }

  const tickStep = resolveVpRowStep(minPrice, maxPrice, baseTick, params);
  const eps = Math.max(baseTick * 1e-4, tickStep * 1e-9);
  const bucketMap = new Map<number, BucketAccum>();

  let totalBuy = 0;
  let totalSell = 0;
  let totalEst = 0;
  let totalFills = 0;

  for (let i = 0; i < tickEntries.length; i += 1) {
    const entry = tickEntries[i];
    const data = entry.data;
    const usableLen = data.length - (data.length % BUCKET_STRIDE);

    for (let k = 0; k < usableLen; k += BUCKET_STRIDE) {
      const price = idxToPrice(data[k], entry.baseTick);
      const bIdx = Math.floor((price + eps) / tickStep);
      const buy = data[k + 1];
      const sell = data[k + 2];
      const fills = data[k + 3];

      let accum = bucketMap.get(bIdx);
      if (!accum) {
        accum = { buyNotional: 0, sellNotional: 0, estNotional: 0, fills: 0 };
        bucketMap.set(bIdx, accum);
      }
      accum.buyNotional += buy;
      accum.sellNotional += sell;
      accum.fills += fills;

      totalBuy += buy;
      totalSell += sell;
      totalFills += fills;
    }
  }

  for (let i = 0; i < periodFallback.length; i += 1) {
    const bar = periodFallback[i];
    const notional = barQuoteNotional(bar);
    if (notional <= 0) continue;

    const lowIdx = Math.floor((bar.low + eps) / tickStep);
    const highIdx = Math.floor((bar.high + eps) / tickStep);
    const span = bar.high - bar.low;

    if (highIdx <= lowIdx || span <= 0) {
      let accum = bucketMap.get(lowIdx);
      if (!accum) {
        accum = { buyNotional: 0, sellNotional: 0, estNotional: 0, fills: 0 };
        bucketMap.set(lowIdx, accum);
      }
      accum.estNotional += notional;
      totalEst += notional;
      continue;
    }

    for (let bIdx = lowIdx; bIdx <= highIdx; bIdx += 1) {
      const pLow = Math.max(bar.low, bIdx * tickStep);
      const pHigh = Math.min(bar.high, (bIdx + 1) * tickStep);
      const overlap = pHigh - pLow;
      if (overlap <= 0) continue;

      const slice = notional * (overlap / span);
      let accum = bucketMap.get(bIdx);
      if (!accum) {
        accum = { buyNotional: 0, sellNotional: 0, estNotional: 0, fills: 0 };
        bucketMap.set(bIdx, accum);
      }
      accum.estNotional += slice;
      totalEst += slice;
    }
  }

  const totalVolume = totalBuy + totalSell + totalEst;
  if (bucketMap.size === 0 || totalVolume <= 0) {
    return createEmptyPeriodProfile(bounds, tickStep, expectedMinuteCount);
  }

  const bucketIndices = Array.from(bucketMap.keys()).sort((a, b) => b - a);
  const rows: VpRow[] = new Array(bucketIndices.length);

  let maxRowVolume = 0;
  let maxRowAbsDelta = 0;
  let pocIdx = 0;
  let pocVolume = -1;
  let pocFills = -1;

  for (let i = 0; i < bucketIndices.length; i += 1) {
    const bIdx = bucketIndices[i];
    const accum = bucketMap.get(bIdx)!;
    const total = accum.buyNotional + accum.sellNotional + accum.estNotional;
    const delta = accum.buyNotional - accum.sellNotional;
    const absDelta = Math.abs(delta);
    const priceLow = bIdx * tickStep;
    const priceHigh = (bIdx + 1) * tickStep;

    if (total > maxRowVolume) maxRowVolume = total;
    if (absDelta > maxRowAbsDelta) maxRowAbsDelta = absDelta;

    if (total > pocVolume || (total === pocVolume && accum.fills > pocFills)) {
      pocVolume = total;
      pocFills = accum.fills;
      pocIdx = i;
    }

    rows[i] = {
      bucketIdx: bIdx,
      priceLow,
      priceHigh,
      priceMid: (priceLow + priceHigh) * 0.5,
      buyNotional: accum.buyNotional,
      sellNotional: accum.sellNotional,
      totalNotional: total,
      deltaNotional: delta,
      fills: accum.fills,
      isPoc: false,
      inValueArea: false,
    };
  }

  rows[pocIdx].isPoc = true;
  const { vahPrice, valPrice } = calculateValueArea(
    rows,
    pocIdx,
    totalVolume,
    params.valueAreaPct,
  );

  const vwapPrice = computeVwapFromRows(rows);
  const { peakBucketIndices, valleyBucketIndices } = detectVolumeNodes(
    rows,
    maxRowVolume,
    rows[pocIdx].bucketIdx,
    params.nodeSmoothWindow,
    params.nodeMinProminencePct,
  );

  let source: VpDataSource = "none";
  if (tickEntries.length > 0 && periodFallback.length > 0) {
    source = "mixed";
  } else if (tickEntries.length > 0) {
    source = "tick";
  } else if (periodFallback.length > 0) {
    source = "kline_est";
  }

  return {
    ...bounds,
    tickStep,
    rows,
    maxRowVolume,
    maxRowAbsDelta,
    totalBuyNotional: totalBuy,
    totalSellNotional: totalSell,
    totalVolume,
    deltaNotional: totalBuy - totalSell,
    pocPrice: rows[pocIdx].priceMid,
    pocBucketIdx: rows[pocIdx].bucketIdx,
    vahPrice,
    valPrice,
    vwapPrice,
    peakBucketIndices,
    valleyBucketIndices,
    totalFills,
    source,
    tickMinuteCount: tickEntries.length,
    expectedMinuteCount,
    fallbackBarCount: periodFallback.length,
  };
}

function buildTouchBars(
  bars: readonly CandleBar[],
  fallbackBars: readonly CandleBar[],
): readonly CandleBar[] {
  if (fallbackBars.length === 0) return bars;
  if (bars.length === 0) return fallbackBars;
  const firstMainTime = bars[0].time;
  const prefix: CandleBar[] = [];
  for (let i = 0; i < fallbackBars.length; i += 1) {
    if (fallbackBars[i].time < firstMainTime) {
      prefix.push(fallbackBars[i]);
    } else {
      break;
    }
  }
  return prefix.length > 0 ? [...prefix, ...bars] : bars;
}

export function buildVpExtendedLevels(
  periods: readonly VpPeriodProfile[],
  bars: readonly CandleBar[],
  fallbackBars: readonly CandleBar[],
  params: VolumeProfileParams,
  nowSec: number,
): VpExtendedLevel[] {
  if (params.previousLevels === "off" || params.profileMode === "delta") {
    return [];
  }

  const levels: VpExtendedLevel[] = [];
  const touchBars =
    params.previousLevels === "until_touched"
      ? buildTouchBars(bars, fallbackBars)
      : [];
  const rightEdgeSec = Math.max(
    nowSec,
    periods.length > 0 ? periods[periods.length - 1].endTimeSec : nowSec,
  );

  let lastCompletedIdx = -1;
  if (params.previousLevels === "current_period") {
    for (let i = periods.length - 1; i >= 0; i -= 1) {
      if (!periods[i].isDeveloping && periods[i].totalVolume > 0) {
        lastCompletedIdx = i;
        break;
      }
    }
    if (lastCompletedIdx === -1) return [];
  }

  for (let i = 0; i < periods.length; i += 1) {
    const p = periods[i];
    if (p.isDeveloping || p.totalVolume <= 0) continue;
    if (params.previousLevels === "current_period" && i !== lastCompletedIdx) {
      continue;
    }

    const specs: Array<{ kind: VpLevelKind; price: number | null }> = [
      { kind: "poc", price: p.pocPrice },
      { kind: "vah", price: p.vahPrice },
      { kind: "val", price: p.valPrice },
    ];

    let nextEndSec = Math.max(
      nowSec,
      p.endTimeSec + (p.endTimeSec - p.startTimeSec),
    );
    if (params.previousLevels === "current_period") {
      for (let j = i + 1; j < periods.length; j += 1) {
        if (
          periods[j].kind === p.kind &&
          periods[j].sessionId === p.sessionId
        ) {
          nextEndSec = periods[j].endTimeSec;
          break;
        }
      }
    }

    for (let s = 0; s < specs.length; s += 1) {
      const item = specs[s];
      if (item.price === null || !Number.isFinite(item.price)) continue;

      if (params.previousLevels === "current_period") {
        levels.push({
          kind: item.kind,
          price: item.price,
          periodId: p.id,
          label: p.label,
          startTimeSec: p.endTimeSec,
          endTimeSec: nextEndSec,
          touched: false,
          touchedAtSec: null,
          source: p.source,
        });
        continue;
      }

      let touchedAtSec: number | null = null;
      for (let b = 0; b < touchBars.length; b += 1) {
        const bar = touchBars[b];
        if (bar.time < p.endTimeSec) continue;
        if (bar.low <= item.price && bar.high >= item.price) {
          touchedAtSec = bar.time;
          break;
        }
      }

      levels.push({
        kind: item.kind,
        price: item.price,
        periodId: p.id,
        label: p.label,
        startTimeSec: p.endTimeSec,
        endTimeSec: touchedAtSec ?? rightEdgeSec,
        touched: touchedAtSec !== null,
        touchedAtSec,
        source: p.source,
      });
    }
  }

  return levels;
}

export class VolumeProfileEngine {
  private configKey = "";
  private periodCache = new Map<string, VpPeriodProfile>();
  private lastEntryByMinute = new Map<number, OrderflowMinuteEntry>();
  private lastFallbackRef: readonly CandleBar[] | null = null;
  private lastRetentionFloorSec = 0;
  private revision = 0;
  private lastOutput: VolumeProfileEngineOutput = {
    periods: [],
    extendedLevels: [],
    resolvedRowStep: 0,
    tickPeriodCount: 0,
    fallbackPeriodCount: 0,
    revision: 0,
  };

  reset(): void {
    this.configKey = "";
    this.periodCache.clear();
    this.lastEntryByMinute.clear();
    this.lastFallbackRef = null;
    this.lastRetentionFloorSec = 0;
    this.revision = 0;
    this.lastOutput = {
      periods: [],
      extendedLevels: [],
      resolvedRowStep: 0,
      tickPeriodCount: 0,
      fallbackPeriodCount: 0,
      revision: 0,
    };
  }

  compute(input: VolumeProfileEngineInput): VolumeProfileEngineOutput {
    const {
      symbol,
      bars,
      fallbackBars,
      fallbackTimeframeSec,
      baseTick,
      params,
      nowSec,
      getMinuteEntry,
      getEntriesInRange,
    } = input;

    if (baseTick <= 0) {
      if (this.lastOutput.periods.length > 0 || this.periodCache.size > 0) {
        this.reset();
      }
      return this.lastOutput;
    }

    const periodBounds = buildVpPeriods(nowSec, params);
    if (periodBounds.length === 0) {
      return this.lastOutput;
    }

    const nextConfigKey = [
      symbol.toUpperCase(),
      baseTick,
      params.period,
      params.dayAnchor,
      params.sessionFilter,
      params.showDeveloping ? 1 : 0,
      params.valueAreaPct,
      params.rowStepMode,
      params.targetRows,
      params.customRowStep,
      params.useKlineFallback ? 1 : 0,
      params.fallbackTimeframe,
      params.nodeSmoothWindow,
      params.nodeMinProminencePct,
    ].join("|");

    const configChanged = nextConfigKey !== this.configKey;
    if (configChanged) {
      this.periodCache.clear();
      this.lastEntryByMinute.clear();
      this.lastFallbackRef = null;
      this.configKey = nextConfigKey;
    }

    const activeIds = new Set(periodBounds.map((p) => p.id));
    for (const id of Array.from(this.periodCache.keys())) {
      if (!activeIds.has(id)) {
        this.periodCache.delete(id);
      }
    }

    const retentionFloorSec = floorMinuteFromSec(
      nowSec - ORDERFLOW_RETENTION_SEC,
    );
    const retentionMoved =
      Math.abs(retentionFloorSec - this.lastRetentionFloorSec) >= 60;
    const fallbackChanged = fallbackBars !== this.lastFallbackRef;
    this.lastRetentionFloorSec = retentionFloorSec;
    this.lastFallbackRef = fallbackBars;

    const dirtyIds = new Set<string>();
    for (let i = 0; i < periodBounds.length; i += 1) {
      const p = periodBounds[i];
      const cached = this.periodCache.get(p.id);
      if (
        !cached ||
        cached.endTimeSec !== p.endTimeSec ||
        cached.isDeveloping !== p.isDeveloping
      ) {
        dirtyIds.add(p.id);
      } else if (
        (fallbackChanged || retentionMoved) &&
        p.startTimeSec < retentionFloorSec + 60
      ) {
        dirtyIds.add(p.id);
      }
    }

    const scanStart = Math.max(retentionFloorSec, periodBounds[0].startTimeSec);
    const scanEnd = Math.max(scanStart, nowSec);
    const entries = getEntriesInRange(scanStart, scanEnd);
    const nextSeen = new Map<number, OrderflowMinuteEntry>();

    const markMinuteOwners = (minuteSec: number) => {
      for (let i = 0; i < periodBounds.length; i += 1) {
        const p = periodBounds[i];
        if (minuteSec >= p.startTimeSec && minuteSec < p.endTimeSec) {
          dirtyIds.add(p.id);
        }
      }
    };

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      nextSeen.set(entry.minuteSec, entry);
      if (this.lastEntryByMinute.get(entry.minuteSec) !== entry) {
        markMinuteOwners(entry.minuteSec);
      }
    }

    for (const prevMin of this.lastEntryByMinute.keys()) {
      if (!nextSeen.has(prevMin) && prevMin >= scanStart) {
        markMinuteOwners(prevMin);
      }
    }
    this.lastEntryByMinute = nextSeen;

    for (let i = 0; i < periodBounds.length; i += 1) {
      const p = periodBounds[i];
      if (!dirtyIds.has(p.id)) continue;
      const profile = buildPeriodProfile(
        p,
        fallbackBars,
        fallbackTimeframeSec,
        baseTick,
        params,
        nowSec,
        retentionFloorSec,
        getMinuteEntry,
      );
      this.periodCache.set(p.id, profile);
    }

    const periods: VpPeriodProfile[] = periodBounds.map(
      (p) => this.periodCache.get(p.id)!,
    );
    const extendedLevels = buildVpExtendedLevels(
      periods,
      bars,
      fallbackBars,
      params,
      nowSec,
    );

    let tickPeriodCount = 0;
    let fallbackPeriodCount = 0;
    let resolvedRowStep = 0;
    for (let i = 0; i < periods.length; i += 1) {
      const p = periods[i];
      if (p.source === "tick" || p.source === "mixed") tickPeriodCount += 1;
      if (p.source === "kline_est" || p.source === "mixed") {
        fallbackPeriodCount += 1;
      }
      if (p.totalVolume > 0) {
        resolvedRowStep = p.tickStep;
      }
    }

    this.revision += 1;
    this.lastOutput = {
      periods,
      extendedLevels,
      resolvedRowStep,
      tickPeriodCount,
      fallbackPeriodCount,
      revision: this.revision,
    };
    return this.lastOutput;
  }
}
