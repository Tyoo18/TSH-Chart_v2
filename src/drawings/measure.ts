import type { DrawingPoint, PositionDrawing } from "./types";

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

export interface FibLevelItem {
  level: number;
  label: string;
  price: number;
}

export interface PriceRangeStats {
  diff: number;
  pct: number;
  isPositive: boolean;
  bars: number;
  durationSec: number;
  durationLabel: string;
}

export interface PositionStats {
  isLong: boolean;
  entry: number;
  target: number;
  stop: number;
  slDistance: number;
  tpDistance: number;
  slPct: number;
  tpPct: number;
  rr: number;
  riskUsd: number;
  qty: number;
  notionalUsdt: number;
  profitUsd: number;
}

export function computeFibLevels(
  p1: DrawingPoint,
  p2: DrawingPoint,
): FibLevelItem[] {
  const span = p1.price - p2.price;
  return FIB_LEVELS.map((level) => ({
    level,
    label: level === 0 || level === 1 ? level.toFixed(0) : String(level),
    price: p2.price + span * level,
  }));
}

export function formatDurationCompact(durationSec: number): string {
  const total = Math.max(0, Math.round(durationSec));
  if (total < 60) return `${total}s`;

  const totalMin = Math.round(total / 60);
  if (totalMin < 60) return `${totalMin}m`;

  const totalHours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHours < 24) {
    return remMin > 0 ? `${totalHours}h ${remMin}m` : `${totalHours}h`;
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

export function computePriceRangeStats(
  p1: DrawingPoint,
  p2: DrawingPoint,
  barIntervalSec: number,
  startLogical: number | null,
  endLogical: number | null,
): PriceRangeStats {
  const diff = p2.price - p1.price;
  const pct = p1.price !== 0 ? (diff / p1.price) * 100 : 0;
  const durationSec = Math.abs(p2.time - p1.time);

  let bars = 0;
  if (
    startLogical !== null &&
    endLogical !== null &&
    Number.isFinite(startLogical) &&
    Number.isFinite(endLogical)
  ) {
    bars = Math.round(Math.abs(endLogical - startLogical));
  } else if (barIntervalSec > 0) {
    bars = Math.round(durationSec / barIntervalSec);
  }

  return {
    diff,
    pct,
    isPositive: diff >= 0,
    bars,
    durationSec,
    durationLabel: formatDurationCompact(durationSec),
  };
}

export function computePositionStats(
  drawing: PositionDrawing,
  defaultRiskUsd: number,
): PositionStats {
  const isLong = drawing.type === "long_position";
  const entry = drawing.points[0].price;
  const target = drawing.points[1].price;
  const stop = drawing.points[2].price;

  const slDistance = Math.abs(entry - stop);
  const tpDistance = Math.abs(target - entry);
  const slPct = entry > 0 ? (slDistance / entry) * 100 : 0;
  const tpPct = entry > 0 ? (tpDistance / entry) * 100 : 0;
  const rr = slDistance > 0 ? tpDistance / slDistance : 0;

  const riskUsd =
    typeof drawing.riskUsd === "number" &&
    Number.isFinite(drawing.riskUsd) &&
    drawing.riskUsd > 0
      ? drawing.riskUsd
      : defaultRiskUsd;

  const qty = slDistance > 0 ? riskUsd / slDistance : 0;
  const notionalUsdt = qty * entry;
  const profitUsd = qty * tpDistance;

  return {
    isLong,
    entry,
    target,
    stop,
    slDistance,
    tpDistance,
    slPct,
    tpPct,
    rr,
    riskUsd,
    qty,
    notionalUsdt,
    profitUsd,
  };
}

export function formatCompactUsdt(value: number, withSign = false): string {
  if (!Number.isFinite(value) || value === 0) return "$0";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : withSign ? "+" : "";

  if (abs >= 1_000_000_000) {
    return `${sign}$${(abs / 1_000_000_000).toFixed(2).replace(/\.?0+$/, "")}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`;
  }
  if (abs >= 1_000) {
    return `${sign}$${(abs / 1_000).toFixed(abs >= 100_000 ? 1 : 2).replace(/\.?0+$/, "")}K`;
  }
  if (abs >= 10) {
    return `${sign}$${abs.toFixed(1).replace(/\.0$/, "")}`;
  }
  return `${sign}$${abs.toFixed(2).replace(/\.?0+$/, "")}`;
}

export function formatPositionQty(qty: number): string {
  if (!Number.isFinite(qty) || qty <= 0) return "0";
  if (qty >= 10_000) return `${(qty / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  if (qty >= 100) return qty.toFixed(1).replace(/\.0$/, "");
  if (qty >= 10) return qty.toFixed(2).replace(/\.?0+$/, "");
  if (qty >= 1) return qty.toFixed(3).replace(/\.?0+$/, "");
  if (qty >= 0.01) return qty.toFixed(4).replace(/\.?0+$/, "");
  return qty.toFixed(6).replace(/\.?0+$/, "");
}

export function formatPercent(value: number, withSign = false): string {
  if (!Number.isFinite(value)) return "0.00%";
  const sign = withSign && value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}
