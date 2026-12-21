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
import type {
  FootprintBar,
  FootprintLevel,
  FootprintParams,
  StackedImbalanceZone,
} from "./types";

interface BucketAccum {
  buyNotional: number;
  sellNotional: number;
  fills: number;
}

interface CachedFootprintEntry {
  open: number;
  high: number;
  low: number;
  close: number;
  bar: FootprintBar;
}

export interface FootprintEngineInput {
  symbol: string;
  bars: readonly CandleBar[];
  timeframe: Timeframe;
  spec: SymbolSpec;
  baseTick: number;
  params: FootprintParams;
  getMinuteEntry: (minuteSec: number) => OrderflowMinuteEntry | null;
  getEntriesInRange: (
    startSec: number,
    endSec: number,
  ) => OrderflowMinuteEntry[];
}

export interface FootprintEngineOutput {
  bars: FootprintBar[];
  stackedZones: StackedImbalanceZone[];
  tickStep: number;
  coveredBarCount: number;
  revision: number;
}

const WEEK_SECONDS = 604_800;
const MONDAY_EPOCH_OFFSET = 345_600;
const AUTO_MIN_ROWS = 10;
const AUTO_TARGET_ROWS = 14;
const AUTO_MAX_ROWS = 18;
const AUTO_SAMPLE_BARS = 120;
const LADDER_MANTISSAS_EXP0 = [1, 2, 5];
const LADDER_MANTISSAS = [1, 2, 2.5, 5];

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

