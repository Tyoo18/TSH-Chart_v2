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
  snapshotVersion: number;
  latestWalls: WallTrailLevel[];
  latestTickStep: number;
  activeThresholdUsdt: number;
  timeframeSec: number;
  hasDomFeed: boolean;
  hasSyncedDomBook: boolean;
  params: WallHeatmapParams;
  isLight: boolean;
}

const BAYER_LEVELS = 16;
const MIN_COLUMN_WIDTH_PX = 2;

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
 * Menghitung level tembok yang lolos filter Min persist (dengan toleransi 1 flicker).
 * Jika activeStreakOnly = true (mode Hide pulled), hanya mengembalikan level yang
 * streak aktif TERAKHIRNYA masih hidup dan sudah bertahan >= minPersistMs.
 */
function computePersistentWalls(
  snapshots: WallTrailSnapshot[],
  thresholdUsdt: number,
  sampleIntervalMs: number,
  minPersistMs: number,
  activeStreakOnly: boolean,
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
        if (
          !activeStreakOnly &&
          streak.lastMs - streak.startMs + sampleIntervalMs >= minPersistMs
        ) {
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

  if (activeStreakOnly) {
    const currentlyQualified = new Set<string>();
    for (const [key, streak] of activeStreak.entries()) {
      if (streak.lastMs - streak.startMs + sampleIntervalMs >= minPersistMs) {
        currentlyQualified.add(key);
      }
    }
    return currentlyQualified;
  }

  return qualified;
}

interface PreparedTrailCache {
  key: string;
  persistentKeys: Set<string> | null;
  trailMaxNotional: number;
  barEntries: Array<[number, WallTrailSnapshot[]]>;
}

interface MergedSpan {
  side: "bid" | "ask";
  price: number;
  tickStep: number;
  bucket: number;
  x0: number;
  x1: number;
}

class WallHeatmapRendererImpl implements IPrimitivePaneRenderer {
  private readonly getData: () => WallHeatmapRenderData;
  private readonly getChart: () => IChartApi | null;
  private readonly getSeries: () => ISeriesApi<"Candlestick"> | null;
  private readonly patternCache = new DitherPatternCache();
  private trailCache: PreparedTrailCache | null = null;

  constructor(
    getData: () => WallHeatmapRenderData,
    getChart: () => IChartApi | null,
    getSeries: () => ISeriesApi<"Candlestick"> | null,
  ) {
    this.getData = getData;
    this.getChart = getChart;
    this.getSeries = getSeries;
  }

  private getPreparedTrail(
    data: WallHeatmapRenderData,
    activeThreshold: number,
    minPersistMs: number,
    tfSec: number,
    hidePulled: boolean,
  ): PreparedTrailCache {
    const cacheKey = `${data.snapshotVersion}|${data.snapshots.length}|${activeThreshold}|${minPersistMs}|${data.params.sampleIntervalMs}|${tfSec}|${hidePulled ? 1 : 0}`;
    if (this.trailCache && this.trailCache.key === cacheKey) {
      return this.trailCache;
    }

    const persistentKeys = computePersistentWalls(
      data.snapshots,
      activeThreshold,
      data.params.sampleIntervalMs,
      minPersistMs,
      hidePulled,
    );

    const barGroups = new Map<number, WallTrailSnapshot[]>();
    let trailMaxNotional = activeThreshold;

    for (const snap of data.snapshots) {
      const barTime = Math.floor(snap.timeSec / tfSec) * tfSec;
      const list = barGroups.get(barTime);
      if (list) list.push(snap);
      else barGroups.set(barTime, [snap]);

      for (const lvl of snap.levels) {
        if (lvl.notional < activeThreshold) continue;
        if (
          persistentKeys &&
          !persistentKeys.has(buildWallKey(lvl.side, lvl.price))
        ) {
          continue;
        }
        if (lvl.notional > trailMaxNotional) {
          trailMaxNotional = lvl.notional;
        }
      }
    }

    const barEntries = Array.from(barGroups.entries()).sort(
      (a, b) => a[0] - b[0],
    );

    this.trailCache = {
      key: cacheKey,
      persistentKeys,
      trailMaxNotional,
      barEntries,
    };
    return this.trailCache;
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
      // Only apply Hide pulled once the DOM orderbook has actually synced real levels
      const hidePulled = data.params.hidePulled && data.hasSyncedDomBook;

      const prepared = this.getPreparedTrail(
        data,
        activeThreshold,
        minPersistMs,
        tfSec,
        hidePulled,
      );
      const persistentKeys = prepared.persistentKeys;

      const liveKeys = hidePulled ? new Set<string>() : null;
      if (liveKeys) {
        for (const lvl of data.latestWalls) {
          if (lvl.notional >= activeThreshold) {
            liveKeys.add(buildWallKey(lvl.side, lvl.price));
          }
        }
      }

      const passesFilters = (lvl: WallTrailLevel): boolean => {
        if (lvl.notional < activeThreshold) return false;
        const key = buildWallKey(lvl.side, lvl.price);
        if (liveKeys && !liveKeys.has(key)) return false;
        if (persistentKeys && !persistentKeys.has(key)) return false;
        return true;
      };

      let maxNotional = prepared.trailMaxNotional;
      const visibleLive: WallTrailLevel[] = [];
      for (const lvl of data.latestWalls) {
        if (!passesFilters(lvl)) continue;
        visibleLive.push(lvl);
        if (lvl.notional > maxNotional) maxNotional = lvl.notional;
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

      // 1. Historical rolling trail: adaptive column bucketing (zero overlap on 5m/15m)
      //    + horizontal run-length merging (1x fillRect per contiguous wall span)
      let latestTrailX = -1;
      if (prepared.barEntries.length > 0) {
        const barSpacing = Math.max(4, timeScale.options().barSpacing || 8);
        const maxColsPerBar = Math.max(
          1,
          Math.floor(barSpacing / MIN_COLUMN_WIDTH_PX),
        );
        const activeSpans = new Map<string, MergedSpan>();
        const flushSpan = (span: MergedSpan): void => {
          const spanW = span.x1 - span.x0;
          if (spanW <= 0) return;
          const y = series.priceToCoordinate(span.price);
          if (y === null || !Number.isFinite(y) || y < -20 || y > height + 20) {
            return;
          }
          const h = computeBandHeight(span.price, span.tickStep);
          const baseHex =
            span.side === "bid" ? data.params.bidColor : data.params.askColor;

          if (isDither) {
            const pattern = this.patternCache.get(
              ctx,
              span.side,
              baseHex,
              dotSize,
              data.params.maxOpacity,
              data.isLight,
              span.bucket,
            );
            ctx.fillStyle =
              pattern ??
              rgbaWithBoost(baseHex, data.params.maxOpacity * 0.5, 0);
            ctx.fillRect(span.x0, y - h / 2, spanW, h);
          } else {
            const t = span.bucket / (BAYER_LEVELS - 1);
            const alpha = 0.14 + t * (data.params.maxOpacity - 0.14);
            const boost = data.isLight ? 0 : t * t * 0.25;
            ctx.fillStyle = rgbaWithBoost(baseHex, alpha, boost);
            ctx.fillRect(span.x0, y - h / 2, spanW, h);
          }
        };

        const flushAllSpans = () => {
          for (const span of activeSpans.values()) {
            flushSpan(span);
          }
          activeSpans.clear();
        };

        const pushColumn = (
          colLeft: number,
          colRight: number,
          levels: Map<
            string,
            { side: "bid" | "ask"; price: number; notional: number; tickStep: number }
          >,
        ) => {
          const x0 = Math.round(colLeft);
          const x1 = Math.max(x0 + 1, Math.round(colRight));
          if (x1 > latestTrailX) latestTrailX = x1;

          for (const [key, span] of activeSpans.entries()) {
            const next = levels.get(key);
            if (!next) {
              flushSpan(span);
              activeSpans.delete(key);
              continue;
            }
            const nextBucket = computeBucket(next.notional);
            if (span.bucket !== nextBucket || x0 > span.x1 + 1) {
              flushSpan(span);
              activeSpans.delete(key);
            }
          }

          for (const [key, lvl] of levels.entries()) {
            const bucket = computeBucket(lvl.notional);
            const existing = activeSpans.get(key);
            if (existing) {
              existing.x1 = x1;
              existing.tickStep = lvl.tickStep;
            } else {
              activeSpans.set(key, {
                side: lvl.side,
                price: lvl.price,
                tickStep: lvl.tickStep,
                bucket,
                x0,
                x1,
              });
            }
          }
        };

        for (const [barTime, snaps] of prepared.barEntries) {
          const rawX = timeScale.timeToCoordinate(barTime as UTCTimestamp);
          if (rawX === null || !Number.isFinite(rawX)) continue;
          const barLeft = rawX - barSpacing / 2;
          if (barLeft + barSpacing < 0 || barLeft > width) continue;

          const colCount = Math.min(snaps.length, maxColsPerBar);
          const colWidth = barSpacing / colCount;

          if (colCount === snaps.length) {
            for (let i = 0; i < snaps.length; i += 1) {
              const snap = snaps[i];
              const colLevels = new Map<
                string,
                {
                  side: "bid" | "ask";
                  price: number;
                  notional: number;
                  tickStep: number;
                }
              >();
              for (const lvl of snap.levels) {
                if (!passesFilters(lvl)) continue;
                const key = buildWallKey(lvl.side, lvl.price);
                colLevels.set(key, {
                  side: lvl.side,
                  price: lvl.price,
                  notional: lvl.notional,
                  tickStep: snap.tickStep,
                });
              }
              const cx0 = barLeft + i * colWidth;
              pushColumn(cx0, cx0 + colWidth, colLevels);
            }
          } else {
            for (let c = 0; c < colCount; c += 1) {
              const sStart = Math.floor((c * snaps.length) / colCount);
              const sEnd = Math.floor(((c + 1) * snaps.length) / colCount);
              const colLevels = new Map<
                string,
                {
                  side: "bid" | "ask";
                  price: number;
                  notional: number;
                  tickStep: number;
                }
              >();

              for (let i = sStart; i < sEnd; i += 1) {
                const snap = snaps[i];
                for (const lvl of snap.levels) {
                  if (!passesFilters(lvl)) continue;
                  const key = buildWallKey(lvl.side, lvl.price);
                  const prev = colLevels.get(key);
                  if (!prev || lvl.notional > prev.notional) {
                    colLevels.set(key, {
                      side: lvl.side,
                      price: lvl.price,
                      notional: lvl.notional,
                      tickStep: snap.tickStep,
                    });
                  }
                }
              }

              const cx0 = barLeft + c * colWidth;
              pushColumn(cx0, cx0 + colWidth, colLevels);
            }
          }
        }

        flushAllSpans();
      }

      // 2. Live resting wall extension from latest bar to right edge
      if (data.params.extendLiveLine && visibleLive.length > 0) {
        const startX =
          latestTrailX >= 0 && latestTrailX < width - 24
            ? latestTrailX
            : Math.max(0, width - 96);

        ctx.font =
          '600 10.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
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

          if (data.params.showCurrentLabels && Math.abs(y - lastLabelY) >= 16) {
            const sideTag = lvl.side === "bid" ? "B" : "A";
            const label = `${sideTag} ${formatUsdtCompact(lvl.notional)}`;
            const lw = ctx.measureText(label).width;
            const padX = 4;
            const pillW = lw + padX * 2;
            const pillH = 14;
            const pillX = width - pillW - 4;
            const pillY = y - pillH / 2;

            ctx.fillStyle = data.isLight
              ? "rgba(245, 245, 243, 0.94)"
              : "rgba(9, 9, 11, 0.9)";
            ctx.fillRect(pillX, pillY, pillW, pillH);

            ctx.strokeStyle = rgbaWithBoost(baseHex, 0.85, 0);
            ctx.lineWidth = 1;
            ctx.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, pillH - 1);

            ctx.fillStyle = data.isLight ? "#111113" : "#f4f4f5";
            ctx.fillText(label, pillX + padX, y + 0.5);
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
    snapshotVersion: 0,
    latestWalls: [],
    latestTickStep: 1,
    activeThresholdUsdt: 100_000,
    timeframeSec: 300,
    hasDomFeed: false,
    hasSyncedDomBook: false,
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
