import type { CandleBar } from "../../core/types";
import type { TpoParams, TpoPeriodRange, TpoRow, TpoSession } from "./types";

export const TPO_PERIOD_SEC = 1800; // 30 minutes
export const TPO_DAY_SEC = 86_400; // 24 hours
export const TPO_LETTERS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuv"; // 48 periods
const TARGET_AUTO_ROWS = 40;
const MAX_ROWS_PER_SESSION = 300;
const STEP_LADDER = [1, 2, 5];

function roundToPrecision(value: number, step: number): number {
  if (step <= 0) return value;
  const decimals = Math.max(0, Math.ceil(-Math.log10(step) + 1e-9));
  const factor = 10 ** Math.min(10, decimals);
  return Math.round(value * factor) / factor;
}

export function getTpoSessionStartSec(
  candleTimeSec: number,
  startHourUtc: number,
): number {
  const utcMidnight = Math.floor(candleTimeSec / TPO_DAY_SEC) * TPO_DAY_SEC;
  const candidate = utcMidnight + startHourUtc * 3600;
  return candleTimeSec >= candidate ? candidate : candidate - TPO_DAY_SEC;
}

export function snapRowStepToTick(step: number, baseTick: number): number {
  const safeTick = baseTick > 0 ? baseTick : 0.01;
  const mult = Math.max(1, Math.round(step / safeTick));
  return roundToPrecision(mult * safeTick, safeTick);
}

export function resolveTpoRowStep(
  sessionRanges: Array<{ high: number; low: number }>,
  baseTick: number,
  params: TpoParams,
): number {
  const safeTick = baseTick > 0 ? baseTick : 0.01;

  if (
    params.rowStepMode === "manual" &&
    params.customRowStep !== null &&
    params.customRowStep > 0
  ) {
    return snapRowStepToTick(params.customRowStep, safeTick);
  }

  const spans = sessionRanges
    .map((r) => r.high - r.low)
    .filter((s) => Number.isFinite(s) && s > 0)
    .sort((a, b) => a - b);

  if (spans.length === 0) {
    return safeTick;
  }

  const medianSpan = spans[Math.floor(spans.length / 2)];
  const rawStep = medianSpan / TARGET_AUTO_ROWS;
  const rawMult = Math.max(1, rawStep / safeTick);

  for (let exp = 0; exp < 10; exp += 1) {
    const base = 10 ** exp;
    for (const factor of STEP_LADDER) {
      const candidate = base * factor;
      if (candidate >= rawMult) {
        return roundToPrecision(candidate * safeTick, safeTick);
      }
    }
  }

  const fallbackMult = Math.ceil(rawMult);
  return roundToPrecision(fallbackMult * safeTick, safeTick);
}

