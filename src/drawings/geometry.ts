import type { IChartApi, ISeriesApi, Logical } from "lightweight-charts";
import { TIMEFRAME_SECONDS, type Timeframe } from "../core/types";
import { createTimeToX, detectBarIntervalSec } from "../timeline/timeCoord";
import type { Drawing, DrawingPoint } from "./types";

export const HANDLE_HIT_RADIUS_PX = 9;
export const LINE_HIT_TOLERANCE_PX = 7;
export const MAGNET_SNAP_PX = 40;

export interface Point2D {
  x: number;
  y: number;
}

export interface PlotSize {
  width: number;
  height: number;
}

export interface DrawingHit {
  drawingId: string;
  handleIndex: number | null;
}

export interface DrawingCoordMapper {
  barIntervalSec: number;
  timeToX: (timeSec: number) => number | null;
  priceToY: (price: number) => number | null;
  xToLogical: (x: number) => number | null;
  timeToLogical: (timeSec: number) => number | null;
  logicalToTime: (logical: number) => number | null;
  pointFromXY: (
    x: number,
    y: number,
    useMagnet: boolean,
  ) => DrawingPoint | null;
  toScreen: (point: DrawingPoint) => Point2D | null;
}

interface OhlcBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

function isOhlcBar(bar: unknown): bar is OhlcBar {
  if (!bar || typeof bar !== "object") return false;
  const candidate = bar as Record<string, unknown>;
  return (
    typeof candidate.time === "number" &&
    typeof candidate.open === "number" &&
    typeof candidate.high === "number" &&
    typeof candidate.low === "number" &&
    typeof candidate.close === "number"
  );
}

export function getPlotSize(chart: IChartApi): PlotSize {
  const pane = chart.paneSize();
  const ts = chart.timeScale();
  const width = pane.width > 0 ? pane.width : ts.width();
  const height = pane.height > 0 ? pane.height : 0;
  return { width, height };
}

export function isInsidePlot(x: number, y: number, plot: PlotSize): boolean {
  return x >= 0 && y >= 0 && x <= plot.width && y <= plot.height;
}

