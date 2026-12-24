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
  x2: number;
  width: number;
  y1: number;
  y2: number;
  height: number;
  endCoord: number | null;
  strength: number;
  isPinned: boolean;
  attenuated: boolean;
}

interface GhostItem {
  sig: AbsorptionSignal;
  x1: number;
  width: number;
  y1: number;
  y2: number;
  height: number;
  isPinned: boolean;
}

export interface PrimitiveSnapshot {
  signals: AbsorptionSignal[];
  zoneLengthMode: AbsorptionZoneLengthMode;
  minZoneHeightPx: number;
  zoneDisplay: AbsorptionZoneDisplayMode;
  hideBrokenInRail: boolean;
  proximityIds: ReadonlySet<string>;
  pinnedIds: ReadonlySet<string>;
  colors: ResolvedAbsorptionColors;
}

type RailUpdateFn = (entries: RailSignalEntry[], plotHeight: number) => void;

function setsEqual(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) {
    if (!b.has(v)) return false;
  }
  return true;
}

class AbsorptionPaneRenderer implements IPrimitivePaneRenderer {
  private readonly getChart: () => IChartApi;
  private readonly getSeries: () => ISeriesApi<"Candlestick">;
  private readonly getSnapshot: () => PrimitiveSnapshot;
  private readonly getHoveredRailIds: () => ReadonlySet<string>;
  private readonly setZoneBoxes: (zones: HitBox[]) => void;
  private readonly onRailUpdate: RailUpdateFn;

  constructor(
    getChart: () => IChartApi,
    getSeries: () => ISeriesApi<"Candlestick">,
    getSnapshot: () => PrimitiveSnapshot,
    getHoveredRailIds: () => ReadonlySet<string>,
    setZoneBoxes: (zones: HitBox[]) => void,
    onRailUpdate: RailUpdateFn,
  ) {
    this.getChart = getChart;
    this.getSeries = getSeries;
    this.getSnapshot = getSnapshot;
    this.getHoveredRailIds = getHoveredRailIds;
    this.setZoneBoxes = setZoneBoxes;
    this.onRailUpdate = onRailUpdate;
  }

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    const snap = this.getSnapshot();
    const hoveredRailIds = this.getHoveredRailIds();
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

      const brokenItems: RenderItem[] = [];
      const holdingItems: RenderItem[] = [];
      const pinnedItems: RenderItem[] = [];
      const ghostItems: GhostItem[] = [];

