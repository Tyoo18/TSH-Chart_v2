import type { IChartApi, ISeriesApi, Logical, Time } from "lightweight-charts";
import { TIMEFRAME_SECONDS, type Timeframe } from "../core/types";
import { createTimeToX, detectBarIntervalSec } from "../timeline/timeCoord";
import { FIB_LEVELS } from "./measure";
import {
  createDrawingId,
  isAvpDrawing,
  isFrvpDrawing,
  isPositionDrawing,
  isProfileDrawing,
  type AvpDrawing,
  type Drawing,
  type DrawingPoint,
  type FrvpDrawing,
  type PositionDrawing,
  type PositionDrawingType,
  type TwoPointDrawingType,
} from "./types";

export const HANDLE_HIT_RADIUS_PX = 9;
export const LINE_HIT_TOLERANCE_PX = 7;
export const MAGNET_SNAP_PX = 40;
export const MIN_EDGE_HANDLE_SPAN_PX = 22;
export const PROFILE_TOP_STRIP_HEIGHT_PX = 26;

export type RectHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export const RECT_HANDLES: readonly RectHandle[] = [
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
];

export interface RectHandleInfo {
  index: number;
  handle: RectHandle;
  point: Point2D;
  isEdge: boolean;
}

export type PositionHandle = "entry" | "tp" | "sl" | "right";

