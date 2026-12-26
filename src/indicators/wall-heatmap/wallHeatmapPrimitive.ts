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
import {
  DEFAULT_WALL_HEATMAP_PARAMS,
  type WallHeatmapParams,
  type WallTrailLevel,
  type WallTrailSnapshot,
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

const BAYER_LEVELS = 16;

// Ordered Bayer 4x4 threshold matrix (0..15)
const BAYER_4X4_INT: readonly (readonly number[])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (full.length !== 6) return [113, 113, 122];
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return [113, 113, 122];
  return [r, g, b];
}

function rgbaWithBoost(
  hex: string,
  alpha: number,
  lightnessBoost: number,
): string {
  const [r, g, b] = parseHexRgb(hex);
  const mix = (c: number) =>
    Math.round(c + (255 - c) * Math.min(1, Math.max(0, lightnessBoost)));
  return `rgba(${mix(r)},${mix(g)},${mix(b)},${alpha.toFixed(3)})`;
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

interface PatternCacheEntry {
  key: string;
  patterns: Array<CanvasPattern | null>;
}

/**
 * Cache 16 tile CanvasPattern Bayer 4x4 (dual-encoding: dither density + opacity + brightness).
 * Mengganti ribuan fillRect per dot menjadi 1x fillRect per band tembok.
 */
class DitherPatternCache {
  private bidCache: PatternCacheEntry | null = null;
  private askCache: PatternCacheEntry | null = null;

  private buildPatterns(
    ctx: CanvasRenderingContext2D,
    hex: string,
    dotSize: number,
    maxOpacity: number,
    isLight: boolean,
  ): Array<CanvasPattern | null> {
    const cell = dotSize + 1;
    const tileSize = cell * 4;
    const patterns: Array<CanvasPattern | null> = [];

    for (let level = 0; level < BAYER_LEVELS; level += 1) {
      const t = level / (BAYER_LEVELS - 1);
      const alpha = maxOpacity * (0.24 + t * 0.76);
      // Pada dark theme, tembok terbesar sedikit lebih terang; pada light theme tetap tegas tanpa pudar
      const boost = isLight ? 0 : t * t * 0.28;
      const fillStyle = rgbaWithBoost(hex, alpha, boost);

      const tile = document.createElement("canvas");
      tile.width = tileSize;
      tile.height = tileSize;
      const tctx = tile.getContext("2d");
      if (!tctx) {
        patterns.push(null);
        continue;
      }

      tctx.fillStyle = fillStyle;
      for (let gy = 0; gy < 4; gy += 1) {
        const row = BAYER_4X4_INT[gy];
        for (let gx = 0; gx < 4; gx += 1) {
          if (row[gx] <= level) {
            tctx.fillRect(gx * cell, gy * cell, dotSize, dotSize);
          }
        }
      }

      patterns.push(ctx.createPattern(tile, "repeat"));
    }

    return patterns;
  }

  get(
    ctx: CanvasRenderingContext2D,
    side: "bid" | "ask",
    hex: string,
    dotSize: number,
    maxOpacity: number,
    isLight: boolean,
    bucket: number,
  ): CanvasPattern | null {
    const cacheKey = `${hex}|${dotSize}|${maxOpacity.toFixed(2)}|${isLight ? 1 : 0}`;
    const existing = side === "bid" ? this.bidCache : this.askCache;
    if (existing && existing.key === cacheKey) {
      return existing.patterns[bucket] ?? null;
    }

    const built: PatternCacheEntry = {
      key: cacheKey,
      patterns: this.buildPatterns(ctx, hex, dotSize, maxOpacity, isLight),
    };
    if (side === "bid") this.bidCache = built;
    else this.askCache = built;
    return built.patterns[bucket] ?? null;
  }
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
  private readonly patternCache = new DitherPatternCache();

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
      const isDither = data.params.renderStyle === "dither";
      const dotSize = data.params.dotSize;

      const persistentKeys = computePersistentWalls(
        data.snapshots,
        activeThreshold,
        data.params.sampleIntervalMs,
        minPersistMs,
      );

      const passesFilters = (lvl: WallTrailLevel): boolean => {
        if (lvl.notional < activeThreshold) return false;
        if (
          persistentKeys &&
          !persistentKeys.has(buildWallKey(lvl.side, lvl.price))
        ) {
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
        if (y1 === null || y2 === null) return isDither ? dotSize + 2 : 3;
        return Math.min(20, Math.max(isDither ? dotSize + 1 : 2, Math.abs(y2 - y1)));
      };

      const logMin = Math.log10(activeThreshold);
      const logMax = Math.log10(Math.max(logMin + 0.3, maxNotional));
      const computeRatio = (notional: number): number =>
        Math.min(
          1,
          Math.max(
            0,
            (Math.log10(Math.max(1, notional)) - logMin) / (logMax - logMin),
          ),
        );

      const computeBucket = (notional: number): number => {
        const ratio = computeRatio(notional);
        return Math.min(
          BAYER_LEVELS - 1,
          Math.max(1, Math.round(ratio * (BAYER_LEVELS - 1))),
        );
      };

      ctx.save();

      // 1. Historical rolling trail (1x fillRect per band using CanvasPattern)
      let latestTrailX = -1;
      if (data.snapshots.length > 0) {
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

          if (barLeft + barSpacing < 0 || barLeft > width) continue;

          for (let i = 0; i < snaps.length; i += 1) {
            const snap = snaps[i];
            const sx = barLeft + i * sliceW;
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

              if (isDither) {
                const bucket = computeBucket(lvl.notional);
                const pattern = this.patternCache.get(
                  ctx,
                  lvl.side,
                  baseHex,
                  dotSize,
                  data.params.maxOpacity,
                  data.isLight,
                  bucket,
                );
                ctx.fillStyle =
                  pattern ??
                  rgbaWithBoost(baseHex, data.params.maxOpacity * 0.5, 0);
                ctx.fillRect(sx, y - h / 2, sliceW + 0.5, h);
              } else {
                const t = computeRatio(lvl.notional);
                const alpha = 0.14 + t * (data.params.maxOpacity - 0.14);
                const boost = data.isLight ? 0 : t * t * 0.25;
                ctx.fillStyle = rgbaWithBoost(baseHex, alpha, boost);
                ctx.fillRect(sx, y - h / 2, sliceW + 0.5, h);
              }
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
          const baseHex =
            lvl.side === "bid" ? data.params.bidColor : data.params.askColor;
          const t = computeRatio(lvl.notional);

          if (isDither) {
            const bucket = computeBucket(lvl.notional);
            const pattern = this.patternCache.get(
              ctx,
              lvl.side,
              baseHex,
              dotSize,
              data.params.maxOpacity * 0.9,
              data.isLight,
              bucket,
            );
            ctx.fillStyle =
              pattern ??
              rgbaWithBoost(baseHex, data.params.maxOpacity * 0.5, 0);
            ctx.fillRect(startX, y - h / 2, width - startX, h);
          } else {
            const alpha = (0.14 + t * (data.params.maxOpacity - 0.14)) * 0.85;
            const boost = data.isLight ? 0 : t * t * 0.25;
            ctx.fillStyle = rgbaWithBoost(baseHex, alpha, boost);
            ctx.fillRect(startX, y - h / 2, width - startX, h);
          }

          if (data.params.showCurrentLabels && Math.abs(y - lastLabelY) >= 12) {
            const label = formatUsdtCompact(lvl.notional);
            const lw = ctx.measureText(label).width;
            const labelAlpha = Math.min(0.95, 0.45 + t * 0.5);
            const labelBoost = data.isLight ? 0 : t * 0.25;
            ctx.fillStyle = rgbaWithBoost(baseHex, labelAlpha, labelBoost);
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
    params: { ...DEFAULT_WALL_HEATMAP_PARAMS },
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
