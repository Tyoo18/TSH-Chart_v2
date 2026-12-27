import {
  TIMEFRAME_SECONDS,
  type CandleBar,
  type SymbolSpec,
  type Timeframe,
} from "../../core/types";
import {
  BUCKET_STRIDE,
  ORDERFLOW_RETENTION_SEC,
  floorMinuteFromSec,
  idxToPrice,
  type OrderflowMinuteEntry,
} from "../../data/orderflowBucketTypes";
import {
  resolveEffectiveThresholds,
  type AbsorptionParams,
  type AbsorptionSignal,
} from "./types";

export interface ResolvedAbsorptionColors {
  bull: string;
  bear: string;
  bullFill: string;
  bearFill: string;
  textPrimary: string;
  textMuted: string;
  surface: string;
  border: string;
  highlight: string;
}

interface BucketAccum {
  buyNotional: number;
  sellNotional: number;
  fills: number;
}

interface CachedBarCandidates {
  high: number;
  low: number;
  close: number;
  bull: AbsorptionSignal | null;
  bear: AbsorptionSignal | null;
}

export interface AbsorptionEngineInput {
  symbol: string;
  bars: readonly CandleBar[];
  timeframe: Timeframe;
  spec: SymbolSpec;
  baseTick: number;
  params: AbsorptionParams;
  getMinuteEntry: (minuteSec: number) => OrderflowMinuteEntry | null;
  getEntriesInRange: (
    startSec: number,
    endSec: number,
  ) => OrderflowMinuteEntry[];
}

const WEEK_SECONDS = 604800;
const MONDAY_EPOCH_OFFSET = 345600;

export function resolveTickStep(
  spec: SymbolSpec,
  params: AbsorptionParams,
): number {
  if (params.customTickStep > 0 && Number.isFinite(params.customTickStep)) {
    return params.customTickStep;
  }
  const base =
    spec.tickSize > 0 && Number.isFinite(spec.tickSize) ? spec.tickSize : 0.01;
  return base * Math.max(1, params.tickMultiplier);
}

function decimalsOf(num: number): number {
  if (!Number.isFinite(num) || num <= 0) return 2;
  const str = num.toString().toLowerCase();
  if (str.includes("e-")) {
    const [, exp] = str.split("e-");
    return Math.min(8, Math.max(0, Number(exp)));
  }
  const dot = str.indexOf(".");
  return dot === -1 ? 0 : Math.min(8, str.length - dot - 1);
}

export function formatStepPrice(
  price: number,
  spec: SymbolSpec,
  tickStep: number,
): string {
  const digits = Math.min(8, Math.max(spec.precision, decimalsOf(tickStep)));
  return price.toFixed(digits);
}

export function alignBarTimeSec(
  tradeTimeMs: number,
  timeframe: Timeframe,
): number {
  const sec = Math.floor(tradeTimeMs / 1000);
  const tfSec = TIMEFRAME_SECONDS[timeframe];
  if (!Number.isFinite(tfSec) || tfSec <= 0) return sec;
  if (tfSec === WEEK_SECONDS) {
    return (
      Math.floor((sec - MONDAY_EPOCH_OFFSET) / tfSec) * tfSec +
      MONDAY_EPOCH_OFFSET
    );
  }
  return Math.floor(sec / tfSec) * tfSec;
}

