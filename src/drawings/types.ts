export type TwoPointDrawingType =
  | "trendline"
  | "ray"
  | "rectangle"
  | "fib_retracement"
  | "price_range";

export type PositionDrawingType = "long_position" | "short_position";

export type DrawingType =
  | "horizontal_ray"
  | TwoPointDrawingType
  | PositionDrawingType;

export type DrawingTool = "select" | DrawingType;

export interface DrawingPoint {
  time: number;
  price: number;
}

export interface DrawingBase {
  id: string;
  color?: string;
  createdAt: number;
}

export interface TrendlineDrawing extends DrawingBase {
  type: "trendline";
  points: [DrawingPoint, DrawingPoint];
}

export interface HorizontalRayDrawing extends DrawingBase {
  type: "horizontal_ray";
  points: [DrawingPoint];
}

export interface RayDrawing extends DrawingBase {
  type: "ray";
  points: [DrawingPoint, DrawingPoint];
}

export interface RectangleDrawing extends DrawingBase {
  type: "rectangle";
  points: [DrawingPoint, DrawingPoint];
}

export interface FibRetracementDrawing extends DrawingBase {
  type: "fib_retracement";
  points: [DrawingPoint, DrawingPoint];
}

export interface PriceRangeDrawing extends DrawingBase {
  type: "price_range";
  points: [DrawingPoint, DrawingPoint];
}

/**
 * points = [entryLeft, targetRight, stopRight]
 * entryLeft.time  = start time (left edge)
 * targetRight.time & stopRight.time = end time (right edge)
 */
export interface PositionDrawing extends DrawingBase {
  type: PositionDrawingType;
  points: [DrawingPoint, DrawingPoint, DrawingPoint];
  riskUsd?: number;
}

export type Drawing =
  | TrendlineDrawing
  | HorizontalRayDrawing
  | RayDrawing
  | RectangleDrawing
  | FibRetracementDrawing
  | PriceRangeDrawing
  | PositionDrawing;

export interface DrawingsPersistedState {
  version: 1;
  toolbarVisible: boolean;
  magnetEnabled: boolean;
  defaultRiskUsd: number;
  bySymbol: Record<string, Drawing[]>;
}

export interface DrawingDraft {
  type: TwoPointDrawingType;
  p1: DrawingPoint;
  p2: DrawingPoint;
}

export interface DrawingHoverState {
  drawingId: string;
  handleIndex: number | null;
}

export const DRAWINGS_STORAGE_KEY = "tsh_chart_v2_drawings";
export const DEFAULT_RISK_USD = 100;

export const DRAWING_TOOL_LABELS: Record<DrawingTool, string> = {
  select: "Cursor (Esc)",
  trendline: "Trendline",
  horizontal_ray: "Horizontal Ray",
  ray: "Ray",
  rectangle: "Rectangle",
  fib_retracement: "Fib Retracement",
  price_range: "Price Range",
  long_position: "Long Position (R:R)",
  short_position: "Short Position (R:R)",
};

export function isTwoPointDrawingType(
  type: DrawingType,
): type is TwoPointDrawingType {
  return (
    type === "trendline" ||
    type === "ray" ||
    type === "rectangle" ||
    type === "fib_retracement" ||
    type === "price_range"
  );
}

export function isPositionDrawingType(
  type: DrawingType,
): type is PositionDrawingType {
  return type === "long_position" || type === "short_position";
}

export function isPositionDrawing(
  drawing: Drawing,
): drawing is PositionDrawing {
  return drawing.type === "long_position" || drawing.type === "short_position";
}

export function sanitizeRiskUsd(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.min(10_000_000, value);
}

export function createDrawingId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `drw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createDrawing(
  type: "horizontal_ray" | TwoPointDrawingType,
  p1: DrawingPoint,
  p2?: DrawingPoint,
): Drawing {
  const base: DrawingBase = {
    id: createDrawingId(),
    createdAt: Date.now(),
  };

  if (type === "horizontal_ray") {
    return { ...base, type, points: [{ time: p1.time, price: p1.price }] };
  }

  const end = p2 ?? p1;
  return {
    ...base,
    type,
    points: [
      { time: p1.time, price: p1.price },
      { time: end.time, price: end.price },
    ],
  };
}

export function createPositionDrawing(
  type: PositionDrawingType,
  entry: DrawingPoint,
  target: DrawingPoint,
  stop: DrawingPoint,
  riskUsd?: number,
): PositionDrawing {
  const validRisk = sanitizeRiskUsd(riskUsd);
  return {
    id: createDrawingId(),
    createdAt: Date.now(),
    type,
    points: [
      { time: entry.time, price: entry.price },
      { time: target.time, price: target.price },
      { time: stop.time, price: stop.price },
    ],
    ...(validRisk !== undefined ? { riskUsd: validRisk } : {}),
  };
}
