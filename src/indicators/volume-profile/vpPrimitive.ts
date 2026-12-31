import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import type {
  VolumeProfileParams,
  VpExtendedLevel,
  VpPeriodProfile,
  VpRow,
} from "./types";
import { findRowByPrice, getDefaultVpNodeColors } from "./vpNodes";

const FONT_MONO_XS = "10px ui-monospace, SFMono-Regular, Menlo, monospace";

export interface VpResolvedColors {
  isLight: boolean;
  volume: string;
  deltaPos: string;
  deltaNeg: string;
  poc: string;
  vaLine: string;
  vwap: string;
  peak: string;
  valley: string;
  axisLine: string;
  labelBg: string;
  labelText: string;
  labelMuted: string;
  border: string;
}

export interface VpPrimitiveData {
  periods: VpPeriodProfile[];
  extendedLevels: VpExtendedLevel[];
  params: VolumeProfileParams;
  colors: VpResolvedColors;
  precision: number;
  barIntervalSec: number;
}

export interface VpHitResult {
  period: VpPeriodProfile;
  row: VpRow;
}

interface HitBox {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  period: VpPeriodProfile;
  row: VpRow;
}

interface PeriodSpanBox {
  x1: number;
  x2: number;
  yTop: number;
  yBottom: number;
  period: VpPeriodProfile;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseColorToRgb(input: string): Rgb | null {
  const s = input.trim();
  if (!s) return null;

  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
      };
    }
    if (hex.length === 6 || hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
      };
    }
    return null;
  }

  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (m) {
    return {
      r: Math.max(0, Math.min(255, Math.round(Number(m[1])))),
      g: Math.max(0, Math.min(255, Math.round(Number(m[2])))),
      b: Math.max(0, Math.min(255, Math.round(Number(m[3])))),
    };
  }
  return null;
}

function isLightCanvas(canvasCss: string): boolean {
  const rgb = parseColorToRgb(canvasCss);
  if (!rgb) return false;
  const lum = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
  return lum > 145;
}

function withAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const rgb = parseColorToRgb(color);
  if (!rgb) return color;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamped.toFixed(3)})`;
}

function readCssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const val = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return val || fallback;
}

export function resolveVpColors(params: VolumeProfileParams): VpResolvedColors {
  const canvasBg = readCssVar("--tsh-canvas", "#09090b");
  const isLight = isLightCanvas(canvasBg);

  const surface = readCssVar("--tsh-surface", isLight ? "#f4f4f5" : "#0c0c0e");
  const border = readCssVar("--tsh-border", isLight ? "#d4d4d8" : "#27272a");
  const textPrimary = readCssVar(
    "--tsh-text-primary",
    isLight ? "#18181b" : "#f4f4f5",
  );
  const textSecondary = readCssVar(
    "--tsh-text-secondary",
    isLight ? "#3f3f46" : "#a1a1aa",
  );
  const textMuted = readCssVar(
    "--tsh-text-muted",
    isLight ? "#71717a" : "#71717a",
  );
  const highlight = readCssVar(
    "--tsh-highlight",
    isLight ? "#b45309" : "#f59e0b",
  );

  return {
    isLight,
    volume: params.volumeColor || (isLight ? "#71717a" : "#a1a1aa"),
    deltaPos:
      params.deltaPosColor ||
      readCssVar("--tsh-buy", isLight ? "#15803d" : "#22e55c"),
    deltaNeg:
      params.deltaNegColor ||
      readCssVar("--tsh-sell", isLight ? "#a21caf" : "#d946ef"),
    poc: params.pocColor || highlight,
    vaLine: params.vaLineColor || textSecondary,
    vwap: params.vwapColor || getDefaultVpNodeColors(isLight).vwapColor,
    peak: params.peakColor || getDefaultVpNodeColors(isLight).peakColor,
    valley: params.valleyColor || getDefaultVpNodeColors(isLight).valleyColor,
    axisLine: border,
    labelBg: surface,
    labelText: textPrimary,
    labelMuted: textMuted,
    border,
  };
}

function formatPrice(price: number, precision: number): string {
  const p = Math.max(0, Math.min(8, Math.round(precision)));
  return price.toFixed(p);
}

function findTimeLogical(
  seriesData: readonly { time: Time }[],
  timeSec: number,
  barIntervalSec: number,
): number | null {
  const len = seriesData.length;
  if (len === 0) return null;

  const first = seriesData[0].time;
  const last = seriesData[len - 1].time;
  if (typeof first !== "number" || typeof last !== "number") return null;

  const step = Math.max(1, barIntervalSec);
  if (timeSec <= first) {
    return (timeSec - first) / step;
  }
  if (timeSec >= last) {
    return len - 1 + (timeSec - last) / step;
  }

  let lo = 0;
  let hi = len - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = seriesData[mid].time as number;
    if (t === timeSec) return mid;
    if (t < timeSec) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const i0 = Math.max(0, hi);
  const i1 = Math.min(len - 1, lo);
  const t0 = seriesData[i0].time as number;
  const t1 = seriesData[i1].time as number;
  if (t1 <= t0) return i0;
  return i0 + (timeSec - t0) / (t1 - t0);
}

function canPlaceLabelY(used: number[], y: number, minGap = 12): boolean {
  for (let i = 0; i < used.length; i += 1) {
    if (Math.abs(used[i] - y) < minGap) return false;
  }
  return true;
}

export class VolumeProfilePrimitive implements ISeriesPrimitive<Time> {
  private readonly chart: IChartApi;
  private readonly series: ISeriesApi<"Candlestick">;
  private data: VpPrimitiveData;
  private requestUpdate?: () => void;
  private hitBoxes: HitBox[] = [];
  private periodSpans: PeriodSpanBox[] = [];
  private readonly paneView: IPrimitivePaneView;

  constructor(
    chart: IChartApi,
    series: ISeriesApi<"Candlestick">,
    initial: VpPrimitiveData,
  ) {
    this.chart = chart;
    this.series = series;
    this.data = initial;

    const renderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          this.drawAll(context, mediaSize.width, mediaSize.height);
        });
      },
    };

    this.paneView = {
      zOrder: (): PrimitivePaneViewZOrder => "normal",
      renderer: () => renderer,
    };
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.requestUpdate = undefined;
    this.hitBoxes = [];
    this.periodSpans = [];
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  update(next: VpPrimitiveData): void {
    this.data = next;
    this.requestUpdate?.();
  }

  findRowAt(x: number, y: number): VpHitResult | null {
    for (let i = this.hitBoxes.length - 1; i >= 0; i -= 1) {
      const box = this.hitBoxes[i];
      if (x >= box.x1 && x <= box.x2 && y >= box.y1 && y <= box.y2) {
        return { period: box.period, row: box.row };
      }
    }

    const price = this.series.coordinateToPrice(y);
    if (price === null || !Number.isFinite(price)) return null;

    for (let i = this.periodSpans.length - 1; i >= 0; i -= 1) {
      const span = this.periodSpans[i];
      if (x < span.x1 || x > span.x2 || y < span.yTop || y > span.yBottom) {
        continue;
      }
      const rows = span.period.rows;
      for (let r = 0; r < rows.length; r += 1) {
        const row = rows[r];
        if (price >= row.priceLow && price <= row.priceHigh) {
          return { period: span.period, row };
        }
      }
    }

    return null;
  }

  private resolveX(
    timeSec: number,
    seriesData: readonly { time: Time }[],
  ): number | null {
    const ts = this.chart.timeScale();
    const direct = ts.timeToCoordinate(timeSec as Time);
    if (direct !== null && Number.isFinite(direct)) return direct;

    const logical = findTimeLogical(
      seriesData,
      timeSec,
      this.data.barIntervalSec,
    );
    if (logical === null) return null;
    const coord = ts.logicalToCoordinate(logical as Logical);
    return coord !== null && Number.isFinite(coord) ? coord : null;
  }

  private drawAll(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
  ): void {
    this.hitBoxes = [];
    this.periodSpans = [];

    const { periods, extendedLevels, params, colors, precision } = this.data;
    if (width <= 0 || height <= 0 || periods.length === 0) return;

    const seriesData = this.series.data();
    if (seriesData.length === 0) return;

    const showVolume = params.profileMode !== "delta";
    const showDelta = params.profileMode !== "volume";
    const showLevels = params.profileMode !== "delta";
    const usedRightLabelYs: number[] = [];

    ctx.save();
    ctx.font = FONT_MONO_XS;
    ctx.textBaseline = "middle";

    if (showLevels && extendedLevels.length > 0) {
      this.drawExtendedLevels(
        ctx,
        extendedLevels,
        seriesData,
        width,
        height,
        params,
        colors,
        precision,
        usedRightLabelYs,
      );
    }

    for (let i = 0; i < periods.length; i += 1) {
      const period = periods[i];
      if (period.rows.length === 0 || period.totalVolume <= 0) continue;

      const xStartRaw = this.resolveX(period.startTimeSec, seriesData);
      const xEndRaw = this.resolveX(period.endTimeSec, seriesData);
      if (xStartRaw === null && xEndRaw === null) continue;

      const xStart = xStartRaw ?? xEndRaw! - 80;
      const xEnd = xEndRaw ?? xStartRaw! + 80;
      const dockRight =
        period.isDeveloping && params.developingAnchor === "right_edge";

      if (!dockRight && (xEnd < -220 || xStart > width + 220)) continue;

      const spanPx = Math.max(24, Math.abs(xEnd - xStart));
      const baseMaxWidth = Math.max(
        18,
        Math.min(260, spanPx * (params.profileWidthPct / 100)),
      );
      const volMaxW =
        params.profileMode === "vol_delta"
          ? Math.min(baseMaxWidth, Math.max(18, spanPx * 0.65))
          : Math.min(baseMaxWidth, Math.max(18, width * 0.35));
      const deltaMaxW =
        params.profileMode === "vol_delta"
          ? Math.max(12, Math.min(170, volMaxW * 0.55))
          : volMaxW;

      let axisX: number;
      let volDir: 1 | -1;
      let deltaDir: 1 | -1;

      if (dockRight) {
        if (params.profileMode === "vol_delta") {
          if (params.histogramSide === "right") {
            volDir = 1;
            deltaDir = -1;
            axisX = width - volMaxW - 8;
          } else {
            volDir = -1;
            deltaDir = 1;
            axisX = width - deltaMaxW - 8;
          }
        } else {
          volDir = -1;
          deltaDir = -1;
          axisX = width - 8;
        }
      } else {
        axisX = xStart;
        volDir = params.histogramSide === "right" ? 1 : -1;
        deltaDir =
          params.profileMode === "vol_delta" ? (volDir === 1 ? -1 : 1) : volDir;
      }

      const periodHigh = period.rows[0].priceHigh;
      const periodLow = period.rows[period.rows.length - 1].priceLow;
      const yHighRaw = this.series.priceToCoordinate(periodHigh);
      const yLowRaw = this.series.priceToCoordinate(periodLow);
      if (yHighRaw === null || yLowRaw === null) continue;

      const yTop = Math.min(yHighRaw, yLowRaw);
      const yBottom = Math.max(yHighRaw, yLowRaw);
      if (yBottom < -4 || yTop > height + 4) continue;

      // Subtle Value Area band inside period
      if (
        showLevels &&
        params.vaFillOpacityPct > 0 &&
        period.vahPrice !== null &&
        period.valPrice !== null &&
        !dockRight
      ) {
        const yVah = this.series.priceToCoordinate(period.vahPrice);
        const yVal = this.series.priceToCoordinate(period.valPrice);
        if (yVah !== null && yVal !== null) {
          const bandTop = Math.min(yVah, yVal);
          const bandH = Math.max(1, Math.abs(yVal - yVah));
          const bandX1 = Math.max(0, xStart);
          const bandX2 = Math.min(width, xEnd);
          if (bandX2 > bandX1) {
            ctx.fillStyle = withAlpha(
              colors.vaLine,
              params.vaFillOpacityPct / 100,
            );
            ctx.fillRect(bandX1, bandTop, bandX2 - bandX1, bandH);
          }
        }
      }

      // Single pivot axis line
      ctx.strokeStyle = withAlpha(colors.axisLine, 0.9);
      ctx.lineWidth = 1;
      ctx.beginPath();
      const crispAxisX = Math.round(axisX) + 0.5;
      ctx.moveTo(crispAxisX, Math.max(0, yTop));
      ctx.lineTo(crispAxisX, Math.min(height, yBottom));
      ctx.stroke();

      let spanMinX = Math.min(xStart, xEnd, axisX);
      let spanMaxX = Math.max(xStart, xEnd, axisX);
      const volAlphaActive = params.volOpacityPct / 100;
      const volAlphaOutside = volAlphaActive * 0.42;
      const deltaAlpha = params.deltaOpacityPct / 100;

      for (let r = 0; r < period.rows.length; r += 1) {
        const row = period.rows[r];
        const y1Raw = this.series.priceToCoordinate(row.priceHigh);
        const y2Raw = this.series.priceToCoordinate(row.priceLow);
        if (y1Raw === null || y2Raw === null) continue;

        const rowTop = Math.min(y1Raw, y2Raw);
        const rowH = Math.max(1, Math.abs(y2Raw - y1Raw));
        if (rowTop + rowH < -2 || rowTop > height + 2) continue;

        const drawTop = rowH >= 4 ? rowTop + 0.5 : rowTop;
        const drawH = rowH >= 4 ? rowH - 1 : rowH;

        let hitX1 = axisX;
        let hitX2 = axisX;

        if (showVolume && period.maxRowVolume > 0 && row.totalNotional > 0) {
          const w = (row.totalNotional / period.maxRowVolume) * volMaxW;
          if (w >= 0.5) {
            const xLeft = volDir === 1 ? axisX : axisX - w;
            const xRight = xLeft + w;
            ctx.fillStyle = row.isPoc
              ? withAlpha(colors.poc, Math.min(1, volAlphaActive))
              : withAlpha(
                  colors.volume,
                  row.inValueArea ? volAlphaActive : volAlphaOutside,
                );
            ctx.fillRect(xLeft, drawTop, w, drawH);
            if (xLeft < hitX1) hitX1 = xLeft;
            if (xRight > hitX2) hitX2 = xRight;
          }
        }

        if (
          showDelta &&
          period.maxRowAbsDelta > 0 &&
          Math.abs(row.deltaNotional) > 0
        ) {
          const w =
            (Math.abs(row.deltaNotional) / period.maxRowAbsDelta) * deltaMaxW;
          if (w >= 0.5) {
            const xLeft = deltaDir === 1 ? axisX : axisX - w;
            const xRight = xLeft + w;
            const baseCol =
              row.deltaNotional >= 0 ? colors.deltaPos : colors.deltaNeg;
            ctx.fillStyle = withAlpha(
              baseCol,
              row.inValueArea || !showVolume ? deltaAlpha : deltaAlpha * 0.65,
            );
            ctx.fillRect(xLeft, drawTop, w, drawH);
            if (xLeft < hitX1) hitX1 = xLeft;
            if (xRight > hitX2) hitX2 = xRight;
          }
        }

        if (hitX2 > hitX1) {
          if (hitX1 < spanMinX) spanMinX = hitX1;
          if (hitX2 > spanMaxX) spanMaxX = hitX2;
          this.hitBoxes.push({
            x1: hitX1,
            x2: hitX2,
            y1: rowTop,
            y2: rowTop + rowH,
            period,
            row,
          });
        }
      }

      // Internal VWAP, Peak (HVN), and Valley (LVN) lines confined to the volume histogram bar length
      if (
        showVolume &&
        period.maxRowVolume > 0 &&
        (params.showVwap || params.showPeak || params.showValley)
      ) {
        if (params.showPeak && period.peakBucketIndices.length > 0) {
          const peakSet = new Set(period.peakBucketIndices);
          for (let r = 0; r < period.rows.length; r += 1) {
            const row = period.rows[r];
            if (!peakSet.has(row.bucketIdx) || row.isPoc || row.totalNotional <= 0) {
              continue;
            }
            const y = this.series.priceToCoordinate(row.priceMid);
            if (y === null || y < -2 || y > height + 2) continue;
            const w = (row.totalNotional / period.maxRowVolume) * volMaxW;
            if (w < 0.5) continue;
            const x1 = volDir === 1 ? axisX : axisX - w;
            const x2 = x1 + w;
            this.drawHLine(ctx, x1, x2, y, colors.peak, params.peakLineWidth, []);
          }
        }

        if (params.showValley && period.valleyBucketIndices.length > 0) {
          const valleySet = new Set(period.valleyBucketIndices);
          for (let r = 0; r < period.rows.length; r += 1) {
            const row = period.rows[r];
            if (!valleySet.has(row.bucketIdx) || row.totalNotional <= 0) continue;
            const y = this.series.priceToCoordinate(row.priceMid);
            if (y === null || y < -2 || y > height + 2) continue;
            const w = (row.totalNotional / period.maxRowVolume) * volMaxW;
            if (w < 0.5) continue;
            const x1 = volDir === 1 ? axisX : axisX - w;
            const x2 = x1 + w;
            this.drawHLine(ctx, x1, x2, y, colors.valley, params.valleyLineWidth, []);
          }
        }

        if (params.showVwap && period.vwapPrice !== null) {
          const vwapRow = findRowByPrice(period.rows, period.vwapPrice);
          const y = this.series.priceToCoordinate(period.vwapPrice);
          if (vwapRow && vwapRow.totalNotional > 0 && y !== null && y >= -2 && y <= height + 2) {
            const w = (vwapRow.totalNotional / period.maxRowVolume) * volMaxW;
            if (w >= 0.5) {
              const x1 = volDir === 1 ? axisX : axisX - w;
              const x2 = x1 + w;
              this.drawHLine(ctx, x1, x2, y, colors.vwap, params.vwapLineWidth, []);
            }
          }
        }
      }

      this.periodSpans.push({
        x1: spanMinX,
        x2: spanMaxX,
        yTop,
        yBottom,
        period,
      });

      // Internal POC / VAH / VAL lines
      const drawInternalLevels =
        showLevels && (!period.isDeveloping || params.showDevelopingLevels);
      if (drawInternalLevels) {
        const lineStart = dockRight
          ? Math.max(0, axisX - (volDir === -1 ? volMaxW : deltaMaxW))
          : Math.max(0, xStart);
        const lineEnd = dockRight
          ? Math.min(width, axisX + (volDir === 1 ? volMaxW : deltaMaxW))
          : Math.min(width, xEnd);

        if (lineEnd > lineStart) {
          if (period.vahPrice !== null) {
            const y = this.series.priceToCoordinate(period.vahPrice);
            if (y !== null && y >= -2 && y <= height + 2) {
              this.drawHLine(
                ctx,
                lineStart,
                lineEnd,
                y,
                withAlpha(colors.vaLine, 0.72),
                1,
                [4, 3],
              );
              if (
                params.showLabels &&
                period.isDeveloping &&
                canPlaceLabelY(usedRightLabelYs, y)
              ) {
                usedRightLabelYs.push(y);
                this.drawTag(
                  ctx,
                  lineEnd - 4,
                  y,
                  `VAH ${formatPrice(period.vahPrice, precision)}`,
                  colors.vaLine,
                  colors.labelBg,
                  "right",
                );
              }
            }
          }

          if (period.valPrice !== null) {
            const y = this.series.priceToCoordinate(period.valPrice);
            if (y !== null && y >= -2 && y <= height + 2) {
              this.drawHLine(
                ctx,
                lineStart,
                lineEnd,
                y,
                withAlpha(colors.vaLine, 0.72),
                1,
                [4, 3],
              );
              if (
                params.showLabels &&
                period.isDeveloping &&
                canPlaceLabelY(usedRightLabelYs, y)
              ) {
                usedRightLabelYs.push(y);
                this.drawTag(
                  ctx,
                  lineEnd - 4,
                  y,
                  `VAL ${formatPrice(period.valPrice, precision)}`,
                  colors.vaLine,
                  colors.labelBg,
                  "right",
                );
              }
            }
          }

          if (period.pocPrice !== null) {
            const y = this.series.priceToCoordinate(period.pocPrice);
            if (y !== null && y >= -2 && y <= height + 2) {
              this.drawHLine(
                ctx,
                lineStart,
                lineEnd,
                y,
                withAlpha(colors.poc, 0.92),
                1.5,
                [],
              );
              if (
                params.showLabels &&
                period.isDeveloping &&
                canPlaceLabelY(usedRightLabelYs, y)
              ) {
                usedRightLabelYs.push(y);
                this.drawTag(
                  ctx,
                  lineEnd - 4,
                  y,
                  `POC ${formatPrice(period.pocPrice, precision)}`,
                  colors.poc,
                  colors.labelBg,
                  "right",
                );
              }
            }
          }
        }
      }

      // Honest notice when delta-only mode hits pure kline_est data
      if (
        params.profileMode === "delta" &&
        period.source === "kline_est" &&
        spanPx >= 72
      ) {
        ctx.fillStyle = withAlpha(colors.labelMuted, 0.85);
        ctx.textAlign = "left";
        const msgY = Math.max(
          18,
          Math.min(height - 16, (yTop + yBottom) * 0.5),
        );
        ctx.fillText("no delta (est)", Math.max(6, axisX + 6), msgY);
      }
    }

    ctx.restore();
  }

  private drawExtendedLevels(
    ctx: CanvasRenderingContext2D,
    levels: readonly VpExtendedLevel[],
    seriesData: readonly { time: Time }[],
    width: number,
    height: number,
    params: VolumeProfileParams,
    colors: VpResolvedColors,
    precision: number,
    usedRightLabelYs: number[],
  ): void {
    for (let i = 0; i < levels.length; i += 1) {
      const lvl = levels[i];
      const y = this.series.priceToCoordinate(lvl.price);
      if (y === null || y < -2 || y > height + 2) continue;

      const x1Raw = this.resolveX(lvl.startTimeSec, seriesData);
      const x2Raw =
        params.previousLevels === "until_touched" && !lvl.touched
          ? width
          : this.resolveX(lvl.endTimeSec, seriesData);
      if (x1Raw === null && x2Raw === null) continue;

      const x1 = Math.max(0, x1Raw ?? 0);
      const x2 = Math.min(width, x2Raw ?? width);
      if (x2 <= x1 + 1) continue;

      const isPoc = lvl.kind === "poc";
      const baseColor = isPoc ? colors.poc : colors.vaLine;
      const alpha = lvl.touched ? 0.35 : isPoc ? 0.68 : 0.48;
      const dash = isPoc ? [5, 3] : [2, 3];
      this.drawHLine(
        ctx,
        x1,
        x2,
        y,
        withAlpha(baseColor, alpha),
        isPoc ? 1.25 : 1,
        dash,
      );

      if (lvl.touched && x2 < width - 2) {
        ctx.fillStyle = withAlpha(baseColor, 0.72);
        ctx.beginPath();
        ctx.arc(x2, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (
        params.showLabels &&
        !lvl.touched &&
        params.previousLevels === "until_touched" &&
        width > 340 &&
        x2 >= width - 10 &&
        canPlaceLabelY(usedRightLabelYs, y)
      ) {
        usedRightLabelYs.push(y);
        const prefix = lvl.kind.toUpperCase();
        this.drawTag(
          ctx,
          width - 6,
          y,
          `p${prefix} ${formatPrice(lvl.price, precision)}`,
          baseColor,
          colors.labelBg,
          "right",
        );
      }
    }
  }

  private drawHLine(
    ctx: CanvasRenderingContext2D,
    x1: number,
    x2: number,
    y: number,
    color: string,
    lineWidth: number,
    dash: number[],
  ): void {
    const crispY = Math.round(y) + 0.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x1, crispY);
    ctx.lineTo(x2, crispY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawTag(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    textColor: string,
    bgColor: string,
    align: "left" | "right",
  ): void {
    const padX = 3;
    const h = 13;
    const textW = ctx.measureText(text).width;
    const boxW = textW + padX * 2;
    const boxX = align === "right" ? x - boxW : x;
    const boxY = y - h * 0.5;

    ctx.fillStyle = withAlpha(bgColor, 0.88);
    ctx.fillRect(boxX, boxY, boxW, h);
    ctx.fillStyle = textColor;
    ctx.textAlign = "left";
    ctx.fillText(text, boxX + padX, y + 0.5);
  }
}
