import {
  TIMEFRAME_SECONDS,
  type CandleBar,
  type Timeframe,
} from "../../core/types";
import type {
  CvdCandlePoint,
  CvdParams,
  CvdResetMode,
  CvdUnitMode,
  CvdWickRange,
} from "./types";

export interface ResolvedCvdColors {
  up: string;
  down: string;
  borderUp: string;
  borderDown: string;
  wickUp: string;
  wickDown: string;
  deltaUp: string;
  deltaDown: string;
  line: string;
  zeroLine: string;
  textMuted: string;
  textPrimary: string;
  highlight: string;
  surfaceBg: string;
}

export function getSubTimeframe(timeframe: Timeframe): Timeframe | null {
  const sec = TIMEFRAME_SECONDS[timeframe];
  if (!Number.isFinite(sec) || sec <= 60) return null;
  if (sec <= 900) return "1m";
  if (sec <= 3600) return "5m";
  if (sec <= 14400) return "15m";
  return "1h";
}

export function calcBarDelta(bar: CandleBar, unitMode: CvdUnitMode): number {
  if (unitMode === "quote") {
    const total =
      bar.quoteVolume !== undefined && Number.isFinite(bar.quoteVolume)
        ? bar.quoteVolume
        : bar.volume * bar.close;
    const buy =
      bar.takerBuyQuoteVolume !== undefined &&
      Number.isFinite(bar.takerBuyQuoteVolume)
        ? bar.takerBuyQuoteVolume
        : total * 0.5;
    return 2 * buy - total;
  }

  const total = Number.isFinite(bar.volume) ? bar.volume : 0;
  const buy =
    bar.takerBuyVolume !== undefined && Number.isFinite(bar.takerBuyVolume)
      ? bar.takerBuyVolume
      : total * 0.5;
  return 2 * buy - total;
}

function getUtcSessionKey(timeSec: number): string {
  const d = new Date(timeSec * 1000);
  const day = Math.floor(timeSec / 86400);
  const hour = d.getUTCHours();
  const block = hour >= 13 ? 2 : hour >= 8 ? 1 : 0;
  return `${day}:${block}`;
}

export function isCvdResetBoundary(
  prevTimeSec: number,
  currTimeSec: number,
  resetMode: CvdResetMode,
): boolean {
  if (resetMode === "none") return false;
  if (resetMode === "daily") {
    return Math.floor(prevTimeSec / 86400) !== Math.floor(currTimeSec / 86400);
  }
  return getUtcSessionKey(prevTimeSec) !== getUtcSessionKey(currTimeSec);
}

