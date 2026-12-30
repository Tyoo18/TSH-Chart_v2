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
import type { ChartThemeSettings, Timeframe } from "../../core/types";
import type { VpPeriodProfile } from "../../indicators/volume-profile/types";
import {
  DEFAULT_NODE_LINE_WIDTH,
  findRowByPrice,
  getDefaultVpNodeColors,
} from "../../indicators/volume-profile/vpNodes";
import {
  createDrawingCoordMapper,
  getProfileHandlePoints,
  type DrawingCoordMapper,
  type Point2D,
} from "../geometry";
import {
  isAvpDrawing,
  isFrvpDrawing,
  isProfileDrawing,
  type AvpDrawing,
  type Drawing,
  type DrawingHoverState,
  type FrvpDrawing,
} from "../types";
import {
  hexToRgba,
  resolveAvpColors,
  resolveFrvpPalette,
  type FrvpPalette,
} from "./profileColors";

type RenderTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

const LABEL_FONT =
  "10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
const LABEL_HEIGHT = 16;

function drawProfileNodeLines(
  ctx: CanvasRenderingContext2D,
  profile: VpPeriodProfile,
  nodeSettings: FrvpDrawing["nodeSettings"] | AvpDrawing["nodeSettings"],
  mapper: DrawingCoordMapper,
  height: number,
  anchorX: number,
  side: "left" | "right",
  maxBarW: number,
  isLight: boolean,
): void {
  if (profile.rows.length === 0 || profile.maxRowVolume <= 0) return;

  const showVwap = nodeSettings?.showVwap ?? true;
  const showPeak = nodeSettings?.showPeak ?? true;
  const showValley = nodeSettings?.showValley ?? true;
  if (!showVwap && !showPeak && !showValley) return;

  const defaults = getDefaultVpNodeColors(isLight);
  const vwapColor = nodeSettings?.vwapColor || defaults.vwapColor;
  const peakColor = nodeSettings?.peakColor || defaults.peakColor;
  const valleyColor = nodeSettings?.valleyColor || defaults.valleyColor;
  const vwapWidth = nodeSettings?.vwapLineWidth ?? DEFAULT_NODE_LINE_WIDTH;
  const peakWidth = nodeSettings?.peakLineWidth ?? DEFAULT_NODE_LINE_WIDTH;
  const valleyWidth = nodeSettings?.valleyLineWidth ?? DEFAULT_NODE_LINE_WIDTH;

  const drawSegment = (y: number, w: number, color: string, lw: number) => {
    if (w < 0.5 || y < -2 || y > height + 2) return;
    const py = Math.round(y) + 0.5;
    const x1 = side === "right" ? anchorX - w : anchorX;
    const x2 = side === "right" ? anchorX : anchorX + w;
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x1, py);
    ctx.lineTo(x2, py);
    ctx.stroke();
  };

  ctx.save();
  if (showPeak && profile.peakBucketIndices.length > 0) {
    const peakSet = new Set(profile.peakBucketIndices);
    for (const row of profile.rows) {
      if (!peakSet.has(row.bucketIdx) || row.isPoc || row.totalNotional <= 0) {
        continue;
      }
      const y = mapper.priceToY(row.priceMid);
      if (y === null) continue;
      const w = (row.totalNotional / profile.maxRowVolume) * maxBarW;
      drawSegment(y, w, peakColor, peakWidth);
    }
  }

  if (showValley && profile.valleyBucketIndices.length > 0) {
    const valleySet = new Set(profile.valleyBucketIndices);
    for (const row of profile.rows) {
      if (!valleySet.has(row.bucketIdx) || row.totalNotional <= 0) continue;
      const y = mapper.priceToY(row.priceMid);
      if (y === null) continue;
      const w = (row.totalNotional / profile.maxRowVolume) * maxBarW;
      drawSegment(y, w, valleyColor, valleyWidth);
    }
  }

  if (showVwap && profile.vwapPrice !== null) {
    const vwapRow = findRowByPrice(profile.rows, profile.vwapPrice);
    const y = mapper.priceToY(profile.vwapPrice);
    if (vwapRow && vwapRow.totalNotional > 0 && y !== null) {
      const w = (vwapRow.totalNotional / profile.maxRowVolume) * maxBarW;
      drawSegment(y, w, vwapColor, vwapWidth);
    }
  }
  ctx.restore();
}

