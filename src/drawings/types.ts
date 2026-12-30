export type TwoPointDrawingType =
  | "trendline"
  | "ray"
  | "rectangle"
  | "fib_retracement"
  | "price_range";

export type PositionDrawingType = "long_position" | "short_position";

export type ProfileDrawingType = "frvp" | "avp";

export type ProfileMode = "vol_delta" | "volume" | "delta";

export type ProfileSide = "left" | "right";

export type DrawingType =
  | "horizontal_ray"
  | TwoPointDrawingType
  | PositionDrawingType
  | ProfileDrawingType;

export type DrawingTool = "select" | DrawingType;

export interface DrawingPoint {
  time: number;
  price: number;
}

export interface DrawingBase {
  id: string;
  color?: string;
  extend?: boolean;
  createdAt: number;
  locked?: boolean;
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

export interface ProfileNodeSettings {
  showVwap?: boolean;
  showPeak?: boolean;
  showValley?: boolean;
  vwapColor?: string;
  peakColor?: string;
  valleyColor?: string;
  vwapLineWidth?: number;
  peakLineWidth?: number;
  valleyLineWidth?: number;
  nodeSmoothWindow?: number;
  nodeMinProminencePct?: number;
}

export interface FrvpDrawing extends DrawingBase {
  type: "frvp";
  points: [DrawingPoint, DrawingPoint];
  profileMode?: ProfileMode;
  histogramSide?: ProfileSide;
  nodeSettings?: ProfileNodeSettings;
}

export interface AvpStyle {
  upColor?: string;
  downColor?: string;
  vaUpColor?: string;
  vaDownColor?: string;
  pocColor?: string;
  vaLineColor?: string;
  anchorLineColor?: string;
}

export interface AvpDrawing extends DrawingBase {
  type: "avp";
  points: [DrawingPoint];
  histogramSide?: ProfileSide;
  style?: AvpStyle;
  nodeSettings?: ProfileNodeSettings;
}

export type Drawing =
  | TrendlineDrawing
  | HorizontalRayDrawing
  | RayDrawing
  | RectangleDrawing
  | FibRetracementDrawing
  | PriceRangeDrawing
  | PositionDrawing
  | FrvpDrawing
  | AvpDrawing;

export interface DrawingsPersistedState {
  version: 1;
  toolbarVisible: boolean;
  magnetEnabled: boolean;
  defaultRiskUsd: number;
  bySymbol: Record<string, Drawing[]>;
}

export interface DrawingDraft {
  type: TwoPointDrawingType | "frvp";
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
  frvp: "Fixed Range VP (FRVP)",
  avp: "Anchored VP (AVP)",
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

export function isProfileDrawingType(
  type: DrawingType,
): type is ProfileDrawingType {
  return type === "frvp" || type === "avp";
}

export function isProfileDrawing(
  drawing: Drawing,
): drawing is FrvpDrawing | AvpDrawing {
  return drawing.type === "frvp" || drawing.type === "avp";
}

export function isFrvpDrawing(drawing: Drawing): drawing is FrvpDrawing {
  return drawing.type === "frvp";
}

export function isAvpDrawing(drawing: Drawing): drawing is AvpDrawing {
  return drawing.type === "avp";
}

export function sanitizeRiskUsd(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.min(10_000_000, value);
}

export function sanitizeProfileMode(value: unknown): ProfileMode | undefined {
  if (value === "vol_delta" || value === "volume" || value === "delta") {
    return value;
  }
  return undefined;
}

export function sanitizeProfileSide(value: unknown): ProfileSide | undefined {
  if (value === "left" || value === "right") {
    return value;
  }
  return undefined;
}

export function sanitizeHexColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return undefined;
}

const AVP_STYLE_KEYS: readonly (keyof AvpStyle)[] = [
  "upColor",
  "downColor",
  "vaUpColor",
  "vaDownColor",
  "pocColor",
  "vaLineColor",
  "anchorLineColor",
];

export function sanitizeAvpStyle(value: unknown): AvpStyle | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const style: AvpStyle = {};
  let hasAny = false;

  for (const key of AVP_STYLE_KEYS) {
    const clean = sanitizeHexColor(raw[key]);
    if (clean !== undefined) {
      style[key] = clean;
      hasAny = true;
    }
  }

  return hasAny ? style : undefined;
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

export function createFrvpDrawing(
  p1: DrawingPoint,
  p2: DrawingPoint,
  options?: { profileMode?: ProfileMode; histogramSide?: ProfileSide },
): FrvpDrawing {
  const start = p1.time <= p2.time ? p1 : p2;
  const end = p1.time <= p2.time ? p2 : p1;
  return {
    id: createDrawingId(),
    createdAt: Date.now(),
    type: "frvp",
    points: [
      { time: start.time, price: start.price },
      { time: end.time, price: end.price },
    ],
    profileMode: options?.profileMode ?? "vol_delta",
    histogramSide: options?.histogramSide ?? "right",
  };
}

export function createAvpDrawing(
  anchor: DrawingPoint,
  options?: { histogramSide?: ProfileSide; style?: AvpStyle },
): AvpDrawing {
  const cleanStyle = sanitizeAvpStyle(options?.style);
  return {
    id: createDrawingId(),
    createdAt: Date.now(),
    type: "avp",
    points: [{ time: anchor.time, price: anchor.price }],
    histogramSide: options?.histogramSide ?? "right",
    ...(cleanStyle ? { style: cleanStyle } : {}),
  };
}
