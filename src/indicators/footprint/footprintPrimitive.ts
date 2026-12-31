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
  type StackedImbalanceZone,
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
  stackedZones: readonly StackedImbalanceZone[];
  mode: FootprintMode;
  showCandleOverlay: boolean;
  showPoc: boolean;
  showImbalances: boolean;
  showStackedImbalances: boolean;
  highlightAbsorption: boolean;
  hideBaseCandles: boolean;
  pinnedBarTime: number | null;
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
    isLight ? "#b45309" : "#f59e0b",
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
    ask = readCssVar("--tsh-buy", isLight ? "#15803d" : "#22e55c");
    bid = readCssVar("--tsh-sell", isLight ? "#a21caf" : "#d946ef");
    askText = readCssVar("--tsh-buy-text", isLight ? "#126c33" : "#22e55c");
    bidText = readCssVar("--tsh-sell-text", isLight ? "#951aa1" : "#d946ef");
    imbalanceAsk = askText;
    imbalanceBid = bidText;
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

function drawCandleStick(
  ctx: CanvasRenderingContext2D,
  series: ISeriesApi<"Candlestick">,
  bar: FootprintBar,
  xCenter: number,
  bodyW: number,
  colors: ResolvedFootprintColors,
): void {
  const yHigh = series.priceToCoordinate(bar.high);
  const yLow = series.priceToCoordinate(bar.low);
  const yOpen = series.priceToCoordinate(bar.open);
  const yClose = series.priceToCoordinate(bar.close);
  if (yHigh === null || yLow === null || yOpen === null || yClose === null) {
    return;
  }

  const color = bar.close >= bar.open ? colors.candleUp : colors.candleDown;
  ctx.fillStyle = color;

  const wickX = Math.round(xCenter) - 0.5;
  const wickTop = Math.min(yHigh, yLow);
  const wickH = Math.max(1, Math.abs(yLow - yHigh));
  ctx.fillRect(wickX, wickTop, 1, wickH);

  const bodyTop = Math.min(yOpen, yClose);
  const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
  ctx.fillRect(xCenter - bodyW * 0.5, bodyTop, bodyW, bodyH);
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

    const showModeBars =
      (snap.mode === "bid_ask" &&
        barSpacing >= FOOTPRINT_LOD_THRESHOLDS.bidAskMinBarSpacing) ||
      (snap.mode === "profile" &&
        barSpacing >= FOOTPRINT_LOD_THRESHOLDS.profileMinBarSpacing) ||
      (snap.mode === "delta" &&
        barSpacing >= FOOTPRINT_LOD_THRESHOLDS.deltaMinBarSpacing);

    const drawOverlay = snap.showCandleOverlay && showModeBars;

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const cellBoxes: CellHitBox[] = [];
      const barBoxes: BarHitBox[] = [];
      if (snap.bars.length === 0) {
        this.setHitBoxes(cellBoxes, barBoxes);
        return;
      }

      context.save();
      context.beginPath();
      context.rect(0, 0, mediaSize.width, mediaSize.height);
      context.clip();

      this.drawStackedZones(
        context,
        ts,
        series,
        mediaSize.width,
        barSpacing,
        visFrom,
        visTo,
        snap,
      );

      this.drawPinnedHighlight(
        context,
        ts,
        mediaSize.width,
        mediaSize.height,
        barSpacing,
        snap,
      );

      if (!drawOverlay && !snap.hideBaseCandles) {
        context.restore();
        this.setHitBoxes(cellBoxes, barBoxes);
        return;
      }

      const slotW = Math.max(4, Math.min(barSpacing * 0.94, barSpacing - 2));
      const halfSlot = slotW * 0.5;
      const fallbackBodyW = Math.max(
        2,
        Math.min(barSpacing * 0.72, barSpacing - 3),
      );

      for (let i = 0; i < snap.bars.length; i += 1) {
        const bar = snap.bars[i];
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

        // Preserve regular-width candles on bars without footprint data while base series is hidden
        if (!bar.hasData || bar.levels.length === 0) {
          if (snap.hideBaseCandles) {
            drawCandleStick(
              context,
              series,
              bar,
              xCenter,
              fallbackBodyW,
              snap.colors,
            );
          }
          continue;
        }

        if (!drawOverlay) continue;

        const xLeft = xCenter - halfSlot;
        const xRight = xCenter + halfSlot;
        barBoxes.push({ bar, x1: xLeft, x2: xRight });

        if (snap.mode === "bid_ask") {
          this.drawBidAskBar(
            context,
            series,
            bar,
            xCenter,
            xLeft,
            xRight,
            barSpacing,
            snap,
            cellBoxes,
          );
        } else if (snap.mode === "delta") {
          this.drawDeltaBar(
            context,
            series,
            bar,
            xLeft,
            xRight,
            barSpacing,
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

  private drawPinnedHighlight(
    ctx: CanvasRenderingContext2D,
    ts: ReturnType<IChartApi["timeScale"]>,
    width: number,
    height: number,
    barSpacing: number,
    snap: FootprintPrimitiveSnapshot,
  ): void {
    if (snap.pinnedBarTime === null) return;
    const xCenter = ts.timeToCoordinate(snap.pinnedBarTime as Time);
    if (xCenter === null) return;
    void barSpacing;
    if (xCenter < -1 || xCenter > width + 1) return;

    const lineX = Math.round(xCenter) + 0.5;
    ctx.save();
    ctx.strokeStyle = colorWithAlpha(snap.colors.highlight, 0.75);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lineX, 0);
    ctx.lineTo(lineX, height);
    ctx.stroke();
    ctx.restore();
  }

  private drawStackedZones(
    ctx: CanvasRenderingContext2D,
    ts: ReturnType<IChartApi["timeScale"]>,
    series: ISeriesApi<"Candlestick">,
    mediaWidth: number,
    barSpacing: number,
    visFrom: number | null,
    visTo: number | null,
    snap: FootprintPrimitiveSnapshot,
  ): void {
    if (
      !snap.showStackedImbalances ||
      !snap.showImbalances ||
      snap.stackedZones.length === 0 ||
      barSpacing < FOOTPRINT_LOD_THRESHOLDS.stackedZoneMinBarSpacing
    ) {
      return;
    }

    const { colors } = snap;
    for (let i = 0; i < snap.stackedZones.length; i += 1) {
      const zone = snap.stackedZones[i];
      if (zone.broken && barSpacing < 28) continue;

      if (visTo !== null && zone.barTime > visTo) continue;
      if (
        zone.broken &&
        zone.endBarTime !== null &&
        visFrom !== null &&
        zone.endBarTime < visFrom
      ) {
        continue;
      }

      const rawStart = ts.timeToCoordinate(zone.barTime as Time);
      let xStart =
        rawStart !== null
          ? rawStart
          : visFrom !== null && zone.barTime < visFrom
            ? 0
            : null;
      if (xStart === null) continue;

      let xEnd: number | null = mediaWidth;
      if (zone.broken && zone.endBarTime !== null) {
        const rawEnd = ts.timeToCoordinate(zone.endBarTime as Time);
        xEnd =
          rawEnd !== null
            ? rawEnd
            : visTo !== null && zone.endBarTime > visTo
              ? mediaWidth
              : null;
      }
      if (xEnd === null) continue;

      xStart = Math.max(0, xStart);
      xEnd = Math.min(mediaWidth, xEnd);
      const drawW = xEnd - xStart;
      if (drawW < 4) continue;

      const yTop = series.priceToCoordinate(zone.priceHigh);
      const yBot = series.priceToCoordinate(zone.priceLow);
      if (yTop === null || yBot === null) continue;
      const y1 = Math.min(yTop, yBot);
      const y2 = Math.max(yTop, yBot);
      const h = Math.max(2, y2 - y1);

      const baseColor =
        zone.side === "buy" ? colors.imbalanceAsk : colors.imbalanceBid;
      const fillAlpha = zone.broken ? 0.05 : colors.isLight ? 0.14 : 0.18;

      ctx.save();
      ctx.fillStyle = colorWithAlpha(baseColor, fillAlpha);
      ctx.fillRect(xStart, y1, drawW, h);

      if (!zone.broken && barSpacing >= 18 && drawW >= 34 && h >= 9) {
        ctx.font = `600 8px ${MONO_FONT}`;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = colorWithAlpha(baseColor, 0.88);
        ctx.fillText(
          `${zone.side === "buy" ? "B" : "S"}·${zone.count}x`,
          xEnd - 4,
          y1 + h * 0.5,
        );
      }
      ctx.restore();
    }
  }

  private drawBidAskBar(
    ctx: CanvasRenderingContext2D,
    series: ISeriesApi<"Candlestick">,
    bar: FootprintBar,
    xCenter: number,
    xLeft: number,
    xRight: number,
    barSpacing: number,
    snap: FootprintPrimitiveSnapshot,
    cellBoxes: CellHitBox[],
  ): void {
    const { colors } = snap;
    const spineW = barSpacing >= 62 ? 4 : 3;
    const wingGap = 1.5;
    const bidX1 = xLeft;
    const bidX2 = xCenter - spineW * 0.5 - wingGap;
    const askX1 = xCenter + spineW * 0.5 + wingGap;
    const askX2 = xRight;
    const wingW = Math.max(1, bidX2 - bidX1);
    const maxVol = Math.max(1, bar.maxLevelVolume);
    const tightText = wingW < 30;
    let pocBox: { y1: number; h: number } | null = null;

    for (let j = 0; j < bar.levels.length; j += 1) {
      const lvl = bar.levels[j];
      const bounds = getRowBounds(series, lvl);
      if (!bounds) continue;
      const { y1, y2, h } = bounds;
      const drawH = h >= 3 ? h - 1 : h;

      ctx.fillStyle = colors.cellBacking;
      ctx.fillRect(bidX1, y1, wingW, drawH);
      ctx.fillRect(askX1, y1, wingW, drawH);

      if (lvl.sellNotional > 0) {
        const ratio = Math.min(1, lvl.sellNotional / maxVol);
        const fillW = Math.max(1, ratio * wingW);
        ctx.fillStyle = colorWithAlpha(
          colors.bid,
          Math.max(0.08, ratio * colors.bidFillMaxAlpha),
        );
        ctx.fillRect(bidX2 - fillW, y1, fillW, drawH);
      }

      if (lvl.buyNotional > 0) {
        const ratio = Math.min(1, lvl.buyNotional / maxVol);
        const fillW = Math.max(1, ratio * wingW);
        ctx.fillStyle = colorWithAlpha(
          colors.ask,
          Math.max(0.08, ratio * colors.askFillMaxAlpha),
        );
        ctx.fillRect(askX1, y1, fillW, drawH);
      }

      if (snap.showImbalances) {
        if (lvl.sellImbalance) {
          ctx.fillStyle = colors.imbalanceBid;
          ctx.fillRect(bidX1, y1, 2, drawH);
        }
        if (lvl.buyImbalance) {
          ctx.fillStyle = colors.imbalanceAsk;
          ctx.fillRect(askX2 - 2, y1, 2, drawH);
        }
      }

      if (h >= 9 && wingW >= 18) {
        const fontSize =
          h >= 15 && wingW >= 32 ? 10 : h >= 12 && wingW >= 25 ? 9 : 8;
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
          bidX2 - 2,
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
          askX1 + 2,
          yText,
        );
      }

      if (snap.highlightAbsorption && lvl.absorptionSide !== null) {
        drawAbsorptionAccent(
          ctx,
          lvl.absorptionSide,
          bidX1,
          askX2,
          y1,
          y1 + drawH,
          colors,
        );
      }
      if (snap.showPoc && lvl.isPoc) {
        pocBox = { y1, h: drawH };
      }

      cellBoxes.push({ bar, level: lvl, x1: bidX1, x2: askX2, y1, y2 });
    }

    drawCandleStick(ctx, series, bar, xCenter, spineW, colors);

    if (pocBox) {
      drawPocOutline(
        ctx,
        bidX1,
        pocBox.y1,
        askX2 - bidX1,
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
    _barSpacing: number,
    snap: FootprintPrimitiveSnapshot,
    cellBoxes: CellHitBox[],
  ): void {
    const { colors } = snap;
    const spineW = 4;
    const spineX = xLeft + 0.5;
    const wickX = spineX + spineW * 0.5;
    const cellX = spineX + spineW + 2;
    const cellW = Math.max(4, xRight - cellX);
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
      ctx.fillRect(cellX, y1, cellW, drawH);

      const isPos = lvl.deltaNotional >= 0;
      const ratio = Math.min(1, Math.abs(lvl.deltaNotional) / maxAbs);
      const fillColor = isPos ? colors.ask : colors.bid;
      const minDeltaAlpha = colors.isLight ? 0.14 : 0.16;
      const maxDeltaAlpha = Math.min(
        colors.isLight ? 0.45 : 0.62,
        isPos ? colors.askFillMaxAlpha : colors.bidFillMaxAlpha,
      );
      const fillAlpha = minDeltaAlpha + ratio * Math.max(0, maxDeltaAlpha - minDeltaAlpha);
      ctx.fillStyle = colorWithAlpha(fillColor, fillAlpha);
      ctx.fillRect(cellX, y1, cellW, drawH);

      if (h >= 9 && cellW >= 24) {
        const fontSize = h >= 14 && cellW >= 44 ? 10 : h >= 11 ? 9 : 8;
        ctx.font = `${lvl.isPoc ? 700 : 400} ${fontSize}px ${MONO_FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle =
          lvl.deltaNotional === 0
            ? colors.textMuted
            : colors.isLight
              ? colors.textPrimary
              : ratio > 0.68
                ? colors.textPrimary
                : isPos
                  ? colors.askText
                  : colors.bidText;
        ctx.fillText(
          formatCellUsd(lvl.deltaNotional, tightText, true),
          cellX + cellW * 0.5,
          y1 + drawH * 0.5,
        );
      }

      if (snap.highlightAbsorption && lvl.absorptionSide !== null) {
        drawAbsorptionAccent(
          ctx,
          lvl.absorptionSide,
          cellX,
          xRight,
          y1,
          y1 + drawH,
          colors,
        );
      }
      if (snap.showPoc && lvl.isPoc) {
        pocBox = { y1, h: drawH };
      }

      cellBoxes.push({ bar, level: lvl, x1: cellX, x2: xRight, y1, y2 });
    }

    drawCandleStick(ctx, series, bar, wickX, spineW, colors);

    if (pocBox) {
      drawPocOutline(
        ctx,
        cellX,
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
    const spineW = barSpacing >= 34 ? 4 : 3;
    const spineX = xLeft + 0.5;
    const wickX = spineX + spineW * 0.5;
    const histX = spineX + spineW + 2;
    const histW = Math.max(2, xRight - histX);
    const maxVol = Math.max(1, bar.maxLevelVolume);
    const showText =
      barSpacing >= FOOTPRINT_LOD_THRESHOLDS.profileTextBarSpacing;
    let pocBox: { y1: number; h: number } | null = null;

    for (let j = 0; j < bar.levels.length; j += 1) {
      const lvl = bar.levels[j];
      const bounds = getRowBounds(series, lvl);
      if (!bounds) continue;
      const { y1, y2, h } = bounds;
      const drawH = h >= 3 ? h - 1 : h;

      const totalRatio = Math.min(1, lvl.totalNotional / maxVol);
      const totalW = Math.max(1, totalRatio * histW);
      const sellFrac =
        lvl.totalNotional > 0 ? lvl.sellNotional / lvl.totalNotional : 0.5;
      const sellW = totalW * sellFrac;
      const buyW = totalW - sellW;

      if (sellW > 0) {
        ctx.fillStyle = colorWithAlpha(colors.bid, 0.52);
        ctx.fillRect(histX, y1, sellW, drawH);
      }
      if (buyW > 0) {
        ctx.fillStyle = colorWithAlpha(colors.ask, 0.52);
        ctx.fillRect(histX + sellW, y1, buyW, drawH);
      }

      if (showText && h >= 10 && histW >= 26) {
        ctx.font = `400 ${h >= 13 ? 9 : 8}px ${MONO_FONT}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = colors.textPrimary;
        ctx.fillText(
          formatCellUsd(lvl.totalNotional, true),
          histX + 2,
          y1 + drawH * 0.5,
        );
      }



      if (
        snap.highlightAbsorption &&
        lvl.absorptionSide !== null &&
        histW >= 8
      ) {
        drawAbsorptionAccent(
          ctx,
          lvl.absorptionSide,
          histX,
          xRight,
          y1,
          y1 + drawH,
          colors,
        );
      }
      if (snap.showPoc && lvl.isPoc) {
        pocBox = { y1, h: drawH };
      }

      cellBoxes.push({ bar, level: lvl, x1: histX, x2: xRight, y1, y2 });
    }

    drawCandleStick(ctx, series, bar, wickX, spineW, colors);

    if (pocBox) {
      drawPocOutline(
        ctx,
        histX,
        pocBox.y1,
        histW,
        pocBox.h,
        bar.isLiveBar,
        colors,
      );
    }
  }
}

class FootprintPaneView implements IPrimitivePaneView {
  private readonly rendererImpl: FootprintPaneRenderer;

  constructor(renderer: FootprintPaneRenderer) {
    this.rendererImpl = renderer;
  }

  zOrder(): "normal" {
    return "normal";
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