export function formatLevelPrice(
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

function getMedianRange(bars: readonly CandleBar[]): number {
  const end = bars.length > 5 ? bars.length - 1 : bars.length;
  const start = Math.max(0, end - AUTO_SAMPLE_BARS);
  const ranges: number[] = [];

  for (let i = start; i < end; i += 1) {
    const r = bars[i].high - bars[i].low;
    if (Number.isFinite(r) && r > 0) {
      ranges.push(r);
    }
  }

  if (ranges.length === 0) return 0;
  ranges.sort((a, b) => a - b);
  const mid = ranges.length >> 1;
  return ranges.length % 2 === 1
    ? ranges[mid]
    : (ranges[mid - 1] + ranges[mid]) * 0.5;
}

export function resolveAutoTickStep(
  bars: readonly CandleBar[],
  spec: SymbolSpec,
): number {
  const baseTick =
    spec.tickSize > 0 && Number.isFinite(spec.tickSize) ? spec.tickSize : 0.01;
  const medianRange = getMedianRange(bars);
  if (medianRange <= 0) return baseTick * 10;

  let bestK = 1;
  let bestScore = Number.POSITIVE_INFINITY;
  let foundInWindow = false;

  for (let exp = 0; exp <= 10; exp += 1) {
    const scale = 10 ** exp;
    const mantissas = exp === 0 ? LADDER_MANTISSAS_EXP0 : LADDER_MANTISSAS;
    for (let i = 0; i < mantissas.length; i += 1) {
      const k = Math.round(mantissas[i] * scale);
      if (k < 1) continue;
      const rows = medianRange / (k * baseTick);
      const inWindow = rows >= AUTO_MIN_ROWS && rows <= AUTO_MAX_ROWS;
      const score = Math.abs(rows - AUTO_TARGET_ROWS);

      if (inWindow) {
        if (!foundInWindow || score < bestScore) {
          foundInWindow = true;
          bestK = k;
          bestScore = score;
        }
      } else if (!foundInWindow && score < bestScore) {
        bestK = k;
        bestScore = score;
      }

      if (rows < 4) {
        const digits = Math.min(8, decimalsOf(baseTick));
        return Number((bestK * baseTick).toFixed(digits));
      }
    }
  }

  const digits = Math.min(8, decimalsOf(baseTick));
  return Number((bestK * baseTick).toFixed(digits));
}

export function resolveTickStep(
  bars: readonly CandleBar[],
  spec: SymbolSpec,
  params: FootprintParams,
): number {
  if (params.tickMode === "manual") {
    if (params.customTickStep > 0 && Number.isFinite(params.customTickStep)) {
      return params.customTickStep;
    }
    const base =
      spec.tickSize > 0 && Number.isFinite(spec.tickSize)
        ? spec.tickSize
        : 0.01;
    return base * Math.max(1, params.tickMultiplier);
  }
  return resolveAutoTickStep(bars, spec);
}

function createEmptyFootprintBar(
  bar: CandleBar,
  tickStep: number,
  isLiveBar: boolean,
): FootprintBar {
  return {
    barTime: bar.time,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    tickStep,
    levels: [],
    maxLevelVolume: 0,
    maxLevelAbsDelta: 0,
    pocBucketIdx: null,
    pocPrice: null,
    totalBuyNotional: 0,
    totalSellNotional: 0,
    totalVolume: 0,
    deltaNotional: 0,
    deltaRatio: 0,
    minDelta: 0,
    maxDelta: 0,
    totalFills: 0,
    hasData: false,
    isLiveBar,
  };
}

function applyAbsorptionHighlight(
  bar: CandleBar,
  levels: FootprintLevel[],
  tickStep: number,
  params: FootprintParams,
): void {
  if (!params.highlightAbsorption || levels.length === 0) return;

  const minRatio = params.absorptionMinDeltaRatioPct / 100;
  const penTolerance = params.absorptionMaxPenetrationTicks * tickStep;
  let bestBullIdx = -1;
  let bestBullSell = 0;
  let bestBearIdx = -1;
  let bestBearBuy = 0;

  for (let i = 0; i < levels.length; i += 1) {
    const lvl = levels[i];
    if (lvl.totalNotional <= 0) continue;
    const deltaRatio = lvl.deltaNotional / lvl.totalNotional;

    if (
      lvl.sellNotional >= params.absorptionMinNotional &&
      -deltaRatio >= minRatio &&
      lvl.priceLow - bar.low <= penTolerance &&
      bar.close >= lvl.priceLow &&
      lvl.sellNotional > bestBullSell
    ) {
      bestBullSell = lvl.sellNotional;
      bestBullIdx = i;
    }

    if (
      lvl.buyNotional >= params.absorptionMinNotional &&
      deltaRatio >= minRatio &&
      bar.high - lvl.priceHigh <= penTolerance &&
      bar.close <= lvl.priceHigh &&
      lvl.buyNotional > bestBearBuy
    ) {
      bestBearBuy = lvl.buyNotional;
      bestBearIdx = i;
    }
  }

  if (bestBullIdx !== -1 && bestBullIdx === bestBearIdx) {
    levels[bestBullIdx].absorptionSide =
      bestBullSell >= bestBearBuy ? "bull" : "bear";
    return;
  }
  if (bestBullIdx !== -1) {
    levels[bestBullIdx].absorptionSide = "bull";
  }
  if (bestBearIdx !== -1) {
    levels[bestBearIdx].absorptionSide = "bear";
  }
}

function buildFootprintBar(
  bar: CandleBar,
  tfSec: number,
  tickStep: number,
  params: FootprintParams,
  isLiveBar: boolean,
  getMinuteEntry: (minuteSec: number) => OrderflowMinuteEntry | null,
): FootprintBar {
  const bucketMap = new Map<number, BucketAccum>();
  const minStart = floorMinuteFromSec(bar.time);
  const minEnd = bar.time + tfSec - 60;

  let runningDelta = 0;
  let minDelta = 0;
  let maxDelta = 0;
  let totalBuy = 0;
  let totalSell = 0;
  let totalFills = 0;

  for (let m = minStart; m <= minEnd; m += 60) {
    const entry = getMinuteEntry(m);
    if (!entry || entry.data.length === 0 || entry.baseTick <= 0) continue;

    const entryTick = entry.baseTick;
    const data = entry.data;
    const usableLen = data.length - (data.length % BUCKET_STRIDE);
    let minBuy = 0;
    let minSell = 0;

    for (let k = 0; k < usableLen; k += BUCKET_STRIDE) {
      const price = idxToPrice(data[k], entryTick);
      const bucketIdx = Math.floor((price + entryTick * 1e-4) / tickStep);
      const buy = data[k + 1];
      const sell = data[k + 2];
      const fills = data[k + 3];

      let accum = bucketMap.get(bucketIdx);
      if (!accum) {
        accum = { buyNotional: 0, sellNotional: 0, fills: 0 };
        bucketMap.set(bucketIdx, accum);
      }
      accum.buyNotional += buy;
      accum.sellNotional += sell;
      accum.fills += fills;

      minBuy += buy;
      minSell += sell;
      totalFills += fills;
    }

    totalBuy += minBuy;
    totalSell += minSell;
    runningDelta += minBuy - minSell;
    if (runningDelta < minDelta) minDelta = runningDelta;
    if (runningDelta > maxDelta) maxDelta = runningDelta;
  }

  if (bucketMap.size === 0) {
    return createEmptyFootprintBar(bar, tickStep, isLiveBar);
  }

  const bucketIndices = Array.from(bucketMap.keys()).sort((a, b) => b - a);
  const minBucketIdx = bucketIndices[bucketIndices.length - 1];
  const maxBucketIdx = bucketIndices[0];
  const imbalanceRatio = params.imbalanceRatioPct / 100;

  let maxLevelVolume = 0;
  let maxLevelAbsDelta = 0;
  let pocLevelIdx = -1;
  let pocVolume = -1;
  let pocFills = -1;

  const levels: FootprintLevel[] = new Array(bucketIndices.length);

  for (let i = 0; i < bucketIndices.length; i += 1) {
    const bIdx = bucketIndices[i];
    const accum = bucketMap.get(bIdx)!;
    const total = accum.buyNotional + accum.sellNotional;
    const delta = accum.buyNotional - accum.sellNotional;
    const absDelta = Math.abs(delta);
    const priceLow = bIdx * tickStep;
    const priceHigh = (bIdx + 1) * tickStep;
    const priceMid = (priceLow + priceHigh) * 0.5;

    if (total > maxLevelVolume) maxLevelVolume = total;
    if (absDelta > maxLevelAbsDelta) maxLevelAbsDelta = absDelta;

    if (total > pocVolume || (total === pocVolume && accum.fills > pocFills)) {
      pocVolume = total;
      pocFills = accum.fills;
      pocLevelIdx = i;
    }

    let buyImbalance = false;
    let sellImbalance = false;
    if (params.showImbalances) {
      if (
        bIdx > minBucketIdx &&
        accum.buyNotional >= params.minImbalanceNotional &&
        accum.buyNotional > 0
      ) {
        const below = bucketMap.get(bIdx - 1);
        const belowSell = below ? below.sellNotional : 0;
        buyImbalance =
          belowSell === 0 || accum.buyNotional >= belowSell * imbalanceRatio;
      }
      if (
        bIdx < maxBucketIdx &&
        accum.sellNotional >= params.minImbalanceNotional &&
        accum.sellNotional > 0
      ) {
        const above = bucketMap.get(bIdx + 1);
        const aboveBuy = above ? above.buyNotional : 0;
        sellImbalance =
          aboveBuy === 0 || accum.sellNotional >= aboveBuy * imbalanceRatio;
      }
    }

    levels[i] = {
      bucketIdx: bIdx,
      priceLow,
      priceHigh,
      priceMid,
      buyNotional: accum.buyNotional,
      sellNotional: accum.sellNotional,
      totalNotional: total,
      deltaNotional: delta,
      fills: accum.fills,
      isPoc: false,
      buyImbalance,
      sellImbalance,
      absorptionSide: null,
    };
  }

  let pocBucketIdx: number | null = null;
  let pocPrice: number | null = null;
  if (pocLevelIdx >= 0) {
    levels[pocLevelIdx].isPoc = true;
    pocBucketIdx = levels[pocLevelIdx].bucketIdx;
    pocPrice = levels[pocLevelIdx].priceMid;
  }

  applyAbsorptionHighlight(bar, levels, tickStep, params);

  const totalVolume = totalBuy + totalSell;
  const deltaNotional = totalBuy - totalSell;

  return {
    barTime: bar.time,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    tickStep,
    levels,
    maxLevelVolume,
    maxLevelAbsDelta,
    pocBucketIdx,
    pocPrice,
    totalBuyNotional: totalBuy,
    totalSellNotional: totalSell,
    totalVolume,
    deltaNotional,
    deltaRatio: totalVolume > 0 ? deltaNotional / totalVolume : 0,
    minDelta,
    maxDelta,
    totalFills,
    hasData: totalVolume > 0,
    isLiveBar,
  };
}

function buildStackedImbalanceZones(
  fpBars: readonly FootprintBar[],
  minCount: number,
): StackedImbalanceZone[] {
  if (minCount < 2 || fpBars.length === 0) return [];
  const zones: StackedImbalanceZone[] = [];

  const flushRun = (
    side: "buy" | "sell",
    barIdx: number,
    barTime: number,
    runLevels: FootprintLevel[],
  ) => {
    if (runLevels.length < minCount) return;
    const topLvl = runLevels[0];
    const botLvl = runLevels[runLevels.length - 1];
    const priceHigh = topLvl.priceHigh;
    const priceLow = botLvl.priceLow;
    let totalNotional = 0;

    for (let k = 0; k < runLevels.length; k += 1) {
      totalNotional +=
        side === "buy" ? runLevels[k].buyNotional : runLevels[k].sellNotional;
    }

    let endBarTime: number | null = null;
    let broken = false;
    for (let j = barIdx + 1; j < fpBars.length; j += 1) {
      const nextBar = fpBars[j];
      if (side === "buy" && nextBar.close < priceLow) {
        endBarTime = nextBar.barTime;
        broken = true;
        break;
      }
      if (side === "sell" && nextBar.close > priceHigh) {
        endBarTime = nextBar.barTime;
        broken = true;
        break;
      }
    }

    zones.push({
      side,
      barTime,
      startBucketIdx: botLvl.bucketIdx,
      endBucketIdx: topLvl.bucketIdx,
      priceLow,
      priceHigh,
      count: runLevels.length,
      totalNotional,
      endBarTime,
      broken,
    });
  };

  for (let i = 0; i < fpBars.length; i += 1) {
    const bar = fpBars[i];
    if (!bar.hasData || bar.levels.length < minCount) continue;

    let buyRun: FootprintLevel[] = [];
    let sellRun: FootprintLevel[] = [];

    for (let l = 0; l < bar.levels.length; l += 1) {
      const lvl = bar.levels[l];

      if (lvl.buyImbalance) {
        if (
          buyRun.length > 0 &&
          lvl.bucketIdx === buyRun[buyRun.length - 1].bucketIdx - 1
        ) {
          buyRun.push(lvl);
        } else {
          flushRun("buy", i, bar.barTime, buyRun);
          buyRun = [lvl];
        }
      } else if (buyRun.length > 0) {
        flushRun("buy", i, bar.barTime, buyRun);
        buyRun = [];
      }

      if (lvl.sellImbalance) {
        if (
          sellRun.length > 0 &&
          lvl.bucketIdx === sellRun[sellRun.length - 1].bucketIdx - 1
        ) {
          sellRun.push(lvl);
        } else {
          flushRun("sell", i, bar.barTime, sellRun);
          sellRun = [lvl];
        }
      } else if (sellRun.length > 0) {
        flushRun("sell", i, bar.barTime, sellRun);
        sellRun = [];
      }
    }

    if (buyRun.length > 0) flushRun("buy", i, bar.barTime, buyRun);
    if (sellRun.length > 0) flushRun("sell", i, bar.barTime, sellRun);
  }

  return zones;
}

export class FootprintEngine {
  private configKey = "";
  private barCache = new Map<number, CachedFootprintEntry>();
  private lastEntryByMinute = new Map<number, OrderflowMinuteEntry>();
  private lastBarCount = 0;
  private lastFirstTime = 0;
  private lastLastTime = 0;
  private revision = 0;
  private lastOutput: FootprintEngineOutput = {
    bars: [],
    stackedZones: [],
    tickStep: 0,
    coveredBarCount: 0,
    revision: 0,
  };

  reset(): void {
    this.configKey = "";
    this.barCache.clear();
    this.lastEntryByMinute.clear();
    this.lastBarCount = 0;
    this.lastFirstTime = 0;
    this.lastLastTime = 0;
    this.revision += 1;
    this.lastOutput = {
      bars: [],
      stackedZones: [],
      tickStep: 0,
      coveredBarCount: 0,
      revision: this.revision,
    };
  }

  compute(input: FootprintEngineInput): FootprintEngineOutput {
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
      if (this.lastOutput.bars.length > 0 || this.barCache.size > 0) {
        this.reset();
      }
      return this.lastOutput;
    }

    const tickStep = resolveTickStep(bars, spec, params);
    if (!Number.isFinite(tickStep) || tickStep <= 0) {
      return this.lastOutput;
    }

    const tfSec = TIMEFRAME_SECONDS[timeframe];
    const nextConfigKey = [
      symbol.toUpperCase(),
      timeframe,
      tickStep,
      baseTick,
      params.showImbalances ? 1 : 0,
      params.imbalanceRatioPct,
      params.minImbalanceNotional,
      params.showStackedImbalances ? 1 : 0,
      params.stackedMinCount,
      params.highlightAbsorption ? 1 : 0,
      params.absorptionMinNotional,
      params.absorptionMinDeltaRatioPct,
      params.absorptionMaxPenetrationTicks,
    ].join("|");

    const configChanged = nextConfigKey !== this.configKey;
    if (configChanged) {
      this.barCache.clear();
      this.lastEntryByMinute.clear();
      this.configKey = nextConfigKey;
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

    for (const cachedTime of Array.from(this.barCache.keys())) {
      if (!barByTime.has(cachedTime)) {
        this.barCache.delete(cachedTime);
      }
    }

    const dirtyBars = new Set<number>();
    let liveFlip = false;

    for (let i = 0; i < bars.length; i += 1) {
      const bar = bars[i];
      const isLive = i === lastBarIndex;
      const cached = this.barCache.get(bar.time);

      if (!cached) {
        if (bar.time + tfSec > scanStartSec) {
          dirtyBars.add(bar.time);
        } else {
          this.barCache.set(bar.time, {
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            bar: createEmptyFootprintBar(bar, tickStep, isLive),
          });
        }
      } else if (
        cached.open !== bar.open ||
        cached.high !== bar.high ||
        cached.low !== bar.low ||
        cached.close !== bar.close
      ) {
        dirtyBars.add(bar.time);
      } else if (cached.bar.isLiveBar !== isLive) {
        cached.bar = { ...cached.bar, isLiveBar: isLive };
        liveFlip = true;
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

    for (const barTime of dirtyBars) {
      const meta = barByTime.get(barTime);
      if (!meta) continue;
      const fpBar = buildFootprintBar(
        meta.bar,
        tfSec,
        tickStep,
        params,
        meta.index === lastBarIndex,
        getMinuteEntry,
      );
      this.barCache.set(barTime, {
        open: meta.bar.open,
        high: meta.bar.high,
        low: meta.bar.low,
        close: meta.bar.close,
        bar: fpBar,
      });
    }

    const barsShapeChanged =
      this.lastBarCount !== bars.length ||
      this.lastFirstTime !== bars[0].time ||
      this.lastLastTime !== lastBar.time;

    if (
      !configChanged &&
      !liveFlip &&
      !barsShapeChanged &&
      dirtyBars.size === 0
    ) {
      return this.lastOutput;
    }

    const outBars: FootprintBar[] = new Array(bars.length);
    let coveredBarCount = 0;
    for (let i = 0; i < bars.length; i += 1) {
      const b = bars[i];
      const cached = this.barCache.get(b.time);
      const fpBar = cached
        ? cached.bar
        : createEmptyFootprintBar(b, tickStep, i === lastBarIndex);
      outBars[i] = fpBar;
      if (fpBar.hasData) coveredBarCount += 1;
    }

    const stackedZones =
      params.showImbalances && params.showStackedImbalances
        ? buildStackedImbalanceZones(outBars, params.stackedMinCount)
        : [];

    this.lastBarCount = bars.length;
    this.lastFirstTime = bars[0].time;
    this.lastLastTime = lastBar.time;
    this.revision += 1;
    this.lastOutput = {
      bars: outBars,
      stackedZones,
      tickStep,
      coveredBarCount,
      revision: this.revision,
    };
    return this.lastOutput;
  }
}
