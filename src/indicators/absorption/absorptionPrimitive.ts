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
import type { RailSignalEntry } from "./absorptionRail";
import type {
  AbsorptionSignal,
  AbsorptionZoneDisplayMode,
  AbsorptionZoneLengthMode,
} from "./types";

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
  width: number;
  y1: number;
  y2: number;
  height: number;
}

export interface PrimitiveSnapshot {
  signals: AbsorptionSignal[];
  zoneLengthMode: AbsorptionZoneLengthMode;
  minZoneHeightPx: number;
  zoneDisplay: AbsorptionZoneDisplayMode;
  proximityIds: ReadonlySet<string>;
  shownIds: ReadonlySet<string>;
  colors: ResolvedAbsorptionColors;
}

type RailUpdateFn = (entries: RailSignalEntry[], plotHeight: number) => void;

class AbsorptionPaneRenderer implements IPrimitivePaneRenderer {
  private readonly getChart: () => IChartApi;
  private readonly getSeries: () => ISeriesApi<"Candlestick">;
  private readonly getSnapshot: () => PrimitiveSnapshot;
  private readonly setZoneBoxes: (zones: HitBox[]) => void;
  private readonly onRailUpdate: RailUpdateFn;

  constructor(
    getChart: () => IChartApi,
    getSeries: () => ISeriesApi<"Candlestick">,
    getSnapshot: () => PrimitiveSnapshot,
    setZoneBoxes: (zones: HitBox[]) => void,
    onRailUpdate: RailUpdateFn,
  ) {
    this.getChart = getChart;
    this.getSeries = getSeries;
    this.getSnapshot = getSnapshot;
    this.setZoneBoxes = setZoneBoxes;
    this.onRailUpdate = onRailUpdate;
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
      const zoneBoxes: HitBox[] = [];
      const railEntries: RailSignalEntry[] = [];

      if (snap.zoneDisplay === "off" || snap.signals.length === 0) {
        this.setZoneBoxes(zoneBoxes);
        this.onRailUpdate(railEntries, mediaSize.height);
        return;
      }

      const showRail =
        snap.zoneDisplay === "proximity_rail" ||
        snap.zoneDisplay === "rail_only";

      const items: RenderItem[] = [];

      for (let i = 0; i < snap.signals.length; i += 1) {
        const sig = snap.signals[i];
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
        const strength =
          sig.side === "bull" ? sig.sellNotional : sig.buyNotional;

        // Show every in-viewport zone in the rail with uniform appearance
        if (showRail && y2 >= -8 && y1 <= mediaSize.height + 8) {
          railEntries.push({
            sig,
            y1,
            y2,
            yCenter,
            height,
            isPinned: false,
            isBroken: false,
            strength,
          });
        }

        const isShown = snap.shownIds.has(sig.id);
        const shouldDrawZone =
          snap.zoneDisplay === "all" ||
          (snap.zoneDisplay === "proximity_rail" &&
            (isShown || snap.proximityIds.has(sig.id))) ||
          (snap.zoneDisplay === "rail_only" && isShown);

        if (!shouldDrawZone) continue;

        const x1Raw = ts.timeToCoordinate(sig.barTime as Time);
        const endCoord = ts.timeToCoordinate(sig.endBarTime as Time);

        let x1: number;
        if (x1Raw !== null) {
          x1 = x1Raw;
        } else if (
          visFrom !== null &&
          sig.barTime < visFrom &&
          (isShown ||
            sig.endBarTime >= visFrom ||
            snap.zoneLengthMode === "until_broken")
        ) {
          x1 = 0;
        } else {
          continue;
        }

        let x2: number;
        if (isShown) {
          x2 = mediaSize.width;
        } else if (endCoord !== null) {
          x2 = Math.max(x1 + 4, endCoord);
        } else if (
          visTo !== null &&
          (sig.endBarTime >= visTo || snap.zoneLengthMode === "until_broken")
        ) {
          x2 = mediaSize.width;
        } else {
          x2 = x1 + Math.max(1, sig.spanBars) * barSpacing;
        }

        if (x2 < -12 || x1 > mediaSize.width + 12) continue;

        const width = Math.max(4, x2 - x1);
        items.push({ sig, x1, width, y1, y2, height });
      }

      context.save();
      context.beginPath();
      context.rect(0, 0, mediaSize.width, mediaSize.height);
      context.clip();

      // Render every zone identically: no border, no dimming, no dashed lines, no PIN/BRK labels
      for (let i = 0; i < items.length; i += 1) {
        const { sig, x1, width, y1, y2, height } = items[i];
        const strokeColor =
          sig.side === "bull" ? snap.colors.bull : snap.colors.bear;
        const fillColor =
          sig.side === "bull" ? snap.colors.bullFill : snap.colors.bearFill;

        context.save();
        context.globalAlpha = 0.9;
        context.fillStyle = fillColor;
        context.fillRect(x1, y1, width, height);

        const touchCount = sig.touchCount ?? 1;
        if (touchCount >= 2 && width >= 28) {
          const labelX = Math.min(x1 + width - 5, mediaSize.width - 5);
          const labelY =
            height >= 10
              ? (y1 + y2) * 0.5
              : sig.side === "bull"
                ? y2 + 7
                : y1 - 7;
          context.setLineDash([]);
          context.fillStyle = strokeColor;
          context.font =
            "600 9px ui-monospace, SFMono-Regular, Menlo, monospace";
          context.textAlign = "right";
          context.textBaseline = "middle";
          context.fillText(`${touchCount}x`, labelX, labelY);
        }
        context.restore();

        zoneBoxes.push({
          signal: sig,
          x1,
          x2: x1 + width,
          y1,
          y2,
        });
      }

      context.restore();
      this.setZoneBoxes(zoneBoxes);
      this.onRailUpdate(railEntries, mediaSize.height);
    });
  }
}

class AbsorptionPaneView implements IPrimitivePaneView {
  private readonly rendererImpl: AbsorptionPaneRenderer;

  constructor(renderer: AbsorptionPaneRenderer) {
    this.rendererImpl = renderer;
  }

  zOrder(): "normal" {
    return "normal";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class AbsorptionPrimitive implements ISeriesPrimitive<Time> {
  private readonly views: readonly IPrimitivePaneView[];
  private requestUpdateFn?: () => void;
  private snapshot: PrimitiveSnapshot;
  private zoneBoxes: HitBox[] = [];
  private readonly onRailUpdate: RailUpdateFn;

  constructor(
    chart: IChartApi,
    series: ISeriesApi<"Candlestick">,
    initial: PrimitiveSnapshot,
    onRailUpdate: RailUpdateFn,
  ) {
    this.snapshot = initial;
    this.onRailUpdate = onRailUpdate;
    const renderer = new AbsorptionPaneRenderer(
      () => chart,
      () => series,
      () => this.snapshot,
      (zones) => {
        this.zoneBoxes = zones;
      },
      (entries, plotHeight) => {
        this.onRailUpdate(entries, plotHeight);
      },
    );
    this.views = [new AbsorptionPaneView(renderer)];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.requestUpdateFn = param.requestUpdate;
  }

  detached(): void {
    this.requestUpdateFn = undefined;
    this.zoneBoxes = [];
    this.onRailUpdate([], 0);
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  update(next: PrimitiveSnapshot): void {
    this.snapshot = next;
    this.requestUpdateFn?.();
  }

  findSignalAt(x: number, y: number): AbsorptionSignal | null {
    for (let i = this.zoneBoxes.length - 1; i >= 0; i -= 1) {
      const box = this.zoneBoxes[i];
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