function pickBarCandidates(
  bar: CandleBar,
  barTime: number,
  barBuckets: Map<number, BucketAccum>,
  tickStep: number,
  params: AbsorptionParams,
  minDeltaRatio: number,
  penTolerance: number,
  isLiveBar: boolean,
): { bull: AbsorptionSignal | null; bear: AbsorptionSignal | null } {
  let bestBull: AbsorptionSignal | null = null;
  let bestBear: AbsorptionSignal | null = null;

  for (const [bucketIdx, accum] of barBuckets.entries()) {
    const total = accum.buyNotional + accum.sellNotional;
    if (total <= 0) continue;

    const bucketLow = bucketIdx * tickStep;
    const bucketHigh = (bucketIdx + 1) * tickStep;
    const bucketMid = (bucketLow + bucketHigh) * 0.5;
    const delta = accum.buyNotional - accum.sellNotional;
    const deltaRatio = delta / total;

    if (
      (params.sideFilter === "both" || params.sideFilter === "bull") &&
      accum.sellNotional >= params.minBucketNotional &&
      -deltaRatio >= minDeltaRatio
    ) {
      const atWickEdge = bucketLow - bar.low <= penTolerance;
      const rejected = bar.close >= bucketLow;
      if (
        atWickEdge &&
        rejected &&
        (!bestBull || accum.sellNotional > bestBull.sellNotional)
      ) {
        bestBull = {
          id: `${barTime}:bull:${bucketIdx}`,
          barTime,
          barHigh: bar.high,
          barLow: bar.low,
          endBarTime: barTime,
          spanBars: 1,
          side: "bull",
          bucketIdx,
          bucketLow,
          bucketHigh,
          bucketMid,
          tickStep,
          buyNotional: accum.buyNotional,
          sellNotional: accum.sellNotional,
          totalNotional: total,
          deltaNotional: delta,
          deltaRatio,
          fills: accum.fills,
          broken: false,
          isLiveBar,
        };
      }
    }

    if (
      (params.sideFilter === "both" || params.sideFilter === "bear") &&
      accum.buyNotional >= params.minBucketNotional &&
      deltaRatio >= minDeltaRatio
    ) {
      const atWickEdge = bar.high - bucketHigh <= penTolerance;
      const rejected = bar.close <= bucketHigh;
      if (
        atWickEdge &&
        rejected &&
        (!bestBear || accum.buyNotional > bestBear.buyNotional)
      ) {
        bestBear = {
          id: `${barTime}:bear:${bucketIdx}`,
          barTime,
          barHigh: bar.high,
          barLow: bar.low,
          endBarTime: barTime,
          spanBars: 1,
          side: "bear",
          bucketIdx,
          bucketLow,
          bucketHigh,
          bucketMid,
          tickStep,
          buyNotional: accum.buyNotional,
          sellNotional: accum.sellNotional,
          totalNotional: total,
          deltaNotional: delta,
          deltaRatio,
          fills: accum.fills,
          broken: false,
          isLiveBar,
        };
      }
    }
  }

  return { bull: bestBull, bear: bestBear };
}

function finalizeSignal(
  sig: AbsorptionSignal,
  barIdx: number,
  bars: readonly CandleBar[],
  tfSec: number,
  params: AbsorptionParams,
  penTolerance: number,
): void {
  const lastBarIndex = bars.length - 1;
  const lastBarTime = bars[lastBarIndex].time;
  const scanEnd =
    params.zoneLengthMode === "until_broken"
      ? lastBarIndex
      : Math.min(lastBarIndex, barIdx + params.extendBars);

  for (let j = barIdx + 1; j <= scanEnd; j += 1) {
    const nextBar = bars[j];
    if (sig.side === "bull" && nextBar.close < sig.bucketLow - penTolerance) {
      sig.broken = true;
      sig.endBarTime = nextBar.time;
      sig.spanBars = j - barIdx;
      return;
    }
    if (sig.side === "bear" && nextBar.close > sig.bucketHigh + penTolerance) {
      sig.broken = true;
      sig.endBarTime = nextBar.time;
      sig.spanBars = j - barIdx;
      return;
    }
  }

  if (params.zoneLengthMode === "until_broken") {
    sig.endBarTime = lastBarTime;
    sig.spanBars = Math.max(1, lastBarIndex - barIdx);
  } else if (barIdx + params.extendBars <= lastBarIndex) {
    sig.endBarTime = bars[barIdx + params.extendBars].time;
    sig.spanBars = params.extendBars;
  } else {
    sig.endBarTime = sig.barTime + params.extendBars * tfSec;
    sig.spanBars = params.extendBars;
  }
}

