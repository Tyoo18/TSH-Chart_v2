import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import {
  FOOTPRINT_LOD_THRESHOLDS,
  formatCompactUsd,
  type FootprintBar,
  type FootprintLevel,
  type FootprintMode,
  type FootprintParams,
} from "./types";

export interface ResolvedFootprintColors {
  isLight: boolean;
  bid: string;
  ask: string;
  bidText: string;
  askText: string;
  bidFillMaxAlpha: number;
  askFillMaxAlpha: number;
  imbalanceBid: string;
  imbalanceAsk: string;
  poc: string;
  absBull: string;
  absBear: string;
  cellBacking: string;
  textPrimary: string;
  textMuted: string;
  surface: string;
  border: string;
  highlight: string;
  candleUp: string;
  candleDown: string;
}

export interface FootprintHitResult {
  bar: FootprintBar;
  level: FootprintLevel | null;
}

interface CellHitBox {
  bar: FootprintBar;
  level: FootprintLevel;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

interface BarHitBox {
  bar: FootprintBar;
  x1: number;
  x2: number;
}

interface FootprintPrimitiveSnapshot {
  bars: readonly FootprintBar[];
  mode: FootprintMode;
  showPoc: boolean;
  showImbalances: boolean;
  highlightAbsorption: boolean;
  colors: ResolvedFootprintColors;
}

const MONO_FONT = "ui-monospace, SFMono-Regular, Menlo, monospace";

function readCssVar(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

function parseRgb(color: string): [number, number, number] | null {
  const trimmed = color.trim();
  if (trimmed.startsWith("#")) {
    const clean = trimmed.slice(1);
    if (clean.length === 3) {
      const r = parseInt(clean[0] + clean[0], 16);
      const g = parseInt(clean[1] + clean[1], 16);
      const b = parseInt(clean[2] + clean[2], 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return [r, g, b];
      }
      return null;
    }
    if (clean.length === 6) {
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return [r, g, b];
      }
      return null;
    }
  }
  const m = trimmed.match(
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*[\d.]+)?\s*\)$/i,
  );
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function colorWithAlpha(color: string, alpha: number): string {
  const rgb = parseRgb(color);
  if (!rgb) return color;
  const clamped = Math.min(1, Math.max(0, alpha));
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamped.toFixed(3)})`;
}

function isLightColor(color: string): boolean {
  const rgb = parseRgb(color);
  if (!rgb) return false;
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 150;
}

export function resolveFootprintColors(
  params: FootprintParams,
): ResolvedFootprintColors {
  const canvasBg = readCssVar("--tsh-canvas", "#09090b");
  const isLight = isLightColor(canvasBg);
  const surface = readCssVar("--tsh-surface", isLight ? "#fafafa" : "#0c0c0e");
  const border = readCssVar("--tsh-border", isLight ? "#e4e4e7" : "#27272a");
  const textPrimary = readCssVar(
    "--tsh-text-primary",
    isLight ? "#18181b" : "#f4f4f5",
  );
  const textMuted = readCssVar("--tsh-text-muted", "#71717a");
  const highlight = readCssVar(
    "--tsh-highlight",
    isLight ? "#b45309" : "#d97706",
  );

  let ask = isLight ? "#18181b" : "#e4e4e7";
  let bid = "#71717a";
  let askText = isLight ? "#09090b" : "#f4f4f5";
  let bidText = isLight ? "#52525b" : "#a1a1aa";
  let poc = highlight;
  let imbalanceAsk = highlight;
  let imbalanceBid = highlight;
  let absBull = ask;
  let absBear = bid;
  let askFillMaxAlpha = isLight
    ? params.cellOpacity * 0.24
    : params.cellOpacity * 0.32;
  let bidFillMaxAlpha = isLight
    ? params.cellOpacity * 0.2
    : params.cellOpacity * 0.42;

  if (params.palettePreset === "classic") {
    ask = isLight ? "#16a34a" : "#22c55e";
    bid = isLight ? "#dc2626" : "#ef4444";
    askText = isLight ? "#14532d" : "#dcfce7";
    bidText = isLight ? "#7f1d1d" : "#fee2e2";
    imbalanceAsk = isLight ? "#15803d" : "#4ade80";
    imbalanceBid = isLight ? "#b91c1c" : "#f87171";
    absBull = ask;
    absBear = bid;
    askFillMaxAlpha = params.cellOpacity * 0.6;
    bidFillMaxAlpha = params.cellOpacity * 0.6;
  } else if (params.palettePreset === "terminal") {
    ask = isLight ? "#16a34a" : "#4ade80";
    bid = isLight ? "#9333ea" : "#c084fc";
    askText = isLight ? "#14532d" : "#dcfce7";
    bidText = isLight ? "#581c87" : "#f3e8ff";
    imbalanceAsk = ask;
    imbalanceBid = bid;
    absBull = ask;
    absBear = bid;
    askFillMaxAlpha = params.cellOpacity * 0.56;
    bidFillMaxAlpha = params.cellOpacity * 0.56;
  } else if (params.palettePreset === "custom") {
    ask = params.askColor;
    bid = params.bidColor;
    poc = params.pocColor;
    askText = textPrimary;
    bidText = textPrimary;
    imbalanceAsk = ask;
    imbalanceBid = bid;
    absBull = ask;
    absBear = bid;
    askFillMaxAlpha = params.cellOpacity * 0.58;
    bidFillMaxAlpha = params.cellOpacity * 0.58;
  }

  return {
    isLight,
    bid,
    ask,
    bidText,
    askText,
    bidFillMaxAlpha,
    askFillMaxAlpha,
    imbalanceBid,
    imbalanceAsk,
    poc,
    absBull,
    absBear,
    cellBacking: colorWithAlpha(surface, isLight ? 0.9 : 0.84),
    textPrimary,
    textMuted,
    surface,
    border,
    highlight,
    candleUp: isLight ? "#18181b" : "#e4e4e7",
    candleDown: isLight ? "#71717a" : "#52525b",
  };
}

function formatCellUsd(
  value: number,
  tight: boolean,
  withSign = false,
): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  if (!tight) return formatCompactUsd(value, withSign);

  const sign = value < 0 ? "-" : withSign && value > 0 ? "+" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${sign}${Math.round(abs / 1_000_000_000)}B`;
  if (abs >= 1_000_000) {
    const v = abs / 1_000_000;
    return `${sign}${v >= 10 ? Math.round(v) : v.toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    const v = abs / 1_000;
    return `${sign}${v >= 10 ? Math.round(v) : v.toFixed(v < 1 ? 1 : 0)}K`;
  }
  return `${sign}${Math.round(abs)}`;
}

function getRowBounds(
  series: ISeriesApi<"Candlestick">,
  lvl: FootprintLevel,
): { y1: number; y2: number; h: number } | null {
  const yHigh = series.priceToCoordinate(lvl.priceHigh);
  const yLow = series.priceToCoordinate(lvl.priceLow);
  if (yHigh === null || yLow === null) return null;
  const y1 = Math.min(yHigh, yLow);
  const y2 = Math.max(yHigh, yLow);
  return { y1, y2, h: Math.max(1, y2 - y1) };
}

function drawCandleSpine(
  ctx: CanvasRenderingContext2D,
  series: ISeriesApi<"Candlestick">,
  bar: FootprintBar,
  x: number,
  width: number,
  colors: ResolvedFootprintColors,
): void {
  const yOpen = series.priceToCoordinate(bar.open);
  const yClose = series.priceToCoordinate(bar.close);
  if (yOpen === null || yClose === null) return;
  const top = Math.min(yOpen, yClose);
  const height = Math.max(2, Math.abs(yClose - yOpen));
  ctx.fillStyle = bar.close >= bar.open ? colors.candleUp : colors.candleDown;
  ctx.fillRect(x, top, width, height);
}

function drawAbsorptionAccent(
  ctx: CanvasRenderingContext2D,
  side: "bull" | "bear",
  x1: number,
  x2: number,
  y1: number,
  y2: number,
  colors: ResolvedFootprintColors,
): void {
  const color = side === "bull" ? colors.absBull : colors.absBear;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (side === "bull") {
    ctx.moveTo(x1, y2 - 0.75);
    ctx.lineTo(x2, y2 - 0.75);
    ctx.stroke();
    ctx.fillRect(x1 - 3, y2 - 3.5, 2.5, 3);
  } else {
    ctx.moveTo(x1, y1 + 0.75);
    ctx.lineTo(x2, y1 + 0.75);
    ctx.stroke();
    ctx.fillRect(x2 + 0.5, y1 + 0.5, 2.5, 3);
  }
  ctx.restore();
}

function drawPocOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  isLiveBar: boolean,
  colors: ResolvedFootprintColors,
): void {
  ctx.save();
  ctx.strokeStyle = colors.poc;
  ctx.lineWidth = 1.25;
  if (isLiveBar) ctx.setLineDash([2, 2]);
  ctx.strokeRect(x + 0.5, y + 0.5, Math.max(1, w - 1), Math.max(1, h - 1));
  ctx.restore();
}

class FootprintPaneRenderer implements IPrimitivePaneRenderer {
  private readonly getChart: () => IChartApi;
  private readonly getSeries: () => ISeriesApi<"Candlestick">;
  private readonly getSnapshot: () => FootprintPrimitiveSnapshot;
  private readonly setHitBoxes: (
    cells: CellHitBox[],
    bars: BarHitBox[],
  ) => void;

  constructor(
    getChart: () => IChartApi,
    getSeries: () => ISeriesApi<"Candlestick">,
    getSnapshot: () => FootprintPrimitiveSnapshot,
    setHitBoxes: (cells: CellHitBox[], bars: BarHitBox[]) => void,
  ) {
    this.getChart = getChart;
    this.getSeries = getSeries;
    this.getSnapshot = getSnapshot;
    this.setHitBoxes = setHitBoxes;
  }

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    const snap = this.getSnapshot();
    const chart = this.getChart();
    const series = this.getSeries();
    const ts = chart.timeScale();
    const barSpacing = ts.options().barSpacing || 6;
    const visRange = ts.getVisibleRange();
    const visFrom = typeof visRange?.from === "number" ? visRange.from : null;
    const visTo = typeof visRange?.to === "number" ? visRange.to : null;

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const cellBoxes: CellHitBox[] = [];
      const barBoxes: BarHitBox[] = [];
      if (snap.bars.length === 0) {
        this.setHitBoxes(cellBoxes, barBoxes);
        return;
      }

      const { colors } = snap;
      const useFullBidAsk =
        snap.mode === "bid_ask" &&
        barSpacing >= FOOTPRINT_LOD_THRESHOLDS.fullTextBarSpacing;
      const useFullDelta =
        snap.mode === "delta" &&
        barSpacing >= FOOTPRINT_LOD_THRESHOLDS.deltaTextBarSpacing;
      const useProfileLod =
        !useFullBidAsk &&
        !useFullDelta &&
        barSpacing >= FOOTPRINT_LOD_THRESHOLDS.minProfileBarSpacing;

      const slotW = Math.max(2, Math.min(barSpacing * 0.92, barSpacing - 3));
      const halfSlot = slotW * 0.5;

      context.save();
      context.beginPath();
      context.rect(0, 0, mediaSize.width, mediaSize.height);
      context.clip();

      for (let i = 0; i < snap.bars.length; i += 1) {
        const bar = snap.bars[i];
        if (!bar.hasData || bar.levels.length === 0) continue;
        if (visFrom !== null && bar.barTime < visFrom - 3600) continue;
        if (visTo !== null && bar.barTime > visTo + 3600) continue;

        const xCenter = ts.timeToCoordinate(bar.barTime as Time);
        if (xCenter === null) continue;
        if (
          xCenter + halfSlot < -4 ||
          xCenter - halfSlot > mediaSize.width + 4
        ) {
          continue;
        }

        const xLeft = xCenter - halfSlot;
        const xRight = xCenter + halfSlot;
        barBoxes.push({ bar, x1: xLeft, x2: xRight });

        // Ultra zoom-out LOD: render just a thin POC tick per bar
        if (!useFullBidAsk && !useFullDelta && !useProfileLod) {
          if (snap.showPoc && bar.pocPrice !== null) {
            const yPoc = series.priceToCoordinate(bar.pocPrice);
            if (yPoc !== null) {
              context.fillStyle = colors.poc;
              context.fillRect(xLeft, yPoc - 0.75, slotW, 1.5);
            }
          }
          continue;
        }

        if (useFullBidAsk) {
          this.drawBidAskBar(
            context,
            series,
            bar,
            xLeft,
            xRight,
            snap,
            cellBoxes,
          );
        } else if (useFullDelta) {
          this.drawDeltaBar(
            context,
            series,
            bar,
            xLeft,
            xRight,
            snap,
            cellBoxes,
          );
        } else {
          this.drawProfileBar(
            context,
            series,
            bar,
            xLeft,
            xRight,
            barSpacing,
            snap,
            cellBoxes,
          );
        }
      }

      context.restore();
      this.setHitBoxes(cellBoxes, barBoxes);
    });
  }

  private drawBidAskBar(
    ctx: CanvasRenderingContext2D,
    series: ISeriesApi<"Candlestick">,
    bar: FootprintBar,
    xLeft: number,
    xRight: number,
    snap: FootprintPrimitiveSnapshot,
    cellBoxes: CellHitBox[],
  ): void {
    const { colors } = snap;
    drawCandleSpine(ctx, series, bar, xLeft, 2.5, colors);

    const cellX1 = xLeft + 4;
    const cellX2 = xRight;
    const cellW = cellX2 - cellX1;
    const midX = cellX1 + cellW * 0.5;
    const halfW = cellW * 0.5 - 1;
    const maxVol = Math.max(1, bar.maxLevelVolume);
    const tightText = halfW < 30;

    let pocBox: { y1: number; h: number } | null = null;

    for (let j = 0; j < bar.levels.length; j += 1) {
      const lvl = bar.levels[j];
      const bounds = getRowBounds(series, lvl);
      if (!bounds) continue;
      const { y1, y2, h } = bounds;
      const drawH = h >= 3 ? h - 1 : h;

      ctx.fillStyle = colors.cellBacking;
      ctx.fillRect(cellX1, y1, cellW, drawH);

      if (lvl.sellNotional > 0) {
        const ratio = Math.min(1, lvl.sellNotional / maxVol);
        ctx.fillStyle = colorWithAlpha(
          colors.bid,
          Math.max(0.05, ratio * colors.bidFillMaxAlpha),
        );
        ctx.fillRect(cellX1, y1, halfW, drawH);
      }

      if (lvl.buyNotional > 0) {
        const ratio = Math.min(1, lvl.buyNotional / maxVol);
        ctx.fillStyle = colorWithAlpha(
          colors.ask,
          Math.max(0.05, ratio * colors.askFillMaxAlpha),
        );
        ctx.fillRect(midX + 1, y1, halfW, drawH);
      }

      if (snap.showImbalances) {
        if (lvl.sellImbalance) {
          ctx.fillStyle = colors.imbalanceBid;
          ctx.fillRect(cellX1, y1, 2, drawH);
        }
        if (lvl.buyImbalance) {
          ctx.fillStyle = colors.imbalanceAsk;
          ctx.fillRect(cellX2 - 2, y1, 2, drawH);
        }
      }

      if (h >= 9 && halfW >= 20) {
        const fontSize =
          h >= 15 && halfW >= 32 ? 10 : h >= 12 && halfW >= 25 ? 9 : 8;
        const yText = y1 + drawH * 0.5;
        ctx.textBaseline = "middle";

        const sellBold = snap.showImbalances && lvl.sellImbalance;
        ctx.font = `${sellBold ? 700 : 400} ${fontSize}px ${MONO_FONT}`;
        ctx.textAlign = "right";
        ctx.fillStyle =
          lvl.sellNotional === 0
            ? colorWithAlpha(colors.textMuted, 0.5)
            : sellBold
              ? colors.imbalanceBid
              : colors.bidText;
        ctx.fillText(
          formatCellUsd(lvl.sellNotional, tightText),
          midX - 2.5,
          yText,
        );

        const buyBold = snap.showImbalances && lvl.buyImbalance;
        ctx.font = `${buyBold ? 700 : 400} ${fontSize}px ${MONO_FONT}`;
        ctx.textAlign = "left";
        ctx.fillStyle =
          lvl.buyNotional === 0
            ? colorWithAlpha(colors.textMuted, 0.5)
            : buyBold
              ? colors.imbalanceAsk
              : colors.askText;
        ctx.fillText(
          formatCellUsd(lvl.buyNotional, tightText),
          midX + 3,
          yText,
        );
      }

      if (snap.highlightAbsorption && lvl.absorptionSide !== null) {
        drawAbsorptionAccent(
          ctx,
          lvl.absorptionSide,
          cellX1,
          cellX2,
          y1,
          y1 + drawH,
          colors,
        );
      }
      if (snap.showPoc && lvl.isPoc) {
        pocBox = { y1, h: drawH };
      }

      cellBoxes.push({ bar, level: lvl, x1: cellX1, x2: cellX2, y1, y2 });
    }

    ctx.fillStyle = colorWithAlpha(colors.border, 0.9);
    if (bar.levels.length > 0) {
      const topBounds = getRowBounds(series, bar.levels[0]);
      const botBounds = getRowBounds(series, bar.levels[bar.levels.length - 1]);
      if (topBounds && botBounds) {
        ctx.fillRect(midX, topBounds.y1, 1, botBounds.y2 - topBounds.y1);
      }
    }

    if (pocBox) {
      drawPocOutline(
        ctx,
        cellX1,
        pocBox.y1,
        cellW,
        pocBox.h,
        bar.isLiveBar,
        colors,
      );
    }
  }

  private drawDeltaBar(
    ctx: CanvasRenderingContext2D,
    series: ISeriesApi<"Candlestick">,
    bar: FootprintBar,
    xLeft: number,
    xRight: number,
    snap: FootprintPrimitiveSnapshot,
    cellBoxes: CellHitBox[],
  ): void {
    const { colors } = snap;
    drawCandleSpine(ctx, series, bar, xLeft, 2.5, colors);

    const cellX1 = xLeft + 4;
    const cellX2 = xRight;
    const cellW = cellX2 - cellX1;
    const maxAbs = Math.max(1, bar.maxLevelAbsDelta);
    const tightText = cellW < 38;

    let pocBox: { y1: number; h: number } | null = null;

    for (let j = 0; j < bar.levels.length; j += 1) {
      const lvl = bar.levels[j];
      const bounds = getRowBounds(series, lvl);
      if (!bounds) continue;
      const { y1, y2, h } = bounds;
      const drawH = h >= 3 ? h - 1 : h;

      ctx.fillStyle = colors.cellBacking;
      ctx.fillRect(cellX1, y1, cellW, drawH);

      const isPos = lvl.deltaNotional >= 0;
      const ratio = Math.min(1, Math.abs(lvl.deltaNotional) / maxAbs);
      const fillColor = isPos ? colors.ask : colors.bid;
      const fillAlpha = Math.max(
        0.08,
        ratio * (isPos ? colors.askFillMaxAlpha : colors.bidFillMaxAlpha),
      );
      ctx.fillStyle = colorWithAlpha(fillColor, fillAlpha);
      ctx.fillRect(cellX1, y1, cellW * ratio, drawH);

      if (h >= 9 && cellW >= 24) {
        const fontSize = h >= 14 && cellW >= 44 ? 10 : h >= 11 ? 9 : 8;
        ctx.font = `${lvl.isPoc ? 700 : 400} ${fontSize}px ${MONO_FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle =
          lvl.deltaNotional === 0
            ? colors.textMuted
            : isPos
              ? colors.askText
              : colors.bidText;
        ctx.fillText(
          formatCellUsd(lvl.deltaNotional, tightText, true),
          cellX1 + cellW * 0.5,
          y1 + drawH * 0.5,
        );
      }

      if (snap.highlightAbsorption && lvl.absorptionSide !== null) {
        drawAbsorptionAccent(
          ctx,
          lvl.absorptionSide,
          cellX1,
          cellX2,
          y1,
          y1 + drawH,
          colors,
        );
      }
      if (snap.showPoc && lvl.isPoc) {
        pocBox = { y1, h: drawH };
      }

      cellBoxes.push({ bar, level: lvl, x1: cellX1, x2: cellX2, y1, y2 });
    }

    if (pocBox) {
      drawPocOutline(
        ctx,
        cellX1,
        pocBox.y1,
        cellW,
        pocBox.h,
        bar.isLiveBar,
        colors,
      );
    }
  }

  private drawProfileBar(
    ctx: CanvasRenderingContext2D,
    series: ISeriesApi<"Candlestick">,
    bar: FootprintBar,
    xLeft: number,
    xRight: number,
    barSpacing: number,
    snap: FootprintPrimitiveSnapshot,
    cellBoxes: CellHitBox[],
  ): void {
    const { colors } = snap;
    const width = xRight - xLeft;
    const maxVol = Math.max(1, bar.maxLevelVolume);
    const maxAbsDelta = Math.max(1, bar.maxLevelAbsDelta);
    const showText = snap.mode === "profile" && barSpacing >= 44;
    const isDeltaMode = snap.mode === "delta";
    const midX = xLeft + width * 0.5;
    let pocBox: { y1: number; h: number } | null = null;

    if (barSpacing >= 18) {
      drawCandleSpine(ctx, series, bar, xLeft, 2, colors);
    }
    const px1 = barSpacing >= 18 ? xLeft + 3 : xLeft;
    const pw = Math.max(2, xRight - px1);

    for (let j = 0; j < bar.levels.length; j += 1) {
      const lvl = bar.levels[j];
      const bounds = getRowBounds(series, lvl);
      if (!bounds) continue;
      const { y1, y2, h } = bounds;
      const drawH = h >= 3 ? h - 1 : h;

      if (isDeltaMode) {
        const ratio = Math.min(1, Math.abs(lvl.deltaNotional) / maxAbsDelta);
        const halfW = pw * 0.5;
        const barW = Math.max(1, ratio * halfW);
        ctx.fillStyle = colorWithAlpha(
          lvl.deltaNotional >= 0 ? colors.ask : colors.bid,
          0.52,
        );
        if (lvl.deltaNotional >= 0) {
          ctx.fillRect(midX, y1, barW, drawH);
        } else {
          ctx.fillRect(midX - barW, y1, barW, drawH);
        }
      } else {
        const totalRatio = Math.min(1, lvl.totalNotional / maxVol);
        const totalW = Math.max(1, totalRatio * pw);
        const sellFrac =
          lvl.totalNotional > 0 ? lvl.sellNotional / lvl.totalNotional : 0.5;
        const sellW = totalW * sellFrac;
        const buyW = totalW - sellW;

        if (sellW > 0) {
          ctx.fillStyle = colorWithAlpha(colors.bid, 0.45);
          ctx.fillRect(px1, y1, sellW, drawH);
        }
        if (buyW > 0) {
          ctx.fillStyle = colorWithAlpha(colors.ask, 0.45);
          ctx.fillRect(px1 + sellW, y1, buyW, drawH);
        }

        if (showText && h >= 10 && pw >= 36) {
          ctx.font = `400 ${h >= 13 ? 9 : 8}px ${MONO_FONT}`;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillStyle = colors.textPrimary;
          ctx.fillText(
            formatCellUsd(lvl.totalNotional, true),
            px1 + 2,
            y1 + drawH * 0.5,
          );
        }
      }

      if (snap.showImbalances && pw >= 10) {
        if (lvl.sellImbalance) {
          ctx.fillStyle = colors.imbalanceBid;
          ctx.fillRect(px1, y1, 1.5, drawH);
        }
        if (lvl.buyImbalance) {
          ctx.fillStyle = colors.imbalanceAsk;
          ctx.fillRect(xRight - 1.5, y1, 1.5, drawH);
        }
      }

      if (snap.highlightAbsorption && lvl.absorptionSide !== null && pw >= 8) {
        drawAbsorptionAccent(
          ctx,
          lvl.absorptionSide,
          px1,
          xRight,
          y1,
          y1 + drawH,
          colors,
        );
      }
      if (snap.showPoc && lvl.isPoc) {
        pocBox = { y1, h: drawH };
      }

      cellBoxes.push({ bar, level: lvl, x1: px1, x2: xRight, y1, y2 });
    }

    if (pocBox) {
      drawPocOutline(ctx, px1, pocBox.y1, pw, pocBox.h, bar.isLiveBar, colors);
    }
  }
}

