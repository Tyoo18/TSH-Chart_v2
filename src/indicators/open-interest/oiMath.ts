import type { HistogramData, LineData, Time } from "lightweight-charts";
import type { OiPoint, OiUnit } from "./types";

export function mergeOiPoints(base: OiPoint[], incoming: OiPoint[]): OiPoint[] {
  if (incoming.length === 0) return base;
  const byTime = new Map<number, OiPoint>();
  for (const p of base) {
    byTime.set(p.time, p);
  }
  for (const p of incoming) {
    const existing = byTime.get(p.time);
    // Prefer authoritative history over live estimate for the same bucket
    if (existing && !existing.isLive && p.isLive) {
      continue;
    }
    byTime.set(p.time, p);
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

export function getOiValue(point: OiPoint, unit: OiUnit): number | null {
  if (unit === "usdt") {
    return point.valueUsdt !== null && Number.isFinite(point.valueUsdt)
      ? point.valueUsdt
      : null;
  }
  return Number.isFinite(point.contracts) ? point.contracts : null;
}

export function buildOiLineData(points: OiPoint[], unit: OiUnit): LineData<Time>[] {
  const out: LineData<Time>[] = [];
  for (const p of points) {
    const val = getOiValue(p, unit);
    if (val === null) continue;
    out.push({ time: p.time as Time, value: val });
  }
  return out;
}

export function buildOiDeltaData(
  points: OiPoint[],
  unit: OiUnit,
  posColor: string,
  negColor: string,
): HistogramData<Time>[] {
  const out: HistogramData<Time>[] = [];
  let prevVal: number | null = null;
  for (const p of points) {
    const val = getOiValue(p, unit);
    if (val === null) continue;
    if (prevVal !== null) {
      const delta = val - prevVal;
      out.push({
        time: p.time as Time,
        value: delta,
        color: delta >= 0 ? posColor : negColor,
      });
    }
    prevVal = val;
  }
  return out;
}