      for (let i = 0; i < snap.signals.length; i += 1) {
        const sig = snap.signals[i];
        const isPinned = snap.pinnedIds.has(sig.id);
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

        const x1Raw = ts.timeToCoordinate(sig.barTime as Time);
        const endCoord = ts.timeToCoordinate(sig.endBarTime as Time);
        const overlapsX =
          x1Raw !== null ||
          endCoord !== null ||
          (visFrom !== null &&
            sig.barTime < visFrom &&
            sig.endBarTime >= visFrom);

        if (showRail && y2 >= -8 && y1 <= mediaSize.height + 8) {
          const allowBroken = !snap.hideBrokenInRail && overlapsX;
          if (!sig.broken || allowBroken || isPinned) {
            railEntries.push({
              sig,
              y1,
              y2,
              yCenter,
              height,
              isPinned,
              isBroken: sig.broken,
              strength,
            });
          }
        }

        if (showRail && hoveredRailIds.has(sig.id)) {
          const outRight = visTo !== null && sig.barTime > visTo;
          if (!outRight) {
            const gx1 = x1Raw !== null ? Math.max(0, x1Raw) : 0;
            const gWidth = Math.max(4, mediaSize.width - gx1);
            ghostItems.push({
              sig,
              x1: gx1,
              width: gWidth,
              y1,
              y2,
              height,
              isPinned,
            });
          }
        }

        const shouldDrawZone =
          snap.zoneDisplay === "all" ||
          (snap.zoneDisplay === "proximity_rail" &&
            (isPinned ||
              (snap.proximityIds.has(sig.id) &&
                (!sig.broken || !snap.hideBrokenInRail)))) ||
          (snap.zoneDisplay === "rail_only" && isPinned);

        if (!shouldDrawZone) continue;

        let x1: number;
        if (x1Raw !== null) {
          x1 = x1Raw;
        } else if (
          visFrom !== null &&
          sig.barTime < visFrom &&
          (isPinned ||
            sig.endBarTime >= visFrom ||
            (!sig.broken && snap.zoneLengthMode === "until_broken"))
        ) {
          x1 = 0;
        } else {
          continue;
        }

        let x2: number;
        if (isPinned) {
          x2 = mediaSize.width;
        } else if (endCoord !== null) {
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

        const width = Math.max(4, x2 - x1);
        const item: RenderItem = {
          sig,
          x1,
          x2: x1 + width,
          width,
          y1,
          y2,
          height,
          endCoord,
          strength,
          isPinned,
          attenuated: false,
        };

        if (isPinned) {
          pinnedItems.push(item);
        } else if (sig.broken) {
          brokenItems.push(item);
        } else {
          holdingItems.push(item);
        }
      }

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

      pinnedItems.sort((a, b) => b.strength - a.strength);

      const drawOrder: RenderItem[] = brokenItems.slice();
      for (let i = holdingItems.length - 1; i >= 0; i -= 1) {
        drawOrder.push(holdingItems[i]);
      }
      for (let i = pinnedItems.length - 1; i >= 0; i -= 1) {
        drawOrder.push(pinnedItems[i]);
      }

      context.save();
      context.beginPath();
      context.rect(0, 0, mediaSize.width, mediaSize.height);
      context.clip();

      for (let i = 0; i < drawOrder.length; i += 1) {
        const item = drawOrder[i];
        const { sig, x1, width, y1, y2, height, endCoord, isPinned } = item;
        const strokeColor =
          sig.side === "bull" ? snap.colors.bull : snap.colors.bear;
        const fillColor =
          sig.side === "bull" ? snap.colors.bullFill : snap.colors.bearFill;
        const isRailHovered = showRail && hoveredRailIds.has(sig.id);

        context.save();
        if (isPinned) {
          if (sig.broken) {
            context.globalAlpha = 0.78;
            context.setLineDash([3, 3]);
          } else if (sig.isLiveBar) {
            context.globalAlpha = 0.95;
            context.setLineDash([2, 2]);
          }
        } else if (sig.broken) {
          context.globalAlpha = 0.34;
          context.setLineDash([3, 3]);
        } else if (item.attenuated && !isRailHovered) {
          context.globalAlpha = 0.52;
        } else if (sig.isLiveBar) {
          context.globalAlpha = 0.85;
          context.setLineDash([2, 2]);
        }

        context.fillStyle = fillColor;
        context.fillRect(x1, y1, width, height);

        const anchorY = sig.side === "bull" ? y2 : y1;
        context.strokeStyle = strokeColor;
        context.lineWidth = isRailHovered
          ? 1.75
          : isPinned
            ? 1.5
            : sig.broken || item.attenuated
              ? 1
              : 1.25;
        context.beginPath();
        context.moveTo(x1, anchorY);
        context.lineTo(x1 + width, anchorY);
        context.stroke();

        if (!isPinned && endCoord !== null) {
          context.setLineDash([]);
          context.lineWidth = sig.broken || item.attenuated ? 1 : 1.75;
          context.beginPath();
          context.moveTo(x1 + width, y1);
          context.lineTo(x1 + width, y2);
          context.stroke();
        }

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
          context.globalAlpha = item.attenuated && !isPinned ? 0.6 : 0.9;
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

      // Ghost horizontal preview when hovering a marker on the right rail
      for (let i = 0; i < ghostItems.length; i += 1) {
        const g = ghostItems[i];
        const { sig, x1, width, y1, y2, height, isPinned } = g;
        const strokeColor =
          sig.side === "bull" ? snap.colors.bull : snap.colors.bear;
        const fillColor =
          sig.side === "bull" ? snap.colors.bullFill : snap.colors.bearFill;
        const midY = (y1 + y2) * 0.5;

        context.save();
        if (!isPinned) {
          context.globalAlpha = sig.broken ? 0.45 : 0.85;
          context.fillStyle = fillColor;
          context.fillRect(x1, y1, width, height);
        }

        context.strokeStyle = strokeColor;
        context.lineWidth = 1;
        context.setLineDash([4, 3]);
        context.beginPath();
        context.moveTo(x1, midY);
        context.lineTo(mediaSize.width, midY);
        context.stroke();

        const touchCount = sig.touchCount ?? 1;
        const tagText = sig.broken
          ? "BRK"
          : touchCount >= 2
            ? `${touchCount}x`
            : isPinned
              ? "PIN"
              : "";
        if (tagText) {
          context.setLineDash([]);
          context.globalAlpha = 0.95;
          context.fillStyle = strokeColor;
          context.font =
            "600 9px ui-monospace, SFMono-Regular, Menlo, monospace";
          context.textAlign = "right";
          context.textBaseline = "middle";
          const labelY =
            height >= 12 ? midY : sig.side === "bull" ? y2 + 7 : y1 - 7;
          context.fillText(tagText, mediaSize.width - 6, labelY);
        }
        context.restore();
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
  private hoveredRailIds: ReadonlySet<string> = new Set();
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
      () => this.hoveredRailIds,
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

  setHoveredRailIds(next: ReadonlySet<string>): void {
    if (setsEqual(this.hoveredRailIds, next)) return;
    this.hoveredRailIds = next;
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