export function createDrawingCoordMapper(
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  timeframe: Timeframe,
): DrawingCoordMapper | null {
  const bars = series.data();
  const len = bars.length;
  if (len === 0) return null;

  const firstTime = bars[0].time;
  const lastTime = bars[len - 1].time;
  if (typeof firstTime !== "number" || typeof lastTime !== "number") {
    return null;
  }

  const barIntervalSec =
    detectBarIntervalSec(series) ?? TIMEFRAME_SECONDS[timeframe];
  if (!Number.isFinite(barIntervalSec) || barIntervalSec <= 0) {
    return null;
  }

  const timeToX = createTimeToX(chart, series, barIntervalSec);
  if (!timeToX) return null;

  const timeScale = chart.timeScale();

  const priceToY = (price: number): number | null => {
    const y = series.priceToCoordinate(price);
    return typeof y === "number" && Number.isFinite(y) ? y : null;
  };

  const xToLogical = (x: number): number | null => {
    const logical = timeScale.coordinateToLogical(x);
    return typeof logical === "number" && Number.isFinite(logical)
      ? logical
      : null;
  };

  const timeToLogical = (timeSec: number): number | null => {
    if (!Number.isFinite(timeSec)) return null;
    if (timeSec <= firstTime) {
      return (timeSec - firstTime) / barIntervalSec;
    }
    if (timeSec >= lastTime) {
      return len - 1 + (timeSec - lastTime) / barIntervalSec;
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
    if (typeof t0 !== "number" || typeof t1 !== "number") return null;
    if (t1 <= t0) return lo;
    return lo + (timeSec - t0) / (t1 - t0);
  };

  const logicalToTime = (logical: number): number | null => {
    if (!Number.isFinite(logical)) return null;
    if (logical <= 0) {
      return firstTime + Math.round(logical) * barIntervalSec;
    }
    if (logical >= len - 1) {
      return lastTime + Math.round(logical - (len - 1)) * barIntervalSec;
    }
    const idx = Math.max(0, Math.min(len - 1, Math.round(logical)));
    const t = bars[idx].time;
    return typeof t === "number" ? t : null;
  };

  const pointFromXY = (
    x: number,
    y: number,
    useMagnet: boolean,
  ): DrawingPoint | null => {
    const logical = xToLogical(x);
    if (logical === null) return null;

    const rawPrice = series.coordinateToPrice(y);
    if (typeof rawPrice !== "number" || !Number.isFinite(rawPrice)) {
      return null;
    }

    const snappedIdx = Math.round(logical);
    const time = logicalToTime(snappedIdx);
    if (time === null) return null;

    let price: number = rawPrice as number;

    if (useMagnet && snappedIdx >= 0 && snappedIdx < len) {
      const bar = bars[snappedIdx];
      if (isOhlcBar(bar)) {
        const candidates = [bar.open, bar.high, bar.low, bar.close];
        let bestDist = MAGNET_SNAP_PX;
        let bestPrice: number | null = null;
        for (const c of candidates) {
          const cy = priceToY(c);
          if (cy === null) continue;
          const dist = Math.abs(cy - y);
          if (dist <= bestDist) {
            bestDist = dist;
            bestPrice = c;
          }
        }
        if (bestPrice !== null) {
          price = bestPrice;
        }
      }
    }

    return { time, price };
  };

  const toScreen = (point: DrawingPoint): Point2D | null => {
    const x = timeToX(point.time);
    const y = priceToY(point.price);
    if (x === null || y === null) return null;
    return { x, y };
  };

  return {
    barIntervalSec,
    timeToX,
    priceToY,
    xToLogical,
    timeToLogical,
    logicalToTime,
    pointFromXY,
    toScreen,
  };
}

export function clipLineToBounds(
  p1: Point2D,
  p2: Point2D,
  width: number,
  height: number,
  mode: "segment" | "ray",
  pad = 4,
): { start: Point2D; end: Point2D } | null {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  if (Math.hypot(dx, dy) < 1e-4) {
    if (mode === "ray") return null;
    return { start: p1, end: p2 };
  }

  const minX = -pad;
  const maxX = width + pad;
  const minY = -pad;
  const maxY = height + pad;

  let tMin = 0;
  let tMax = mode === "ray" ? Number.POSITIVE_INFINITY : 1;

  const clipEdge = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-9) {
      return q >= 0;
    }
    const r = q / p;
    if (p < 0) {
      if (r > tMax) return false;
      if (r > tMin) tMin = r;
    } else {
      if (r < tMin) return false;
      if (r < tMax) tMax = r;
    }
    return true;
  };

  if (!clipEdge(-dx, p1.x - minX)) return null;
  if (!clipEdge(dx, maxX - p1.x)) return null;
  if (!clipEdge(-dy, p1.y - minY)) return null;
  if (!clipEdge(dy, maxY - p1.y)) return null;

  if (!Number.isFinite(tMax) || tMax < tMin) return null;

  return {
    start: { x: p1.x + tMin * dx, y: p1.y + tMin * dy },
    end: { x: p1.x + tMax * dx, y: p1.y + tMax * dy },
  };
}

function distanceToLine(
  px: number,
  py: number,
  a: Point2D,
  b: Point2D,
  extendEnd: boolean,
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - a.x, py - a.y);

  let t = ((px - a.x) * dx + (py - a.y) * dy) / lenSq;
  if (t < 0) t = 0;
  if (!extendEnd && t > 1) t = 1;

  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

export function getDrawingHandlePoints(
  drawing: Drawing,
  mapper: DrawingCoordMapper,
): (Point2D | null)[] {
  return drawing.points.map((pt) => mapper.toScreen(pt));
}

function hitHandles(
  x: number,
  y: number,
  handles: (Point2D | null)[],
): number | null {
  for (let i = 0; i < handles.length; i += 1) {
    const h = handles[i];
    if (!h) continue;
    if (Math.hypot(x - h.x, y - h.y) <= HANDLE_HIT_RADIUS_PX) {
      return i;
    }
  }
  return null;
}

