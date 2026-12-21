import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import type { ResolvedAbsorptionColors } from "./absorptionMath";
import type { AbsorptionSignal, AbsorptionZoneLengthMode } from "./types";

interface HitBox {
  signal: AbsorptionSignal;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

interface RenderItem {
  sig: AbsorptionSignal;
  x1: number;
  x2: number;
  width: number;
  y1: number;
  y2: number;
  height: number;
  endCoord: number | null;
  anchorX: number | null;
  strength: number;
  attenuated: boolean;
}

interface PrimitiveSnapshot {
  signals: AbsorptionSignal[];
  zoneLengthMode: AbsorptionZoneLengthMode;
  minZoneHeightPx: number;
  showMarkers: boolean;
  colors: ResolvedAbsorptionColors;
}

class AbsorptionPaneRenderer implements IPrimitivePaneRenderer {
  private readonly getChart: () => IChartApi;
  private readonly getSeries: () => ISeriesApi<"Candlestick">;
  private readonly getSnapshot: () => PrimitiveSnapshot;
  private readonly setHitBoxes: (boxes: HitBox[]) => void;

  constructor(
    getChart: () => IChartApi,
    getSeries: () => ISeriesApi<"Candlestick">,
    getSnapshot: () => PrimitiveSnapshot,
    setHitBoxes: (boxes: HitBox[]) => void,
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
    const barSpacing = Math.max(4, ts.options().barSpacing || 6);
    const visRange = ts.getVisibleRange();
    const visFrom = typeof visRange?.from === "number" ? visRange.from : null;
    const visTo = typeof visRange?.to === "number" ? visRange.to : null;

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const boxes: HitBox[] = [];
      if (snap.signals.length === 0) {
        this.setHitBoxes(boxes);
        return;
      }

      const brokenItems: RenderItem[] = [];
      const holdingItems: RenderItem[] = [];

      for (let i = 0; i < snap.signals.length; i += 1) {
        const sig = snap.signals[i];
        const x1Raw = ts.timeToCoordinate(sig.barTime as Time);
        const endCoord = ts.timeToCoordinate(sig.endBarTime as Time);

        let x1: number;
        if (x1Raw !== null) {
          x1 = x1Raw;
        } else if (
          visFrom !== null &&
          sig.barTime < visFrom &&
          (sig.endBarTime >= visFrom ||
            (!sig.broken && snap.zoneLengthMode === "until_broken"))
        ) {
          x1 = 0;
        } else {
          continue;
        }

        let x2: number;
        if (endCoord !== null) {
          x2 = Math.max(x1 + 4, endCoord);
        } else if (
          visTo !== null &&
          (sig.endBarTime >= visTo ||
            (!sig.broken && snap.zoneLengthMode === "until_broken"))
        ) {
          x2 = mediaSize.width;
        } else {
          x2 = x1 + Math.max(1, sig.spanBars) * barSpacing;
        }

        if (x2 < -12 || x1 > mediaSize.width + 12) continue;

        const yTopRaw = series.priceToCoordinate(sig.bucketHigh);
        const yBotRaw = series.priceToCoordinate(sig.bucketLow);
        if (yTopRaw === null || yBotRaw === null) continue;

        const yCenter = (yTopRaw + yBotRaw) * 0.5;
        const height = Math.max(
          snap.minZoneHeightPx,
          Math.abs(yBotRaw - yTopRaw),
        );
        const y1 = yCenter - height * 0.5;
        const y2 = yCenter + height * 0.5;
        const width = Math.max(4, x2 - x1);
        const anchorTime = sig.anchorBarTime ?? sig.barTime;
        const anchorX = ts.timeToCoordinate(anchorTime as Time);
        const strength =
          sig.side === "bull" ? sig.sellNotional : sig.buyNotional;

        const item: RenderItem = {
          sig,
          x1,
          x2: x1 + width,
          width,
          y1,
          y2,
          height,
          endCoord,
          anchorX,
          strength,
          attenuated: false,
        };

        if (sig.broken) {
          brokenItems.push(item);
        } else {
          holdingItems.push(item);
        }
      }

      // Evaluate pixel overlap strongest-first so weaker colliding bands soften cleanly
      holdingItems.sort((a, b) => b.strength - a.strength);
      const claimed: { x1: number; x2: number; y1: number; y2: number }[] = [];
      for (let i = 0; i < holdingItems.length; i += 1) {
        const item = holdingItems[i];
        for (let j = 0; j < claimed.length; j += 1) {
          const c = claimed[j];
          const xOverlap = item.x1 < c.x2 && item.x2 > c.x1;
          if (!xOverlap) continue;
          const yOverlap = Math.min(item.y2, c.y2) - Math.max(item.y1, c.y1);
          const minH = Math.min(item.height, c.y2 - c.y1);
          if (yOverlap > minH * 0.25) {
            item.attenuated = true;
            break;
          }
        }
        if (!item.attenuated) {
          claimed.push({
            x1: item.x1,
            x2: item.x2,
            y1: item.y1,
            y2: item.y2,
          });
        }
      }

      // Paint broken behind, then attenuated/weaker holding, strongest on top
      const drawOrder: RenderItem[] = brokenItems.slice();
      for (let i = holdingItems.length - 1; i >= 0; i -= 1) {
        drawOrder.push(holdingItems[i]);
      }

      context.save();
      context.beginPath();
      context.rect(0, 0, mediaSize.width, mediaSize.height);
      context.clip();

      for (let i = 0; i < drawOrder.length; i += 1) {
        const item = drawOrder[i];
        const { sig, x1, width, y1, y2, height, endCoord, anchorX } = item;
        const strokeColor =
          sig.side === "bull" ? snap.colors.bull : snap.colors.bear;
        const fillColor =
          sig.side === "bull" ? snap.colors.bullFill : snap.colors.bearFill;

        context.save();
        if (sig.broken) {
          context.globalAlpha = 0.34;
          context.setLineDash([3, 3]);
        } else if (item.attenuated) {
          context.globalAlpha = 0.52;
        } else if (sig.isLiveBar) {
          context.globalAlpha = 0.85;
          context.setLineDash([2, 2]);
        }

        context.fillStyle = fillColor;
        context.fillRect(x1, y1, width, height);

        const anchorY = sig.side === "bull" ? y2 : y1;
        context.strokeStyle = strokeColor;
        context.lineWidth = sig.broken || item.attenuated ? 1 : 1.25;
        context.beginPath();
        context.moveTo(x1, anchorY);
        context.lineTo(x1 + width, anchorY);
        context.stroke();

        // Crisp front/broken cap at the right end of the zone
        if (endCoord !== null) {
          context.setLineDash([]);
          context.lineWidth = sig.broken || item.attenuated ? 1 : 1.75;
          context.beginPath();
          context.moveTo(x1 + width, y1);
          context.lineTo(x1 + width, y2);
          context.stroke();
        }

        // Compact touch counter on consolidated holding shelves
        const touchCount = sig.touchCount ?? 1;
        if (!sig.broken && touchCount >= 2 && width >= 28) {
          const labelX = Math.min(x1 + width - 5, mediaSize.width - 5);
          const labelY =
            height >= 10
              ? (y1 + y2) * 0.5
              : sig.side === "bull"
                ? y2 + 7
                : y1 - 7;
          context.setLineDash([]);
          context.globalAlpha = item.attenuated ? 0.6 : 0.9;
          context.fillStyle = strokeColor;
          context.font =
            "600 9px ui-monospace, SFMono-Regular, Menlo, monospace";
          context.textAlign = "right";
          context.textBaseline = "middle";
          context.fillText(`${touchCount}x`, labelX, labelY);
        }
        context.restore();

        boxes.push({
          signal: sig,
          x1,
          x2: x1 + width,
          y1,
          y2,
        });

        // Optional toggleable candle-tip marker anchored to strongest touch candle
        if (snap.showMarkers && anchorX !== null) {
          const tipCoord = series.priceToCoordinate(
            sig.side === "bull" ? sig.barLow : sig.barHigh,
          );
          if (tipCoord !== null) {
            const markerY = sig.side === "bull" ? tipCoord + 8 : tipCoord - 8;
            const halfW = 3.5;
            const h = 4.5;
            context.save();
            if (sig.broken) {
              context.globalAlpha = 0.5;
            } else if (item.attenuated) {
              context.globalAlpha = 0.65;
            }
            context.fillStyle = strokeColor;
            context.strokeStyle = snap.colors.surface;
            context.lineWidth = 1;
            context.beginPath();
            if (sig.side === "bull") {
              context.moveTo(anchorX, markerY - h * 0.5);
              context.lineTo(anchorX + halfW, markerY + h * 0.5);
              context.lineTo(anchorX - halfW, markerY + h * 0.5);
            } else {
              context.moveTo(anchorX, markerY + h * 0.5);
              context.lineTo(anchorX + halfW, markerY - h * 0.5);
              context.lineTo(anchorX - halfW, markerY - h * 0.5);
            }
            context.closePath();
            context.fill();
            context.stroke();
            context.restore();

            boxes.push({
              signal: sig,
              x1: anchorX - 4,
              x2: anchorX + 4,
              y1: markerY - 4,
              y2: markerY + 4,
            });
          }
        }
      }

      context.restore();
      this.setHitBoxes(boxes);
    });
  }
}

