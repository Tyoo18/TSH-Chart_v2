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
  colorWithAlpha,
  type ResolvedFootprintColors,
} from "./footprintPrimitive";
import { formatCompactUsd, type FootprintBar } from "./types";

interface FootprintSummarySnapshot {
  bars: readonly FootprintBar[];
  show: boolean;
  showMinMaxDelta: boolean;
  colors: ResolvedFootprintColors;
}

const MONO_FONT = "ui-monospace, SFMono-Regular, Menlo, monospace";
const ROW_H = 11;
const ANCHOR_GAP_PX = 4;
const MIN_BAR_SPACING = 30;

function formatSignedShort(value: number, tight: boolean): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  if (!tight) return formatCompactUsd(value, true);
  const sign = value < 0 ? "-" : "+";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    const v = abs / 1_000_000;
    return `${sign}${v >= 10 ? Math.round(v) : v.toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    const v = abs / 1_000;
    return `${sign}${Math.round(v)}K`;
  }
  return `${sign}${Math.round(abs)}`;
}

class FootprintSummaryPaneRenderer implements IPrimitivePaneRenderer {
  private readonly getChart: () => IChartApi;
  private readonly getSeries: () => ISeriesApi<"Candlestick">;
  private readonly getSnapshot: () => FootprintSummarySnapshot;

  constructor(
    getChart: () => IChartApi,
    getSeries: () => ISeriesApi<"Candlestick">,
    getSnapshot: () => FootprintSummarySnapshot,
  ) {
    this.getChart = getChart;
    this.getSeries = getSeries;
    this.getSnapshot = getSnapshot;
  }

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    const snap = this.getSnapshot();
    if (!snap.show || snap.bars.length === 0) return;

    const chart = this.getChart();
    const series = this.getSeries();
    const ts = chart.timeScale();
    const barSpacing = ts.options().barSpacing || 6;
    if (barSpacing < MIN_BAR_SPACING) return;

    const visRange = ts.getVisibleRange();
    const visFrom = typeof visRange?.from === "number" ? visRange.from : null;
    const visTo = typeof visRange?.to === "number" ? visRange.to : null;

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const { colors } = snap;
      const rowCount = snap.showMinMaxDelta ? 5 : 3;
      const blockH = rowCount * ROW_H;
      const colW = Math.max(18, barSpacing - 2);
      const halfCol = colW * 0.5;
      const tight = barSpacing < 52;
      const fontSize = barSpacing >= 54 ? 9 : 8;

      context.save();
      context.beginPath();
      context.rect(0, 0, mediaSize.width, mediaSize.height);
      context.clip();

      context.textAlign = "center";
      context.textBaseline = "middle";
      context.font = `500 ${fontSize}px ${MONO_FONT}`;

      for (let i = 0; i < snap.bars.length; i += 1) {
        const bar = snap.bars[i];
        if (!bar.hasData) continue;
        if (visFrom !== null && bar.barTime < visFrom - 3600) continue;
        if (visTo !== null && bar.barTime > visTo + 3600) continue;

        const x = ts.timeToCoordinate(bar.barTime as Time);
        if (x === null || x + halfCol < 0 || x - halfCol > mediaSize.width) {
          continue;
        }

        const lowestLvl =
          bar.levels.length > 0 ? bar.levels[bar.levels.length - 1] : null;
        const yCellBot = lowestLvl
          ? series.priceToCoordinate(lowestLvl.priceLow)
          : null;
        const yLow = series.priceToCoordinate(bar.low);
        const anchorY =
          yCellBot !== null && yLow !== null
            ? Math.max(yCellBot, yLow)
            : (yCellBot ?? yLow);
        if (anchorY === null) continue;

        const blockTop = anchorY + ANCHOR_GAP_PX;
        if (blockTop > mediaSize.height - 2 || blockTop + blockH < 0) continue;

        const isPos = bar.deltaNotional >= 0;
        const pct = Math.round(bar.deltaRatio * 100);
        const y0 = blockTop + ROW_H * 0.5;

        context.save();
        context.beginPath();
        context.rect(x - halfCol, blockTop - 1, colW, blockH + 2);
        context.clip();

        context.fillStyle = colorWithAlpha(colors.surface, 0.72);
        context.fillRect(x - halfCol, blockTop, colW, blockH);

        context.fillStyle = colors.textPrimary;
        context.fillText(
          formatSignedShort(bar.totalVolume, tight).replace(/^\+/, ""),
          x,
          y0,
        );

        context.fillStyle =
          bar.deltaNotional === 0
            ? colors.textMuted
            : isPos
              ? colors.askText
              : colors.bidText;
        context.fillText(
          formatSignedShort(bar.deltaNotional, tight),
          x,
          y0 + ROW_H,
        );

        context.fillStyle =
          pct === 0
            ? colors.textMuted
            : pct > 0
              ? colors.askText
              : colors.bidText;
        context.fillText(`${pct > 0 ? "+" : ""}${pct}%`, x, y0 + ROW_H * 2);

        if (snap.showMinMaxDelta) {
          context.fillStyle = colors.askText;
          context.fillText(
            formatSignedShort(bar.maxDelta, tight),
            x,
            y0 + ROW_H * 3,
          );
          context.fillStyle = colors.bidText;
          context.fillText(
            formatSignedShort(bar.minDelta, tight),
            x,
            y0 + ROW_H * 4,
          );
        }

        context.restore();
      }

      context.restore();
    });
  }
}

class FootprintSummaryPaneView implements IPrimitivePaneView {
  private readonly rendererImpl: FootprintSummaryPaneRenderer;

  constructor(renderer: FootprintSummaryPaneRenderer) {
    this.rendererImpl = renderer;
  }

  zOrder(): "normal" {
    return "normal";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class FootprintSummaryPrimitive implements ISeriesPrimitive<Time> {
  private readonly views: readonly IPrimitivePaneView[];
  private requestUpdateFn?: () => void;
  private snapshot: FootprintSummarySnapshot;

  constructor(
    chart: IChartApi,
    series: ISeriesApi<"Candlestick">,
    initial: FootprintSummarySnapshot,
  ) {
    this.snapshot = initial;
    const renderer = new FootprintSummaryPaneRenderer(
      () => chart,
      () => series,
      () => this.snapshot,
    );
    this.views = [new FootprintSummaryPaneView(renderer)];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.requestUpdateFn = param.requestUpdate;
  }

  detached(): void {
    this.requestUpdateFn = undefined;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  update(next: FootprintSummarySnapshot): void {
    this.snapshot = next;
    this.requestUpdateFn?.();
  }
}
