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
  getPositionHandles,
  getVisibleRectHandles,
  type DrawingCoordMapper,
  type Point2D,
} from "./geometry";
import {
  computeFibLevels,
  computePositionStats,
  computePriceRangeStats,
  formatCompactUsdt,
  formatPercent,
  formatPositionQty,
} from "./measure";
import {
  DEFAULT_RISK_USD,
  isPositionDrawing,
  isProfileDrawing,
  type Drawing,
  type DrawingDraft,
  type DrawingHoverState,
  type DrawingPoint,
  type FibRetracementDrawing,
  type PositionDrawing,
  type PriceRangeDrawing,
} from "./types";

type RenderTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

const LABEL_FONT =
  "10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
const LABEL_HEIGHT = 15;

interface DrawingPalette {
  isLight: boolean;
  neutral: string;
  bull: string;
  bear: string;
  entry: string;
  textPrimary: string;
  labelBg: string;
}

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

function resolvePalette(theme: ChartThemeSettings): DrawingPalette {
  const isLight = theme.uiMode === "light";
  return {
    isLight,
    neutral: theme.highlightColor || (isLight ? "#b45309" : "#d97706"),
    bull: theme.buyColor || (isLight ? "#15803d" : "#22a06b"),
    bear: theme.sellColor || (isLight ? "#b91c1c" : "#d64550"),
    entry: theme.uiTextPrimary || (isLight ? "#111113" : "#f4f4f5"),
    textPrimary: theme.uiTextPrimary || (isLight ? "#111113" : "#f4f4f5"),
    labelBg: hexToRgba(theme.uiSurface || (isLight ? "#ffffff" : "#0c0c0e"), 0.92),
  };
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

function drawBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bg: string,
  border: string,
  textColor: string,
  align: "left" | "center" | "right",
  plotWidth: number,
  plotHeight: number,
): void {
  ctx.save();
  ctx.font = LABEL_FONT;
  ctx.setLineDash([]);
  const padX = 5;
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  const h = LABEL_HEIGHT;

  let left = x;
  if (align === "center") left = x - w / 2;
  if (align === "right") left = x - w;

  left = Math.max(4, Math.min(plotWidth - w - 4, left));
  const top = Math.max(2, Math.min(plotHeight - h - 2, y));

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.fillRect(left, top, w, h);
  ctx.strokeRect(Math.round(left) + 0.5, Math.round(top) + 0.5, w, h);

  ctx.fillStyle = textColor;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, left + padX, top + h / 2 + 0.5);
  ctx.restore();
}

