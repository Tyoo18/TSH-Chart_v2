import type {
  ISeriesApi,
  ISeriesPrimitive,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import { formatAlertPrice, type AlertDirection, type PriceAlert } from "./types";

export interface AlertPreviewData {
  price: number;
  direction: AlertDirection;
  precision: number;
}

interface AlertRenderData {
  alerts: PriceAlert[];
  selectedAlertId: string | null;
  hoveredAlertId: string | null;
  isLight: boolean;
  highlightColor?: string;
  surfaceColor?: string;
  mutedColor?: string;
  precision?: number;
}

function getDirectionTag(direction: AlertDirection): string {
  if (direction === "cross_above") return "UP";
  if (direction === "cross_below") return "DN";
  return "2W";
}

class AlertLinesRenderer implements IPrimitivePaneRenderer {
  private readonly getData: () => AlertRenderData;
  private readonly getPreview: () => AlertPreviewData | null;
  private readonly getSeries: () => ISeriesApi<"Candlestick"> | null;

  constructor(
    getData: () => AlertRenderData,
    getPreview: () => AlertPreviewData | null,
    getSeries: () => ISeriesApi<"Candlestick"> | null,
  ) {
    this.getData = getData;
    this.getPreview = getPreview;
    this.getSeries = getSeries;
  }

  draw(target: CanvasRenderingTarget2D): void {
    const series = this.getSeries();
    if (!series) return;
    const data = this.getData();
    const preview = this.getPreview();
    if (data.alerts.length === 0 && !preview) return;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;
      if (width <= 0 || height <= 0) return;

      for (const alert of data.alerts) {
        const y = series.priceToCoordinate(alert.price);
        if (y === null || !Number.isFinite(y) || y < -20 || y > height + 20) {
          continue;
        }

        const isSelected = alert.id === data.selectedAlertId;
        const isHovered = alert.id === data.hoveredAlertId;
        const isArmed = alert.enabled && !alert.triggered;

        const strokeColor = isArmed
          ? (data.highlightColor ?? (data.isLight ? "#b45309" : "#d97706"))
          : (data.mutedColor ?? (data.isLight ? "#71717a" : "#52525b"));

        const py = Math.round(y) + 0.5;

        ctx.save();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = isSelected || isHovered ? 1.5 : 1;
        ctx.setLineDash(isArmed ? [5, 4] : [2, 4]);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
        ctx.stroke();
        ctx.setLineDash([]);

        const dirTag = getDirectionTag(alert.direction);
        const statusTag = alert.triggered ? " HIT" : !alert.enabled ? " OFF" : "";
        const label = `${dirTag} ${formatAlertPrice(alert.price, data.precision)}${statusTag}`;

        ctx.font =
          '600 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
        const textWidth = ctx.measureText(label).width;
        const padX = 5;
        const boxW = textWidth + padX * 2;
        const boxH = 16;
        const boxX = width - boxW - 6;
        const boxY = Math.round(y - boxH / 2);

        ctx.fillStyle =
          data.surfaceColor ?? (data.isLight ? "#f4f4f5" : "#18181b");
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1;
        ctx.fillRect(boxX, boxY, boxW, boxH);
        ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);

        ctx.fillStyle = strokeColor;
        ctx.textBaseline = "middle";
        ctx.fillText(label, boxX + padX, boxY + boxH / 2 + 0.5);
        ctx.restore();
      }

      if (preview && Number.isFinite(preview.price) && preview.price > 0) {
        const y = series.priceToCoordinate(preview.price);
        if (y !== null && Number.isFinite(y) && y >= -20 && y <= height + 20) {
          const strokeColor =
            data.highlightColor ?? (data.isLight ? "#b45309" : "#d97706");
          const py = Math.round(y) + 0.5;

          ctx.save();
          ctx.strokeStyle = strokeColor;
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(0, py);
          ctx.lineTo(width, py);
          ctx.stroke();
          ctx.setLineDash([]);

          const dirTag = getDirectionTag(preview.direction);
          const label = `+ ${dirTag} ${formatAlertPrice(preview.price, preview.precision)}`;

          ctx.font =
            '600 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
          const textWidth = ctx.measureText(label).width;
          const padX = 5;
          const boxW = textWidth + padX * 2;
          const boxH = 16;
          const boxX = width - boxW - 6;
          const boxY = Math.round(y - boxH / 2);

          ctx.globalAlpha = 1;
          ctx.fillStyle =
            data.surfaceColor ?? (data.isLight ? "#f4f4f5" : "#18181b");
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 1;
          ctx.fillRect(boxX, boxY, boxW, boxH);
          ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);

          ctx.fillStyle = strokeColor;
          ctx.textBaseline = "middle";
          ctx.fillText(label, boxX + padX, boxY + boxH / 2 + 0.5);
          ctx.restore();
        }
      }
    });
  }
}

class AlertLinesPaneView implements IPrimitivePaneView {
  private readonly rendererInstance: AlertLinesRenderer;

  constructor(
    getData: () => AlertRenderData,
    getPreview: () => AlertPreviewData | null,
    getSeries: () => ISeriesApi<"Candlestick"> | null,
  ) {
    this.rendererInstance = new AlertLinesRenderer(
      getData,
      getPreview,
      getSeries,
    );
  }

  zOrder(): "top" {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererInstance;
  }
}

export class AlertLinesPrimitive implements ISeriesPrimitive<Time> {
  private series: ISeriesApi<"Candlestick"> | null = null;
  private requestUpdateCallback: (() => void) | null = null;
  private data: AlertRenderData = {
    alerts: [],
    selectedAlertId: null,
    hoveredAlertId: null,
    isLight: false,
  };
  private preview: AlertPreviewData | null = null;
  private readonly paneViewsList: readonly IPrimitivePaneView[];

  constructor() {
    this.paneViewsList = [
      new AlertLinesPaneView(
        () => this.data,
        () => this.preview,
        () => this.series,
      ),
    ];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.series = param.series as ISeriesApi<"Candlestick">;
    this.requestUpdateCallback = param.requestUpdate;
  }

  detached(): void {
    this.series = null;
    this.requestUpdateCallback = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewsList;
  }

  setData(next: AlertRenderData): void {
    this.data = next;
    this.requestUpdateCallback?.();
  }

  setPreview(next: AlertPreviewData | null): void {
    const prev = this.preview;
    if (
      prev === null &&
      next === null
    ) {
      return;
    }
    if (
      prev !== null &&
      next !== null &&
      prev.price === next.price &&
      prev.direction === next.direction &&
      prev.precision === next.precision
    ) {
      return;
    }
    this.preview = next;
    this.requestUpdateCallback?.();
  }
}
