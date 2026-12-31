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
import { createTimeToX } from "../../timeline/timeCoord";
import type { TpoParams, TpoRow, TpoSession } from "./types";

const LETTER_MIN_HEIGHT_PX = 9;
const LETTER_MIN_STEP_PX = 6;
const MONO_FONT_FAMILY = "ui-monospace, SFMono-Regular, Menlo, monospace";

export interface TpoResolvedColors {
  isLight: boolean;
  letterPrimary: string;
  letterMuted: string;
  blockVa: string;
  blockOut: string;
  vaLine: string;
  poc: string;
  pocBg: string;
  ib: string;
  singlePrint: string;
  divider: string;
  labelText: string;
  heatBg: string[];
  heatText: string[];
}

export interface TpoPrimitiveData {
  sessions: TpoSession[];
  params: TpoParams;
  colors: TpoResolvedColors;
  precision: number;
  barIntervalSec: number;
}

export interface TpoHitResult {
  session: TpoSession;
  row: TpoRow;
}

interface HitBox {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  session: TpoSession;
  row: TpoRow;
}

function parseHexToRgb(input: string): [number, number, number] | null {
  const s = input.trim();
  const hex = s.startsWith("#") ? s.slice(1) : "";
  if (hex.length === 3) {
    return [
      parseInt(hex[0] + hex[0], 16),
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16),
    ];
  }
  if (hex.length === 6) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  return null;
}