export function hitTestDrawings(
  x: number,
  y: number,
  drawings: readonly Drawing[],
  selectedId: string | null,
  mapper: DrawingCoordMapper,
): DrawingHit | null {
  if (selectedId) {
    const selected = drawings.find((d) => d.id === selectedId);
    if (selected) {
      const handleIndex = hitHandles(
        x,
        y,
        getDrawingHandlePoints(selected, mapper),
      );
      if (handleIndex !== null) {
        return { drawingId: selected.id, handleIndex };
      }
    }
  }

  let rectBodyHit: DrawingHit | null = null;

  for (let i = drawings.length - 1; i >= 0; i -= 1) {
    const drawing = drawings[i];
    const handles = getDrawingHandlePoints(drawing, mapper);

    const handleIndex = hitHandles(x, y, handles);
    if (handleIndex !== null) {
      return { drawingId: drawing.id, handleIndex };
    }

    if (drawing.type === "horizontal_ray") {
      const p1 = handles[0];
      if (!p1) continue;
      if (
        x >= p1.x - LINE_HIT_TOLERANCE_PX &&
        Math.abs(y - p1.y) <= LINE_HIT_TOLERANCE_PX
      ) {
        return { drawingId: drawing.id, handleIndex: null };
      }
      continue;
    }

    const p1 = handles[0];
    const p2 = handles[1];
    if (!p1 || !p2) continue;

    if (drawing.type === "trendline") {
      if (distanceToLine(x, y, p1, p2, false) <= LINE_HIT_TOLERANCE_PX) {
        return { drawingId: drawing.id, handleIndex: null };
      }
    } else if (drawing.type === "ray") {
      if (distanceToLine(x, y, p1, p2, true) <= LINE_HIT_TOLERANCE_PX) {
        return { drawingId: drawing.id, handleIndex: null };
      }
    } else if (drawing.type === "rectangle") {
      const minX = Math.min(p1.x, p2.x);
      const maxX = Math.max(p1.x, p2.x);
      const minY = Math.min(p1.y, p2.y);
      const maxY = Math.max(p1.y, p2.y);

      const withinX =
        x >= minX - LINE_HIT_TOLERANCE_PX && x <= maxX + LINE_HIT_TOLERANCE_PX;
      const withinY =
        y >= minY - LINE_HIT_TOLERANCE_PX && y <= maxY + LINE_HIT_TOLERANCE_PX;

      const nearLeft = withinY && Math.abs(x - minX) <= LINE_HIT_TOLERANCE_PX;
      const nearRight = withinY && Math.abs(x - maxX) <= LINE_HIT_TOLERANCE_PX;
      const nearTop = withinX && Math.abs(y - minY) <= LINE_HIT_TOLERANCE_PX;
      const nearBottom = withinX && Math.abs(y - maxY) <= LINE_HIT_TOLERANCE_PX;

      if (nearLeft || nearRight || nearTop || nearBottom) {
        return { drawingId: drawing.id, handleIndex: null };
      }

      if (!rectBodyHit && x >= minX && x <= maxX && y >= minY && y <= maxY) {
        rectBodyHit = { drawingId: drawing.id, handleIndex: null };
      }
    }
  }

  return rectBodyHit;
}

export function applyBodyDrag(
  initial: Drawing,
  startAnchor: DrawingPoint,
  currAnchor: DrawingPoint,
  mapper: DrawingCoordMapper,
): Drawing {
  const startLogical = mapper.timeToLogical(startAnchor.time);
  const currLogical = mapper.timeToLogical(currAnchor.time);
  const dLogical =
    startLogical !== null && currLogical !== null
      ? currLogical - startLogical
      : null;
  const dTimeFallback = currAnchor.time - startAnchor.time;
  const dPrice = currAnchor.price - startAnchor.price;

  const shiftPoint = (pt: DrawingPoint): DrawingPoint => {
    let nextTime = pt.time + dTimeFallback;
    if (dLogical !== null) {
      const baseLogical = mapper.timeToLogical(pt.time);
      if (baseLogical !== null) {
        const mapped = mapper.logicalToTime(baseLogical + dLogical);
        if (mapped !== null) nextTime = mapped;
      }
    }
    const nextPrice = pt.price + dPrice;
    return {
      time: nextTime,
      price: Number.isFinite(nextPrice) ? nextPrice : pt.price,
    };
  };

  if (initial.type === "horizontal_ray") {
    return { ...initial, points: [shiftPoint(initial.points[0])] };
  }

  return {
    ...initial,
    points: [shiftPoint(initial.points[0]), shiftPoint(initial.points[1])],
  };
}

export function applyNodeDrag(
  initial: Drawing,
  handleIndex: number,
  nextPoint: DrawingPoint,
): Drawing {
  if (initial.type === "horizontal_ray") {
    return {
      ...initial,
      points: [{ time: nextPoint.time, price: nextPoint.price }],
    };
  }
  const p0 = handleIndex === 0 ? nextPoint : initial.points[0];
  const p1 = handleIndex === 1 ? nextPoint : initial.points[1];
  return {
    ...initial,
    points: [
      { time: p0.time, price: p0.price },
      { time: p1.time, price: p1.price },
    ],
  };
}

export function logicalFromX(chart: IChartApi, x: number): Logical | null {
  return chart.timeScale().coordinateToLogical(x);
}
