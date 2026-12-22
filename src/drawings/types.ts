export type DrawingType = "trendline" | "horizontal_ray" | "ray" | "rectangle";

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

export type Drawing =
  | TrendlineDrawing
  | HorizontalRayDrawing
  | RayDrawing
  | RectangleDrawing;

export interface DrawingsPersistedState {
  version: 1;
  toolbarVisible: boolean;
  magnetEnabled: boolean;
  bySymbol: Record<string, Drawing[]>;
}

export interface DrawingDraft {
  type: Exclude<DrawingType, "horizontal_ray">;
  p1: DrawingPoint;
  p2: DrawingPoint;
}

export interface DrawingHoverState {
  drawingId: string;
  handleIndex: number | null;
}

export const DRAWINGS_STORAGE_KEY = "tsh_chart_v2_drawings";

export const DRAWING_TOOL_LABELS: Record<DrawingTool, string> = {
  select: "Cursor (Esc)",
  trendline: "Trendline",
  horizontal_ray: "Horizontal Ray",
  ray: "Ray",
  rectangle: "Rectangle",
};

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
  type: DrawingType,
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
