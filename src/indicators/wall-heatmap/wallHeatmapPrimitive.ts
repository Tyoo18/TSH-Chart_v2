import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  WallHeatmapParams,
  WallTrailLevel,
  WallTrailSnapshot,
} from "./types";

interface WallHeatmapRenderData {
  snapshots: WallTrailSnapshot[];
  latestWalls: WallTrailLevel[];
  latestTickStep: number;
  activeThresholdUsdt: number;
  timeframeSec: number;
  hasDomFeed: boolean;
  params: WallHeatmapParams;
  isLight: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (full.length !== 6) return `rgba(113,113,122,${alpha})`;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) {
    return `rgba(113,113,122,${alpha})`;
  }
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

function formatUsdtCompact(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 1 : 2)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 100_000 ? 0 : 1)}K`;
  }
  return value.toFixed(0);
}

function buildWallKey(side: "bid" | "ask", price: number): string {
  return `${side}:${price}`;
}

/**
 * Menghitung durasi terlama (ms) tiap level tembok bertahan di atas threshold
 * aktif dengan toleransi 1 snapshot flicker supaya kedipan sesaat tidak memutus streak.
 */
function computePersistentWalls(
  snapshots: WallTrailSnapshot[],
  thresholdUsdt: number,
  sampleIntervalMs: number,
  minPersistMs: number,
): Set<string> | null {
  if (minPersistMs <= 0) return null;

  const activeStreak = new Map<
    string,
    { startMs: number; lastMs: number; missed: number }
  >();
  const qualified = new Set<string>();

  for (const snap of snapshots) {
    const present = new Set<string>();
    for (const lvl of snap.levels) {
      if (lvl.notional < thresholdUsdt) continue;
      const key = buildWallKey(lvl.side, lvl.price);
      present.add(key);

      const streak = activeStreak.get(key);
      if (!streak) {
        activeStreak.set(key, {
          startMs: snap.timestampMs,
          lastMs: snap.timestampMs,
          missed: 0,
        });
      } else {
        streak.lastMs = snap.timestampMs;
        streak.missed = 0;
        if (streak.lastMs - streak.startMs + sampleIntervalMs >= minPersistMs) {
          qualified.add(key);
        }
      }
    }

    for (const [key, streak] of activeStreak.entries()) {
      if (present.has(key)) continue;
      if (streak.missed >= 1) {
        activeStreak.delete(key);
      } else {
        streak.missed += 1;
      }
    }
  }

  return qualified;
}

class WallHeatmapRendererImpl implements IPrimitivePaneRenderer {
  private readonly getData: () => WallHeatmapRenderData;
  private readonly getChart: () => IChartApi | null;
  private readonly getSeries: () => ISeriesApi<"Candlestick"> | null;

  constructor(
    getData: () => WallHeatmapRenderData,
    getChart: () => IChartApi | null,
    getSeries: () => ISeriesApi<"Candlestick"> | null,
  ) {
    this.getData = getData;
    this.getChart = getChart;
    this.getSeries = getSeries;
  }

  draw(target: CanvasRenderingTarget2D): void {
    const chart = this.getChart();
    const series = this.getSeries();
    if (!chart || !series) return;
    const data = this.getData();

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;
      if (width <= 0 || height <= 0) return;

      if (!data.hasDomFeed && data.snapshots.length === 0) {
        ctx.save();
        ctx.font =
          '500 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
        ctx.fillStyle = "#71717a";
        ctx.textBaseline = "top";
        ctx.fillText("Wall HM · open L2 DOM to stream", 12, 34);
        ctx.restore();
        return;
      }

      const timeScale = chart.timeScale();
      const tfSec = Math.max(60, data.timeframeSec);
      const activeThreshold = Math.max(1, data.activeThresholdUsdt);
      const minPersistMs = Math.max(0, data.params.minPersistSeconds * 1000);

      const persistentKeys = computePersistentWalls(
        data.snapshots,
        activeThreshold,
        data.params.sampleIntervalMs,
        minPersistMs,
      );

      const passesFilters = (lvl: WallTrailLevel): boolean => {
        if (lvl.notional < activeThreshold) return false;
        if (persistentKeys && !persistentKeys.has(buildWallKey(lvl.side, lvl.price))) {
          return false;
        }
        return true;
      };

      let maxNotional = activeThreshold;
      for (const snap of data.snapshots) {
        for (const lvl of snap.levels) {
          if (passesFilters(lvl) && lvl.notional > maxNotional) {
            maxNotional = lvl.notional;
          }
        }
      }
      for (const lvl of data.latestWalls) {
        if (passesFilters(lvl) && lvl.notional > maxNotional) {
          maxNotional = lvl.notional;
        }
      }

      const computeBandHeight = (price: number, tickStep: number): number => {
        const y1 = series.priceToCoordinate(price);
        const y2 = series.priceToCoordinate(price + Math.max(tickStep, 1e-8));
        if (y1 === null || y2 === null) return 3;
        return Math.min(18, Math.max(2, Math.abs(y2 - y1)));
      };

      const logMin = Math.log10(activeThreshold);
      const logMax = Math.log10(Math.max(logMin + 0.3, maxNotional));
      const computeAlpha = (notional: number): number => {
        const ratio = Math.min(
          1,
          Math.max(
            0,
            (Math.log10(Math.max(1, notional)) - logMin) / (logMax - logMin),
          ),
        );
        return 0.1 + ratio * (data.params.maxOpacity - 0.1);
      };

      ctx.save();

      // 1. Historical rolling trail (filtered dynamically by active threshold + minPersistSeconds)
      const snapCount = data.snapshots.length;
      let latestTrailX = -1;

      if (snapCount > 0) {
        const barGroups = new Map<number, WallTrailSnapshot[]>();
        for (const snap of data.snapshots) {
          const barTime = Math.floor(snap.timeSec / tfSec) * tfSec;
          const list = barGroups.get(barTime);
          if (list) list.push(snap);
          else barGroups.set(barTime, [snap]);
        }

        const barEntries = Array.from(barGroups.entries()).sort(
          (a, b) => a[0] - b[0],
        );
        const barSpacing = Math.max(4, timeScale.options().barSpacing || 8);

        for (const [barTime, snaps] of barEntries) {
          const rawX = timeScale.timeToCoordinate(barTime as UTCTimestamp);
          if (rawX === null || !Number.isFinite(rawX)) continue;
          const barLeft = rawX - barSpacing / 2;
          const sliceW = Math.max(1.5, barSpacing / snaps.length);

          for (let i = 0; i < snaps.length; i += 1) {
            const snap = snaps[i];
            const sx = barLeft + i * sliceW;
            if (sx + sliceW < 0 || sx > width) continue;
            if (sx + sliceW > latestTrailX) latestTrailX = sx + sliceW;

            for (const lvl of snap.levels) {
              if (!passesFilters(lvl)) continue;
              const y = series.priceToCoordinate(lvl.price);
              if (
                y === null ||
                !Number.isFinite(y) ||
                y < -20 ||
                y > height + 20
              ) {
                continue;
              }
              const h = computeBandHeight(lvl.price, snap.tickStep);
              const baseHex =
                lvl.side === "bid"
                  ? data.params.bidColor
                  : data.params.askColor;
              ctx.fillStyle = hexToRgba(baseHex, computeAlpha(lvl.notional));
              ctx.fillRect(sx, y - h / 2, sliceW + 0.5, h);
            }
          }
        }
      }

      // 2. Live resting wall extension from latest bar to right edge
      const visibleLive = data.latestWalls.filter(passesFilters);
      if (data.params.extendLiveLine && visibleLive.length > 0) {
        const startX =
          latestTrailX >= 0 && latestTrailX < width - 24
            ? latestTrailX
            : Math.max(0, width - 96);

        ctx.font =
          '500 9px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
        ctx.textBaseline = "middle";

        let lastLabelY = -999;
        const sortedLive = visibleLive.sort((a, b) => a.price - b.price);

        for (const lvl of sortedLive) {
          const y = series.priceToCoordinate(lvl.price);
          if (y === null || !Number.isFinite(y) || y < -20 || y > height + 20) {
            continue;
          }
          const h = computeBandHeight(lvl.price, data.latestTickStep);
          const alpha = computeAlpha(lvl.notional);
          const baseHex =
            lvl.side === "bid" ? data.params.bidColor : data.params.askColor;

          ctx.fillStyle = hexToRgba(baseHex, alpha * 0.75);
          ctx.fillRect(startX, y - h / 2, width - startX, h);

          if (data.params.showCurrentLabels && Math.abs(y - lastLabelY) >= 12) {
            const label = formatUsdtCompact(lvl.notional);
            const lw = ctx.measureText(label).width;
            ctx.fillStyle = hexToRgba(baseHex, Math.min(0.95, alpha + 0.45));
            ctx.fillText(label, width - lw - 6, y);
            lastLabelY = y;
          }
        }
      }

      ctx.restore();
    });
  }
}

class WallHeatmapPaneView implements IPrimitivePaneView {
  private readonly rendererImpl: WallHeatmapRendererImpl;

  constructor(
    getData: () => WallHeatmapRenderData,
    getChart: () => IChartApi | null,
    getSeries: () => ISeriesApi<"Candlestick"> | null,
  ) {
    this.rendererImpl = new WallHeatmapRendererImpl(
      getData,
      getChart,
      getSeries,
    );
  }

  zOrder(): "bottom" {
    return "bottom";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class WallHeatmapPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Candlestick"> | null = null;
  private requestUpdateCb: (() => void) | null = null;
  private data: WallHeatmapRenderData = {
    snapshots: [],
    latestWalls: [],
    latestTickStep: 1,
    activeThresholdUsdt: 100_000,
    timeframeSec: 300,
    hasDomFeed: false,
    params: {
      maxDistancePct: 2,
      historyMinutes: 30,
      sampleIntervalMs: 2000,
      minPersistSeconds: 0,
      maxOpacity: 0.48,
      bidColor: "#10b981",
      askColor: "#f43f5e",
      showCurrentLabels: true,
      extendLiveLine: true,
    },
    isLight: false,
  };
  private readonly paneViewsList: readonly IPrimitivePaneView[];

  constructor() {
    this.paneViewsList = [
      new WallHeatmapPaneView(
        () => this.data,
        () => this.chart,
        () => this.series,
      ),
    ];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series as ISeriesApi<"Candlestick">;
    this.requestUpdateCb = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdateCb = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewsList;
  }

  setData(next: WallHeatmapRenderData): void {
    this.data = next;
    this.requestUpdateCb?.();
  }
}
