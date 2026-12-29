import type { IChartApi, ISeriesApi, Time } from "lightweight-charts";
import {
  getPositionHandles,
  getProfileHandlePoints,
  getVisibleRectHandles,
  type DrawingCoordMapper,
  type Point2D,
} from "./geometry";
import { isPositionDrawing, isProfileDrawing, type Drawing, type DrawingPoint } from "./types";

export const TOUCH_TAP_SLOP_PX = 8;
export const TOUCH_HIT_SCALE = 2.2;

export function setTouchPanLocked(chart: IChartApi, locked: boolean): void {
  try {
    const crossActive = chart.chartElement().dataset.touchCross === "active";
    chart.applyOptions({
      handleScroll: {
        horzTouchDrag: locked ? false : !crossActive,
        vertTouchDrag: locked ? false : !crossActive,
      },
      handleScale: {
        pinch: true,
      },
    });
  } catch {
    // Chart may already be disposed during pane unmount
  }
}

export function setChartCrosshairAtPoint(
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  point: DrawingPoint,
): void {
  try {
    chart.setCrosshairPosition(point.price, point.time as Time, series);
  } catch {
    // Ignore disposed chart
  }
}

export function clearChartCrosshair(chart: IChartApi): void {
  try {
    chart.clearCrosshairPosition();
  } catch {
    // Ignore disposed chart
  }
}

export function getActiveDrawingPoint(
  drawing: Drawing,
  handleIndex: number | null,
): DrawingPoint | null {
  if (handleIndex !== null && handleIndex >= 0 && handleIndex < drawing.points.length) {
    return drawing.points[handleIndex];
  }
  return drawing.points[0] ?? null;
}

export function resolveDrawingHandlePoint(
  drawing: Drawing,
  handleIndex: number,
  mapper: DrawingCoordMapper,
  plotHeight: number,
): DrawingPoint | null {
  const screenPt = getActiveDrawingScreenPoint(
    drawing,
    handleIndex,
    mapper,
    plotHeight,
  );
  if (screenPt) {
    const mapped = mapper.pointFromXY(screenPt.x, screenPt.y, false);
    if (mapped) return mapped;
  }
  if (handleIndex >= 0 && handleIndex < drawing.points.length) {
    return drawing.points[handleIndex];
  }
  return null;
}

export function getActiveDrawingScreenPoint(
  drawing: Drawing,
  handleIndex: number | null,
  mapper: DrawingCoordMapper,
  plotHeight: number,
): Point2D | null {
  if (handleIndex !== null) {
    if (drawing.type === "rectangle") {
      const p1 = mapper.toScreen(drawing.points[0]);
      const p2 = mapper.toScreen(drawing.points[1]);
      if (p1 && p2) {
        const found = getVisibleRectHandles(p1, p2).find(
          (h) => h.index === handleIndex,
        );
        if (found) return found.point;
      }
    } else if (isPositionDrawing(drawing)) {
      const handles = getPositionHandles(drawing, mapper);
      const found = handles?.find((h) => h.index === handleIndex);
      if (found) return found.point;
    } else if (isProfileDrawing(drawing)) {
      const handles = getProfileHandlePoints(drawing, mapper, plotHeight);
      if (handles[handleIndex]) return handles[handleIndex];
    } else if (drawing.points[handleIndex]) {
      return mapper.toScreen(drawing.points[handleIndex]);
    }
  }

  let sumX = 0;
  let sumY = 0;
  let count = 0;
  for (const pt of drawing.points) {
    const s = mapper.toScreen(pt);
    if (!s) continue;
    sumX += s.x;
    sumY += s.y;
    count += 1;
  }
  if (count === 0) return null;
  return { x: sumX / count, y: sumY / count };
}

export function clampToPlot(
  x: number,
  y: number,
  plotWidth: number,
  plotHeight: number,
): Point2D {
  const maxX = Math.max(0, plotWidth - 1);
  const maxY = Math.max(0, plotHeight - 1);
  return {
    x: Math.max(0, Math.min(maxX, x)),
    y: Math.max(0, Math.min(maxY, y)),
  };
}