function mergeHoldingSignals(
  signals: AbsorptionSignal[],
  maxPenetrationTicks: number,
  tfSec: number,
): AbsorptionSignal[] {
  const broken: AbsorptionSignal[] = [];
  const holding: AbsorptionSignal[] = [];

  for (let i = 0; i < signals.length; i += 1) {
    if (signals[i].broken) {
      broken.push(signals[i]);
    } else {
      holding.push(signals[i]);
    }
  }

  if (holding.length <= 1) return signals;

  const strengthOf = (sig: AbsorptionSignal) =>
    sig.side === "bull" ? sig.sellNotional : sig.buyNotional;

  // Sort strongest-first so anchor bucket and wick marker stay pinned to the dominant defense
  holding.sort(
    (a, b) => strengthOf(b) - strengthOf(a) || a.barTime - b.barTime,
  );

  const mergeBuckets = Math.max(1, maxPenetrationTicks);
  const clusters: { anchorBucketIdx: number; signal: AbsorptionSignal }[] = [];

  for (let i = 0; i < holding.length; i += 1) {
    const sig = holding[i];
    let target: { anchorBucketIdx: number; signal: AbsorptionSignal } | null =
      null;

    for (let j = 0; j < clusters.length; j += 1) {
      const c = clusters[j];
      if (c.signal.side !== sig.side) continue;
      if (Math.abs(c.anchorBucketIdx - sig.bucketIdx) > mergeBuckets) continue;
      const overlapsTime =
        sig.barTime <= c.signal.endBarTime &&
        c.signal.barTime <= sig.endBarTime;
      if (!overlapsTime) continue;
      target = c;
      break;
    }

    if (!target) {
      clusters.push({
        anchorBucketIdx: sig.bucketIdx,
        signal: {
          ...sig,
          touchCount: 1,
          anchorBarTime: sig.barTime,
          lastTouchBarTime: sig.barTime,
        },
      });
      continue;
    }

    const cur = target.signal;
    const buyNotional = cur.buyNotional + sig.buyNotional;
    const sellNotional = cur.sellNotional + sig.sellNotional;
    const totalNotional = buyNotional + sellNotional;
    const deltaNotional = buyNotional - sellNotional;
    const startBarTime = Math.min(cur.barTime, sig.barTime);
    const endBarTime = Math.max(cur.endBarTime, sig.endBarTime);

    cur.barTime = startBarTime;
    cur.endBarTime = endBarTime;
    cur.spanBars = Math.max(
      cur.spanBars,
      sig.spanBars,
      Math.round((endBarTime - startBarTime) / Math.max(1, tfSec)),
    );
    cur.buyNotional = buyNotional;
    cur.sellNotional = sellNotional;
    cur.totalNotional = totalNotional;
    cur.deltaNotional = deltaNotional;
    cur.deltaRatio = totalNotional > 0 ? deltaNotional / totalNotional : 0;
    cur.fills += sig.fills;
    cur.isLiveBar = cur.isLiveBar && sig.isLiveBar;
    cur.touchCount = (cur.touchCount ?? 1) + 1;
    cur.lastTouchBarTime = Math.max(
      cur.lastTouchBarTime ?? cur.barTime,
      sig.barTime,
    );
  }

  const merged = broken.concat(clusters.map((c) => c.signal));
  merged.sort((a, b) => a.barTime - b.barTime);
  return merged;
}

export class AbsorptionSignalEngine {
  private configKey = "";
  private outputKey = "";
  private barCandidates = new Map<number, CachedBarCandidates>();
  private lastEntryByMinute = new Map<number, OrderflowMinuteEntry>();
  private lastSignals: AbsorptionSignal[] = [];

  reset(): void {
    this.configKey = "";
    this.outputKey = "";
    this.barCandidates.clear();
    this.lastEntryByMinute.clear();
    this.lastSignals = [];
  }

