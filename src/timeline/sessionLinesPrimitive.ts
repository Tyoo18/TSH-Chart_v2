import type {
  IChartApiBase,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import type { TimelineSettings } from "../core/types";
import { buildSessionBoundaries } from "./sessions";
import {
  createTimeToX,
  detectBarIntervalSec,
  getVisibleTimeBounds,
} from "./timeCoord";

interface SessionLinesColors {
  normalLine: string;
  overlapLine: string;
}

class SessionLinesPaneView implements IPrimitivePaneView {
  private readonly owner: SessionLinesPrimitive;

  constructor(owner: SessionLinesPrimitive) {
    this.owner = owner;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "bottom";
  }

  renderer(): IPrimitivePaneRenderer {
    const owner = this.owner;
    return {
      draw(target) {
        target.useBitmapCoordinateSpace(
          ({ context: ctx, horizontalPixelRatio, bitmapSize }) => {
            owner.draw(ctx, horizontalPixelRatio, bitmapSize.height);
          },
        );
      },
    };
  }
}

export class SessionLinesPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApiBase<Time> | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdate: (() => void) | null = null;
  private settings: TimelineSettings;
  private colors: SessionLinesColors;
  private readonly views: IPrimitivePaneView[];

  constructor(settings: TimelineSettings, colors: SessionLinesColors) {
    this.settings = settings;
    this.colors = colors;
    this.views = [new SessionLinesPaneView(this)];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  updateConfig(settings: TimelineSettings, colors: SessionLinesColors): void {
    this.settings = settings;
    this.colors = colors;
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    horizontalPixelRatio: number,
    bitmapHeight: number,
  ): void {
    if (!this.chart || !this.series || !this.settings.showChartLines) return;

    const barIntervalSec = detectBarIntervalSec(this.series);
    if (barIntervalSec === null) return;

    const bounds = getVisibleTimeBounds(
      this.chart,
      this.series,
      barIntervalSec,
    );
    if (!bounds) return;

    const timeToX = createTimeToX(this.chart, this.series, barIntervalSec);
    if (!timeToX) return;

    const boundaries = buildSessionBoundaries(
      bounds.startSec,
      bounds.endSec,
      this.settings,
    );
    if (boundaries.length === 0) return;

    const plotWidth = this.chart.timeScale().width();
    if (plotWidth <= 0) return;

    ctx.save();
    ctx.lineWidth = Math.max(1, Math.round(horizontalPixelRatio));
    ctx.setLineDash([
      Math.round(3 * horizontalPixelRatio),
      Math.round(4 * horizontalPixelRatio),
    ]);

    for (let i = 0; i < boundaries.length; i += 1) {
      const b = boundaries[i];
      const mediaX = timeToX(b.timeSec);
      if (mediaX === null || mediaX < 0 || mediaX > plotWidth) continue;

      const x = Math.round(mediaX * horizontalPixelRatio) + 0.5;
      ctx.strokeStyle = b.isOverlap
        ? this.colors.overlapLine
        : this.colors.normalLine;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, bitmapHeight);
      ctx.stroke();
    }

    ctx.restore();
  }
}
