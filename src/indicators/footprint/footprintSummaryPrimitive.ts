import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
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
const GUTTER_W = 32;
const ROW_H = 12;
const PAD_Y = 3;
const COMPACT_STRIP_H = 18;
const TEXT_MIN_BAR_SPACING = 28;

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
  private readonly getSnapshot: () => FootprintSummarySnapshot;

  constructor(
    getChart: () => IChartApi,
    getSnapshot: () => FootprintSummarySnapshot,
  ) {
    this.getChart = getChart;
    this.getSnapshot = getSnapshot;
  }

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    const snap = this.getSnapshot();
    if (!snap.show || snap.bars.length === 0) return;

    const chart = this.getChart();
    const ts = chart.timeScale();
    const barSpacing = ts.options().barSpacing || 6;
    const visRange = ts.getVisibleRange();
    const visFrom = typeof visRange?.from === "number" ? visRange.from : null;
    const visTo = typeof visRange?.to === "number" ? visRange.to : null;

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const { colors } = snap;
      const showText = barSpacing >= TEXT_MIN_BAR_SPACING;
      const rowLabels = snap.showMinMaxDelta
        ? ["VOL", "D", "D%", "MAX", "MIN"]
        : ["VOL", "D", "D%"];
      const stripH = showText
        ? rowLabels.length * ROW_H + PAD_Y * 2
        : COMPACT_STRIP_H;
      const stripTop = mediaSize.height - stripH;
      if (stripTop < 40) return;

      const visible: { bar: FootprintBar; x: number }[] = [];
      let maxAbsDelta = 1;

      for (let i = 0; i < snap.bars.length; i += 1) {
        const bar = snap.bars[i];
        if (!bar.hasData) continue;
        if (visFrom !== null && bar.barTime < visFrom - 3600) continue;
        if (visTo !== null && bar.barTime > visTo + 3600) continue;

        const x = ts.timeToCoordinate(bar.barTime as Time);
        if (
          x === null ||
          x < GUTTER_W - barSpacing ||
          x > mediaSize.width + barSpacing
        ) {
          continue;
        }
        visible.push({ bar, x });
        const absD = Math.abs(bar.deltaNotional);
        if (absD > maxAbsDelta) maxAbsDelta = absD;
      }

      if (visible.length === 0) return;

      context.save();
      context.fillStyle = colorWithAlpha(colors.surface, 0.92);
      context.fillRect(0, stripTop, mediaSize.width, stripH);

      context.strokeStyle = colors.border;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, stripTop + 0.5);
      context.lineTo(mediaSize.width, stripTop + 0.5);
      context.stroke();

      context.save();
      context.beginPath();
      context.rect(GUTTER_W, stripTop, mediaSize.width - GUTTER_W, stripH);
      context.clip();

      const colW = Math.max(2, Math.min(barSpacing - 1, barSpacing * 0.94));
      const tight = barSpacing < 48;
      const fontSize = barSpacing >= 46 ? 9 : 8;

      if (showText) {
        for (let i = 0; i < visible.length; i += 1) {
          const { bar, x } = visible[i];
          const isPos = bar.deltaNotional >= 0;
          const tint = colorWithAlpha(
            isPos ? colors.ask : colors.bid,
            colors.isLight ? 0.08 : 0.1,
          );
          context.fillStyle = tint;
          context.fillRect(x - colW * 0.5, stripTop + 1, colW, stripH - 1);

          context.font = `400 ${fontSize}px ${MONO_FONT}`;
          context.textAlign = "center";
          context.textBaseline = "middle";

          const y0 = stripTop + PAD_Y + ROW_H * 0.5;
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

          const pct = Math.round(bar.deltaRatio * 100);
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
        }
      } else {
        const usableH = stripH - 4;
        const baseY = stripTop + stripH - 2;
        for (let i = 0; i < visible.length; i += 1) {
          const { bar, x } = visible[i];
          const ratio = Math.min(1, Math.abs(bar.deltaNotional) / maxAbsDelta);
          const bh = Math.max(2, Math.round(ratio * usableH));
          context.fillStyle = colorWithAlpha(
            bar.deltaNotional >= 0 ? colors.ask : colors.bid,
            0.72,
          );
          context.fillRect(x - colW * 0.5, baseY - bh, colW, bh);
        }
      }
      context.restore();

      // Sticky left label gutter
      context.fillStyle = colorWithAlpha(colors.surface, 0.96);
      context.fillRect(0, stripTop + 1, GUTTER_W, stripH - 1);
      context.strokeStyle = colors.border;
      context.beginPath();
      context.moveTo(GUTTER_W + 0.5, stripTop);
      context.lineTo(GUTTER_W + 0.5, mediaSize.height);
      context.stroke();

      context.font = `600 8px ${MONO_FONT}`;
      context.textAlign = "right";
      context.textBaseline = "middle";
      context.fillStyle = colors.textMuted;

      if (showText) {
        for (let r = 0; r < rowLabels.length; r += 1) {
          context.fillText(
            rowLabels[r],
            GUTTER_W - 4,
            stripTop + PAD_Y + r * ROW_H + ROW_H * 0.5,
          );
        }
      } else {
        context.fillText("D", GUTTER_W - 6, stripTop + stripH * 0.5);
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

  zOrder(): "top" {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class FootprintSummaryPrimitive implements ISeriesPrimitive<Time> {
  private readonly views: readonly IPrimitivePaneView[];
  private requestUpdateFn?: () => void;
  private snapshot: FootprintSummarySnapshot;

  constructor(chart: IChartApi, initial: FootprintSummarySnapshot) {
    this.snapshot = initial;
    const renderer = new FootprintSummaryPaneRenderer(
      () => chart,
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