  compute(input: AbsorptionEngineInput): AbsorptionSignal[] {
    const {
      symbol,
      bars,
      timeframe,
      spec,
      baseTick,
      params,
      getMinuteEntry,
      getEntriesInRange,
    } = input;

    if (bars.length === 0 || baseTick <= 0) {
      if (this.lastSignals.length > 0 || this.barCandidates.size > 0) {
        this.reset();
      }
      return [];
    }

    const tickStep = resolveTickStep(spec, params);
    if (!Number.isFinite(tickStep) || tickStep <= 0) {
      return [];
    }

    const { minDeltaRatio, maxPenetrationTicks } =
      resolveEffectiveThresholds(params);
    const tfSec = TIMEFRAME_SECONDS[timeframe];
    const nextConfigKey = [
      symbol.toUpperCase(),
      timeframe,
      tickStep,
      baseTick,
      params.minBucketNotional,
      minDeltaRatio,
      maxPenetrationTicks,
      params.sideFilter,
    ].join("|");

    if (nextConfigKey !== this.configKey) {
      this.barCandidates.clear();
      this.lastEntryByMinute.clear();
      this.configKey = nextConfigKey;
      this.outputKey = "";
    }

    const barByTime = new Map<number, { bar: CandleBar; index: number }>();
    for (let i = 0; i < bars.length; i += 1) {
      barByTime.set(bars[i].time, { bar: bars[i], index: i });
    }

    const lastBarIndex = bars.length - 1;
    const lastBar = bars[lastBarIndex];
    const approxNowSec = Math.max(lastBar.time, Math.floor(Date.now() / 1000));
    const scanStartSec = Math.max(
      bars[0].time,
      Math.min(
        lastBar.time,
        approxNowSec - ORDERFLOW_RETENTION_SEC - Math.min(tfSec, 86_400),
      ),
    );
    const scanEndSec = Math.max(scanStartSec, lastBar.time + tfSec - 60);

    const dirtyBars = new Set<number>();

    for (const cachedBarTime of Array.from(this.barCandidates.keys())) {
      if (!barByTime.has(cachedBarTime)) {
        this.barCandidates.delete(cachedBarTime);
      }
    }

    for (let i = 0; i < bars.length; i += 1) {
      const bar = bars[i];
      const cached = this.barCandidates.get(bar.time);
      if (!cached) {
        if (bar.time + tfSec > scanStartSec) {
          dirtyBars.add(bar.time);
        }
      } else if (
        cached.high !== bar.high ||
        cached.low !== bar.low ||
        cached.close !== bar.close
      ) {
        dirtyBars.add(bar.time);
      }
    }

    const entries = getEntriesInRange(scanStartSec, scanEndSec);
    const nextSeen = new Map<number, OrderflowMinuteEntry>();

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const barTime = alignBarTimeSec(entry.minuteSec * 1000, timeframe);
      if (!barByTime.has(barTime)) continue;

      nextSeen.set(entry.minuteSec, entry);
      if (this.lastEntryByMinute.get(entry.minuteSec) !== entry) {
        dirtyBars.add(barTime);
      }
    }

    for (const prevMin of this.lastEntryByMinute.keys()) {
      if (!nextSeen.has(prevMin)) {
        const barTime = alignBarTimeSec(prevMin * 1000, timeframe);
        if (barByTime.has(barTime) && prevMin >= scanStartSec) {
          dirtyBars.add(barTime);
        }
      }
    }
    this.lastEntryByMinute = nextSeen;

    const penTolerance = maxPenetrationTicks * tickStep;

    for (const barTime of dirtyBars) {
      const barEntry = barByTime.get(barTime);
      if (!barEntry) continue;
      const { bar, index: barIdx } = barEntry;
      const barBuckets = new Map<number, BucketAccum>();
      const minStart = floorMinuteFromSec(barTime);
      const minEnd = barTime + tfSec - 60;

      for (let m = minStart; m <= minEnd; m += 60) {
        const entry = getMinuteEntry(m);
        if (!entry || entry.data.length === 0 || entry.baseTick <= 0) continue;

        const entryTick = entry.baseTick;
        const data = entry.data;
        const usableLen = data.length - (data.length % BUCKET_STRIDE);

        for (let k = 0; k < usableLen; k += BUCKET_STRIDE) {
          const price = idxToPrice(data[k], entryTick);
          const bucketIdx = Math.floor((price + entryTick * 1e-4) / tickStep);
          let accum = barBuckets.get(bucketIdx);
          if (!accum) {
            accum = { buyNotional: 0, sellNotional: 0, fills: 0 };
            barBuckets.set(bucketIdx, accum);
          }
          accum.buyNotional += data[k + 1];
          accum.sellNotional += data[k + 2];
          accum.fills += data[k + 3];
        }
      }

      const { bull, bear } = pickBarCandidates(
        bar,
        barTime,
        barBuckets,
        tickStep,
        params,
        minDeltaRatio,
        penTolerance,
        barIdx === lastBarIndex,
      );

      this.barCandidates.set(barTime, {
        high: bar.high,
        low: bar.low,
        close: bar.close,
        bull,
        bear,
      });
    }

