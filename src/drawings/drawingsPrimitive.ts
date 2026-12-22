import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import type { ChartThemeSettings, Timeframe } from "../core/types";
import {
  clipLineToBounds,
  createDrawingCoordMapper,
  getVisibleRectHandles,
  type DrawingCoordMapper,
  type Point2D,
} from "./geometry";
import type {
  Drawing,
  DrawingDraft,
  DrawingHoverState,
  DrawingPoint,
} from "./types";

type RenderTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    const r = Number.parseInt(clean[0] + clean[0], 16);
    const g = Number.parseInt(clean[1] + clean[1], 16);
    const b = Number.parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  if (clean.length === 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(217, 119, 6, ${alpha})`;
}

function defaultStrokeColor(theme: ChartThemeSettings): string {
  return theme.uiMode === "light" ? "#b45309" : "#d97706";
}

function drawHandle(
  ctx: CanvasRenderingContext2D,
  pt: Point2D,
  stroke: string,
  fillBg: string,
  active: boolean,
  size = 7,
): void {
  const half = size / 2;
  const x = Math.round(pt.x) - half + 0.5;
  const y = Math.round(pt.y) - half + 0.5;

  ctx.save();
  ctx.setLineDash([]);
  ctx.lineWidth = 1.5;
  ctx.fillStyle = active ? stroke : fillBg;
  ctx.strokeStyle = stroke;
  ctx.fillRect(x, y, size, size);
  ctx.strokeRect(x, y, size, size);
  ctx.restore();
}

function drawSnapMarker(
  ctx: CanvasRenderingContext2D,
  pt: Point2D,
  color: string,
): void {
  const x = Math.round(pt.x) + 0.5;
  const y = Math.round(pt.y) + 0.5;
  const size = 8;
  const half = size / 2;

  ctx.save();
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = color;
  ctx.strokeRect(x - half, y - half, size, size);
  ctx.fillStyle = color;
  ctx.fillRect(x - 1, y - 1, 2, 2);
  ctx.restore();
}

function drawSingleShape(
  ctx: CanvasRenderingContext2D,
  type: Drawing["type"],
  p1: Point2D,
  p2: Point2D | null,
  width: number,
  height: number,
  stroke: string,
  fillAlpha: number,
  lineWidth: number,
  dashed: boolean,
): void {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.setLineDash(dashed ? [4, 4] : []);

  if (type === "horizontal_ray") {
    const startX = Math.max(-4, p1.x);
    if (startX <= width + 4) {
      const y = Math.round(p1.y) + 0.5;
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(width + 4, y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (!p2) {
    ctx.restore();
    return;
  }

  if (type === "trendline" || type === "ray") {
    const clipped = clipLineToBounds(
      p1,
      p2,
      width,
      height,
      type === "ray" ? "ray" : "segment",
    );
    if (clipped) {
      ctx.beginPath();
      ctx.moveTo(clipped.start.x, clipped.start.y);
      ctx.lineTo(clipped.end.x, clipped.end.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const rawMinX = Math.min(p1.x, p2.x);
  const rawMaxX = Math.max(p1.x, p2.x);
  const rawMinY = Math.min(p1.y, p2.y);
  const rawMaxY = Math.max(p1.y, p2.y);
  const pad = 4;

  const left = Math.max(-pad, rawMinX);
  const right = Math.min(width + pad, rawMaxX);
  const top = Math.max(-pad, rawMinY);
  const bottom = Math.min(height + pad, rawMaxY);

  if (right >= left && bottom >= top) {
    ctx.fillStyle = hexToRgba(stroke, fillAlpha);
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.strokeRect(
      Math.round(left) + 0.5,
      Math.round(top) + 0.5,
      Math.max(0, Math.round(right - left)),
      Math.max(0, Math.round(bottom - top)),
    );
  }

  ctx.restore();
}

export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Candlestick"> | null = null;
  private requestUpdateFn: (() => void) | null = null;

  private timeframe: Timeframe;
  private theme: ChartThemeSettings;
  private drawings: readonly Drawing[] = [];
  private selectedId: string | null = null;
  private hover: DrawingHoverState | null = null;
  private draft: DrawingDraft | null = null;
  private snapMarker: DrawingPoint | null = null;

  private readonly paneView: IPrimitivePaneView;
  private readonly axisView: ISeriesPrimitiveAxisView;

  constructor(timeframe: Timeframe, theme: ChartThemeSettings) {
    this.timeframe = timeframe;
    this.theme = theme;

    const renderer: IPrimitivePaneRenderer = {
      draw: (target: RenderTarget) => this.render(target),
    };

    this.paneView = {
      zOrder: () => "top",
      renderer: () => renderer,
    };

    this.axisView = {
      coordinate: () => this.getActiveHorizontalRayCoord(),
      text: () => this.getActiveHorizontalRayText(),
      textColor: () => (this.theme.uiMode === "light" ? "#f4f4f5" : "#09090b"),
      backColor: () => this.getActiveHorizontalRayColor(),
      visible: () => this.getActiveHorizontalRay() !== null,
      tickVisible: () => this.getActiveHorizontalRay() !== null,
    };
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi;
    this.series = param.series as ISeriesApi<"Candlestick">;
    this.requestUpdateFn = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdateFn = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return [this.axisView];
  }

  setState(next: {
    timeframe: Timeframe;
    theme: ChartThemeSettings;
    drawings: readonly Drawing[];
    selectedId: string | null;
    hover: DrawingHoverState | null;
    draft: DrawingDraft | null;
    snapMarker: DrawingPoint | null;
  }): void {
    this.timeframe = next.timeframe;
    this.theme = next.theme;
    this.drawings = next.drawings;
    this.selectedId = next.selectedId;
    this.hover = next.hover;
    this.draft = next.draft;
    this.snapMarker = next.snapMarker;
    this.requestUpdate();
  }

  setDraft(draft: DrawingDraft | null): void {
    this.draft = draft;
    this.requestUpdate();
  }

  setHover(hover: DrawingHoverState | null): void {
    this.hover = hover;
    this.requestUpdate();
  }

  setSnapMarker(point: DrawingPoint | null): void {
    this.snapMarker = point;
    this.requestUpdate();
  }

  requestUpdate(): void {
    this.requestUpdateFn?.();
  }

  getCoordMapper(): DrawingCoordMapper | null {
    if (!this.chart || !this.series) return null;
    return createDrawingCoordMapper(this.chart, this.series, this.timeframe);
  }

  private getActiveHorizontalRay(): Drawing | null {
    const focusId = this.selectedId ?? this.hover?.drawingId ?? null;
    if (!focusId) return null;
    const found = this.drawings.find((d) => d.id === focusId);
    if (!found || found.type !== "horizontal_ray") return null;
    return found;
  }

  private getActiveHorizontalRayCoord(): number {
    const ray = this.getActiveHorizontalRay();
    if (!ray || !this.series) return -1000;
    const y = this.series.priceToCoordinate(ray.points[0].price);
    return typeof y === "number" && Number.isFinite(y) ? y : -1000;
  }

  private getActiveHorizontalRayText(): string {
    const ray = this.getActiveHorizontalRay();
    if (!ray || !this.series) return "";
    return this.series.priceFormatter().format(ray.points[0].price);
  }

  private getActiveHorizontalRayColor(): string {
    const ray = this.getActiveHorizontalRay();
    return ray?.color ?? defaultStrokeColor(this.theme);
  }

  private render(target: RenderTarget): void {
    const mapper = this.getCoordMapper();
    if (!mapper) return;

    const baseStroke = defaultStrokeColor(this.theme);
    const fillAlpha = this.theme.uiMode === "light" ? 0.09 : 0.12;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const { width, height } = mediaSize;

      for (const drawing of this.drawings) {
        const isSelected = drawing.id === this.selectedId;
        const isHovered = this.hover?.drawingId === drawing.id;
        const stroke = drawing.color ?? baseStroke;
        const lineWidth = isSelected ? 2 : isHovered ? 1.75 : 1.5;

        const p1 = mapper.toScreen(drawing.points[0]);
        if (!p1) continue;
        const p2 =
          drawing.type === "horizontal_ray"
            ? null
            : mapper.toScreen(drawing.points[1]);
        if (drawing.type !== "horizontal_ray" && !p2) continue;

        drawSingleShape(
          ctx,
          drawing.type,
          p1,
          p2,
          width,
          height,
          stroke,
          fillAlpha,
          lineWidth,
          false,
        );

        if (isSelected || isHovered) {
          if (drawing.type === "rectangle" && p2) {
            const rectHandles = getVisibleRectHandles(p1, p2);
            for (const h of rectHandles) {
              drawHandle(
                ctx,
                h.point,
                stroke,
                this.theme.background,
                isHovered && this.hover?.handleIndex === h.index,
                h.isEdge ? 5 : 7,
              );
            }
          } else {
            drawHandle(
              ctx,
              p1,
              stroke,
              this.theme.background,
              isHovered && this.hover?.handleIndex === 0,
              7,
            );
            if (p2) {
              drawHandle(
                ctx,
                p2,
                stroke,
                this.theme.background,
                isHovered && this.hover?.handleIndex === 1,
                7,
              );
            }
          }
        }
      }

      if (this.draft) {
        const p1 = mapper.toScreen(this.draft.p1);
        const p2 = mapper.toScreen(this.draft.p2);
        if (p1 && p2) {
          drawSingleShape(
            ctx,
            this.draft.type,
            p1,
            p2,
            width,
            height,
            baseStroke,
            fillAlpha * 0.75,
            1.5,
            true,
          );
          drawHandle(ctx, p1, baseStroke, this.theme.background, true, 7);
          drawHandle(ctx, p2, baseStroke, this.theme.background, false, 7);
        }
      }

      if (this.snapMarker) {
        const pt = mapper.toScreen(this.snapMarker);
        if (pt) {
          drawSnapMarker(ctx, pt, baseStroke);
        }
      }
    });
  }
}