class FootprintPaneView implements IPrimitivePaneView {
  private readonly rendererImpl: FootprintPaneRenderer;

  constructor(renderer: FootprintPaneRenderer) {
    this.rendererImpl = renderer;
  }

  zOrder(): "top" {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class FootprintPrimitive implements ISeriesPrimitive<Time> {
  private readonly views: readonly IPrimitivePaneView[];
  private requestUpdateFn?: () => void;
  private snapshot: FootprintPrimitiveSnapshot;
  private cellBoxes: CellHitBox[] = [];
  private barBoxes: BarHitBox[] = [];

  constructor(
    chart: IChartApi,
    series: ISeriesApi<"Candlestick">,
    initial: FootprintPrimitiveSnapshot,
  ) {
    this.snapshot = initial;
    const renderer = new FootprintPaneRenderer(
      () => chart,
      () => series,
      () => this.snapshot,
      (cells, bars) => {
        this.cellBoxes = cells;
        this.barBoxes = bars;
      },
    );
    this.views = [new FootprintPaneView(renderer)];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.requestUpdateFn = param.requestUpdate;
  }

  detached(): void {
    this.requestUpdateFn = undefined;
    this.cellBoxes = [];
    this.barBoxes = [];
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  update(next: FootprintPrimitiveSnapshot): void {
    this.snapshot = next;
    this.requestUpdateFn?.();
  }

  findCellAt(x: number, y: number): FootprintHitResult | null {
    for (let i = this.cellBoxes.length - 1; i >= 0; i -= 1) {
      const box = this.cellBoxes[i];
      if (x >= box.x1 && x <= box.x2 && y >= box.y1 && y <= box.y2) {
        return { bar: box.bar, level: box.level };
      }
    }
    for (let i = this.barBoxes.length - 1; i >= 0; i -= 1) {
      const box = this.barBoxes[i];
      if (x >= box.x1 && x <= box.x2) {
        return { bar: box.bar, level: null };
      }
    }
    return null;
  }
}