    const nextOutputKey = [
      this.configKey,
      params.zoneLengthMode,
      params.extendBars,
      params.showBroken ? 1 : 0,
      params.maxZones,
      bars.length,
      lastBar.time,
      lastBar.high,
      lastBar.low,
      lastBar.close,
    ].join("|");

    if (dirtyBars.size === 0 && nextOutputKey === this.outputKey) {
      return this.lastSignals;
    }

    const signals: AbsorptionSignal[] = [];
    for (let i = 0; i < bars.length; i += 1) {
      const cached = this.barCandidates.get(bars[i].time);
      if (!cached) continue;

      if (cached.bull) {
        const sig: AbsorptionSignal = {
          ...cached.bull,
          isLiveBar: i === lastBarIndex,
        };
        finalizeSignal(sig, i, bars, tfSec, params, penTolerance);
        if (params.showBroken || !sig.broken) {
          signals.push(sig);
        }
      }

      if (cached.bear) {
        const sig: AbsorptionSignal = {
          ...cached.bear,
          isLiveBar: i === lastBarIndex,
        };
        finalizeSignal(sig, i, bars, tfSec, params, penTolerance);
        if (params.showBroken || !sig.broken) {
          signals.push(sig);
        }
      }
    }

    const consolidated = mergeHoldingSignals(
      signals,
      maxPenetrationTicks,
      tfSec,
    );
    this.lastSignals =
      consolidated.length > params.maxZones
        ? consolidated.slice(consolidated.length - params.maxZones)
        : consolidated;
    this.outputKey = nextOutputKey;
    return this.lastSignals;
  }
}

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return hex;
  }
  return `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, alpha)).toFixed(2)})`;
}

function readCssVar(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

function isLightCanvas(canvasHex: string): boolean {
  const clean = canvasHex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return false;
  }
  return r * 0.299 + g * 0.587 + b * 0.114 > 150;
}

export function resolveAbsorptionColors(
  params: AbsorptionParams,
): ResolvedAbsorptionColors {
  const canvasBg = readCssVar("--tsh-canvas", "#09090b");
  const isLight = isLightCanvas(canvasBg);
  const textPrimary = readCssVar(
    "--tsh-text-primary",
    isLight ? "#18181b" : "#f4f4f5",
  );
  const textMuted = readCssVar("--tsh-text-muted", "#71717a");
  const surface = readCssVar("--tsh-surface", isLight ? "#fafafa" : "#0c0c0e");
  const border = readCssVar("--tsh-border", isLight ? "#e4e4e7" : "#27272a");
  const highlight = readCssVar(
    "--tsh-highlight",
    isLight ? "#b45309" : "#f59e0b",
  );

  let bull = isLight ? "#18181b" : "#e4e4e7";
  let bear = "#71717a";

  if (params.palettePreset === "classic") {
    bull = readCssVar("--tsh-buy", isLight ? "#15803d" : "#22e55c");
    bear = readCssVar("--tsh-sell", isLight ? "#a21caf" : "#d946ef");
  } else if (params.palettePreset === "terminal") {
    bull = isLight ? "#16a34a" : "#4ade80";
    bear = isLight ? "#9333ea" : "#c084fc";
  } else if (params.palettePreset === "custom") {
    bull = params.bullColor;
    bear = params.bearColor;
  }

  return {
    bull,
    bear,
    bullFill: hexWithAlpha(bull, params.fillOpacity),
    bearFill: hexWithAlpha(bear, params.fillOpacity),
    textPrimary,
    textMuted,
    surface,
    border,
    highlight,
  };
}