export interface PositionHandleInfo {
  index: number;
  handle: PositionHandle;
  point: Point2D;
}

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
  priceFromY: (y: number) => number | null;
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

  const priceFromY = (y: number): number | null => {
    const price = series.coordinateToPrice(y);
    return typeof price === "number" && Number.isFinite(price) ? price : null;
  };

  const xToLogical = (x: number): number | null => {
    const logical = timeScale.coordinateToLogical(x);
    return typeof logical === "number" && Number.isFinite(logical)
      ? logical
      : null;
  };

  const barTimeToLogical = (barTime: number, fallback: number): number => {
    const idx = timeScale.timeToIndex(barTime as Time, false);
    return typeof idx === "number" && Number.isFinite(idx) ? idx : fallback;
  };

  const findBarIndexByTime = (timeSec: number): number => {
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
    if (typeof t0 === "number" && typeof t1 === "number") {
      return Math.abs(timeSec - t0) <= Math.abs(t1 - timeSec) ? lo : hi;
    }
    return lo;
  };

  const timeToLogical = (timeSec: number): number | null => {
    if (!Number.isFinite(timeSec)) return null;
    const directIdx = timeScale.timeToIndex(timeSec as Time, false);
    if (typeof directIdx === "number" && Number.isFinite(directIdx)) {
      return directIdx;
    }
    if (timeSec <= firstTime) {
      return (
        barTimeToLogical(firstTime, 0) + (timeSec - firstTime) / barIntervalSec
      );
    }
    if (timeSec >= lastTime) {
      return (
        barTimeToLogical(lastTime, len - 1) +
        (timeSec - lastTime) / barIntervalSec
      );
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
    const l0 = barTimeToLogical(t0, lo);
    const l1 = barTimeToLogical(t1, hi);
    if (t1 <= t0) return l0;
    return l0 + ((timeSec - t0) / (t1 - t0)) * (l1 - l0);
  };

  const logicalToTime = (logical: number): number | null => {
    if (!Number.isFinite(logical)) return null;
    const rounded = Math.round(logical);
    const firstLogical = barTimeToLogical(firstTime, 0);
    const lastLogical = barTimeToLogical(lastTime, len - 1);
    if (rounded <= firstLogical) {
      return firstTime + (rounded - firstLogical) * barIntervalSec;
    }
    if (rounded >= lastLogical) {
      return lastTime + (rounded - lastLogical) * barIntervalSec;
    }
    const localIdx = Math.max(0, Math.min(len - 1, rounded - firstLogical));
    const t = bars[localIdx].time;
    return typeof t === "number" ? t : null;
  };

  const pointFromXY = (
    x: number,
    y: number,
    useMagnet: boolean,
  ): DrawingPoint | null => {
    const rawPrice = priceFromY(y);
    if (rawPrice === null) return null;

    const directTime = timeScale.coordinateToTime(x);
    let time: number | null =
      typeof directTime === "number" && Number.isFinite(directTime)
        ? directTime
        : null;

    if (time === null) {
      const logical = xToLogical(x);
      if (logical === null) return null;
      time = logicalToTime(Math.round(logical));
    }
    if (time === null) return null;

    let price = rawPrice;

    if (useMagnet && time >= firstTime && time <= lastTime) {
      const bar = bars[findBarIndexByTime(time)];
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
    priceFromY,
    xToLogical,
    timeToLogical,
    logicalToTime,
    pointFromXY,
    toScreen,
  };
}

export function getVisibleRectHandles(
  p1: Point2D,
  p2: Point2D,
): RectHandleInfo[] {
  const left = Math.min(p1.x, p2.x);
  const right = Math.max(p1.x, p2.x);
  const top = Math.min(p1.y, p2.y);
  const bottom = Math.max(p1.y, p2.y);
  const midX = (left + right) / 2;
  const midY = (top + bottom) / 2;
  const spanX = right - left;
  const spanY = bottom - top;

  const corners: RectHandleInfo[] = [
    { index: 0, handle: "nw", point: { x: left, y: top }, isEdge: false },
    { index: 2, handle: "ne", point: { x: right, y: top }, isEdge: false },
    { index: 4, handle: "se", point: { x: right, y: bottom }, isEdge: false },
    { index: 6, handle: "sw", point: { x: left, y: bottom }, isEdge: false },
  ];

  if (spanX >= MIN_EDGE_HANDLE_SPAN_PX) {
    corners.push(
      { index: 1, handle: "n", point: { x: midX, y: top }, isEdge: true },
      { index: 5, handle: "s", point: { x: midX, y: bottom }, isEdge: true },
    );
  }
  if (spanY >= MIN_EDGE_HANDLE_SPAN_PX) {
    corners.push(
      { index: 3, handle: "e", point: { x: right, y: midY }, isEdge: true },
      { index: 7, handle: "w", point: { x: left, y: midY }, isEdge: true },
    );
  }

  return corners;
}

export function getPositionHandles(
  drawing: PositionDrawing,
  mapper: DrawingCoordMapper,
): PositionHandleInfo[] | null {
  const pEntry = mapper.toScreen(drawing.points[0]);
  const pTarget = mapper.toScreen(drawing.points[1]);
  const pStop = mapper.toScreen(drawing.points[2]);
  if (!pEntry || !pTarget || !pStop) return null;

  const left = pEntry.x;
  const right = Math.max(pEntry.x, pTarget.x, pStop.x);
  const midX = (left + right) / 2;

  return [
    { index: 0, handle: "entry", point: { x: left, y: pEntry.y } },
    { index: 1, handle: "tp", point: { x: midX, y: pTarget.y } },
    { index: 2, handle: "sl", point: { x: midX, y: pStop.y } },
    { index: 3, handle: "right", point: { x: right, y: pEntry.y } },
  ];
}

export function createPositionPoints(
  type: PositionDrawingType,
  entryPoint: DrawingPoint,
  mapper: DrawingCoordMapper,
  plotHeight: number,
): [DrawingPoint, DrawingPoint, DrawingPoint] | null {
  if (entryPoint.price <= 0) return null;

  const entryY = mapper.priceToY(entryPoint.price);
  if (entryY === null) return null;

  const slPx = Math.max(24, Math.min(72, Math.round(plotHeight * 0.1)));
  const isLong = type === "long_position";
  const rawSlPrice = mapper.priceFromY(isLong ? entryY + slPx : entryY - slPx);

  let slDelta =
    rawSlPrice !== null ? Math.abs(rawSlPrice - entryPoint.price) : 0;

  if (!Number.isFinite(slDelta) || slDelta <= 0) {
    const midY = plotHeight > 60 ? plotHeight * 0.5 : 150;
    const pBase = mapper.priceFromY(midY);
    const pShift = mapper.priceFromY(midY + slPx);
    if (pBase !== null && pShift !== null) {
      slDelta = Math.abs(pBase - pShift);
    }
  }

  if (
    !Number.isFinite(slDelta) ||
    slDelta <= 0 ||
    (isLong && slDelta >= entryPoint.price * 0.9)
  ) {
    slDelta = entryPoint.price * 0.01;
  }

  const tpDelta = slDelta * 2;
  const targetPrice = isLong
    ? entryPoint.price + tpDelta
    : Math.max(entryPoint.price * 0.01, entryPoint.price - tpDelta);
  const stopPrice = isLong
    ? entryPoint.price - slDelta
    : entryPoint.price + slDelta;

  const entryLogical = mapper.timeToLogical(entryPoint.time);
  const mappedEnd =
    entryLogical !== null ? mapper.logicalToTime(entryLogical + 24) : null;
  const endTime =
    mappedEnd !== null && mappedEnd > entryPoint.time
      ? mappedEnd
      : entryPoint.time + 24 * mapper.barIntervalSec;

  return [
    { time: entryPoint.time, price: entryPoint.price },
    { time: endTime, price: targetPrice },
    { time: endTime, price: stopPrice },
  ];
}

export function getProfileHandlePoints(
  drawing: FrvpDrawing | AvpDrawing,
  mapper: DrawingCoordMapper,
  plotHeight = 0,
): Point2D[] {
  const result: Point2D[] = [];
  for (const pt of drawing.points) {
    const screen = mapper.toScreen(pt);
    if (!screen) continue;
    const y =
      plotHeight > 0 ? Math.max(40, Math.round(plotHeight * 0.5)) : screen.y;
    result.push({ x: screen.x, y });
  }
  return result;
}

export function getHandleCursor(drawing: Drawing, handleIndex: number): string {
  if (isProfileDrawing(drawing)) return "ew-resize";
  if (isPositionDrawing(drawing)) {
    switch (handleIndex) {
      case 0:
        return "move";
      case 1:
      case 2:
        return "ns-resize";
      case 3:
        return "ew-resize";
      default:
        return "crosshair";
    }
  }
  if (drawing.type !== "rectangle") return "crosshair";
  const handle = RECT_HANDLES[handleIndex];
  switch (handle) {
    case "nw":
    case "se":
      return "nwse-resize";
    case "ne":
    case "sw":
      return "nesw-resize";
    case "n":
    case "s":
      return "ns-resize";
    case "e":
    case "w":
      return "ew-resize";
    default:
      return "crosshair";
  }
}

export function constrainLinePointWithShift(
  anchor: DrawingPoint,
  rawPoint: DrawingPoint,
  mapper: DrawingCoordMapper,
): DrawingPoint {
  const a = mapper.toScreen(anchor);
  const b = mapper.toScreen(rawPoint);
  if (!a || !b) return rawPoint;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return rawPoint;

  const angle = Math.atan2(dy, dx);
  const step = Math.round(angle / (Math.PI / 4));
  const sector = ((step % 8) + 8) % 8;

  if (sector === 0 || sector === 4) {
    return { time: rawPoint.time, price: anchor.price };
  }
  if (sector === 2 || sector === 6) {
    return { time: anchor.time, price: rawPoint.price };
  }

  const snappedAngle = step * (Math.PI / 4);
  const targetX = a.x + Math.cos(snappedAngle) * len;
  const targetY = a.y + Math.sin(snappedAngle) * len;
  return mapper.pointFromXY(targetX, targetY, false) ?? rawPoint;
}

export function constrainSquarePoint(
  anchor: DrawingPoint,
  rawPoint: DrawingPoint,
  mapper: DrawingCoordMapper,
): DrawingPoint {
  const a = mapper.toScreen(anchor);
  const b = mapper.toScreen(rawPoint);
  if (!a || !b) return rawPoint;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  if (side < 1e-4) return rawPoint;

  const targetX = a.x + (dx === 0 ? side : Math.sign(dx) * side);
  const targetY = a.y + (dy === 0 ? side : Math.sign(dy) * side);
  return mapper.pointFromXY(targetX, targetY, false) ?? rawPoint;
}

export function applyDraftPointConstraint(
  type: TwoPointDrawingType | "frvp",
  anchor: DrawingPoint,
  rawPoint: DrawingPoint,
  shiftKey: boolean,
  mapper: DrawingCoordMapper,
): DrawingPoint {
  if (!shiftKey) return rawPoint;
  if (type === "rectangle") {
    return constrainSquarePoint(anchor, rawPoint, mapper);
  }
  if (type === "trendline" || type === "ray") {
    return constrainLinePointWithShift(anchor, rawPoint, mapper);
  }
  return rawPoint;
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

function hitDrawingHandles(
  x: number,
  y: number,
  drawing: Drawing,
  mapper: DrawingCoordMapper,
  plotHeight = 0,
  hitRadius = HANDLE_HIT_RADIUS_PX,
): number | null {
  if (drawing.type === "rectangle") {
    const p1 = mapper.toScreen(drawing.points[0]);
    const p2 = mapper.toScreen(drawing.points[1]);
    if (!p1 || !p2) return null;
    const handles = getVisibleRectHandles(p1, p2);
    for (const h of handles) {
      if (Math.hypot(x - h.point.x, y - h.point.y) <= hitRadius) {
        return h.index;
      }
    }
    return null;
  }

  if (isPositionDrawing(drawing)) {
    const handles = getPositionHandles(drawing, mapper);
    if (!handles) return null;
    for (const h of handles) {
      if (Math.hypot(x - h.point.x, y - h.point.y) <= hitRadius) {
        return h.index;
      }
    }
    return null;
  }

  if (isProfileDrawing(drawing)) {
    const handles = getProfileHandlePoints(drawing, mapper, plotHeight);
    for (let i = 0; i < handles.length; i += 1) {
      const h = handles[i];
      if (Math.hypot(x - h.x, y - h.y) <= hitRadius) {
        return i;
      }
    }
    return null;
  }

  for (let i = 0; i < drawing.points.length; i += 1) {
    const h = mapper.toScreen(drawing.points[i]);
    if (!h) continue;
    if (Math.hypot(x - h.x, y - h.y) <= hitRadius) {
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
  plotHeight = 0,
  hitScale = 1,
): DrawingHit | null {
  const handleHitRadius = HANDLE_HIT_RADIUS_PX * hitScale;
  const lineTolerance = LINE_HIT_TOLERANCE_PX * hitScale;
  if (selectedId) {
    const selected = drawings.find((d) => d.id === selectedId);
    if (selected) {
      const handleIndex = hitDrawingHandles(
        x,
        y,
        selected,
        mapper,
        plotHeight,
        handleHitRadius,
      );
      if (handleIndex !== null) {
        return { drawingId: selected.id, handleIndex };
      }
    }
  }

  let boxBodyHit: DrawingHit | null = null;

  for (let i = drawings.length - 1; i >= 0; i -= 1) {
    const drawing = drawings[i];
    const handleIndex = hitDrawingHandles(
      x,
      y,
      drawing,
      mapper,
      plotHeight,
      handleHitRadius,
    );
    if (handleIndex !== null) {
      return { drawingId: drawing.id, handleIndex };
    }

    if (drawing.type === "horizontal_ray") {
      const p1 = mapper.toScreen(drawing.points[0]);
      if (!p1) continue;
      if (
        x >= p1.x - lineTolerance &&
        Math.abs(y - p1.y) <= lineTolerance
      ) {
        return { drawingId: drawing.id, handleIndex: null };
      }
      continue;
    }

    if (isAvpDrawing(drawing)) {
      const p1 = mapper.toScreen(drawing.points[0]);
      if (!p1) continue;
      const nearLine = Math.abs(x - p1.x) <= lineTolerance;
      const nearTopTag =
        y >= 0 && y <= PROFILE_TOP_STRIP_HEIGHT_PX && Math.abs(x - p1.x) <= 44;
      if (nearLine || nearTopTag) {
        return { drawingId: drawing.id, handleIndex: null };
      }
      continue;
    }

    if (isFrvpDrawing(drawing)) {
      const p1 = mapper.toScreen(drawing.points[0]);
      const p2 = mapper.toScreen(drawing.points[1]);
      if (!p1 || !p2) continue;
      const minX = Math.min(p1.x, p2.x);
      const maxX = Math.max(p1.x, p2.x);
      const nearBorder =
        Math.abs(x - p1.x) <= lineTolerance ||
        Math.abs(x - p2.x) <= lineTolerance;
      const nearTopStrip =
        y >= 0 && y <= PROFILE_TOP_STRIP_HEIGHT_PX && x >= minX && x <= maxX;
      if (nearBorder || nearTopStrip) {
        return { drawingId: drawing.id, handleIndex: null };
      }
      continue;
    }

    if (isPositionDrawing(drawing)) {
      const pEntry = mapper.toScreen(drawing.points[0]);
      const pTarget = mapper.toScreen(drawing.points[1]);
      const pStop = mapper.toScreen(drawing.points[2]);
      if (!pEntry || !pTarget || !pStop) continue;

      const minX = pEntry.x;
      const maxX = Math.max(pEntry.x, pTarget.x, pStop.x);
      const minY = Math.min(pEntry.y, pTarget.y, pStop.y);
      const maxY = Math.max(pEntry.y, pTarget.y, pStop.y);

      const withinX =
        x >= minX - lineTolerance &&
        (drawing.extend ? true : x <= maxX + lineTolerance);
      const withinY =
        y >= minY - lineTolerance && y <= maxY + lineTolerance;

      const nearEdge =
        (withinX &&
          (Math.abs(y - pEntry.y) <= lineTolerance ||
            Math.abs(y - pTarget.y) <= lineTolerance ||
            Math.abs(y - pStop.y) <= lineTolerance)) ||
        (withinY &&
          (Math.abs(x - minX) <= lineTolerance ||
            (!drawing.extend && Math.abs(x - maxX) <= lineTolerance)));

      if (nearEdge) {
        return { drawingId: drawing.id, handleIndex: null };
      }
      if (
        !boxBodyHit &&
        x >= minX &&
        (drawing.extend ? true : x <= maxX) &&
        y >= minY &&
        y <= maxY
      ) {
        boxBodyHit = { drawingId: drawing.id, handleIndex: null };
      }
      continue;
    }

    const p1 = mapper.toScreen(drawing.points[0]);
    const p2 = mapper.toScreen(drawing.points[1]);
    if (!p1 || !p2) continue;

    if (drawing.type === "trendline") {
      if (distanceToLine(x, y, p1, p2, Boolean(drawing.extend)) <= lineTolerance) {
        return { drawingId: drawing.id, handleIndex: null };
      }
    } else if (drawing.type === "ray") {
      if (distanceToLine(x, y, p1, p2, true) <= lineTolerance) {
        return { drawingId: drawing.id, handleIndex: null };
      }
    } else if (drawing.type === "fib_retracement") {
      const minX = Math.min(p1.x, p2.x);
      const maxX = Math.max(p1.x, p2.x);
      const minY = Math.min(p1.y, p2.y);
      const maxY = Math.max(p1.y, p2.y);
      const withinX =
        x >= minX - lineTolerance &&
        (drawing.extend ? true : x <= maxX + lineTolerance);

      if (withinX) {
        const span = drawing.points[0].price - drawing.points[1].price;
        for (const level of FIB_LEVELS) {
          const levelY = mapper.priceToY(
            drawing.points[1].price + span * level,
          );
          if (
            levelY !== null &&
            Math.abs(y - levelY) <= lineTolerance
          ) {
            return { drawingId: drawing.id, handleIndex: null };
          }
        }
      }

      if (distanceToLine(x, y, p1, p2, false) <= lineTolerance) {
        return { drawingId: drawing.id, handleIndex: null };
      }

      if (!boxBodyHit && x >= minX && x <= maxX && y >= minY && y <= maxY) {
        boxBodyHit = { drawingId: drawing.id, handleIndex: null };
      }
    } else if (drawing.type === "rectangle" || drawing.type === "price_range") {
      const minX = Math.min(p1.x, p2.x);
      const maxX = Math.max(p1.x, p2.x);
      const minY = Math.min(p1.y, p2.y);
      const maxY = Math.max(p1.y, p2.y);

      const withinX =
        x >= minX - lineTolerance &&
        (drawing.extend ? true : x <= maxX + lineTolerance);
      const withinY =
        y >= minY - lineTolerance && y <= maxY + lineTolerance;

      const nearLeft = withinY && Math.abs(x - minX) <= lineTolerance;
      const nearRight =
        !drawing.extend && withinY && Math.abs(x - maxX) <= lineTolerance;
      const nearTop = withinX && Math.abs(y - minY) <= lineTolerance;
      const nearBottom = withinX && Math.abs(y - maxY) <= lineTolerance;

      if (nearLeft || nearRight || nearTop || nearBottom) {
        return { drawingId: drawing.id, handleIndex: null };
      }

      if (
        !boxBodyHit &&
        x >= minX &&
        (drawing.extend ? true : x <= maxX) &&
        y >= minY &&
        y <= maxY
      ) {
        boxBodyHit = { drawingId: drawing.id, handleIndex: null };
      }
    }
  }

  return boxBodyHit;
}

export function applyBodyDrag(
  initial: Drawing,
  startAnchor: DrawingPoint,
  currAnchor: DrawingPoint,
  mapper: DrawingCoordMapper,
  lockOrtho: boolean,
): Drawing {
  let lockAxis: "none" | "x" | "y" = "none";
  if (lockOrtho) {
    const s = mapper.toScreen(startAnchor);
    const c = mapper.toScreen(currAnchor);
    if (s && c) {
      lockAxis = Math.abs(c.x - s.x) >= Math.abs(c.y - s.y) ? "x" : "y";
    }
  }

  const startLogical = mapper.timeToLogical(startAnchor.time);
  const currLogical = mapper.timeToLogical(currAnchor.time);
  const dLogical =
    lockAxis === "y"
      ? 0
      : startLogical !== null && currLogical !== null
        ? currLogical - startLogical
        : null;
  const dTimeFallback =
    lockAxis === "y" ? 0 : currAnchor.time - startAnchor.time;
  const dPrice = lockAxis === "x" ? 0 : currAnchor.price - startAnchor.price;

  const shiftPoint = (pt: DrawingPoint): DrawingPoint => {
    let nextTime = pt.time;
    if (lockAxis !== "y") {
      nextTime = pt.time + dTimeFallback;
      if (dLogical !== null) {
        const baseLogical = mapper.timeToLogical(pt.time);
        if (baseLogical !== null) {
          const mapped = mapper.logicalToTime(baseLogical + dLogical);
          if (mapped !== null) nextTime = mapped;
        }
      }
    }
    const nextPrice = lockAxis === "x" ? pt.price : pt.price + dPrice;
    return {
      time: nextTime,
      price: Number.isFinite(nextPrice) ? nextPrice : pt.price,
    };
  };

  if (initial.type === "horizontal_ray") {
    return { ...initial, points: [shiftPoint(initial.points[0])] };
  }

  if (isAvpDrawing(initial)) {
    const moved = shiftPoint(initial.points[0]);
    return {
      ...initial,
      points: [{ time: moved.time, price: initial.points[0].price }],
    };
  }

  if (isFrvpDrawing(initial)) {
    const p0 = shiftPoint(initial.points[0]);
    const p1 = shiftPoint(initial.points[1]);
    return {
      ...initial,
      points: [
        { time: p0.time, price: initial.points[0].price },
        { time: p1.time, price: initial.points[1].price },
      ],
    };
  }

  if (isPositionDrawing(initial)) {
    const p0 = shiftPoint(initial.points[0]);
    const p1 = shiftPoint(initial.points[1]);
    const p2 = shiftPoint(initial.points[2]);
    if (p0.price <= 0 || p1.price <= 0 || p2.price <= 0) {
      return {
        ...initial,
        points: [
          { time: p0.time, price: initial.points[0].price },
          { time: p1.time, price: initial.points[1].price },
          { time: p2.time, price: initial.points[2].price },
        ],
      };
    }
    return { ...initial, points: [p0, p1, p2] };
  }

  return {
    ...initial,
    points: [shiftPoint(initial.points[0]), shiftPoint(initial.points[1])],
  };
}

export function applyRectHandleDrag(
  initial: Extract<Drawing, { type: "rectangle" }>,
  handleIndex: number,
  nextPoint: DrawingPoint,
  shiftKey: boolean,
  mapper: DrawingCoordMapper,
): Drawing {
  const left = Math.min(initial.points[0].time, initial.points[1].time);
  const right = Math.max(initial.points[0].time, initial.points[1].time);
  const bottom = Math.min(initial.points[0].price, initial.points[1].price);
  const top = Math.max(initial.points[0].price, initial.points[1].price);

  const handle = RECT_HANDLES[handleIndex];
  let nextLeft = left;
  let nextRight = right;
  let nextTop = top;
  let nextBottom = bottom;

  switch (handle) {
    case "nw": {
      const target = shiftKey
        ? constrainSquarePoint(
            { time: right, price: bottom },
            nextPoint,
            mapper,
          )
        : nextPoint;
      nextLeft = target.time;
      nextTop = target.price;
      break;
    }
    case "n":
      nextTop = nextPoint.price;
      break;
    case "ne": {
      const target = shiftKey
        ? constrainSquarePoint({ time: left, price: bottom }, nextPoint, mapper)
        : nextPoint;
      nextRight = target.time;
      nextTop = target.price;
      break;
    }
    case "e":
      nextRight = nextPoint.time;
      break;
    case "se": {
      const target = shiftKey
        ? constrainSquarePoint({ time: left, price: top }, nextPoint, mapper)
        : nextPoint;
      nextRight = target.time;
      nextBottom = target.price;
      break;
    }
    case "s":
      nextBottom = nextPoint.price;
      break;
    case "sw": {
      const target = shiftKey
        ? constrainSquarePoint({ time: right, price: top }, nextPoint, mapper)
        : nextPoint;
      nextLeft = target.time;
      nextBottom = target.price;
      break;
    }
    case "w":
      nextLeft = nextPoint.time;
      break;
  }

  return {
    ...initial,
    points: [
      { time: nextLeft, price: nextTop },
      { time: nextRight, price: nextBottom },
    ],
  };
}

export function applyPositionHandleDrag(
  initial: PositionDrawing,
  handleIndex: number,
  nextPoint: DrawingPoint,
): PositionDrawing {
  const [entry, target, stop] = initial.points;
  const isLong = initial.type === "long_position";
  const minGap = Math.max(entry.price * 1e-6, 1e-8);
  const endTime = Math.max(entry.time, target.time, stop.time);

  switch (handleIndex) {
    case 0: {
      const nextTime = Math.min(nextPoint.time, endTime);
      const nextPrice = isLong
        ? Math.min(
            target.price - minGap,
            Math.max(stop.price + minGap, nextPoint.price),
          )
        : Math.max(
            target.price + minGap,
            Math.min(stop.price - minGap, nextPoint.price),
          );
      return {
        ...initial,
        points: [
          { time: nextTime, price: nextPrice },
          { time: endTime, price: target.price },
          { time: endTime, price: stop.price },
        ],
      };
    }
    case 1: {
      const nextTarget = isLong
        ? Math.max(entry.price + minGap, nextPoint.price)
        : Math.min(entry.price - minGap, Math.max(minGap, nextPoint.price));
      return {
        ...initial,
        points: [
          entry,
          { time: endTime, price: nextTarget },
          { time: endTime, price: stop.price },
        ],
      };
    }
    case 2: {
      const nextStop = isLong
        ? Math.min(entry.price - minGap, Math.max(minGap, nextPoint.price))
        : Math.max(entry.price + minGap, nextPoint.price);
      return {
        ...initial,
        points: [
          entry,
          { time: endTime, price: target.price },
          { time: endTime, price: nextStop },
        ],
      };
    }
    case 3: {
      const nextEnd = Math.max(entry.time, nextPoint.time);
      return {
        ...initial,
        points: [
          entry,
          { time: nextEnd, price: target.price },
          { time: nextEnd, price: stop.price },
        ],
      };
    }
    default:
      return initial;
  }
}

export function applyNodeDrag(
  initial: Drawing,
  handleIndex: number,
  nextPoint: DrawingPoint,
  shiftKey: boolean,
  mapper: DrawingCoordMapper,
): Drawing {
  if (initial.type === "horizontal_ray") {
    return {
      ...initial,
      points: [{ time: nextPoint.time, price: nextPoint.price }],
    };
  }

  if (isAvpDrawing(initial)) {
    return {
      ...initial,
      points: [{ time: nextPoint.time, price: initial.points[0].price }],
    };
  }

  if (isFrvpDrawing(initial)) {
    const p0 =
      handleIndex === 0
        ? { time: nextPoint.time, price: initial.points[0].price }
        : initial.points[0];
    const p1 =
      handleIndex === 1
        ? { time: nextPoint.time, price: initial.points[1].price }
        : initial.points[1];
    return {
      ...initial,
      points: [p0, p1],
    };
  }

  if (initial.type === "rectangle") {
    return applyRectHandleDrag(
      initial,
      handleIndex,
      nextPoint,
      shiftKey,
      mapper,
    );
  }

  if (isPositionDrawing(initial)) {
    return applyPositionHandleDrag(initial, handleIndex, nextPoint);
  }

  const fixed = handleIndex === 0 ? initial.points[1] : initial.points[0];
  const allowAngleSnap =
    shiftKey && (initial.type === "trendline" || initial.type === "ray");
  const constrained = allowAngleSnap
    ? constrainLinePointWithShift(fixed, nextPoint, mapper)
    : nextPoint;

  const p0 = handleIndex === 0 ? constrained : initial.points[0];
  const p1 = handleIndex === 1 ? constrained : initial.points[1];
  return {
    ...initial,
    points: [
      { time: p0.time, price: p0.price },
      { time: p1.time, price: p1.price },
    ],
  };
}

export function offsetDrawing(
  source: Drawing,
  mapper: DrawingCoordMapper,
  plotHeight: number,
  stepMultiplier = 1,
): Drawing {
  const barOffset = 2 * stepMultiplier;
  const pxOffset = 14 * stepMultiplier;

  let dPrice = 0;
  if (plotHeight > 40) {
    const midY = plotHeight * 0.5;
    const pBase = mapper.priceFromY(midY);
    const pShifted = mapper.priceFromY(midY + pxOffset);
    if (
      pBase !== null &&
      pShifted !== null &&
      Number.isFinite(pShifted - pBase)
    ) {
      dPrice = pShifted - pBase;
    }
  }

  const shiftPoint = (pt: DrawingPoint, priceDelta = dPrice): DrawingPoint => {
    let nextTime = pt.time + barOffset * mapper.barIntervalSec;
    const logical = mapper.timeToLogical(pt.time);
    if (logical !== null) {
      const mapped = mapper.logicalToTime(logical + barOffset);
      if (mapped !== null) nextTime = mapped;
    }
    const nextPrice = pt.price + priceDelta;
    return {
      time: nextTime,
      price: Number.isFinite(nextPrice) ? nextPrice : pt.price,
    };
  };

  const base = {
    id: createDrawingId(),
    createdAt: Date.now(),
    ...(source.color ? { color: source.color } : {}),
  };

  if (source.type === "horizontal_ray") {
    return {
      ...base,
      type: "horizontal_ray",
      points: [shiftPoint(source.points[0])],
    };
  }

  if (isAvpDrawing(source)) {
    const moved = shiftPoint(source.points[0], 0);
    return {
      ...base,
      type: "avp",
      points: [{ time: moved.time, price: source.points[0].price }],
      ...(source.histogramSide ? { histogramSide: source.histogramSide } : {}),
      ...(source.style ? { style: { ...source.style } } : {}),
    };
  }

  if (isFrvpDrawing(source)) {
    const p0 = shiftPoint(source.points[0], 0);
    const p1 = shiftPoint(source.points[1], 0);
    return {
      ...base,
      type: "frvp",
      points: [
        { time: p0.time, price: source.points[0].price },
        { time: p1.time, price: source.points[1].price },
      ],
      ...(source.profileMode ? { profileMode: source.profileMode } : {}),
      ...(source.histogramSide ? { histogramSide: source.histogramSide } : {}),
    };
  }

  if (isPositionDrawing(source)) {
    const safeDelta = source.points.some((pt) => pt.price + dPrice <= 0)
      ? 0
      : dPrice;
    return {
      ...base,
      type: source.type,
      points: [
        shiftPoint(source.points[0], safeDelta),
        shiftPoint(source.points[1], safeDelta),
        shiftPoint(source.points[2], safeDelta),
      ],
      ...(source.riskUsd !== undefined ? { riskUsd: source.riskUsd } : {}),
    };
  }

  return {
    ...base,
    type: source.type,
    points: [shiftPoint(source.points[0]), shiftPoint(source.points[1])],
  };
}

export function drawingsPointsEqual(a: Drawing, b: Drawing): boolean {
  if (a.points.length !== b.points.length) return false;
  for (let i = 0; i < a.points.length; i += 1) {
    if (
      a.points[i].time !== b.points[i].time ||
      a.points[i].price !== b.points[i].price
    ) {
      return false;
    }
  }
  return true;
}

export function logicalFromX(chart: IChartApi, x: number): Logical | null {
  return chart.timeScale().coordinateToLogical(x);
}