function withAlpha(color: string, alpha: number): string {
  const rgb = parseHexToRgb(color);
  if (!rgb) return color;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function resolveTpoColors(params?: TpoParams): TpoResolvedColors {
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  const canvasHex = read("--tsh-canvas", "#09090b");
  const rgb = parseHexToRgb(canvasHex);
  const isLight = rgb
    ? (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 > 0.55
    : false;

  const defaultPrimary = read(
    "--tsh-text-primary",
    isLight ? "#18181b" : "#f4f4f5",
  );
  const defaultSecondary = read(
    "--tsh-text-secondary",
    isLight ? "#52525b" : "#a1a1aa",
  );
  const defaultMuted = read(
    "--tsh-text-muted",
    isLight ? "#71717a" : "#909099",
  );
  const defaultBorder = read(
    "--tsh-border",
    isLight ? "#e4e4e7" : "#242429",
  );
  const defaultHighlight = read("--tsh-highlight", "#f59e0b");
  const defaultBuy = read("--tsh-buy", isLight ? "#15803d" : "#22e55c");

  const primary = params?.letterVaColor ?? defaultPrimary;
  const muted = params?.letterOutColor ?? defaultMuted;
  const poc = params?.pocColor ?? defaultHighlight;
  const vaLine = params?.vaLineColor ?? defaultSecondary;
  const ib = params?.ibColor ?? defaultBuy;
  const singleBase = params?.singlePrintColor ?? defaultHighlight;
  const dividerBase = params?.dividerColor ?? defaultBorder;

  // Precompute 48-period single-hue blue heatmap LUT (A=0 .. v=47)
  const heatStartHex = read(
    "--tsh-tpo-heat-start",
    isLight ? "#dbeafe" : "#12263f",
  );
  const heatEndHex = read(
    "--tsh-tpo-heat-end",
    isLight ? "#1e3a8a" : "#7dd3fc",
  );
  const heatStartRgb =
    parseHexToRgb(heatStartHex) ?? (isLight ? [219, 234, 254] : [18, 38, 63]);
  const heatEndRgb =
    parseHexToRgb(heatEndHex) ?? (isLight ? [30, 58, 138] : [125, 211, 252]);
  const bgOpacity = params?.letterBgOpacity ?? 0.88;

  const heatBg: string[] = new Array(48);
  const heatText: string[] = new Array(48);
  for (let i = 0; i < 48; i += 1) {
    const t = i / 47;
    const r = Math.round(heatStartRgb[0] + (heatEndRgb[0] - heatStartRgb[0]) * t);
    const g = Math.round(heatStartRgb[1] + (heatEndRgb[1] - heatStartRgb[1]) * t);
    const b = Math.round(heatStartRgb[2] + (heatEndRgb[2] - heatStartRgb[2]) * t);
    heatBg[i] = `rgba(${r}, ${g}, ${b}, ${bgOpacity})`;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    heatText[i] = lum > 0.56 ? "#0f172a" : "#f8fafc";
  }

  return {
    isLight,
    letterPrimary: primary,
    letterMuted: muted,
    blockVa: withAlpha(primary, isLight ? 0.34 : 0.38),
    blockOut: withAlpha(muted, isLight ? 0.22 : 0.24),
    vaLine: params?.vaLineColor
      ? vaLine
      : withAlpha(vaLine, isLight ? 0.72 : 0.65),
    poc,
    pocBg: withAlpha(poc, isLight ? 0.18 : 0.22),
    ib: params?.ibColor ? ib : withAlpha(ib, isLight ? 0.78 : 0.82),
    singlePrint: withAlpha(singleBase, isLight ? 0.12 : 0.14),
    divider: params?.dividerColor
      ? dividerBase
      : withAlpha(dividerBase, isLight ? 0.9 : 0.85),
    labelText: defaultSecondary,
    heatBg,
    heatText,
  };
}

class TpoPaneRenderer implements IPrimitivePaneRenderer {
  private readonly getData: () => TpoPrimitiveData | null;
  private readonly getChart: () => IChartApi | null;
  private readonly getSeries: () => ISeriesApi<"Candlestick"> | null;
  private readonly setHitBoxes: (boxes: HitBox[]) => void;

  constructor(
    getData: () => TpoPrimitiveData | null,
    getChart: () => IChartApi | null,
    getSeries: () => ISeriesApi<"Candlestick"> | null,
    setHitBoxes: (boxes: HitBox[]) => void,
  ) {
    this.getData = getData;
    this.getChart = getChart;
    this.getSeries = getSeries;
    this.setHitBoxes = setHitBoxes;
  }

  draw(target: {
    useMediaCoordinateSpace: (
      cb: (scope: {
        context: CanvasRenderingContext2D;
        mediaSize: { width: number; height: number };
      }) => void,
    ) => void;
  }): void {
    const data = this.getData();
    const chart = this.getChart();
    const series = this.getSeries();
    if (!data || !chart || !series || data.sessions.length === 0) {
      this.setHitBoxes([]);
      return;
    }

    const timeToX = createTimeToX(chart, series, data.barIntervalSec);
    if (!timeToX) {
      this.setHitBoxes([]);
      return;
    }

    const visibleRange = chart.timeScale().getVisibleLogicalRange();
    if (!visibleRange) {
      this.setHitBoxes([]);
      return;
    }

    const boxes: HitBox[] = [];

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const { width, height } = mediaSize;
      const { sessions, params, colors, precision } = data;
      const growRightToLeft = params.profileSide === "right";

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();

      for (const session of sessions) {
        if (session.isLive && !params.showDeveloping) continue;

        const startXRaw = timeToX(session.startSec);
        const endXRaw = timeToX(session.endSec);
        if (startXRaw === null || endXRaw === null) continue;

        const rawWidth = Math.max(8, endXRaw - startXRaw);
        const attachRightEdge =
          session.isLive && params.developingAnchor === "right_edge";

        const boxStartX = attachRightEdge ? width - rawWidth : startXRaw;
        const boxEndX = attachRightEdge ? width : startXRaw + rawWidth;
        const sessionWidth = boxEndX - boxStartX;

        if (!attachRightEdge && (boxEndX < -40 || boxStartX > width + 40)) {
          continue;
        }

        // Session start hairline divider (kept on actual session open when attached to session)
        if (!attachRightEdge) {
          ctx.strokeStyle = colors.divider;
          ctx.lineWidth = 1;
          ctx.beginPath();
          const divX = Math.round(boxStartX) + 0.5;
          ctx.moveTo(divX, 0);
          ctx.lineTo(divX, height);
          ctx.stroke();
        }

        // Value area: lines only (no background fill)
        if (params.showValueArea) {
          const yVah = series.priceToCoordinate(session.vahPrice + session.rowStep);
          const yVal = series.priceToCoordinate(session.valPrice);
          ctx.strokeStyle = colors.vaLine;
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          if (yVah !== null) {
            const lineY = Math.round(yVah) + 0.5;
            ctx.beginPath();
            ctx.moveTo(boxStartX, lineY);
            ctx.lineTo(boxEndX, lineY);
            ctx.stroke();
          }
          if (yVal !== null) {
            const lineY = Math.round(yVal) + 0.5;
            ctx.beginPath();
            ctx.moveTo(boxStartX, lineY);
            ctx.lineTo(boxEndX, lineY);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }

        // Initial Balance (A & B) vertical bar on profile origin edge
        if (params.showIb && session.ibHigh !== null && session.ibLow !== null) {
          const yIbHigh = series.priceToCoordinate(session.ibHigh);
          const yIbLow = series.priceToCoordinate(session.ibLow);
          if (yIbHigh !== null && yIbLow !== null) {
            ctx.fillStyle = colors.ib;
            const ibX = growRightToLeft ? boxEndX - 3 : boxStartX + 1;
            ctx.fillRect(
              ibX,
              Math.min(yIbHigh, yIbLow),
              2,
              Math.max(1, Math.abs(yIbLow - yIbHigh)),
            );
          }
        }

        // Compute cell dimensions for auto letter-vs-block LOD
        const sampleLow = series.priceToCoordinate(session.rows[0].price);
        const sampleHigh = series.priceToCoordinate(
          session.rows[0].price + session.rowStep,
        );
        const rowPx =
          sampleLow !== null && sampleHigh !== null
            ? Math.max(1, Math.abs(sampleLow - sampleHigh))
            : 4;

        const maxCols =
          params.mode === "split" ? 48 : Math.max(1, session.maxRowCount);
        const usableWidth = Math.max(4, sessionWidth - 8);
        const stepX =
          params.mode === "split"
            ? usableWidth / 48
            : Math.min(11, usableWidth / maxCols);

        const drawLetters =
          rowPx >= LETTER_MIN_HEIGHT_PX && stepX >= LETTER_MIN_STEP_PX;

        if (drawLetters) {
          const fontSize = Math.max(
            8,
            Math.min(11, Math.floor(Math.min(rowPx, stepX * 1.3))),
          );
          ctx.font = `${fontSize}px ${MONO_FONT_FAMILY}`;
          ctx.textBaseline = "middle";
          ctx.textAlign = "center";
        }

        const originX = growRightToLeft ? boxEndX - 5 : boxStartX + 5;

        for (const row of session.rows) {
          const yBottom = series.priceToCoordinate(row.price);
          const yTop = series.priceToCoordinate(row.price + session.rowStep);
          if (yBottom === null || yTop === null) continue;

          const top = Math.min(yTop, yBottom);
          const h = Math.max(1, Math.abs(yBottom - yTop));
          if (top + h < 0 || top > height) continue;

          const isSingle = params.showSinglePrints && row.isSinglePrint;
          const isPocRow = params.showPoc && row.isPoc;
          const rowSpanCols = params.mode === "split" ? 48 : row.count;
          const rowWidth = Math.max(4, rowSpanCols * stepX);
          const rowLeft = growRightToLeft ? originX - rowWidth : originX;

          if (isPocRow) {
            ctx.fillStyle = colors.pocBg;
            ctx.fillRect(rowLeft - 1, top, rowWidth + 2, h);
          } else if (isSingle) {
            ctx.fillStyle = colors.singlePrint;
            ctx.fillRect(boxStartX + 4, top, Math.max(4, sessionWidth - 8), h);
          }

          if (drawLetters) {
            const boxW = Math.max(1, stepX - 1);
            const boxH = Math.max(1, h - 1);
            const boxY = top + 0.5;
            const cy = top + h / 2;
            const useHeatBg = params.showLetterBg;
            const fallbackTextColor = isPocRow
              ? colors.poc
              : row.isVa
                ? colors.letterPrimary
                : colors.letterMuted;

            for (let i = 0; i < row.letters.length; i += 1) {
              const periodIdx = row.periodIndices[i];
              const colIdx = params.mode === "split" ? periodIdx : i;
              const bx = growRightToLeft
                ? originX - (colIdx + 1) * stepX + 0.5
                : originX + colIdx * stepX + 0.5;
              if (bx + boxW < -10 || bx > width + 10) continue;

              if (useHeatBg) {
                const slot = periodIdx < 0 ? 0 : periodIdx > 47 ? 47 : periodIdx;
                ctx.fillStyle = colors.heatBg[slot];
                ctx.fillRect(bx, boxY, boxW, boxH);
                ctx.fillStyle = colors.heatText[slot];
              } else {
                ctx.fillStyle = fallbackTextColor;
              }
              ctx.fillText(row.letters[i], bx + boxW / 2, cy);
            }
          } else {
            const boxW = Math.max(1, stepX - 1);
            const boxH = Math.max(1, h - 1);
            const boxY = top + 0.5;

            if (params.showLetterBg) {
              for (let i = 0; i < row.periodIndices.length; i += 1) {
                const periodIdx = row.periodIndices[i];
                const colIdx = params.mode === "split" ? periodIdx : i;
                const bx = growRightToLeft
                  ? originX - (colIdx + 1) * stepX + 0.5
                  : originX + colIdx * stepX + 0.5;
                if (bx + boxW < -10 || bx > width + 10) continue;
                const slot = periodIdx < 0 ? 0 : periodIdx > 47 ? 47 : periodIdx;
                ctx.fillStyle = colors.heatBg[slot];
                ctx.fillRect(bx, boxY, boxW, boxH);
              }
            } else {
              ctx.fillStyle = isPocRow
                ? colors.poc
                : row.isVa
                  ? colors.blockVa
                  : colors.blockOut;

              if (params.mode === "split") {
                const bw = Math.max(1, stepX - 0.5);
                for (let i = 0; i < row.periodIndices.length; i += 1) {
                  const bx = growRightToLeft
                    ? originX - (row.periodIndices[i] + 1) * stepX
                    : originX + row.periodIndices[i] * stepX;
                  ctx.fillRect(bx, boxY, bw, boxH);
                }
              } else {
                const bw = Math.max(2, row.count * stepX);
                const bx = growRightToLeft ? originX - bw : originX;
                ctx.fillRect(bx, boxY, bw, boxH);
              }
            }
          }

          boxes.push({
            x1: rowLeft - 1,
            x2: rowLeft + rowWidth + 1,
            y1: top,
            y2: top + h,
            session,
            row,
          });
        }

        // POC line
        if (params.showPoc) {
          const yPoc = series.priceToCoordinate(
            session.pocPrice + session.rowStep / 2,
          );
          if (yPoc !== null) {
            const lineY = Math.round(yPoc) + 0.5;
            const endLineX = params.extendPoc ? width : boxEndX;
            ctx.strokeStyle = colors.poc;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(boxStartX, lineY);
            ctx.lineTo(endLineX, lineY);
            ctx.stroke();

            if (sessionWidth >= 100) {
              ctx.font = `10px ${MONO_FONT_FAMILY}`;
              ctx.fillStyle = colors.poc;
              ctx.textAlign = growRightToLeft ? "left" : "right";
              ctx.textBaseline = "bottom";
              const labelX = growRightToLeft
                ? Math.max(4, boxStartX + 4)
                : Math.min(width - 6, boxEndX - 4);
              ctx.fillText(
                `POC ${session.pocPrice.toFixed(precision)}`,
                labelX,
                lineY - 2,
              );
            }
          }
        }
      }

      ctx.restore();
      void (visibleRange.from as Logical);
    });

    this.setHitBoxes(boxes);
  }
}

class TpoPaneView implements IPrimitivePaneView {
  private readonly rendererImpl: TpoPaneRenderer;

  constructor(rendererImpl: TpoPaneRenderer) {
    this.rendererImpl = rendererImpl;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "bottom";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class TpoPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Candlestick"> | null = null;
  private requestUpdate: (() => void) | null = null;
  private data: TpoPrimitiveData | null = null;
  private hitBoxes: HitBox[] = [];
  private readonly paneView: TpoPaneView;

  constructor() {
    const renderer = new TpoPaneRenderer(
      () => this.data,
      () => this.chart,
      () => this.series,
      (boxes) => {
        this.hitBoxes = boxes;
      },
    );
    this.paneView = new TpoPaneView(renderer);
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi;
    this.series = param.series as ISeriesApi<"Candlestick">;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
    this.hitBoxes = [];
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  setData(next: TpoPrimitiveData | null): void {
    this.data = next;
    this.requestUpdate?.();
  }

  hitTestRow(x: number, y: number): TpoHitResult | null {
    for (let i = this.hitBoxes.length - 1; i >= 0; i -= 1) {
      const box = this.hitBoxes[i];
      if (x >= box.x1 && x <= box.x2 && y >= box.y1 && y <= box.y2) {
        return { session: box.session, row: box.row };
      }
    }
    return null;
  }
}