function buildSingleSession(
  key: string,
  startSec: number,
  candles: CandleBar[],
  rowStep: number,
  valueAreaPct: number,
  isLive: boolean,
): TpoSession | null {
  if (candles.length === 0 || rowStep <= 0) return null;

  let sessionHigh = -Infinity;
  let sessionLow = Infinity;
  let ibHigh = -Infinity;
  let ibLow = Infinity;
  let hasIb = false;

  const periodRanges: TpoPeriodRange[] = [];
  const seenPeriod = new Set<number>();

  const sorted = [...candles].sort((a, b) => a.time - b.time);
  for (const bar of sorted) {
    const periodIndex = Math.floor((bar.time - startSec) / TPO_PERIOD_SEC);
    if (periodIndex < 0 || periodIndex >= TPO_LETTERS.length) continue;
    if (seenPeriod.has(periodIndex)) continue;
    seenPeriod.add(periodIndex);

    const low = Math.min(bar.low, bar.high);
    const high = Math.max(bar.low, bar.high);
    if (!Number.isFinite(low) || !Number.isFinite(high)) continue;

    if (low < sessionLow) sessionLow = low;
    if (high > sessionHigh) sessionHigh = high;

    if (periodIndex === 0 || periodIndex === 1) {
      hasIb = true;
      if (low < ibLow) ibLow = low;
      if (high > ibHigh) ibHigh = high;
    }

    periodRanges.push({
      periodIndex,
      letter: TPO_LETTERS[periodIndex],
      low,
      high,
      timeSec: bar.time,
    });
  }

  if (
    periodRanges.length === 0 ||
    !Number.isFinite(sessionLow) ||
    !Number.isFinite(sessionHigh)
  ) {
    return null;
  }

  const eps = rowStep * 1e-6;
  const minBin = Math.floor((sessionLow + eps) / rowStep);
  const maxBin = Math.floor((sessionHigh + eps) / rowStep);
  const rawBinCount = maxBin - minBin + 1;
  const effectiveStep =
    rawBinCount > MAX_ROWS_PER_SESSION
      ? roundToPrecision(
          Math.ceil((sessionHigh - sessionLow) / MAX_ROWS_PER_SESSION / rowStep) *
            rowStep,
          rowStep,
        )
      : rowStep;

  const effEps = effectiveStep * 1e-6;
  const effMinBin = Math.floor((sessionLow + effEps) / effectiveStep);
  const effMaxBin = Math.floor((sessionHigh + effEps) / effectiveStep);

  const rowLetters = new Map<number, string[]>();
  const rowIndices = new Map<number, number[]>();

  for (const pr of periodRanges) {
    const lowBin = Math.floor((pr.low + effEps) / effectiveStep);
    const highBin = Math.floor((pr.high + effEps) / effectiveStep);
    for (let bin = lowBin; bin <= highBin; bin += 1) {
      let letters = rowLetters.get(bin);
      let indices = rowIndices.get(bin);
      if (!letters || !indices) {
        letters = [];
        indices = [];
        rowLetters.set(bin, letters);
        rowIndices.set(bin, indices);
      }
      letters.push(pr.letter);
      indices.push(pr.periodIndex);
    }
  }

  const rows: TpoRow[] = [];
  let totalTpo = 0;
  let maxRowCount = 0;

  for (let bin = effMinBin; bin <= effMaxBin; bin += 1) {
    const letters = rowLetters.get(bin) ?? [];
    const periodIndices = rowIndices.get(bin) ?? [];
    if (letters.length === 0) continue;
    const price = roundToPrecision(bin * effectiveStep, effectiveStep);
    const count = letters.length;
    totalTpo += count;
    if (count > maxRowCount) maxRowCount = count;
    rows.push({
      price,
      letters,
      periodIndices,
      count,
      isPoc: false,
      isVa: false,
      isSinglePrint: count === 1,
    });
  }

  if (rows.length === 0) return null;

  // POC: highest TPO count; tie-break by closest to midpoint of session range
  const midPrice = (sessionHigh + sessionLow) / 2;
  let pocIdx = 0;
  let bestCount = -1;
  let bestDist = Infinity;

  for (let i = 0; i < rows.length; i += 1) {
    const count = rows[i].count;
    const dist = Math.abs(rows[i].price - midPrice);
    if (count > bestCount || (count === bestCount && dist < bestDist)) {
      bestCount = count;
      bestDist = dist;
      pocIdx = i;
    }
  }
  rows[pocIdx].isPoc = true;

  // Value Area: expand from POC until reaching valueAreaPct% of total TPO
  const targetTpo = Math.ceil((totalTpo * valueAreaPct) / 100);
  let vaLowIdx = pocIdx;
  let vaHighIdx = pocIdx;
  let vaCount = rows[pocIdx].count;
  rows[pocIdx].isVa = true;

  while (vaCount < targetTpo && (vaLowIdx > 0 || vaHighIdx < rows.length - 1)) {
    const canGoUp = vaHighIdx < rows.length - 1;
    const canGoDown = vaLowIdx > 0;

    if (!canGoUp && canGoDown) {
      vaLowIdx -= 1;
      vaCount += rows[vaLowIdx].count;
      rows[vaLowIdx].isVa = true;
      continue;
    }
    if (canGoUp && !canGoDown) {
      vaHighIdx += 1;
      vaCount += rows[vaHighIdx].count;
      rows[vaHighIdx].isVa = true;
      continue;
    }

    const upTwo =
      rows[vaHighIdx + 1].count +
      (vaHighIdx + 2 < rows.length ? rows[vaHighIdx + 2].count : 0);
    const downTwo =
      rows[vaLowIdx - 1].count +
      (vaLowIdx - 2 >= 0 ? rows[vaLowIdx - 2].count : 0);

    if (upTwo >= downTwo) {
      const steps = vaHighIdx + 2 < rows.length ? 2 : 1;
      for (let s = 0; s < steps && vaCount < targetTpo; s += 1) {
        vaHighIdx += 1;
        vaCount += rows[vaHighIdx].count;
        rows[vaHighIdx].isVa = true;
      }
    } else {
      const steps = vaLowIdx - 2 >= 0 ? 2 : 1;
      for (let s = 0; s < steps && vaCount < targetTpo; s += 1) {
        vaLowIdx -= 1;
        vaCount += rows[vaLowIdx].count;
        rows[vaLowIdx].isVa = true;
      }
    }
  }

  return {
    key,
    startSec,
    endSec: startSec + TPO_DAY_SEC,
    isLive,
    rowStep: effectiveStep,
    sessionHigh,
    sessionLow,
    pocPrice: rows[pocIdx].price,
    pocCount: rows[pocIdx].count,
    vahPrice: rows[vaHighIdx].price,
    valPrice: rows[vaLowIdx].price,
    ibHigh: hasIb ? ibHigh : null,
    ibLow: hasIb ? ibLow : null,
    totalTpo,
    maxRowCount,
    rows,
    periodRanges,
  };
}

export function buildTpoSessions(
  bars30m: CandleBar[],
  baseTick: number,
  params: TpoParams,
  nowSec: number,
): TpoSession[] {
  if (bars30m.length === 0) return [];

  const grouped = new Map<number, CandleBar[]>();
  for (const bar of bars30m) {
    const startSec = getTpoSessionStartSec(bar.time, params.sessionStartHourUtc);
    let list = grouped.get(startSec);
    if (!list) {
      list = [];
      grouped.set(startSec, list);
    }
    list.push(bar);
  }

  const allStarts = Array.from(grouped.keys()).sort((a, b) => a - b);
  const keptStarts = allStarts.slice(-params.historySessions);

  const ranges = keptStarts.map((startSec) => {
    const list = grouped.get(startSec) ?? [];
    let high = -Infinity;
    let low = Infinity;
    for (const bar of list) {
      if (bar.high > high) high = bar.high;
      if (bar.low < low) low = bar.low;
    }
    return { high, low };
  });

  const rowStep = resolveTpoRowStep(ranges, baseTick, params);
  const sessions: TpoSession[] = [];

  for (const startSec of keptStarts) {
    const list = grouped.get(startSec) ?? [];
    const session = buildSingleSession(
      `${params.sessionStartHourUtc}:${startSec}`,
      startSec,
      list,
      rowStep,
      params.valueAreaPct,
      nowSec < startSec + TPO_DAY_SEC,
    );
    if (session) sessions.push(session);
  }

  return sessions;
}
