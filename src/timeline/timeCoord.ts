import type { IChartApiBase, Logical, Time } from "lightweight-charts";

export interface TimeSeriesDataReader {
  data(): readonly { time: Time }[];
}

export function detectBarIntervalSec(
  series: TimeSeriesDataReader,
): number | null {
  const bars = series.data();
  if (bars.length < 2) return null;

  const diffs: number[] = [];
  const startIdx = Math.max(1, bars.length - 30);

  for (let i = startIdx; i < bars.length; i += 1) {
    const prev = bars[i - 1].time;
    const curr = bars[i].time;
    if (typeof prev === "number" && typeof curr === "number" && curr > prev) {
      diffs.push(curr - prev);
    }
  }

  if (diffs.length === 0) return null;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)];
}

export function createTimeToX(
  chart: IChartApiBase<Time>,
  series: TimeSeriesDataReader,
  barIntervalSec: number,
): ((timeSec: number) => number | null) | null {
  const bars = series.data();
  const len = bars.length;
  if (len === 0 || !Number.isFinite(barIntervalSec) || barIntervalSec <= 0) {
    return null;
  }

  const firstTime = bars[0].time;
  const lastTime = bars[len - 1].time;
  if (typeof firstTime !== "number" || typeof lastTime !== "number") {
    return null;
  }

  const timeScale = chart.timeScale();

  const barTimeToLogical = (barTime: number, fallback: number): number => {
    const idx = timeScale.timeToIndex(barTime as Time, false);
    return typeof idx === "number" && Number.isFinite(idx) ? idx : fallback;
  };

  return (timeSec: number): number | null => {
    const direct = timeScale.timeToCoordinate(timeSec as Time);
    if (typeof direct === "number" && Number.isFinite(direct)) {
      return direct;
    }

    if (timeSec <= firstTime) {
      const firstLogical = barTimeToLogical(firstTime, 0);
      const logical = firstLogical + (timeSec - firstTime) / barIntervalSec;
      const coord = timeScale.logicalToCoordinate(logical as Logical);
      return typeof coord === "number" && Number.isFinite(coord) ? coord : null;
    }

    if (timeSec >= lastTime) {
      const lastLogical = barTimeToLogical(lastTime, len - 1);
      const logical = lastLogical + (timeSec - lastTime) / barIntervalSec;
      const coord = timeScale.logicalToCoordinate(logical as Logical);
      return typeof coord === "number" && Number.isFinite(coord) ? coord : null;
    }

    let lo = 0;
    let hi = len - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      const midTime = bars[mid].time;
      if (typeof midTime === "number" && midTime <= timeSec) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const t0 = bars[lo].time;
    const t1 = bars[hi].time;
    if (typeof t0 !== "number" || typeof t1 !== "number") {
      return null;
    }

    const ratio = t1 <= t0 ? 0 : (timeSec - t0) / (t1 - t0);
    const x0 = timeScale.timeToCoordinate(t0 as Time);
    const x1 = timeScale.timeToCoordinate(t1 as Time);
    if (
      typeof x0 === "number" &&
      Number.isFinite(x0) &&
      typeof x1 === "number" &&
      Number.isFinite(x1)
    ) {
      return x0 + ratio * (x1 - x0);
    }

    const l0 = barTimeToLogical(t0, lo);
    const l1 = barTimeToLogical(t1, hi);
    const logical = l0 + ratio * (l1 - l0);
    const coord = timeScale.logicalToCoordinate(logical as Logical);
    return typeof coord === "number" && Number.isFinite(coord) ? coord : null;
  };
}

export function getVisibleTimeBounds(
  chart: IChartApiBase<Time>,
  series: TimeSeriesDataReader,
  barIntervalSec: number,
): { startSec: number; endSec: number } | null {
  const bars = series.data();
  const len = bars.length;
  if (len === 0 || !Number.isFinite(barIntervalSec) || barIntervalSec <= 0) {
    return null;
  }

  const firstTime = bars[0].time;
  const lastTime = bars[len - 1].time;
  if (typeof firstTime !== "number" || typeof lastTime !== "number") {
    return null;
  }

  const timeScale = chart.timeScale();
  const logicalRange = timeScale.getVisibleLogicalRange();
  if (!logicalRange) return null;

  const firstIdx = timeScale.timeToIndex(firstTime as Time, false);
  const lastIdx = timeScale.timeToIndex(lastTime as Time, false);
  const baseOffset =
    typeof firstIdx === "number" && Number.isFinite(firstIdx) ? firstIdx : 0;
  const endIdx =
    typeof lastIdx === "number" && Number.isFinite(lastIdx)
      ? lastIdx
      : baseOffset + len - 1;

  const logicalToSec = (logical: number): number => {
    if (logical <= baseOffset) {
      return firstTime + (logical - baseOffset) * barIntervalSec;
    }
    if (logical >= endIdx) {
      return lastTime + (logical - endIdx) * barIntervalSec;
    }
    const local = logical - baseOffset;
    const idx = Math.max(0, Math.min(len - 1, Math.floor(local)));
    const nextIdx = Math.min(len - 1, idx + 1);
    const t0 = bars[idx].time;
    const t1 = bars[nextIdx].time;
    if (typeof t0 !== "number" || typeof t1 !== "number") {
      return firstTime;
    }
    return t0 + (local - idx) * (t1 - t0);
  };

  return {
    startSec: logicalToSec(logicalRange.from),
    endSec: logicalToSec(logicalRange.to),
  };
}