export function mergeBarsAsc(
  existing: CandleBar[],
  incoming: CandleBar[],
): CandleBar[] {
  if (existing.length === 0) {
    return incoming.slice().sort((a, b) => a.time - b.time);
  }
  if (incoming.length === 0) return existing;

  const byTime = new Map<number, CandleBar>();
  for (let i = 0; i < existing.length; i += 1) {
    byTime.set(existing[i].time, existing[i]);
  }
  for (let i = 0; i < incoming.length; i += 1) {
    byTime.set(incoming[i].time, incoming[i]);
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

export function mergeWickRange(
  a: CvdWickRange | undefined,
  b: CvdWickRange | undefined,
): CvdWickRange | undefined {
  if (!a) return b;
  if (!b) return a;
  return {
    minRelBase: Math.min(a.minRelBase, b.minRelBase),
    maxRelBase: Math.max(a.maxRelBase, b.maxRelBase),
    minRelQuote: Math.min(a.minRelQuote, b.minRelQuote),
    maxRelQuote: Math.max(a.maxRelQuote, b.maxRelQuote),
  };
}

export function foldSubBarsIntoWicks(
  subBars: CandleBar[],
  primaryTfSec: number,
): Map<number, CvdWickRange> {
  const result = new Map<number, CvdWickRange>();
  if (subBars.length === 0 || primaryTfSec <= 0) return result;

  let currentBucket = -1;
  let runBase = 0;
  let minBase = 0;
  let maxBase = 0;
  let runQuote = 0;
  let minQuote = 0;
  let maxQuote = 0;

  const flush = () => {
    if (currentBucket < 0) return;
    result.set(currentBucket, {
      minRelBase: minBase,
      maxRelBase: maxBase,
      minRelQuote: minQuote,
      maxRelQuote: maxQuote,
    });
  };

  for (let i = 0; i < subBars.length; i += 1) {
    const sb = subBars[i];
    const bucket = Math.floor(sb.time / primaryTfSec) * primaryTfSec;
    if (bucket !== currentBucket) {
      flush();
      currentBucket = bucket;
      runBase = 0;
      minBase = 0;
      maxBase = 0;
      runQuote = 0;
      minQuote = 0;
      maxQuote = 0;
    }

    runBase += calcBarDelta(sb, "base");
    if (runBase < minBase) minBase = runBase;
    if (runBase > maxBase) maxBase = runBase;

    runQuote += calcBarDelta(sb, "quote");
    if (runQuote < minQuote) minQuote = runQuote;
    if (runQuote > maxQuote) maxQuote = runQuote;
  }

  flush();
  return result;
}

export function buildSingleCvdPoint(
  bar: CandleBar,
  prevClose: number | null,
  prevTimeSec: number | null,
  resetMode: CvdResetMode,
  unitMode: CvdUnitMode,
  wick: CvdWickRange | undefined,
): CvdCandlePoint {
  const shouldReset =
    prevClose === null ||
    prevTimeSec === null ||
    isCvdResetBoundary(prevTimeSec, bar.time, resetMode);

  const open = shouldReset ? 0 : prevClose;
  const delta = calcBarDelta(bar, unitMode);
  const close = open + delta;

  const wMin = wick
    ? unitMode === "quote"
      ? wick.minRelQuote
      : wick.minRelBase
    : 0;
  const wMax = wick
    ? unitMode === "quote"
      ? wick.maxRelQuote
      : wick.maxRelBase
    : 0;

  const minRel = Math.min(0, delta, wMin);
  const maxRel = Math.max(0, delta, wMax);

  return {
    time: bar.time,
    open,
    high: open + maxRel,
    low: open + minRel,
    close,
    delta,
    hasWick: Boolean(wick),
  };
}

export function buildCvdSeriesPoints(
  bars: CandleBar[],
  resetMode: CvdResetMode,
  unitMode: CvdUnitMode,
  subWicks: Map<number, CvdWickRange>,
  liveWicks: Map<number, CvdWickRange>,
  useSubWicks: boolean,
  useLiveWicks: boolean,
): CvdCandlePoint[] {
  const out: CvdCandlePoint[] = new Array(bars.length);
  let prevClose: number | null = null;
  let prevTime: number | null = null;

  for (let i = 0; i < bars.length; i += 1) {
    const bar = bars[i];
    const wick = mergeWickRange(
      useSubWicks ? subWicks.get(bar.time) : undefined,
      useLiveWicks ? liveWicks.get(bar.time) : undefined,
    );
    const point = buildSingleCvdPoint(
      bar,
      prevClose,
      prevTime,
      resetMode,
      unitMode,
      wick,
    );
    out[i] = point;
    prevClose = point.close;
    prevTime = bar.time;
  }

  return out;
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return hex;
  }
  const a = Math.min(1, Math.max(0, alpha)).toFixed(2);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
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

export function resolveCvdColors(params: CvdParams): ResolvedCvdColors {
  const canvasBg = readCssVar("--tsh-canvas", "#09090b");
  const isLight = isLightCanvas(canvasBg);
  const textPrimary = readCssVar(
    "--tsh-text-primary",
    isLight ? "#18181b" : "#f4f4f5",
  );
  const textMuted = readCssVar("--tsh-text-muted", "#71717a");
  const borderColor = readCssVar(
    "--tsh-border-strong",
    isLight ? "#d4d4d8" : "#27272a",
  );
  const highlight = readCssVar(
    "--tsh-highlight",
    isLight ? "#b45309" : "#f59e0b",
  );

  if (params.palettePreset === "classic") {
    const up = readCssVar("--tsh-buy", isLight ? "#15803d" : "#22e55c");
    const down = readCssVar("--tsh-sell", isLight ? "#a21caf" : "#d946ef");
    return {
      up,
      down,
      borderUp: up,
      borderDown: down,
      wickUp: up,
      wickDown: down,
      deltaUp: up,
      deltaDown: down,
      line: isLight ? "#18181b" : "#e4e4e7",
      zeroLine: borderColor,
      textMuted,
      textPrimary,
      highlight,
      surfaceBg: canvasBg,
    };
  }

  if (params.palettePreset === "terminal") {
    const up = isLight ? "#16a34a" : "#4ade80";
    const down = isLight ? "#9333ea" : "#c084fc";
    return {
      up,
      down,
      borderUp: up,
      borderDown: down,
      wickUp: up,
      wickDown: down,
      deltaUp: up,
      deltaDown: down,
      line: highlight,
      zeroLine: borderColor,
      textMuted,
      textPrimary,
      highlight,
      surfaceBg: canvasBg,
    };
  }

  if (params.palettePreset === "custom") {
    return {
      up: params.upColor,
      down: params.downColor,
      borderUp: params.upColor,
      borderDown: params.downColor,
      wickUp: params.upColor,
      wickDown: params.downColor,
      deltaUp: params.upColor,
      deltaDown: params.downColor,
      line: params.lineColor,
      zeroLine: borderColor,
      textMuted,
      textPrimary,
      highlight,
      surfaceBg: canvasBg,
    };
  }

  if (isLight) {
    return {
      up: "#ffffff",
      down: "#18181b",
      borderUp: "#18181b",
      borderDown: "#18181b",
      wickUp: "#18181b",
      wickDown: "#18181b",
      deltaUp: "#18181b",
      deltaDown: "#a1a1aa",
      line: textPrimary,
      zeroLine: borderColor,
      textMuted,
      textPrimary,
      highlight,
      surfaceBg: canvasBg,
    };
  }

  return {
    up: "#e4e4e7",
    down: "#52525b",
    borderUp: "#e4e4e7",
    borderDown: "#52525b",
    wickUp: "#e4e4e7",
    wickDown: "#52525b",
    deltaUp: "#e4e4e7",
    deltaDown: "#52525b",
    line: textPrimary,
    zeroLine: borderColor,
    textMuted,
    textPrimary,
    highlight,
    surfaceBg: canvasBg,
  };
}