function drawBasicShape(
  ctx: CanvasRenderingContext2D,
  type: "horizontal_ray" | "trendline" | "ray" | "rectangle",
  p1: Point2D,
  p2: Point2D | null,
  width: number,
  height: number,
  stroke: string,
  fillAlpha: number,
  lineWidth: number,
  dashed: boolean,
  extend = false,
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
      type === "ray" || extend ? "ray" : "segment",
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
  const right = extend ? width + pad : Math.min(width + pad, rawMaxX);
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

function drawFibRetracement(
  ctx: CanvasRenderingContext2D,
  pt1: DrawingPoint,
  pt2: DrawingPoint,
  p1: Point2D,
  p2: Point2D,
  mapper: DrawingCoordMapper,
  width: number,
  height: number,
  stroke: string,
  palette: DrawingPalette,
  isSelected: boolean,
  dashed: boolean,
  formatPrice: (price: number) => string,
  extend = false,
): void {
  const rawLeft = Math.min(p1.x, p2.x);
  const rawRight = extend ? width : Math.max(p1.x, p2.x);
  const left = Math.max(-4, rawLeft);
  const right = extend ? width + 4 : Math.min(width + 4, rawRight);
  if (right < -4 || left > width + 4) return;

  const levels = computeFibLevels(pt1, pt2);
  const y50 = mapper.priceToY(pt2.price + (pt1.price - pt2.price) * 0.5);
  const y618 = mapper.priceToY(pt2.price + (pt1.price - pt2.price) * 0.618);

  ctx.save();

  if (y50 !== null && y618 !== null && right > left) {
    const bandTop = Math.max(-4, Math.min(y50, y618));
    const bandBottom = Math.min(height + 4, Math.max(y50, y618));
    if (bandBottom > bandTop) {
      ctx.fillStyle = hexToRgba(stroke, palette.isLight ? 0.08 : 0.11);
      ctx.fillRect(left, bandTop, right - left, bandBottom - bandTop);
    }
  }

  const diag = clipLineToBounds(p1, p2, width, height, "segment");
  if (diag) {
    ctx.strokeStyle = hexToRgba(stroke, 0.55);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(diag.start.x, diag.start.y);
    ctx.lineTo(diag.end.x, diag.end.y);
    ctx.stroke();
  }

  ctx.setLineDash(dashed ? [4, 4] : []);
  const positioned: Array<{
    level: number;
    label: string;
    price: number;
    y: number;
  }> = [];

  for (const item of levels) {
    const y = mapper.priceToY(item.price);
    if (y === null || y < -4 || y > height + 4) continue;
    positioned.push({ ...item, y });

    const isMajor = item.level === 0 || item.level === 1;
    const isKey = item.level === 0.5 || item.level === 0.618;
    const lineW = isMajor
      ? isSelected
        ? 1.75
        : 1.25
      : isKey
        ? isSelected
          ? 1.5
          : 1.15
        : 1;
    const alpha = isMajor ? 1 : isKey ? 0.92 : 0.62;
    const py = Math.round(y) + 0.5;

    ctx.strokeStyle = hexToRgba(stroke, alpha);
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(left, py);
    ctx.lineTo(right, py);
    ctx.stroke();
  }

  ctx.setLineDash([]);
  ctx.font = LABEL_FONT;
  const priorityOrder = [0, 1, 0.618, 0.5, 0.382, 0.786, 0.236];
  const acceptedYs: number[] = [];

  for (const targetLevel of priorityOrder) {
    const row = positioned.find((item) => item.level === targetLevel);
    if (!row) continue;
    if (acceptedYs.some((ay) => Math.abs(ay - row.y) < 13)) continue;
    acceptedYs.push(row.y);

    const text = `${row.label} (${formatPrice(row.price)})`;
    const textW = ctx.measureText(text).width;
    const outsideRight = rawRight + textW + 14 <= width;
    const tx = outsideRight ? rawRight + 6 : Math.min(width - 4, rawRight - 4);
    const align: CanvasTextAlign = outsideRight ? "left" : "right";
    const bgX = outsideRight ? tx - 2 : tx - textW - 2;
    const bgY = Math.max(1, Math.min(height - 13, row.y - 6));

    ctx.fillStyle = palette.labelBg;
    ctx.fillRect(bgX, bgY, textW + 4, 12);
    ctx.fillStyle =
      targetLevel === 0 || targetLevel === 1 || targetLevel === 0.618
        ? stroke
        : palette.textPrimary;
    ctx.textBaseline = "middle";
    ctx.textAlign = align;
    ctx.fillText(text, tx, bgY + 6.5);
  }

  ctx.restore();
}

function drawPriceRange(
  ctx: CanvasRenderingContext2D,
  pt1: DrawingPoint,
  pt2: DrawingPoint,
  p1: Point2D,
  p2: Point2D,
  mapper: DrawingCoordMapper,
  width: number,
  height: number,
  palette: DrawingPalette,
  isSelected: boolean,
  dashed: boolean,
  formatPrice: (price: number) => string,
  customColor?: string,
  extend = false,
): void {
  const stats = computePriceRangeStats(
    pt1,
    pt2,
    mapper.barIntervalSec,
    mapper.timeToLogical(pt1.time),
    mapper.timeToLogical(pt2.time),
  );
  const dirColor = customColor ?? (stats.isPositive ? palette.bull : palette.bear);

  const rawLeft = Math.min(p1.x, p2.x);
  const rawRight = Math.max(p1.x, p2.x);
  const rawTop = Math.min(p1.y, p2.y);
  const rawBottom = Math.max(p1.y, p2.y);
  const pad = 4;

  const left = Math.max(-pad, rawLeft);
  const right = extend ? width + pad : Math.min(width + pad, rawRight);
  const top = Math.max(-pad, rawTop);
  const bottom = Math.min(height + pad, rawBottom);

  ctx.save();
  if (right >= left && bottom >= top) {
    ctx.fillStyle = hexToRgba(dirColor, palette.isLight ? 0.1 : 0.13);
    ctx.fillRect(left, top, right - left, bottom - top);

    ctx.strokeStyle = hexToRgba(dirColor, isSelected ? 1 : 0.85);
    ctx.lineWidth = isSelected ? 1.5 : 1.25;
    ctx.setLineDash(dashed ? [4, 4] : []);

    ctx.beginPath();
    ctx.moveTo(left, Math.round(rawTop) + 0.5);
    ctx.lineTo(right, Math.round(rawTop) + 0.5);
    ctx.moveTo(left, Math.round(rawBottom) + 0.5);
    ctx.lineTo(right, Math.round(rawBottom) + 0.5);
    ctx.stroke();

    ctx.strokeStyle = hexToRgba(dirColor, isSelected ? 0.75 : 0.4);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(Math.round(rawLeft) + 0.5, top);
    ctx.lineTo(Math.round(rawLeft) + 0.5, bottom);
    ctx.moveTo(Math.round(rawRight) + 0.5, top);
    ctx.lineTo(Math.round(rawRight) + 0.5, bottom);
    ctx.stroke();
  }

  const midX = (rawLeft + rawRight) / 2;
  if (midX >= -4 && midX <= width + 4 && Math.abs(p2.y - p1.y) >= 8) {
    const mx = Math.round(midX) + 0.5;
    ctx.strokeStyle = dirColor;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(mx, Math.max(-4, Math.min(height + 4, p1.y)));
    ctx.lineTo(mx, Math.max(-4, Math.min(height + 4, p2.y)));
    ctx.stroke();

    if (Math.abs(p2.y - p1.y) >= 12 && p2.y >= -4 && p2.y <= height + 4) {
      const dir = p2.y >= p1.y ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(mx - 3.5, p2.y - dir * 4);
      ctx.lineTo(mx, p2.y);
      ctx.lineTo(mx + 3.5, p2.y - dir * 4);
      ctx.stroke();
    }
  }

  const sign = stats.diff >= 0 ? "+" : "-";
  const line1 = `${sign}${formatPrice(Math.abs(stats.diff))} (${formatPercent(stats.pct, true)})`;
  const barWord = stats.bars === 1 ? "bar" : "bars";
  const line2 = `${stats.bars} ${barWord}  ${stats.durationLabel}`;

  ctx.font = LABEL_FONT;
  const boxW =
    Math.ceil(
      Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width),
    ) + 12;
  const boxH = 30;
  let boxX = midX - boxW / 2;
  let boxY = stats.isPositive ? rawTop - boxH - 6 : rawBottom + 6;
  if (boxY < 4) boxY = rawBottom + 6;
  if (boxY + boxH > height - 4) boxY = rawTop - boxH - 6;

  boxX = Math.max(4, Math.min(width - boxW - 4, boxX));
  boxY = Math.max(4, Math.min(height - boxH - 4, boxY));

  ctx.setLineDash([]);
  ctx.fillStyle = palette.labelBg;
  ctx.strokeStyle = dirColor;
  ctx.lineWidth = 1;
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeRect(Math.round(boxX) + 0.5, Math.round(boxY) + 0.5, boxW, boxH);

  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillStyle = dirColor;
  ctx.fillText(line1, boxX + boxW / 2, boxY + 10);
  ctx.fillStyle = palette.textPrimary;
  ctx.fillText(line2, boxX + boxW / 2, boxY + 22);

  ctx.restore();
}