class AbsorptionPaneView implements IPrimitivePaneView {
  private readonly rendererImpl: AbsorptionPaneRenderer;

  constructor(renderer: AbsorptionPaneRenderer) {
    this.rendererImpl = renderer;
  }

  zOrder(): "top" {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class AbsorptionPrimitive implements ISeriesPrimitive<Time> {
  private readonly views: readonly IPrimitivePaneView[];
  private requestUpdateFn?: () => void;
  private snapshot: PrimitiveSnapshot;
  private hitBoxes: HitBox[] = [];

  constructor(
    chart: IChartApi,
    series: ISeriesApi<"Candlestick">,
    initial: PrimitiveSnapshot,
  ) {
    this.snapshot = initial;
    const renderer = new AbsorptionPaneRenderer(
      () => chart,
      () => series,
      () => this.snapshot,
      (boxes) => {
        this.hitBoxes = boxes;
      },
    );
    this.views = [new AbsorptionPaneView(renderer)];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.requestUpdateFn = param.requestUpdate;
  }

  detached(): void {
    this.requestUpdateFn = undefined;
    this.hitBoxes = [];
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  update(next: PrimitiveSnapshot): void {
    this.snapshot = next;
    this.requestUpdateFn?.();
  }

  findSignalAt(x: number, y: number): AbsorptionSignal | null {
    for (let i = this.hitBoxes.length - 1; i >= 0; i -= 1) {
      const box = this.hitBoxes[i];
      if (
        x >= box.x1 - 3 &&
        x <= box.x2 + 3 &&
        y >= box.y1 - 3 &&
        y <= box.y2 + 3
      ) {
        return box.signal;
      }
    }
    return null;
  }
}
