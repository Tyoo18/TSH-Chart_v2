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

  return (timeSec: number): number | null => {
    let logical: number;

    if (timeSec <= firstTime) {
      logical = (timeSec - firstTime) / barIntervalSec;
    } else if (timeSec >= lastTime) {
      logical = len - 1 + (timeSec - lastTime) / barIntervalSec;
    } else {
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
      if (t1 <= t0) {
        logical = lo;
      } else {
        logical = lo + (timeSec - t0) / (t1 - t0);
      }
    }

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

  const logicalRange = chart.timeScale().getVisibleLogicalRange();
  if (!logicalRange) return null;

  const logicalToSec = (logical: number): number => {
    if (logical <= 0) {
      return firstTime + logical * barIntervalSec;
    }
    if (logical >= len - 1) {
      return lastTime + (logical - (len - 1)) * barIntervalSec;
    }
    const idx = Math.floor(logical);
    const nextIdx = Math.min(len - 1, idx + 1);
    const t0 = bars[idx].time;
    const t1 = bars[nextIdx].time;
    if (typeof t0 !== "number" || typeof t1 !== "number") {
      return firstTime;
    }
    return t0 + (logical - idx) * (t1 - t0);
  };

  return {
    startSec: logicalToSec(logicalRange.from),
    endSec: logicalToSec(logicalRange.to),
  };
}