function drawPosition(
  ctx: CanvasRenderingContext2D,
  drawing: PositionDrawing,
  mapper: DrawingCoordMapper,
  defaultRiskUsd: number,
  width: number,
  height: number,
  palette: DrawingPalette,
  isSelected: boolean,
  isHovered: boolean,
  formatPrice: (price: number) => string,
): void {
  const pEntry = mapper.toScreen(drawing.points[0]);
  const pTarget = mapper.toScreen(drawing.points[1]);
  const pStop = mapper.toScreen(drawing.points[2]);
  if (!pEntry || !pTarget || !pStop) return;

  const rawLeft = pEntry.x;
  const rawRight = drawing.extend
    ? width
    : Math.max(pEntry.x, pTarget.x, pStop.x);
  const left = Math.max(-4, rawLeft);
  const right = drawing.extend ? width + 4 : Math.min(width + 4, rawRight);
  if (right < -4 || left > width + 4) return;

  const boxW = Math.max(0, right - left);
  const tpTop = Math.min(pEntry.y, pTarget.y);
  const tpBottom = Math.max(pEntry.y, pTarget.y);
  const slTop = Math.min(pEntry.y, pStop.y);
  const slBottom = Math.max(pEntry.y, pStop.y);

  const borderW = isSelected ? 1.5 : isHovered ? 1.25 : 1;

  ctx.save();
  ctx.setLineDash([]);

  const drawTpTop = Math.max(-4, tpTop);
  const drawTpBottom = Math.min(height + 4, tpBottom);
  if (drawTpBottom > drawTpTop && boxW > 0) {
    ctx.fillStyle = hexToRgba(palette.bull, palette.isLight ? 0.12 : 0.16);
    ctx.fillRect(left, drawTpTop, boxW, drawTpBottom - drawTpTop);
    ctx.strokeStyle = hexToRgba(palette.bull, isSelected ? 0.95 : 0.7);
    ctx.lineWidth = borderW;
    ctx.strokeRect(
      Math.round(left) + 0.5,
      Math.round(drawTpTop) + 0.5,
      Math.round(boxW),
      Math.round(drawTpBottom - drawTpTop),
    );
  }

  const drawSlTop = Math.max(-4, slTop);
  const drawSlBottom = Math.min(height + 4, slBottom);
  if (drawSlBottom > drawSlTop && boxW > 0) {
    ctx.fillStyle = hexToRgba(palette.bear, palette.isLight ? 0.12 : 0.16);
    ctx.fillRect(left, drawSlTop, boxW, drawSlBottom - drawSlTop);
    ctx.strokeStyle = hexToRgba(palette.bear, isSelected ? 0.95 : 0.7);
    ctx.lineWidth = borderW;
    ctx.strokeRect(
      Math.round(left) + 0.5,
      Math.round(drawSlTop) + 0.5,
      Math.round(boxW),
      Math.round(drawSlBottom - drawSlTop),
    );
  }

  if (pEntry.y >= -4 && pEntry.y <= height + 4) {
    const ey = Math.round(pEntry.y) + 0.5;
    ctx.strokeStyle = drawing.color ?? palette.entry;
    ctx.lineWidth = isSelected ? 2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(left, ey);
    ctx.lineTo(right, ey);
    ctx.stroke();
  }

  ctx.restore();

  const visibleW = Math.min(width, rawRight) - Math.max(0, rawLeft);
  if (visibleW < 44) return;

  const stats = computePositionStats(drawing, defaultRiskUsd);
  const centerX = (Math.max(0, rawLeft) + Math.min(width, rawRight)) / 2;

  const entryLabelY = pEntry.y - LABEL_HEIGHT / 2;
  const entryVisible = pEntry.y >= 10 && pEntry.y <= height - 10;
  const entryText =
    visibleW >= 220
      ? `R:R ${stats.rr.toFixed(2)}  Size ${formatCompactUsdt(stats.notionalUsdt)} (${formatPositionQty(stats.qty)})`
      : visibleW >= 120
        ? `R:R ${stats.rr.toFixed(2)}  ${formatCompactUsdt(stats.notionalUsdt)}`
        : `${stats.rr.toFixed(2)}R`;

  const visTpTop = Math.max(0, tpTop);
  const visTpBottom = Math.min(height, tpBottom);
  const visTpH = visTpBottom - visTpTop;
  if (visTpH >= 24) {
    const tpY = stats.isLong ? visTpTop + 4 : visTpBottom - LABEL_HEIGHT - 4;
    const overlapsEntry =
      entryVisible &&
      tpY < entryLabelY + LABEL_HEIGHT + 2 &&
      tpY + LABEL_HEIGHT + 2 > entryLabelY;
    if (!overlapsEntry) {
      const tpText =
        visibleW >= 200
          ? `TP +${formatPrice(stats.tpDistance)} (+${formatPercent(stats.tpPct)})  ${formatCompactUsdt(stats.profitUsd, true)}`
          : visibleW >= 110
            ? `TP +${formatPercent(stats.tpPct)}  ${formatCompactUsdt(stats.profitUsd, true)}`
            : `TP +${formatPercent(stats.tpPct)}`;
      drawBadge(
        ctx,
        tpText,
        centerX,
        tpY,
        palette.labelBg,
        hexToRgba(palette.bull, 0.78),
        palette.bull,
        "center",
        width,
        height,
      );
    }
  }

  const visSlTop = Math.max(0, slTop);
  const visSlBottom = Math.min(height, slBottom);
  const visSlH = visSlBottom - visSlTop;
  if (visSlH >= 24) {
    const slY = stats.isLong ? visSlBottom - LABEL_HEIGHT - 4 : visSlTop + 4;
    const overlapsEntry =
      entryVisible &&
      slY < entryLabelY + LABEL_HEIGHT + 2 &&
      slY + LABEL_HEIGHT + 2 > entryLabelY;
    if (!overlapsEntry) {
      const slText =
        visibleW >= 200
          ? `SL -${formatPrice(stats.slDistance)} (-${formatPercent(stats.slPct)})  -${formatCompactUsdt(stats.riskUsd)}`
          : visibleW >= 110
            ? `SL -${formatPercent(stats.slPct)}  -${formatCompactUsdt(stats.riskUsd)}`
            : `SL -${formatPercent(stats.slPct)}`;
      drawBadge(
        ctx,
        slText,
        centerX,
        slY,
        palette.labelBg,
        hexToRgba(palette.bear, 0.78),
        palette.bear,
        "center",
        width,
        height,
      );
    }
  }

  if (entryVisible) {
    drawBadge(
      ctx,
      entryText,
      centerX,
      entryLabelY,
      palette.labelBg,
      hexToRgba(palette.entry, 0.78),
      palette.entry,
      "center",
      width,
      height,
    );
  }
}

