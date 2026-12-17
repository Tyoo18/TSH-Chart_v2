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
  formatCompactUsdt,
  type BigTradesStyle,
  type ClusteredBigTrade,
} from "./types";

type DrawTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export interface BigTradesRenderOptions {
  minNotional: number;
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

function snapTimeToBar(timeMs: number, timeframe: string): number {
  const sec = Math.floor(timeMs / 1000);
  const match = /^(\d+)([mhdwM])$/.exec(timeframe);
  if (!match) return sec;

  const value = Number(match[1]);
  const unit = match[2];

  if (unit === "m") {
    const step = value * 60;
    return Math.floor(sec / step) * step;
  }
  if (unit === "h") {
    const step = value * 3600;
    return Math.floor(sec / step) * step;
  }
  if (unit === "d") {
    const step = value * 86400;
    return Math.floor(sec / step) * step;
  }
  if (unit === "w") {
    const week = 604800;
    const thursdayOffset = 3 * 86400;
    return Math.floor((sec + thursdayOffset) / week) * week - thursdayOffset;
  }
  if (unit === "M") {
    const d = new Date(sec * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000);
  }
  return sec;
}

function computeRadius(
  notional: number,
  minNotional: number,
  minRadius: number,
  maxRadius: number,
): number {
  const safeMin = Math.max(1, minNotional);
  const ratio = Math.max(1, notional / safeMin);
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
    const sorted = items.slice().sort((a, b) => b.notional - a.notional);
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

        const r = computeRadius(
          item.notional,
          options.minNotional,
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
          context.fillText(formatCompactUsdt(item.notional), x, y + 0.5);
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
    return "top";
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
}