function drawHandle(
  ctx: CanvasRenderingContext2D,
  pt: Point2D,
  stroke: string,
  fillBg: string,
  active: boolean,
): void {
  const size = 7;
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

function drawTag(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bg: string,
  border: string,
  textColor: string,
  plotWidth: number,
): void {
  ctx.save();
  ctx.font = LABEL_FONT;
  ctx.setLineDash([]);
  const padX = 5;
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  const left = Math.max(4, Math.min(plotWidth - w - 4, x));

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.fillRect(left, y, w, LABEL_HEIGHT);
  ctx.strokeRect(Math.round(left) + 0.5, Math.round(y) + 0.5, w, LABEL_HEIGHT);

  ctx.fillStyle = textColor;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, left + padX, y + LABEL_HEIGHT / 2 + 0.5);
  ctx.restore();
}

function getSourceShort(
  profile: VpPeriodProfile | null | undefined,
  loading: boolean,
): string {
  if (!profile || profile.source === "none") {
    return loading ? "..." : "no data";
  }
  if (profile.source === "tick") return "tick";
  if (profile.source === "mixed") return "mix";
  return "est";
}

function drawFrvpLayer(
  ctx: CanvasRenderingContext2D,
  drawing: FrvpDrawing,
  profile: VpPeriodProfile | null,
  loading: boolean,
  mapper: DrawingCoordMapper,
  width: number,
  height: number,
  palette: FrvpPalette,
  themeBg: string,
  isSelected: boolean,
  isHovered: boolean,
  hoverHandleIdx: number | null,
  layer: "bottom" | "top",
): void {
  const p1 = mapper.toScreen(drawing.points[0]);
  const p2 = mapper.toScreen(drawing.points[1]);
  if (!p1 || !p2) return;

  const rawLeft = Math.min(p1.x, p2.x);
  const rawRight = Math.max(p1.x, p2.x);
  if (rawRight < -4 || rawLeft > width + 4) return;

  const left = Math.max(-4, rawLeft);
  const right = Math.min(width + 4, rawRight);
  const rangeW = rawRight - rawLeft;
  const mode = drawing.profileMode ?? "vol_delta";
  const side = drawing.histogramSide ?? "right";
  const isEstOnly = profile?.source === "kline_est";
  const showVaPoc =
    profile !== null && profile.rows.length > 0 && mode !== "delta";

  if (layer === "bottom") {
    ctx.save();
    if (isSelected || isHovered) {
      ctx.fillStyle = hexToRgba(
        palette.volume,
        isSelected ? 0.04 : 0.025,
      );
      ctx.fillRect(left, 0, Math.max(0, right - left), height);
    }

    if (profile && profile.rows.length > 0 && rangeW >= 10) {
      const maxBarW = Math.min(rangeW * 0.72, 240);
      const drawDeltaOnly = mode === "delta";
      const allowDelta =
        !isEstOnly && (mode === "delta" || mode === "vol_delta");
      const maxRef = drawDeltaOnly
        ? profile.maxRowAbsDelta
        : profile.maxRowVolume;

      if (!(drawDeltaOnly && isEstOnly) && maxRef > 0) {
        const volAlpha = 0.42;
        const volVaAlpha = 1;
        const deltaAlpha = 1;

        for (const row of profile.rows) {
          const yHigh = mapper.priceToY(row.priceHigh);
          const yLow = mapper.priceToY(row.priceLow);
          if (yHigh === null || yLow === null) continue;
          const rowTop = Math.min(yHigh, yLow);
          const rowRawH = Math.abs(yLow - yHigh);
          if (rowTop > height + 4 || rowTop + rowRawH < -4) continue;
          const rowH = rowRawH >= 4 ? rowRawH - 1 : Math.max(1, rowRawH);

          if (!drawDeltaOnly) {
            const w = (row.totalNotional / maxRef) * maxBarW;
            if (w >= 0.5) {
              const bx = side === "right" ? rawRight - w : rawLeft;
              const isVaOrPoc = row.isPoc || row.inValueArea;
              ctx.fillStyle = hexToRgba(
                row.isPoc ? (drawing.color ?? palette.poc) : (drawing.color ?? palette.volume),
                row.isPoc ? 1 : isVaOrPoc ? volVaAlpha : volAlpha,
              );
              ctx.fillRect(bx, rowTop, w, rowH);
            }
          }

          if (allowDelta && row.fills > 0 && row.deltaNotional !== 0) {
            const dw = (Math.abs(row.deltaNotional) / maxRef) * maxBarW;
            if (dw >= 0.5) {
              const bx = side === "right" ? rawRight - dw : rawLeft;
              ctx.fillStyle = hexToRgba(
                row.deltaNotional > 0 ? palette.deltaPos : palette.deltaNeg,
                row.inValueArea || row.isPoc || drawDeltaOnly ? deltaAlpha : 0.65,
              );
              ctx.fillRect(bx, rowTop, dw, rowH);
            }
          }
        }
      }

      if (!drawDeltaOnly) {
        drawProfileNodeLines(
          ctx,
          profile,
          drawing.nodeSettings,
          mapper,
          height,
          side === "right" ? rawRight : rawLeft,
          side,
          maxBarW,
          palette.isLight,
        );
      }
    }

    ctx.restore();
    return;
  }

  ctx.save();
  ctx.strokeStyle = isSelected
    ? palette.poc
    : isHovered
      ? palette.textPrimary
      : palette.border;
  ctx.lineWidth = isSelected ? 1.5 : 1;
  ctx.setLineDash([4, 3]);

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

  if (showVaPoc && profile) {
    if (profile.vahPrice !== null) {
      const y = mapper.priceToY(profile.vahPrice);
      if (y !== null && y >= -4 && y <= height + 4) {
        const py = Math.round(y) + 0.5;
        ctx.strokeStyle = palette.vaLine;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(left, py);
        ctx.lineTo(right, py);
        ctx.stroke();
      }
    }
    if (profile.valPrice !== null) {
      const y = mapper.priceToY(profile.valPrice);
      if (y !== null && y >= -4 && y <= height + 4) {
        const py = Math.round(y) + 0.5;
        ctx.strokeStyle = palette.vaLine;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(left, py);
        ctx.lineTo(right, py);
        ctx.stroke();
      }
    }
    if (profile.pocPrice !== null) {
      const y = mapper.priceToY(profile.pocPrice);
      if (y !== null && y >= -4 && y <= height + 4) {
        const py = Math.round(y) + 0.5;
        ctx.strokeStyle = palette.poc;
        ctx.lineWidth = isSelected ? 1.75 : 1.25;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(left, py);
        ctx.lineTo(right, py);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  const srcText = getSourceShort(profile, loading);
  const tagText =
    isEstOnly && mode !== "volume"
      ? `FRVP  ${srcText} (no delta)`
      : `FRVP  ${srcText}`;
  drawTag(
    ctx,
    tagText,
    Math.max(4, rawLeft + 4),
    4,
    palette.labelBg,
    isSelected ? palette.poc : palette.border,
    isEstOnly ? palette.textMuted : palette.textPrimary,
    width,
  );

  if (mode === "delta" && isEstOnly && rangeW >= 80) {
    ctx.save();
    ctx.font = LABEL_FONT;
    ctx.fillStyle = palette.textMuted;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "Delta unavailable (est)",
      (Math.max(0, rawLeft) + Math.min(width, rawRight)) / 2,
      Math.round(height * 0.5),
    );
    ctx.restore();
  }

  if (isSelected || isHovered) {
    const handles = getProfileHandlePoints(drawing, mapper, height);
    handles.forEach((pt, idx) => {
      drawHandle(
        ctx,
        pt,
        palette.poc,
        themeBg,
        isHovered && hoverHandleIdx === idx,
      );
    });
  }
}

function drawAvpLayer(
  ctx: CanvasRenderingContext2D,
  drawing: AvpDrawing,
  profile: VpPeriodProfile | null,
  loading: boolean,
  mapper: DrawingCoordMapper,
  width: number,
  height: number,
  uiMode: "dark" | "light",
  palette: FrvpPalette,
  themeBg: string,
  isSelected: boolean,
  isHovered: boolean,
  hoverHandleIdx: number | null,
  layer: "bottom" | "top",
): void {
  const anchorPt = mapper.toScreen(drawing.points[0]);
  if (!anchorPt) return;

  const anchorX = anchorPt.x;
  if (anchorX > width + 4) return;

  const colors = resolveAvpColors(drawing.style, uiMode);
  const side = drawing.histogramSide ?? "right";
  const lineLeft = Math.max(0, anchorX);
  const isEstOnly = profile?.source === "kline_est";

  if (layer === "bottom") {
    ctx.save();

    if (
      profile &&
      profile.rows.length > 0 &&
      profile.maxRowVolume > 0 &&
      width >= 60
    ) {
      const maxBarW = Math.max(24, Math.min(Math.round(width * 0.28), 240));
      const outAlpha = 0.42;
      const vaAlpha = 1;
      const estColor = palette.volume;

      for (const row of profile.rows) {
        const yHigh = mapper.priceToY(row.priceHigh);
        const yLow = mapper.priceToY(row.priceLow);
        if (yHigh === null || yLow === null) continue;

        const rowTop = Math.min(yHigh, yLow);
        const rowRawH = Math.abs(yLow - yHigh);
        if (rowTop > height + 4 || rowTop + rowRawH < -4) continue;
        const rowH = rowRawH >= 4 ? rowRawH - 1 : Math.max(1, rowRawH);

        const totalW = (row.totalNotional / profile.maxRowVolume) * maxBarW;
        if (totalW < 0.5) continue;

        const alpha = row.isPoc ? 1 : row.inValueArea ? vaAlpha : outAlpha;
        const hasRealSplit =
          !isEstOnly && row.fills > 0 && row.buyNotional + row.sellNotional > 0;

        if (!hasRealSplit) {
          const bx = side === "right" ? width - totalW : 0;
          ctx.fillStyle = hexToRgba(
            row.isPoc ? colors.pocColor : estColor,
            row.isPoc ? 1 : row.inValueArea ? 1 : 0.42,
          );
          ctx.fillRect(bx, rowTop, totalW, rowH);
          continue;
        }

        const sumSplit = row.buyNotional + row.sellNotional;
        const buyW = (row.buyNotional / sumSplit) * totalW;
        const sellW = totalW - buyW;
        const buyHex = row.inValueArea ? colors.vaUpColor : colors.upColor;
        const sellHex = row.inValueArea ? colors.vaDownColor : colors.downColor;

        if (side === "right") {
          if (buyW >= 0.3) {
            ctx.fillStyle = hexToRgba(buyHex, alpha);
            ctx.fillRect(width - buyW, rowTop, buyW, rowH);
          }
          if (sellW >= 0.3) {
            ctx.fillStyle = hexToRgba(sellHex, alpha);
            ctx.fillRect(width - buyW - sellW, rowTop, sellW, rowH);
          }
        } else {
          if (buyW >= 0.3) {
            ctx.fillStyle = hexToRgba(buyHex, alpha);
            ctx.fillRect(0, rowTop, buyW, rowH);
          }
          if (sellW >= 0.3) {
            ctx.fillStyle = hexToRgba(sellHex, alpha);
            ctx.fillRect(buyW, rowTop, sellW, rowH);
          }
        }
      }

      drawProfileNodeLines(
        ctx,
        profile,
        drawing.nodeSettings,
        mapper,
        height,
        side === "right" ? width : 0,
        side,
        maxBarW,
        uiMode === "light",
      );
    }

    ctx.restore();
    return;
  }

  ctx.save();
  if (anchorX >= -4 && anchorX <= width + 4) {
    const ax = Math.round(anchorX) + 0.5;
    ctx.strokeStyle = colors.anchorLineColor;
    ctx.lineWidth = isSelected ? 2 : isHovered ? 1.75 : 1.25;
    ctx.setLineDash(isSelected ? [] : [4, 3]);
    ctx.beginPath();
    ctx.moveTo(ax, 0);
    ctx.lineTo(ax, height);
    ctx.stroke();
  }

  if (profile && profile.rows.length > 0 && width > lineLeft) {
    if (profile.vahPrice !== null) {
      const y = mapper.priceToY(profile.vahPrice);
      if (y !== null && y >= -4 && y <= height + 4) {
        const py = Math.round(y) + 0.5;
        ctx.strokeStyle = colors.vaLineColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(lineLeft, py);
        ctx.lineTo(width, py);
        ctx.stroke();
      }
    }
    if (profile.valPrice !== null) {
      const y = mapper.priceToY(profile.valPrice);
      if (y !== null && y >= -4 && y <= height + 4) {
        const py = Math.round(y) + 0.5;
        ctx.strokeStyle = colors.vaLineColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(lineLeft, py);
        ctx.lineTo(width, py);
        ctx.stroke();
      }
    }
    if (profile.pocPrice !== null) {
      const y = mapper.priceToY(profile.pocPrice);
      if (y !== null && y >= -4 && y <= height + 4) {
        const py = Math.round(y) + 0.5;
        ctx.strokeStyle = colors.pocColor;
        ctx.lineWidth = isSelected ? 1.75 : 1.25;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(lineLeft, py);
        ctx.lineTo(width, py);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  const srcText = getSourceShort(profile, loading);
  if (anchorX >= -4 && anchorX <= width - 8) {
    drawTag(
      ctx,
      `AVP  ${srcText}`,
      Math.max(4, anchorX + 4),
      4,
      palette.labelBg,
      colors.anchorLineColor,
      isEstOnly ? palette.textMuted : palette.textPrimary,
      width,
    );
  }

  if (isSelected || isHovered) {
    const handles = getProfileHandlePoints(drawing, mapper, height);
    if (handles[0]) {
      drawHandle(
        ctx,
        handles[0],
        colors.anchorLineColor,
        themeBg,
        isHovered && hoverHandleIdx === 0,
      );
    }
  }
}

export class ProfilePrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Candlestick"> | null = null;
  private requestUpdateFn: (() => void) | null = null;

  private timeframe: Timeframe;
  private theme: ChartThemeSettings;
  private drawings: readonly Drawing[] = [];
  private profilesById: Record<string, VpPeriodProfile | null> = {};
  private loadingIds: Record<string, boolean> = {};
  private selectedId: string | null = null;
  private hover: DrawingHoverState | null = null;

  private readonly bottomView: IPrimitivePaneView;
  private readonly topView: IPrimitivePaneView;
  private readonly axisViews: readonly ISeriesPrimitiveAxisView[];

  constructor(timeframe: Timeframe, theme: ChartThemeSettings) {
    this.timeframe = timeframe;
    this.theme = theme;

    const bottomRenderer: IPrimitivePaneRenderer = {
      draw: (target: RenderTarget) => this.renderLayer(target, "bottom"),
    };
    const topRenderer: IPrimitivePaneRenderer = {
      draw: (target: RenderTarget) => this.renderLayer(target, "top"),
    };

    this.bottomView = {
      zOrder: () => "top",
      renderer: () => bottomRenderer,
    };
    this.topView = {
      zOrder: () => "top",
      renderer: () => topRenderer,
    };

    const makeAxisView = (
      kind: "poc" | "vah" | "val",
    ): ISeriesPrimitiveAxisView => ({
      coordinate: () => {
        const entry = this.getAxisEntry(kind);
        if (!entry || !this.series) return -1000;
        const y = this.series.priceToCoordinate(entry.price);
        return typeof y === "number" && Number.isFinite(y) ? y : -1000;
      },
      text: () => {
        const entry = this.getAxisEntry(kind);
        if (!entry) return "";
        return `${kind.toUpperCase()} ${this.formatPrice(entry.price)}`;
      },
      textColor: () => "#f4f4f5",
      backColor: () => this.getAxisEntry(kind)?.color ?? "#52525b",
      visible: () => this.getAxisEntry(kind) !== null,
      tickVisible: () => this.getAxisEntry(kind) !== null,
    });

    this.axisViews = [
      makeAxisView("poc"),
      makeAxisView("vah"),
      makeAxisView("val"),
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
    return [this.bottomView, this.topView];
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this.axisViews;
  }

  setState(next: {
    timeframe: Timeframe;
    theme: ChartThemeSettings;
    drawings: readonly Drawing[];
    profilesById: Record<string, VpPeriodProfile | null>;
    loadingIds: Record<string, boolean>;
    selectedId: string | null;
    hover: DrawingHoverState | null;
  }): void {
    this.timeframe = next.timeframe;
    this.theme = next.theme;
    this.drawings = next.drawings;
    this.profilesById = next.profilesById;
    this.loadingIds = next.loadingIds;
    this.selectedId = next.selectedId;
    this.hover = next.hover;
    this.requestUpdateFn?.();
  }

  setHover(hover: DrawingHoverState | null): void {
    this.hover = hover;
    this.requestUpdateFn?.();
  }

  private formatPrice(price: number): string {
    if (!this.series) return price.toFixed(2);
    try {
      return this.series.priceFormatter().format(price);
    } catch {
      return price.toFixed(2);
    }
  }

  private getAxisEntry(
    kind: "poc" | "vah" | "val",
  ): { price: number; color: string } | null {
    const focusId = this.selectedId ?? this.hover?.drawingId ?? null;
    if (!focusId) return null;
    const drawing = this.drawings.find((d) => d.id === focusId);
    if (!drawing || !isProfileDrawing(drawing)) return null;

    const profile = this.profilesById[drawing.id];
    if (!profile || profile.rows.length === 0) return null;

    if (
      isFrvpDrawing(drawing) &&
      (drawing.profileMode ?? "vol_delta") === "delta"
    ) {
      return null;
    }

    const price =
      kind === "poc"
        ? profile.pocPrice
        : kind === "vah"
          ? profile.vahPrice
          : profile.valPrice;
    if (price === null || !Number.isFinite(price)) return null;

    if (isAvpDrawing(drawing)) {
      const colors = resolveAvpColors(drawing.style, this.theme.uiMode);
      return {
        price,
        color: kind === "poc" ? colors.pocColor : colors.vaLineColor,
      };
    }

    const palette = resolveFrvpPalette(this.theme);
    return {
      price,
      color: kind === "poc" ? palette.poc : palette.vaLine,
    };
  }

  private renderLayer(target: RenderTarget, layer: "bottom" | "top"): void {
    if (!this.chart || !this.series) return;
    const mapper = createDrawingCoordMapper(
      this.chart,
      this.series,
      this.timeframe,
    );
    if (!mapper) return;
    const palette = resolveFrvpPalette(this.theme);

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const { width, height } = mediaSize;
      for (const drawing of this.drawings) {
        if (!isProfileDrawing(drawing)) continue;
        const isSelected = drawing.id === this.selectedId;
        const isHovered = this.hover?.drawingId === drawing.id;
        const hoverHandleIdx = isHovered
          ? (this.hover?.handleIndex ?? null)
          : null;
        const profile = this.profilesById[drawing.id] ?? null;
        const loading = Boolean(this.loadingIds[drawing.id]);

        if (isFrvpDrawing(drawing)) {
          drawFrvpLayer(
            ctx,
            drawing,
            profile,
            loading,
            mapper,
            width,
            height,
            palette,
            this.theme.background,
            isSelected,
            isHovered,
            hoverHandleIdx,
            layer,
          );
        } else if (isAvpDrawing(drawing)) {
          drawAvpLayer(
            ctx,
            drawing,
            profile,
            loading,
            mapper,
            width,
            height,
            this.theme.uiMode,
            palette,
            this.theme.background,
            isSelected,
            isHovered,
            hoverHandleIdx,
            layer,
          );
        }
      }
    });
  }
}