export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Candlestick"> | null = null;
  private requestUpdateFn: (() => void) | null = null;

  private timeframe: Timeframe;
  private theme: ChartThemeSettings;
  private defaultRiskUsd = DEFAULT_RISK_USD;
  private drawings: readonly Drawing[] = [];
  private selectedId: string | null = null;
  private hover: DrawingHoverState | null = null;
  private draft: DrawingDraft | null = null;
  private snapMarker: DrawingPoint | null = null;

  private readonly paneView: IPrimitivePaneView;
  private readonly axisViews: readonly ISeriesPrimitiveAxisView[];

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

    const makePosAxisView = (
      pointIndex: 0 | 1 | 2,
      colorKey: "entry" | "bull" | "bear",
    ): ISeriesPrimitiveAxisView => ({
      coordinate: () => {
        const pos = this.getActivePosition();
        if (!pos || !this.series) return -1000;
        const y = this.series.priceToCoordinate(pos.points[pointIndex].price);
        return typeof y === "number" && Number.isFinite(y) ? y : -1000;
      },
      text: () => {
        const pos = this.getActivePosition();
        if (!pos) return "";
        return this.formatPrice(pos.points[pointIndex].price);
      },
      textColor: () => {
        if (colorKey === "entry") {
          return this.theme.uiAccentForeground || (this.theme.uiMode === "light" ? "#f4f4f5" : "#09090b");
        }
        return this.theme.uiTextPrimary || "#f4f4f5";
      },
      backColor: () => resolvePalette(this.theme)[colorKey],
      visible: () => this.getActivePosition() !== null,
      tickVisible: () => this.getActivePosition() !== null,
    });

    this.axisViews = [
      {
        coordinate: () => this.getActiveHorizontalRayCoord(),
        text: () => {
          const ray = this.getActiveHorizontalRay();
          return ray ? this.formatPrice(ray.points[0].price) : "";
        },
        textColor: () =>
          this.theme.background || (this.theme.uiMode === "light" ? "#f4f4f5" : "#09090b"),
        backColor: () => this.getActiveHorizontalRayColor(),
        visible: () => this.getActiveHorizontalRay() !== null,
        tickVisible: () => this.getActiveHorizontalRay() !== null,
      },
      makePosAxisView(0, "entry"),
      makePosAxisView(1, "bull"),
      makePosAxisView(2, "bear"),
    ];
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
    return this.axisViews;
  }

  setState(next: {
    timeframe: Timeframe;
    theme: ChartThemeSettings;
    defaultRiskUsd: number;
    drawings: readonly Drawing[];
    selectedId: string | null;
    hover: DrawingHoverState | null;
    draft: DrawingDraft | null;
    snapMarker: DrawingPoint | null;
  }): void {
    this.timeframe = next.timeframe;
    this.theme = next.theme;
    this.defaultRiskUsd = next.defaultRiskUsd;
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

  private formatPrice(price: number): string {
    if (!this.series) return price.toFixed(2);
    try {
      return this.series.priceFormatter().format(price);
    } catch {
      return price.toFixed(2);
    }
  }

  private getActiveHorizontalRay(): Drawing | null {
    const focusId = this.selectedId ?? this.hover?.drawingId ?? null;
    if (!focusId) return null;
    const found = this.drawings.find((d) => d.id === focusId);
    if (!found || found.type !== "horizontal_ray") return null;
    return found;
  }

  private getActivePosition(): PositionDrawing | null {
    const focusId = this.selectedId ?? this.hover?.drawingId ?? null;
    if (!focusId) return null;
    const found = this.drawings.find((d) => d.id === focusId);
    if (!found || !isPositionDrawing(found)) return null;
    return found;
  }

  private getActiveHorizontalRayCoord(): number {
    const ray = this.getActiveHorizontalRay();
    if (!ray || !this.series) return -1000;
    const y = this.series.priceToCoordinate(ray.points[0].price);
    return typeof y === "number" && Number.isFinite(y) ? y : -1000;
  }

  private getActiveHorizontalRayColor(): string {
    const ray = this.getActiveHorizontalRay();
    return ray?.color ?? resolvePalette(this.theme).neutral;
  }

  private render(target: RenderTarget): void {
    const mapper = this.getCoordMapper();
    if (!mapper) return;

    const palette = resolvePalette(this.theme);
    const fillAlpha = palette.isLight ? 0.09 : 0.12;
    const fmt = (price: number) => this.formatPrice(price);

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const { width, height } = mediaSize;

      for (const drawing of this.drawings) {
        if (isProfileDrawing(drawing)) continue;
        const isSelected = drawing.id === this.selectedId;
        const isHovered = this.hover?.drawingId === drawing.id;
        const stroke = drawing.color ?? palette.neutral;
        const lineWidth = isSelected ? 2 : isHovered ? 1.75 : 1.5;

        if (isPositionDrawing(drawing)) {
          drawPosition(
            ctx,
            drawing,
            mapper,
            this.defaultRiskUsd,
            width,
            height,
            palette,
            isSelected,
            isHovered,
            fmt,
          );
          if (isSelected || isHovered) {
            const handles = getPositionHandles(drawing, mapper);
            if (handles) {
              for (const h of handles) {
                const hColor =
                  h.handle === "tp"
                    ? palette.bull
                    : h.handle === "sl"
                      ? palette.bear
                      : palette.entry;
                drawHandle(
                  ctx,
                  h.point,
                  hColor,
                  this.theme.background,
                  isHovered && this.hover?.handleIndex === h.index,
                  7,
                );
              }
            }
          }
          continue;
        }

        const p1 = mapper.toScreen(drawing.points[0]);
        if (!p1) continue;

        if (drawing.type === "horizontal_ray") {
          drawBasicShape(
            ctx,
            "horizontal_ray",
            p1,
            null,
            width,
            height,
            stroke,
            fillAlpha,
            lineWidth,
            false,
          );
          if (isSelected || isHovered) {
            drawHandle(
              ctx,
              p1,
              stroke,
              this.theme.background,
              isHovered && this.hover?.handleIndex === 0,
              7,
            );
          }
          continue;
        }

        const p2 = mapper.toScreen(drawing.points[1]);
        if (!p2) continue;

        if (drawing.type === "fib_retracement") {
          const fib = drawing as FibRetracementDrawing;
          drawFibRetracement(
            ctx,
            fib.points[0],
            fib.points[1],
            p1,
            p2,
            mapper,
            width,
            height,
            stroke,
            palette,
            isSelected,
            false,
            fmt,
            Boolean(fib.extend),
          );
        } else if (drawing.type === "price_range") {
          const range = drawing as PriceRangeDrawing;
          drawPriceRange(
            ctx,
            range.points[0],
            range.points[1],
            p1,
            p2,
            mapper,
            width,
            height,
            palette,
            isSelected,
            false,
            fmt,
            range.color,
            Boolean(range.extend),
          );
        } else {
          drawBasicShape(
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
            Boolean(drawing.extend),
          );
        }

        if (isSelected || isHovered) {
          if (drawing.type === "rectangle") {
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

      if (this.draft) {
        const p1 = mapper.toScreen(this.draft.p1);
        const p2 = mapper.toScreen(this.draft.p2);
        if (p1 && p2) {
          if (this.draft.type === "frvp") {
            const rawLeft = Math.min(p1.x, p2.x);
            const rawRight = Math.max(p1.x, p2.x);
            const left = Math.max(-4, rawLeft);
            const right = Math.min(width + 4, rawRight);
            if (right >= left) {
              ctx.save();
              ctx.fillStyle = hexToRgba(
                palette.neutral,
                palette.isLight ? 0.06 : 0.08,
              );
              ctx.fillRect(left, 0, right - left, height);
              ctx.strokeStyle = palette.neutral;
              ctx.lineWidth = 1.25;
              ctx.setLineDash([4, 4]);
              const lx = Math.round(rawLeft) + 0.5;
              const rx = Math.round(rawRight) + 0.5;
              ctx.beginPath();
              if (lx >= -4 && lx <= width + 4) {
                ctx.moveTo(lx, 0);
                ctx.lineTo(lx, height);
              }
              if (rx >= -4 && rx <= width + 4) {
                ctx.moveTo(rx, 0);
                ctx.lineTo(rx, height);
              }
              ctx.stroke();
              ctx.restore();
            }
            const midY = Math.max(40, Math.round(height * 0.5));
            drawHandle(
              ctx,
              { x: p1.x, y: midY },
              palette.neutral,
              this.theme.background,
              true,
              7,
            );
            drawHandle(
              ctx,
              { x: p2.x, y: midY },
              palette.neutral,
              this.theme.background,
              false,
              7,
            );
          } else {
            if (this.draft.type === "fib_retracement") {
              drawFibRetracement(
                ctx,
                this.draft.p1,
                this.draft.p2,
                p1,
                p2,
                mapper,
                width,
                height,
                palette.neutral,
                palette,
                false,
                true,
                fmt,
              );
            } else if (this.draft.type === "price_range") {
              drawPriceRange(
                ctx,
                this.draft.p1,
                this.draft.p2,
                p1,
                p2,
                mapper,
                width,
                height,
                palette,
                false,
                true,
                fmt,
              );
            } else {
              drawBasicShape(
                ctx,
                this.draft.type,
                p1,
                p2,
                width,
                height,
                palette.neutral,
                fillAlpha * 0.75,
                1.5,
                true,
              );
            }
            drawHandle(
              ctx,
              p1,
              palette.neutral,
              this.theme.background,
              true,
              7,
            );
            drawHandle(
              ctx,
              p2,
              palette.neutral,
              this.theme.background,
              false,
              7,
            );
          }
        }
      }

      if (this.snapMarker) {
        const pt = mapper.toScreen(this.snapMarker);
        if (pt) {
          drawSnapMarker(ctx, pt, palette.neutral);
        }
      }
    });
  }
}
