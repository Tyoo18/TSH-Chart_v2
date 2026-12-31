import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import type { Timeframe } from "../../core/types";
import {
  formatMetricValue,
  getTradeMetric,
  timeframeToSeconds,
  type BigTradesStyle,
  type BigTradesUnitMode,
  type ClusteredBigTrade,
} from "./types";

type DrawTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export interface BigTradesRenderOptions {
  unitMode: BigTradesUnitMode;
  minThreshold: number;
  buyColor: string;
  sellColor: string;
  plotStyle: BigTradesStyle;
  opacity: number;
  minRadius: number;
  maxRadius: number;
  showLabels: boolean;
  showHalo: boolean;
  backgroundColor: string;
  timeframe: Timeframe;
}

export interface BigTradeHit {
  trade: ClusteredBigTrade;
  x: number;
  y: number;
  radius: number;
}

const FONT_FAMILY =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r, g, b];
    }
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r, g, b];
    }
  }
  return [217, 119, 6];
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}

function getLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function snapTimeToBar(timeMs: number, timeframe: Timeframe): number {
  const sec = Math.floor(timeMs / 1000);
  if (timeframe.endsWith("M")) {
    const d = new Date(sec * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000);
  }
  if (timeframe.endsWith("w")) {
    const week = 604800;
    const thursdayOffset = 3 * 86400;
    return Math.floor((sec + thursdayOffset) / week) * week - thursdayOffset;
  }
  const step = timeframeToSeconds(timeframe);
  return Math.floor(sec / step) * step;
}

function computeRadius(
  metricValue: number,
  minThreshold: number,
  minRadius: number,
  maxRadius: number,
): number {
  const safeMin = Math.max(1e-6, minThreshold);
  const ratio = Math.max(1, metricValue / safeMin);
  const scaled = minRadius + (Math.sqrt(ratio) - 1) * 5.2;
  return Math.max(minRadius, Math.min(maxRadius, scaled));
}

class BigTradesPaneRenderer implements IPrimitivePaneRenderer {
  private readonly getState: () => {
    chart: IChartApi | null;
    series: ISeriesApi<"Candlestick"> | null;
    items: ClusteredBigTrade[];
    options: BigTradesRenderOptions | null;
  };

  constructor(getState: BigTradesPaneRenderer["getState"]) {
    this.getState = getState;
  }

  draw(target: DrawTarget): void {
    const { chart, series, items, options } = this.getState();
    if (!chart || !series || !options || items.length === 0) return;

    const timeScale = chart.timeScale();
    const sorted = items
      .slice()
      .sort(
        (a, b) =>
          getTradeMetric(b, options.unitMode) -
          getTradeMetric(a, options.unitMode),
      );
    const bgIsLight = getLuminance(options.backgroundColor) > 140;

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      context.save();
      context.textAlign = "center";
      context.textBaseline = "middle";

      for (let i = 0; i < sorted.length; i += 1) {
        const item = sorted[i];
        const barTime = snapTimeToBar(item.time, options.timeframe);
        const x = timeScale.timeToCoordinate(barTime as Time);
        const y = series.priceToCoordinate(item.price);
        if (x === null || y === null) continue;

        const metric = getTradeMetric(item, options.unitMode);
        const r = computeRadius(
          metric,
          options.minThreshold,
          options.minRadius,
          options.maxRadius,
        );

        if (
          x < -r - 4 ||
          x > mediaSize.width + r + 4 ||
          y < -r - 4 ||
          y > mediaSize.height + r + 4
        ) {
          continue;
        }

        const baseColor = item.isBuyerMaker
          ? options.sellColor
          : options.buyColor;

        if (options.showHalo) {
          context.beginPath();
          context.arc(x, y, r + 1, 0, Math.PI * 2);
          context.strokeStyle = hexToRgba(options.backgroundColor, 0.85);
          context.lineWidth = 2.25;
          context.stroke();
        }

        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);

        if (options.plotStyle === "filled") {
          context.fillStyle = hexToRgba(baseColor, options.opacity);
          context.fill();
          context.strokeStyle = hexToRgba(
            baseColor,
            Math.min(1, options.opacity + 0.45),
          );
          context.lineWidth = 1.25;
          context.stroke();
        } else {
          context.fillStyle = hexToRgba(
            baseColor,
            Math.min(0.16, options.opacity * 0.3),
          );
          context.fill();
          context.strokeStyle = hexToRgba(
            baseColor,
            Math.min(1, Math.max(0.75, options.opacity + 0.4)),
          );
          context.lineWidth = 1.75;
          context.stroke();
        }

        if (options.showLabels && r >= 11) {
          const fontSize = Math.max(8, Math.min(11, Math.round(r * 0.56)));
          context.font = `600 ${fontSize}px ${FONT_FAMILY}`;
          const useBaseContrast =
            options.plotStyle === "filled" && options.opacity >= 0.55;
          const labelColor = useBaseContrast
            ? getLuminance(baseColor) > 155
              ? "#09090b"
              : "#f4f4f5"
            : bgIsLight
              ? "#18181b"
              : "#f4f4f5";
          context.fillStyle = labelColor;
          context.fillText(
            formatMetricValue(metric, options.unitMode),
            x,
            y + 0.5,
          );
        }
      }

      context.restore();
    });
  }
}

class BigTradesPaneView implements IPrimitivePaneView {
  private readonly rendererImpl: BigTradesPaneRenderer;

  constructor(rendererImpl: BigTradesPaneRenderer) {
    this.rendererImpl = rendererImpl;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "normal";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class BigTradesPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Candlestick"> | null = null;
  private requestUpdate: (() => void) | null = null;
  private items: ClusteredBigTrade[] = [];
  private options: BigTradesRenderOptions | null = null;
  private readonly view: BigTradesPaneView;

  constructor() {
    const renderer = new BigTradesPaneRenderer(() => ({
      chart: this.chart,
      series: this.series,
      items: this.items,
      options: this.options,
    }));
    this.view = new BigTradesPaneView(renderer);
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series as ISeriesApi<"Candlestick">;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }

  update(items: ClusteredBigTrade[], options: BigTradesRenderOptions): void {
    this.items = items;
    this.options = options;
    this.requestUpdate?.();
  }

  findBubbleAt(px: number, py: number): BigTradeHit | null {
    if (
      !this.chart ||
      !this.series ||
      !this.options ||
      this.items.length === 0
    ) {
      return null;
    }

    const timeScale = this.chart.timeScale();
    const sortedAsc = this.items
      .slice()
      .sort(
        (a, b) =>
          getTradeMetric(a, this.options!.unitMode) -
          getTradeMetric(b, this.options!.unitMode),
      );

    // Check smallest/topmost bubbles first
    for (let i = 0; i < sortedAsc.length; i += 1) {
      const item = sortedAsc[i];
      const barTime = snapTimeToBar(item.time, this.options.timeframe);
      const x = timeScale.timeToCoordinate(barTime as Time);
      const y = this.series.priceToCoordinate(item.price);
      if (x === null || y === null) continue;

      const metric = getTradeMetric(item, this.options.unitMode);
      const r = computeRadius(
        metric,
        this.options.minThreshold,
        this.options.minRadius,
        this.options.maxRadius,
      );
      const dx = px - x;
      const dy = py - y;
      const hitRadius = r + 4;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        return { trade: item, x, y, radius: r };
      }
    }

    return null;
  }
}
