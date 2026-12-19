import {
  TIMEFRAME_SECONDS,
  type AggTrade,
  type CandleBar,
  type SymbolSpec,
  type Timeframe,
} from "../../core/types";
import {
  SENSITIVITY_PRESETS,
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

export type PriceTickMap = Map<number, [number, number, number]>;
export type MinuteBucketMap = Map<number, PriceTickMap>;

interface BucketAccum {
  buyNotional: number;
  sellNotional: number;
  fills: number;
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

export function foldTradesIntoMinutes(
  target: MinuteBucketMap,
  trades: AggTrade[],
  baseTick: number,
): void {
  if (baseTick <= 0 || !Number.isFinite(baseTick) || trades.length === 0) {
    return;
  }
  for (let i = 0; i < trades.length; i += 1) {
    const t = trades[i];
    const minSec = Math.floor(t.time / 60_000) * 60;
    const priceIdx = Math.round(t.price / baseTick);
    let priceMap = target.get(minSec);
    if (!priceMap) {
      priceMap = new Map<number, [number, number, number]>();
      target.set(minSec, priceMap);
    }
    let tuple = priceMap.get(priceIdx);
    if (!tuple) {
      tuple = [0, 0, 0];
      priceMap.set(priceIdx, tuple);
    }
    if (t.isBuyerMaker) {
      tuple[1] += t.notional;
    } else {
      tuple[0] += t.notional;
    }
    tuple[2] += 1;
  }
}

export function pruneOldestMinutes(
  target: MinuteBucketMap,
  maxMinutes: number,
): void {
  if (target.size <= maxMinutes) return;
  const keys = Array.from(target.keys()).sort((a, b) => a - b);
  const dropCount = target.size - maxMinutes;
  for (let i = 0; i < dropCount; i += 1) {
    target.delete(keys[i]);
  }
}

export function detectAbsorptionSignals(
  bars: CandleBar[],
  minuteBuckets: MinuteBucketMap,
  baseTick: number,
  timeframe: Timeframe,
  spec: SymbolSpec,
  params: AbsorptionParams,
): AbsorptionSignal[] {
  if (bars.length === 0 || minuteBuckets.size === 0 || baseTick <= 0) {
    return [];
  }

  const tickStep = resolveTickStep(spec, params);
  if (!Number.isFinite(tickStep) || tickStep <= 0) return [];

  const { minDeltaRatio, maxPenetrationTicks } =
    SENSITIVITY_PRESETS[params.sensitivity];
  const tfSec = TIMEFRAME_SECONDS[timeframe];
  const barByTime = new Map<number, { bar: CandleBar; index: number }>();
  for (let i = 0; i < bars.length; i += 1) {
    barByTime.set(bars[i].time, { bar: bars[i], index: i });
  }

  const bucketsByBar = new Map<number, Map<number, BucketAccum>>();
  for (const [minSec, priceMap] of minuteBuckets.entries()) {
    const barTime = alignBarTimeSec(minSec * 1000, timeframe);
    if (!barByTime.has(barTime)) continue;

    let barBuckets = bucketsByBar.get(barTime);
    if (!barBuckets) {
      barBuckets = new Map<number, BucketAccum>();
      bucketsByBar.set(barTime, barBuckets);
    }

    for (const [priceIdx, tuple] of priceMap.entries()) {
      const price = priceIdx * baseTick;
      const bucketIdx = Math.floor((price + baseTick * 1e-4) / tickStep);
      let accum = barBuckets.get(bucketIdx);
      if (!accum) {
        accum = { buyNotional: 0, sellNotional: 0, fills: 0 };
        barBuckets.set(bucketIdx, accum);
      }
      accum.buyNotional += tuple[0];
      accum.sellNotional += tuple[1];
      accum.fills += tuple[2];
    }
  }

  const penTolerance = maxPenetrationTicks * tickStep;
  const lastBarIndex = bars.length - 1;
  const lastBarTime = bars[lastBarIndex].time;
  const signals: AbsorptionSignal[] = [];

  const finalize = (sig: AbsorptionSignal, barIdx: number) => {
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
      if (
        sig.side === "bear" &&
        nextBar.close > sig.bucketHigh + penTolerance
      ) {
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
  };

  for (const [barTime, barBuckets] of bucketsByBar.entries()) {
    const entry = barByTime.get(barTime);
    if (!entry) continue;
    const { bar, index: barIdx } = entry;
    const isLiveBar = barIdx === lastBarIndex;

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

    if (bestBull !== null) {
      finalize(bestBull, barIdx);
      if (params.showBroken || !bestBull.broken) {
        signals.push(bestBull);
      }
    }
    if (bestBear !== null) {
      finalize(bestBear, barIdx);
      if (params.showBroken || !bestBear.broken) {
        signals.push(bestBear);
      }
    }
  }

  signals.sort((a, b) => a.barTime - b.barTime);
  if (signals.length > params.maxZones) {
    return signals.slice(signals.length - params.maxZones);
  }
  return signals;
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
    isLight ? "#b45309" : "#d97706",
  );

  let bull = isLight ? "#18181b" : "#e4e4e7";
  let bear = "#71717a";

  if (params.palettePreset === "classic") {
    bull = isLight ? "#16a34a" : "#22c55e";
    bear = isLight ? "#dc2626" : "#ef4444";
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
