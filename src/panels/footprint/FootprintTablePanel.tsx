import { useChartCrosshairForMarket } from "../../chart/chartCrosshairBus";
import { AsyncState } from "../../components/AsyncState";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatLevelPrice } from "../../indicators/footprint/footprintMath";
import {
  colorWithAlpha,
  resolveFootprintColors,
  type ResolvedFootprintColors,
} from "../../indicators/footprint/footprintPrimitive";
import {
  clearFootprintPinnedBar,
  setFootprintPinnedBar,
  useFootprintCrosshair,
  useFootprintPinnedBar,
  useFootprintSyncSnapshot,
} from "../../indicators/footprint/footprintSync";
import {
  formatCompactUsd,
  type FootprintBar,
  type FootprintLevel,
} from "../../indicators/footprint/types";

interface FootprintTablePanelProps {
  paneId?: string;
  symbol: string;
  isBottom: boolean;
  compactMobile?: boolean;
}

type EffectiveTableMode = "bid_ask" | "profile" | "delta";
type CandleSourceMode = "hover" | "live" | "pinned";

const FP_TABLE_STORAGE_KEY = "tsh-chart:fp-table-settings:v1";

function loadFpTableSourceMode(): CandleSourceMode {
  if (typeof window === "undefined") return "hover";
  try {
    const raw = window.localStorage.getItem(FP_TABLE_STORAGE_KEY);
    if (!raw) return "hover";
    const parsed = JSON.parse(raw) as { sourceMode?: string };
    if (parsed.sourceMode === "live" || parsed.sourceMode === "hover") {
      return parsed.sourceMode;
    }
    return "hover";
  } catch {
    return "hover";
  }
}

function loadFpTableControlsCollapsed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(FP_TABLE_STORAGE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { controlsCollapsed?: boolean };
    if (typeof parsed.controlsCollapsed === "boolean") {
      return parsed.controlsCollapsed;
    }
    return true;
  } catch {
    return true;
  }
}

function saveFpTableSettings(patch: {
  sourceMode?: CandleSourceMode;
  controlsCollapsed?: boolean;
}): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(FP_TABLE_STORAGE_KEY);
    const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const next: Record<string, unknown> = { ...prev };
    if (patch.sourceMode !== undefined) {
      next.sourceMode = patch.sourceMode === "live" ? "live" : "hover";
    }
    if (patch.controlsCollapsed !== undefined) {
      next.controlsCollapsed = patch.controlsCollapsed;
    }
    window.localStorage.setItem(FP_TABLE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function saveFpTableSourceMode(sourceMode: CandleSourceMode): void {
  saveFpTableSettings({ sourceMode });
}
type TableLayout = "matrix" | "bar";
type WindowSize = 8 | 12 | 20;
type LevelLookup = Record<number, FootprintLevel>;

interface MatrixColumn {
  bar: FootprintBar;
  levelsByBucket: LevelLookup;
}

interface HoveredCellState {
  bar: FootprintBar;
  level: FootprintLevel;
}

const WINDOW_OPTIONS: readonly WindowSize[] = [8, 12, 20];
const MAX_MATRIX_ROWS = 180;
const PRICE_COL_W = 72;

function formatClock(sec: number): string {
  const d = new Date(sec * 1000);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatCellShort(value: number, withSign = false): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  const sign = value < 0 ? "-" : withSign && value > 0 ? "+" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000)
    return `${sign}${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) {
    const v = abs / 1_000_000;
    return `${sign}${v >= 10 ? Math.round(v) : v.toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    const v = abs / 1_000;
    return `${sign}${v >= 10 ? Math.round(v) : v.toFixed(v < 1 ? 1 : 0)}K`;
  }
  return `${sign}${Math.round(abs)}`;
}

function useThemeRevision(): number {
  const [rev, setRev] = useState(0);
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => setRev((n) => n + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "class"],
    });
    return () => observer.disconnect();
  }, []);
  return rev;
}

function getLevelBorderStyle(
  lvl: FootprintLevel,
  showPoc: boolean,
  showImbalances: boolean,
  highlightAbsorption: boolean,
  colors: ResolvedFootprintColors,
): React.CSSProperties {
  const style: React.CSSProperties = {};
  if (showImbalances && lvl.sellImbalance)
    style.borderLeftColor = colors.imbalanceBid;
  if (showImbalances && lvl.buyImbalance)
    style.borderRightColor = colors.imbalanceAsk;
  if (highlightAbsorption && lvl.absorptionSide === "bear") {
    style.borderTopColor = colors.absBear;
    style.borderTopWidth = 2;
    style.borderTopStyle = "solid";
  }
  if (highlightAbsorption && lvl.absorptionSide === "bull") {
    style.borderBottomColor = colors.absBull;
    style.borderBottomWidth = 2;
    style.borderBottomStyle = "solid";
  }
  if (showPoc && lvl.isPoc) {
    style.outline = `1px solid ${colors.poc}`;
    style.outlineOffset = "-1px";
  }
  return style;
}

function buildSignalTags(
  lvl: FootprintLevel,
  showImbalances: boolean,
  highlightAbsorption: boolean,
): string[] {
  const tags: string[] = [];
  if (lvl.isPoc) tags.push("POC");
  if (showImbalances && lvl.sellImbalance) tags.push("SI");
  if (showImbalances && lvl.buyImbalance) tags.push("BI");
  if (highlightAbsorption && lvl.absorptionSide === "bull") tags.push("ABS+");
  if (highlightAbsorption && lvl.absorptionSide === "bear") tags.push("ABS-");
  return tags;
}

interface CandleSpineProps {
  bar: FootprintBar;
  rowLow: number;
  rowHigh: number;
  isFirst: boolean;
  isLast: boolean;
  prevRowLow: number | null;
  candleUp: string;
  candleDown: string;
  bodyWidthPx: number;
  title?: string;
  className: string;
}

function CandleSpine({
  bar,
  rowLow,
  rowHigh,
  isFirst,
  isLast,
  prevRowLow,
  candleUp,
  candleDown,
  bodyWidthPx,
  title,
  className,
}: CandleSpineProps) {
  const span = rowHigh - rowLow;
  if (!Number.isFinite(span) || span <= 0) {
    return <span className={className} aria-hidden="true" />;
  }

  const isUp = bar.close >= bar.open;
  const candleColor = isUp ? candleUp : candleDown;
  const bodyHigh = Math.max(bar.open, bar.close);
  const bodyLow = Math.min(bar.open, bar.close);
  const isDoji = Math.abs(bodyHigh - bodyLow) <= span * 1e-6;
  const isFlatBar = Math.abs(bar.high - bar.low) <= span * 1e-6;

  const toTopPct = (price: number) =>
    Math.max(0, Math.min(100, ((rowHigh - price) / span) * 100));

  const hasWick = isFlatBar
    ? (bar.high > rowLow && bar.high <= rowHigh) ||
      (isFirst && bar.high > rowHigh) ||
      (isLast && bar.high <= rowLow)
    : bar.high > rowLow && bar.low < rowHigh;

  const hasBody = isDoji
    ? (bar.open > rowLow && bar.open <= rowHigh) ||
      (isFirst && bar.open > rowHigh) ||
      (isLast && bar.open <= rowLow)
    : bodyHigh > rowLow && bodyLow < rowHigh;

  const hasClose =
    (bar.close > rowLow && bar.close <= rowHigh) ||
    (isFirst && bar.close > rowHigh) ||
    (isLast && bar.close <= rowLow) ||
    (prevRowLow !== null && bar.close > rowHigh && bar.close <= prevRowLow);

  const wickTopPct = bar.high >= rowHigh ? 0 : toTopPct(bar.high);
  const wickBottomStyle =
    bar.low <= rowLow && !isLast ? "0%" : `${100 - toTopPct(bar.low)}%`;

  const bodyTopPct = bodyHigh >= rowHigh ? 0 : toTopPct(bodyHigh);
  const bodyBottomStyle =
    bodyLow <= rowLow && !isLast ? "0%" : `${100 - toTopPct(bodyLow)}%`;

  let closeTransform = "translateY(-50%)";
  if (isFirst && bar.close > rowHigh) {
    closeTransform = "translateY(0)";
  } else if (isLast && bar.close <= rowLow) {
    closeTransform = "translateY(-100%)";
  }

  return (
    <span
      className={className}
      title={title}
      aria-hidden={title ? undefined : true}
    >
      {hasWick ? (
        <span
          className="absolute left-1/2 z-10 w-px -translate-x-1/2"
          style={{
            top: `${wickTopPct}%`,
            bottom: wickBottomStyle,
            minHeight: isFlatBar ? "1px" : undefined,
            backgroundColor: candleColor,
          }}
        />
      ) : null}

      {hasBody ? (
        isDoji ? (
          <span
            className="absolute left-1/2 h-px -translate-x-1/2 -translate-y-1/2"
            style={{
              top: `${toTopPct(bar.open)}%`,
              width: `${bodyWidthPx}px`,
              backgroundColor: candleColor,
            }}
          />
        ) : (
          <span
            className="absolute left-1/2 -translate-x-1/2"
            style={{
              top: `${bodyTopPct}%`,
              bottom: bodyBottomStyle,
              width: `${bodyWidthPx}px`,
              minHeight: "1.5px",
              backgroundColor: candleColor,
            }}
          />
        )
      ) : null}

      {hasClose ? (
        <span
          className="absolute inset-x-0 h-0.5 bg-(--tsh-text-primary)"
          style={{
            top: `${toTopPct(bar.close)}%`,
            transform: closeTransform,
          }}
        />
      ) : null}
    </span>
  );
}

export function FootprintTablePanel({
  paneId,
  symbol,
  isBottom,
  compactMobile = false,
}: FootprintTablePanelProps) {
  const snapshot = useFootprintSyncSnapshot(paneId);
  const externalPinnedBarTime = useFootprintPinnedBar(paneId);
  const fpCrosshairTime = useFootprintCrosshair(paneId, snapshot?.symbol, snapshot?.timeframe);
  const chartCrosshairTime = useChartCrosshairForMarket(snapshot?.symbol, snapshot?.timeframe);
  const crosshairTime = chartCrosshairTime ?? fpCrosshairTime;
  const themeRev = useThemeRevision();

  const [lockedMode, setLockedMode] = useState<EffectiveTableMode | null>(null);
  const [layoutPref, setLayoutPref] = useState<TableLayout>("matrix");
  const [windowSize, setWindowSize] = useState<WindowSize>(12);
  const [sourceMode, setSourceMode] = useState<CandleSourceMode>(loadFpTableSourceMode);
  const [controlsCollapsed, setControlsCollapsed] = useState<boolean>(
    loadFpTableControlsCollapsed,
  );
  const [pinnedBarTime, setPinnedBarTime] = useState<number | null>(null);
  const [hoveredCell, setHoveredCell] = useState<HoveredCellState | null>(null);
  const [tappedBucketIdx, setTappedBucketIdx] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const hoveringTableRef = useRef(false);
  const [barContainerEl, setBarContainerEl] = useState<HTMLDivElement | null>(
    null,
  );
  const [barContainerWidth, setBarContainerWidth] = useState(280);

  useEffect(() => {
    if (!barContainerEl) return;
    const updateWidth = () => {
      const next = Math.round(barContainerEl.getBoundingClientRect().width);
      if (next > 0) {
        setBarContainerWidth((prev) => (prev === next ? prev : next));
      }
    };
    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(barContainerEl);
    return () => ro.disconnect();
  }, [barContainerEl]);

  const effectiveLayout: TableLayout =
    isBottom && !compactMobile ? layoutPref : "bar";
  const followedChartMode: EffectiveTableMode =
    snapshot?.params.mode === "delta"
      ? "delta"
      : snapshot?.params.mode === "profile"
        ? "profile"
        : "bid_ask";
  const effectiveMode: EffectiveTableMode = lockedMode ?? followedChartMode;

  useEffect(() => {
    const until = snapshot?.meta.backoffUntil ?? 0;
    if (until <= Date.now()) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= until) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [snapshot?.meta.backoffUntil]);

  useEffect(() => {
    setPinnedBarTime(null);
    setHoveredCell(null);
    clearFootprintPinnedBar(paneId);
    setSourceMode((prev) => (prev === "pinned" ? "hover" : prev));
  }, [snapshot?.symbol, snapshot?.timeframe, paneId]);

  useEffect(() => {
    if (externalPinnedBarTime !== null) {
      setPinnedBarTime(externalPinnedBarTime);
      setHoveredCell(null);
      setTappedBucketIdx(null);
      setSourceMode("pinned");
    } else {
      setPinnedBarTime(null);
      setSourceMode((prev) => (prev === "pinned" ? loadFpTableSourceMode() : prev));
    }
  }, [externalPinnedBarTime]);

  const colors = useMemo(() => {
    void themeRev;
    if (!snapshot) return null;
    return resolveFootprintColors(snapshot.params);
  }, [snapshot, themeRev]);

  const { dataBarIndices, latestDataBar } = useMemo(() => {
    const indices: number[] = [];
    const bars = snapshot?.bars ?? [];
    for (let i = 0; i < bars.length; i += 1) {
      if (bars[i].hasData) indices.push(i);
    }
    const latest =
      indices.length > 0 ? bars[indices[indices.length - 1]] : null;
    return { dataBarIndices: indices, latestDataBar: latest };
  }, [snapshot]);

  const activeBarTime =
    sourceMode === "live"
      ? (latestDataBar?.barTime ?? null)
      : sourceMode === "pinned"
        ? (pinnedBarTime ?? latestDataBar?.barTime ?? null)
        : (crosshairTime ?? latestDataBar?.barTime ?? null);

  const isPinnedMissingData =
    sourceMode === "pinned" &&
    pinnedBarTime !== null &&
    !(snapshot?.bars.some((b) => b.barTime === pinnedBarTime && b.hasData));

  const activeBar = useMemo(() => {
    if (!snapshot || activeBarTime === null) {
      return sourceMode === "pinned" ? null : latestDataBar;
    }
    const found = snapshot.bars.find(
      (b) => b.barTime === activeBarTime && b.hasData,
    );
    if (sourceMode === "pinned") return found ?? null;
    return found ?? latestDataBar;
  }, [snapshot, activeBarTime, latestDataBar, sourceMode]);

  const matrixData = useMemo(() => {
    if (!snapshot || !latestDataBar || effectiveLayout !== "matrix") {
      return {
        columns: [] as MatrixColumn[],
        buckets: [] as number[],
        priceByBucket: {} as Record<number, number>,
        totalBuckets: 0,
      };
    }

    const bars = snapshot.bars;
    const latestIdx = dataBarIndices[dataBarIndices.length - 1];
    const targetIdx =
      activeBarTime !== null
        ? bars.findIndex((b) => b.barTime === activeBarTime)
        : -1;

    let endIdx = latestIdx;
    if (targetIdx >= 0 && targetIdx < latestIdx - windowSize + 1) {
      endIdx = Math.min(latestIdx, targetIdx + Math.floor(windowSize / 2));
    }
    const startIdx = Math.max(0, endIdx - windowSize + 1);

    const columns: MatrixColumn[] = [];
    const bucketSet = new Set<number>();
    const priceByBucket: Record<number, number> = {};

    for (let i = startIdx; i <= endIdx; i += 1) {
      const bar = bars[i];
      const levelsByBucket: LevelLookup = {};
      if (bar.hasData) {
        for (let j = 0; j < bar.levels.length; j += 1) {
          const lvl = bar.levels[j];
          levelsByBucket[lvl.bucketIdx] = lvl;
          bucketSet.add(lvl.bucketIdx);
          if (priceByBucket[lvl.bucketIdx] === undefined) {
            priceByBucket[lvl.bucketIdx] = lvl.priceMid;
          }
        }
      }
      columns.push({ bar, levelsByBucket });
    }

    const allBuckets = Array.from(bucketSet).sort((a, b) => b - a);
    let buckets = allBuckets;
    if (allBuckets.length > MAX_MATRIX_ROWS) {
      const anchorBucket =
        activeBar?.pocBucketIdx ??
        allBuckets[Math.floor(allBuckets.length / 2)];
      const anchorPos = Math.max(0, allBuckets.indexOf(anchorBucket));
      const half = Math.floor(MAX_MATRIX_ROWS / 2);
      const sliceStart = Math.max(
        0,
        Math.min(allBuckets.length - MAX_MATRIX_ROWS, anchorPos - half),
      );
      buckets = allBuckets.slice(sliceStart, sliceStart + MAX_MATRIX_ROWS);
    }

    return {
      columns,
      buckets,
      priceByBucket,
      totalBuckets: allBuckets.length,
    };
  }, [
    snapshot,
    latestDataBar,
    effectiveLayout,
    dataBarIndices,
    activeBarTime,
    windowSize,
    activeBar?.pocBucketIdx,
  ]);

  useEffect(() => {
    if (
      effectiveLayout !== "matrix" ||
      activeBarTime === null ||
      hoveringTableRef.current
    ) {
      return;
    }
    const container = scrollRef.current;
    if (!container) return;
    const th = container.querySelector<HTMLElement>(
      `[data-fp-col="${activeBarTime}"]`,
    );
    if (!th) return;
    const colLeft = th.offsetLeft;
    const colRight = colLeft + th.offsetWidth;
    const visibleLeft = container.scrollLeft + PRICE_COL_W;
    const visibleRight = container.scrollLeft + container.clientWidth;
    if (colLeft < visibleLeft) {
      container.scrollLeft = Math.max(0, colLeft - PRICE_COL_W);
    } else if (colRight > visibleRight) {
      container.scrollLeft = colRight - container.clientWidth;
    }
  }, [effectiveLayout, activeBarTime, matrixData.columns.length]);

  const stepBar = (dir: -1 | 1) => {
    if (!snapshot || dataBarIndices.length === 0) return;
    const anchorTime =
      sourceMode === "pinned" && pinnedBarTime !== null
        ? pinnedBarTime
        : activeBar?.barTime ?? null;
    let nextBarTime: number;
    if (anchorTime !== null && !activeBar) {
      // Starting from a pinned candle without footprint data: jump to nearest data bar in step direction
      const targetIdx =
        dir < 0
          ? [...dataBarIndices]
              .reverse()
              .find((idx) => snapshot.bars[idx].barTime < anchorTime)
          : dataBarIndices.find((idx) => snapshot.bars[idx].barTime > anchorTime);
      const resolvedIdx =
        targetIdx ??
        (dir < 0
          ? dataBarIndices[0]
          : dataBarIndices[dataBarIndices.length - 1]);
      nextBarTime = snapshot.bars[resolvedIdx].barTime;
    } else {
      const currentIdx = anchorTime !== null
        ? snapshot.bars.findIndex((b) => b.barTime === anchorTime)
        : dataBarIndices[dataBarIndices.length - 1];
      const pos = dataBarIndices.indexOf(currentIdx);
      const nextPos = Math.min(
        dataBarIndices.length - 1,
        Math.max(0, (pos === -1 ? dataBarIndices.length - 1 : pos) + dir),
      );
      nextBarTime = snapshot.bars[dataBarIndices[nextPos]].barTime;
    }
    setPinnedBarTime(nextBarTime);
    setSourceMode("pinned");
    if (paneId) setFootprintPinnedBar(paneId, nextBarTime);
  };

  if (!snapshot || !colors) {
    return (
      <div className="flex flex-1 items-center justify-center bg-(--tsh-surface) px-4 text-center font-mono text-[10px] text-(--tsh-text-muted)">
        Footprint indicator is off. Add Footprint from Indicators to populate
        this table.
      </div>
    );
  }

  const { params, spec, meta } = snapshot;
  const backoffSec =
    meta.backoffUntil > nowMs
      ? Math.ceil((meta.backoffUntil - nowMs) / 1000)
      : 0;
  const statusLabel =
    backoffSec > 0
      ? `backoff ${backoffSec}s`
      : meta.scanning
        ? "loading..."
        : meta.stoppedByError
          ? "error"
          : meta.paused
            ? "paused"
            : `${meta.coveredBarCount}/${meta.barCount}`;
  const isDifferentSymbol = snapshot.symbol !== symbol;
  const readoutBar = hoveredCell?.bar ?? activeBar;
  const tappedReadoutLevel =
    tappedBucketIdx !== null && readoutBar
      ? (readoutBar.levels.find((l) => l.bucketIdx === tappedBucketIdx) ?? null)
      : null;
  const readoutLevel =
    hoveredCell?.level ?? tappedReadoutLevel ?? readoutBar?.levels[0] ?? null;

  const backfillAsyncState =
    meta.stoppedByError || meta.scanning || backoffSec > 0 ? (
      <AsyncState
        status={meta.stoppedByError ? "error" : "loading"}
        label={
          backoffSec > 0
            ? `Backoff (${backoffSec}s)...`
            : "Backfilling footprint..."
        }
        errorMessage={meta.errorMessage ?? "Backfill error"}
        compact
      />
    ) : null;

  const isSideControls = isBottom && !compactMobile && !controlsCollapsed;
  const toggleControlsCollapsed = () => {
    setControlsCollapsed((prev) => {
      const next = !prev;
      saveFpTableSettings({ controlsCollapsed: next });
      return next;
    });
  };
  const modeShortLabel =
    effectiveMode === "bid_ask"
      ? "BxA"
      : effectiveMode === "profile"
        ? "Profile"
        : "Delta";
  const controlsContent = (
    <div
      className={`flex flex-col gap-1.5 bg-(--tsh-canvas) font-mono text-[9px] text-(--tsh-text-muted) shrink-0 ${
        controlsCollapsed
          ? "px-2 py-1 border-b border-(--tsh-border)"
          : isSideControls
            ? "w-48 p-2 gap-2 overflow-y-auto border-r border-(--tsh-border)"
            : "p-1.5 sm:p-2 sm:gap-2 border-b border-(--tsh-border)"
      }`}
    >
      <div className="flex items-center justify-between gap-1.5 tabular-nums">
        <span className="truncate font-semibold text-(--tsh-text-primary)">
          {snapshot.symbol} · {snapshot.timeframe}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-(--tsh-text-muted)">
            {controlsCollapsed ? `${modeShortLabel} · ${statusLabel}` : statusLabel}
          </span>
          <button
            type="button"
            aria-expanded={!controlsCollapsed}
            aria-label={controlsCollapsed ? "Tampilkan kontrol FP" : "Sembunyikan kontrol FP"}
            title={controlsCollapsed ? "Tampilkan kontrol" : "Sembunyikan kontrol"}
            onClick={toggleControlsCollapsed}
            className="flex items-center gap-1 border border-(--tsh-border) bg-(--tsh-surface) px-1.5 py-0.5 text-[9px] text-(--tsh-text-secondary) hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer transition-colors"
          >
            <span>{controlsCollapsed ? "Controls" : "Hide"}</span>
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
              className={`h-2.5 w-2.5 transition-transform ${controlsCollapsed ? "" : "rotate-180"}`}
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </div>
      </div>

      {!controlsCollapsed && (
      <>
      {backfillAsyncState}
      {isDifferentSymbol ? (
        <div className=" border border-(--tsh-highlight)/50 px-1.5 py-0.5 text-[9px] text-(--tsh-highlight)">
          Synced from active Footprint pane
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-1.5 border-t border-(--tsh-border) pt-1.5 tabular-nums">
        <span>STEP</span>
        <span className="text-(--tsh-highlight)">
          {snapshot.tickStep > 0
            ? formatLevelPrice(snapshot.tickStep, spec, snapshot.tickStep)
            : "auto"}
        </span>
      </div>

      <div className="flex border border-(--tsh-border)">
        {(
          [
            { id: "bid_ask", label: "BxA" },
            { id: "profile", label: "Profile" },
            { id: "delta", label: "Delta" },
          ] as const
        ).map((opt, idx) => {
          const isLocked = lockedMode === opt.id;
          const isFollowing = lockedMode === null && followedChartMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={isLocked}
              title={
                isLocked
                  ? "Klik lagi untuk ikut mode chart"
                  : isFollowing
                    ? "Mengikuti mode chart (klik untuk kunci)"
                    : `Kunci mode ${opt.label}`
              }
              onClick={() =>
                setLockedMode((prev) => (prev === opt.id ? null : opt.id))
              }
              className={`flex-1 py-1 cursor-pointer whitespace-nowrap ${
                idx > 0 ? "border-l border-(--tsh-border)" : ""
              } ${
                isLocked
                  ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                  : isFollowing
                    ? "bg-(--tsh-elevated)/60 text-(--tsh-text-secondary)"
                    : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {isBottom ? (
        <div className="flex items-center gap-1">
          <div className="flex flex-1 overflow-hidden border border-(--tsh-border)">
            {(["matrix", "bar"] as const).map((key, idx) => (
              <button
                key={key}
                type="button"
                onClick={() => setLayoutPref(key)}
                className={`flex-1 py-1 uppercase cursor-pointer ${
                  idx > 0 ? "border-l border-(--tsh-border)" : ""
                } ${
                  layoutPref === key
                    ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                    : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                }`}
              >
                {key}
              </button>
            ))}
          </div>
          {layoutPref === "matrix" ? (
            <div className="flex overflow-hidden border border-(--tsh-border)">
              {WINDOW_OPTIONS.map((sz, idx) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setWindowSize(sz)}
                  className={`px-1.5 py-1 tabular-nums cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    windowSize === sz
                      ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-center border border-(--tsh-border)">
        <button
          type="button"
          aria-label="Previous candle"
          title="Candle sebelumnya"
          onClick={() => stepBar(-1)}
          className="px-2.5 py-0.5 text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer"
        >
          ‹
        </button>
        <button
          type="button"
          aria-label="Next candle"
          title="Candle berikutnya"
          onClick={() => stepBar(1)}
          className="border-l border-(--tsh-border) px-2.5 py-0.5 text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer"
        >
          ›
        </button>
        <button
          type="button"
          aria-pressed={sourceMode === "hover"}
          onClick={() => {
            setPinnedBarTime(null);
            clearFootprintPinnedBar(paneId);
            setSourceMode("hover");
            saveFpTableSourceMode("hover");
          }}
          className={`flex-1 border-l border-(--tsh-border) py-0.5 cursor-pointer whitespace-nowrap ${
            sourceMode === "hover"
              ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
              : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
          }`}
        >
          Hover
        </button>
        <button
          type="button"
          aria-pressed={sourceMode === "live"}
          onClick={() => {
            setPinnedBarTime(null);
            clearFootprintPinnedBar(paneId);
            setSourceMode("live");
            saveFpTableSourceMode("live");
          }}
          className={`flex-1 border-l border-(--tsh-border) py-0.5 cursor-pointer whitespace-nowrap ${
            sourceMode === "live"
              ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
              : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
          }`}
        >
          Live
        </button>
      </div>

      <div className="flex flex-col gap-1.5 border-t border-(--tsh-border) pt-1.5 tabular-nums min-h-[118px]">
        <div className="flex flex-col gap-0.5 border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1.5">
          <div className="flex items-center justify-between gap-1 text-[9px] uppercase tracking-wide text-(--tsh-text-muted)">
            <span className="font-semibold text-(--tsh-text-primary)">
              CANDLE {readoutBar ? formatClock(readoutBar.barTime) : "--:--"}
            </span>
            {readoutBar &&
            sourceMode === "pinned" &&
            pinnedBarTime === readoutBar.barTime ? (
              <span className="border border-(--tsh-highlight)/60 bg-(--tsh-highlight)/15 px-1 py-px text-[8px] font-semibold leading-none text-(--tsh-highlight)">
                PIN
              </span>
            ) : null}
          </div>
          <div className="flex items-center justify-between">
            <span>Volume</span>
            <span className="text-(--tsh-text-primary)">
              {readoutBar
                ? `${formatCompactUsd(readoutBar.totalVolume)} USDT`
                : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Delta</span>
            <span
              style={{
                color: !readoutBar || readoutBar.deltaNotional === 0
                  ? colors.textMuted
                  : readoutBar.deltaNotional > 0
                    ? colors.askText
                    : colors.bidText,
              }}
            >
              {readoutBar
                ? `${formatCompactUsd(readoutBar.deltaNotional, true)} USDT`
                : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Delta %</span>
            <span
              style={{
                color: !readoutBar || Math.round(readoutBar.deltaRatio * 100) === 0
                  ? colors.textMuted
                  : readoutBar.deltaRatio > 0
                    ? colors.askText
                    : colors.bidText,
              }}
            >
              {readoutBar
                ? `${readoutBar.deltaRatio > 0 ? "+" : ""}${Math.round(readoutBar.deltaRatio * 100)}%`
                : "—"}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-0.5 border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1.5">
          <div className="flex items-center justify-between gap-1 text-[9px] uppercase tracking-wide">
            <span className="font-semibold text-(--tsh-highlight)">
              LEVEL{" "}
              {readoutBar && readoutLevel
                ? formatLevelPrice(
                    readoutLevel.priceMid,
                    spec,
                    readoutBar.tickStep,
                  )
                : "—"}
            </span>
            {readoutLevel ? (
              <span className="truncate text-[8px] text-(--tsh-text-muted)">
                {buildSignalTags(
                  readoutLevel,
                  params.showImbalances,
                  params.highlightAbsorption,
                ).join(" ")}
              </span>
            ) : null}
          </div>
          <div className="flex items-center justify-between">
            <span>Delta level</span>
            <span
              style={{
                color: !readoutLevel || readoutLevel.deltaNotional === 0
                  ? colors.textMuted
                  : readoutLevel.deltaNotional > 0
                    ? colors.askText
                    : colors.bidText,
              }}
            >
              {readoutLevel
                ? `${formatCompactUsd(readoutLevel.deltaNotional, true)} USDT`
                : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>AggTrades</span>
            <span className="text-(--tsh-text-primary)">
              {readoutLevel ? readoutLevel.fills : "—"}
            </span>
          </div>
        </div>
      </div>
      {matrixData.totalBuckets > MAX_MATRIX_ROWS &&
      effectiveLayout === "matrix" ? (
        <div className="text-[8px] text-(--tsh-text-muted)">
          Showing {MAX_MATRIX_ROWS}/{matrixData.totalBuckets} active levels
        </div>
      ) : null}
      </>
      )}
    </div>
  );

  if (!latestDataBar) {
    return (
      <div
        className={`flex flex-1 min-h-0 min-w-0 bg-(--tsh-surface) overflow-hidden ${
          isSideControls ? "flex-row" : "flex-col"
        }`}
      >
        {controlsContent}
        <AsyncState
          status={
            meta.stoppedByError
              ? "error"
              : meta.scanning || backoffSec > 0
                ? "loading"
                : "empty"
          }
          label={
            backoffSec > 0
              ? `Rate-limit backoff (${backoffSec}s)...`
              : "Backfilling footprint..."
          }
          emptyLabel="No footprint data yet"
          errorMessage={meta.errorMessage ?? "Footprint backfill failed"}
          className="flex-1 px-4"
        />
      </div>
    );
  }

  const renderMatrixView = () => {
    const { columns, buckets, priceByBucket } = matrixData;
    const colMinW = effectiveMode === "bid_ask" ? "min-w-27" : "min-w-16";

    const bucketBounds = new Map<number, { low: number; high: number }>();
    for (let c = 0; c < columns.length; c += 1) {
      const levels = columns[c].bar.levels;
      for (let i = 0; i < levels.length; i += 1) {
        const lvl = levels[i];
        if (!bucketBounds.has(lvl.bucketIdx)) {
          bucketBounds.set(lvl.bucketIdx, {
            low: lvl.priceLow,
            high: lvl.priceHigh,
          });
        }
      }
    }

    return (
      <div
        ref={scrollRef}
        onMouseEnter={() => {
          hoveringTableRef.current = true;
        }}
        onMouseLeave={() => {
          hoveringTableRef.current = false;
          setHoveredCell(null);
        }}
        className="flex-1 min-w-0 min-h-0 overflow-auto bg-(--tsh-surface)"
      >
        <table className="w-max min-w-full border-separate border-spacing-0 font-mono text-[10px] tabular-nums">
          <thead>
            <tr>
              <th
                style={{ width: PRICE_COL_W, minWidth: PRICE_COL_W }}
                className="sticky left-0 top-0 z-30 border-b border-r border-(--tsh-border) bg-(--tsh-canvas) px-1.5 py-1 text-right text-[9px] font-semibold uppercase text-(--tsh-text-muted)"
              >
                Price
              </th>
              {columns.map(({ bar }) => {
                const isActive = bar.barTime === activeBar?.barTime;
                const isPinned = bar.barTime === pinnedBarTime;
                const isUp = bar.close >= bar.open;
                return (
                  <th
                    key={bar.barTime}
                    data-fp-col={bar.barTime}
                    onClick={() => {
                      const next =
                        sourceMode === "pinned" && pinnedBarTime === bar.barTime
                          ? null
                          : bar.barTime;
                      setPinnedBarTime(next);
                      setSourceMode(next === null ? "hover" : "pinned");
                    }}
                    title="Click to pin / unpin bar"
                    className={`sticky top-0 z-20 cursor-pointer border-b border-r border-(--tsh-border) px-1 py-1 text-center text-[9px] font-normal select-none ${colMinW} ${
                      isActive
                        ? "border-b-(--tsh-highlight) bg-(--tsh-subtle) text-(--tsh-text-primary)"
                        : "bg-(--tsh-canvas) text-(--tsh-text-muted) hover:bg-(--tsh-elevated)"
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span
                        className="inline-block h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: bar.hasData
                            ? isUp
                              ? colors.candleUp
                              : colors.candleDown
                            : colors.border,
                        }}
                      />
                      <span className={isActive ? "font-semibold" : ""}>
                        {formatClock(bar.barTime)}
                      </span>
                      {isPinned ? (
                        <span className="text-[8px] text-(--tsh-highlight)">
                          P
                        </span>
                      ) : null}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {buckets.map((bucketIdx, bucketPos) => {
              const price = priceByBucket[bucketIdx];
              const rowHovered = hoveredCell?.level.bucketIdx === bucketIdx;
              const isFirstBucket = bucketPos === 0;
              const isLastBucket = bucketPos === buckets.length - 1;
              const prevBucketIdx =
                bucketPos > 0 ? buckets[bucketPos - 1] : null;
              const prevRowLow =
                prevBucketIdx !== null
                  ? (bucketBounds.get(prevBucketIdx)?.low ?? null)
                  : null;
              const bounds = bucketBounds.get(bucketIdx);
              const halfStep = snapshot.tickStep * 0.5;
              const fallbackLow =
                bounds?.low ??
                (price !== undefined ? price - halfStep : undefined);
              const fallbackHigh =
                bounds?.high ??
                (price !== undefined ? price + halfStep : undefined);

              return (
                <tr key={bucketIdx}>
                  <td
                    style={{ width: PRICE_COL_W, minWidth: PRICE_COL_W }}
                    className={`sticky left-0 z-10 border-b border-r border-(--tsh-border) px-1.5 py-0.5 text-right text-[9px] ${
                      rowHovered
                        ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                        : "bg-(--tsh-canvas) text-(--tsh-text-muted)"
                    }`}
                  >
                    {price !== undefined
                      ? formatLevelPrice(price, spec, snapshot.tickStep)
                      : "--"}
                  </td>
                  {columns.map(({ bar, levelsByBucket }) => {
                    const lvl = levelsByBucket[bucketIdx];
                    const isActiveCol = bar.barTime === activeBar?.barTime;
                    if (!lvl) {
                      return (
                        <td
                          key={bar.barTime}
                          className={`border-b border-(--tsh-border)/60 ${
                            effectiveMode === "bid_ask"
                              ? "relative isolate border-l-2 border-r-2 border-l-transparent border-r-transparent p-0"
                              : "border-r border-(--tsh-border) px-1 py-0.5"
                          } ${isActiveCol ? "bg-(--tsh-subtle)/30" : ""}`}
                        >
                          {effectiveMode === "bid_ask" &&
                          bar.hasData &&
                          fallbackLow !== undefined &&
                          fallbackHigh !== undefined ? (
                            <CandleSpine
                              bar={bar}
                              rowLow={fallbackLow}
                              rowHigh={fallbackHigh}
                              isFirst={isFirstBucket}
                              isLast={isLastBucket}
                              prevRowLow={prevRowLow}
                              candleUp={colors.candleUp}
                              candleDown={colors.candleDown}
                              bodyWidthPx={4}
                              className="pointer-events-none absolute inset-y-0 left-1/2 w-2.5 -translate-x-1/2"
                            />
                          ) : null}
                        </td>
                      );
                    }

                    const borderStyle = getLevelBorderStyle(
                      lvl,
                      params.showPoc,
                      params.showImbalances,
                      params.highlightAbsorption,
                      colors,
                    );

                    if (effectiveMode === "delta") {
                      const maxAbs = Math.max(1, bar.maxLevelAbsDelta);
                      const isPos = lvl.deltaNotional >= 0;
                      const pct = Math.round(
                        Math.min(1, Math.abs(lvl.deltaNotional) / maxAbs) * 100,
                      );
                      const fill = colorWithAlpha(
                        isPos ? colors.ask : colors.bid,
                        Math.max(
                          0.08,
                          (pct / 100) *
                            (isPos
                              ? colors.askFillMaxAlpha
                              : colors.bidFillMaxAlpha),
                        ),
                      );
                      return (
                        <td
                          key={bar.barTime}
                          onMouseEnter={() =>
                            setHoveredCell({ bar, level: lvl })
                          }
                          style={{
                            ...borderStyle,
                            backgroundImage:
                              lvl.deltaNotional !== 0
                                ? `linear-gradient(to right, ${fill} ${pct}%, transparent ${pct}%)`
                                : undefined,
                            color:
                              lvl.deltaNotional === 0
                                ? colors.textMuted
                                : isPos
                                  ? colors.askText
                                  : colors.bidText,
                          }}
                          className={`border-b border-l-2 border-r-2 border-b-(--tsh-border)/60 border-l-transparent border-r-transparent px-1 py-0.5 text-center text-[9px] whitespace-nowrap ${
                            lvl.isPoc ? "font-semibold" : ""
                          }`}
                        >
                          {formatCellShort(lvl.deltaNotional, true)}
                        </td>
                      );
                    }

                    const maxVol = Math.max(1, bar.maxLevelVolume);
                    const sellPct = Math.round(
                      Math.min(1, lvl.sellNotional / maxVol) * 100,
                    );
                    const buyPct = Math.round(
                      Math.min(1, lvl.buyNotional / maxVol) * 100,
                    );
                    const sellFill = colorWithAlpha(
                      colors.bid,
                      Math.max(0.08, (sellPct / 100) * colors.bidFillMaxAlpha),
                    );
                    const buyFill = colorWithAlpha(
                      colors.ask,
                      Math.max(0.08, (buyPct / 100) * colors.askFillMaxAlpha),
                    );
                    const sellBold = params.showImbalances && lvl.sellImbalance;
                    const buyBold = params.showImbalances && lvl.buyImbalance;

                    return (
                      <td
                        key={bar.barTime}
                        onMouseEnter={() => setHoveredCell({ bar, level: lvl })}
                        style={borderStyle}
                        className={`relative isolate border-b border-l-2 border-r-2 border-b-(--tsh-border)/60 border-l-transparent border-r-transparent p-0 whitespace-nowrap ${
                          isActiveCol ? "bg-(--tsh-subtle)/25" : ""
                        }`}
                      >
                        <div className="grid grid-cols-[minmax(0,1fr)_10px_minmax(0,1fr)] text-[9px]">
                          <span
                            style={{
                              backgroundImage:
                                lvl.sellNotional > 0
                                  ? `linear-gradient(to left, ${sellFill} ${sellPct}%, transparent ${sellPct}%)`
                                  : undefined,
                              color:
                                lvl.sellNotional === 0
                                  ? colorWithAlpha(colors.textMuted, 0.45)
                                  : sellBold
                                    ? colors.imbalanceBid
                                    : colors.bidText,
                            }}
                            className={`px-1 py-0.5 text-right ${
                              sellBold ? "font-bold" : ""
                            }`}
                          >
                            {formatCellShort(lvl.sellNotional)}
                          </span>
                          <span aria-hidden="true" />
                          <span
                            style={{
                              backgroundImage:
                                lvl.buyNotional > 0
                                  ? `linear-gradient(to right, ${buyFill} ${buyPct}%, transparent ${buyPct}%)`
                                  : undefined,
                              color:
                                lvl.buyNotional === 0
                                  ? colorWithAlpha(colors.textMuted, 0.45)
                                  : buyBold
                                    ? colors.imbalanceAsk
                                    : colors.askText,
                            }}
                            className={`px-1 py-0.5 text-left ${
                              buyBold ? "font-bold" : ""
                            }`}
                          >
                            {formatCellShort(lvl.buyNotional)}
                          </span>
                        </div>
                        {bar.hasData ? (
                          <CandleSpine
                            bar={bar}
                            rowLow={lvl.priceLow}
                            rowHigh={lvl.priceHigh}
                            isFirst={isFirstBucket}
                            isLast={isLastBucket}
                            prevRowLow={prevRowLow}
                            candleUp={colors.candleUp}
                            candleDown={colors.candleDown}
                            bodyWidthPx={4}
                            className="pointer-events-none absolute inset-y-0 left-1/2 w-2.5 -translate-x-1/2"
                          />
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>

          <tfoot>
            <tr>
              <td
                style={{ width: PRICE_COL_W, minWidth: PRICE_COL_W }}
                className="sticky bottom-0 left-0 z-30 border-r border-t border-(--tsh-border) bg-(--tsh-canvas) px-1.5 py-1 text-right text-[8px] font-semibold uppercase text-(--tsh-text-muted)"
              >
                {params.showMinMaxDelta ? "V / D / MM" : "Vol / D"}
              </td>
              {columns.map(({ bar }) => {
                const isPos = bar.deltaNotional >= 0;
                const pct = Math.round(bar.deltaRatio * 100);
                return (
                  <td
                    key={bar.barTime}
                    className="sticky bottom-0 z-20 border-r border-t border-(--tsh-border) bg-(--tsh-canvas) px-1 py-0.5 text-center text-[8px] leading-tight whitespace-nowrap"
                  >
                    {bar.hasData ? (
                      <>
                        <div className="text-(--tsh-text-primary)">
                          {formatCellShort(bar.totalVolume)}
                        </div>
                        <div
                          style={{
                            color:
                              bar.deltaNotional === 0
                                ? colors.textMuted
                                : isPos
                                  ? colors.askText
                                  : colors.bidText,
                          }}
                        >
                          {formatCellShort(bar.deltaNotional, true)} (
                          {pct > 0 ? "+" : ""}
                          {pct}%)
                        </div>
                        {params.showMinMaxDelta ? (
                          <div className="text-(--tsh-text-muted)">
                            {formatCellShort(bar.minDelta, true)}/
                            {formatCellShort(bar.maxDelta, true)}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <div className="text-(--tsh-text-muted)">--</div>
                    )}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const renderSingleBarView = () => {
    if (isPinnedMissingData || !activeBar) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 bg-(--tsh-surface) px-4 text-center font-mono text-[10px] text-(--tsh-text-muted)">
          <span className="font-semibold text-(--tsh-text-primary)">
            {pinnedBarTime !== null ? `${formatClock(pinnedBarTime)} · PIN` : "PIN"}
          </span>
          <span>Data tidak tersedia</span>
        </div>
      );
    }
    const bar = activeBar;
    const maxVol = Math.max(1, bar.maxLevelVolume);
    const maxAbs = Math.max(1, bar.maxLevelAbsDelta);

    const isCompact = barContainerWidth < 212;
    const isWide = barContainerWidth >= 290;
    const rowPadClass = isWide ? "px-1.5" : "px-1";
    const cellTextClass = isCompact ? "text-[9.5px]" : "text-[10px]";
    const ohlcTitle = `O ${formatLevelPrice(bar.open, spec, bar.tickStep)}  H ${formatLevelPrice(bar.high, spec, bar.tickStep)}  L ${formatLevelPrice(bar.low, spec, bar.tickStep)}  C ${formatLevelPrice(bar.close, spec, bar.tickStep)}`;

    const highLabel = formatLevelPrice(bar.high, spec, bar.tickStep);
    const lowLabel = formatLevelPrice(bar.low, spec, bar.tickStep);

    const activePriceLevel =
      hoveredCell?.bar.barTime === bar.barTime
        ? hoveredCell.level
        : tappedBucketIdx !== null
          ? (bar.levels.find((l) => l.bucketIdx === tappedBucketIdx) ?? null)
          : null;

    return (
      <div
        ref={setBarContainerEl}
        onMouseLeave={() => setHoveredCell(null)}
        className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden bg-(--tsh-surface)"
      >
        {/* Top bar: High price + active hover/tap level price */}
        <div
          title={ohlcTitle}
          className="flex items-center justify-between gap-1 border-b border-(--tsh-border) bg-(--tsh-canvas) px-1.5 py-0.5 font-mono text-[9px] tabular-nums text-(--tsh-text-muted) shrink-0"
        >
          <span className="truncate">
            H <span className="text-(--tsh-text-secondary)">{highLabel}</span>
          </span>
          {activePriceLevel ? (
            <span className="shrink-0 font-semibold text-(--tsh-text-primary)">
              {formatLevelPrice(activePriceLevel.priceMid, spec, bar.tickStep)}
            </span>
          ) : (
            <span className="shrink-0 uppercase opacity-75">
              {effectiveMode === "bid_ask"
                ? "BxA"
                : effectiveMode === "profile"
                  ? "Profile"
                  : "Delta"}
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          {bar.levels.map((lvl, rowIdx) => {
            const isPoc = params.showPoc && lvl.isPoc;
            const sellPct = Math.round(
              Math.min(1, lvl.sellNotional / maxVol) * 100,
            );
            const buyPct = Math.round(
              Math.min(1, lvl.buyNotional / maxVol) * 100,
            );
            const totalFrac = Math.min(1, lvl.totalNotional / maxVol);
            const sellFrac =
              lvl.totalNotional > 0 ? lvl.sellNotional / lvl.totalNotional : 0;
            const sellBarPct = Math.round(totalFrac * sellFrac * 100);
            const totalBarPct = Math.round(totalFrac * 100);
            const deltaRatio = Math.min(1, Math.abs(lvl.deltaNotional) / maxAbs);
            const isPos = lvl.deltaNotional >= 0;
            const minDeltaAlpha = colors.isLight ? 0.14 : 0.16;
            const maxDeltaAlpha = Math.min(
              colors.isLight ? 0.45 : 0.62,
              isPos ? colors.askFillMaxAlpha : colors.bidFillMaxAlpha,
            );
            const deltaAlpha =
              minDeltaAlpha +
              deltaRatio * Math.max(0, maxDeltaAlpha - minDeltaAlpha);
            const deltaTextColor =
              lvl.deltaNotional === 0
                ? colors.textMuted
                : colors.isLight
                  ? colors.textPrimary
                  : deltaRatio > 0.68
                    ? colors.textPrimary
                    : isPos
                      ? colors.askText
                      : colors.bidText;

            const prevRowLow =
              rowIdx > 0 ? bar.levels[rowIdx - 1].priceLow : null;
            const lvlPrice = formatLevelPrice(lvl.priceMid, spec, bar.tickStep);
            const isRowActive =
              activePriceLevel?.bucketIdx === lvl.bucketIdx;

            const pocStyle = isPoc
              ? {
                  outline: `1px solid ${colors.poc}`,
                  outlineOffset: "-1px",
                }
              : undefined;

            const cellBorderStyle =
              effectiveMode === "bid_ask"
                ? getLevelBorderStyle(
                    lvl,
                    false,
                    params.showImbalances,
                    params.highlightAbsorption,
                    colors,
                  )
                : undefined;

            return (
              <div
                key={lvl.bucketIdx}
                title={lvlPrice}
                onMouseEnter={() => setHoveredCell({ bar, level: lvl })}
                onClick={() =>
                  setTappedBucketIdx((prev) =>
                    prev === lvl.bucketIdx ? null : lvl.bucketIdx,
                  )
                }
                className={`relative font-mono tabular-nums cursor-pointer ${rowPadClass} ${cellTextClass} ${
                  isRowActive ? "bg-(--tsh-subtle)/50" : "hover:bg-(--tsh-subtle)/35"
                }`}
              >
                {effectiveMode === "bid_ask" ? (
                  <div className="grid items-stretch gap-1.5 grid-cols-[minmax(0,1fr)_10px_minmax(0,1fr)]">
                    <span
                      style={{
                        backgroundImage:
                          lvl.sellNotional > 0
                            ? `linear-gradient(to left, ${colorWithAlpha(colors.bid, Math.max(0.08, (sellPct / 100) * colors.bidFillMaxAlpha))} ${sellPct}%, transparent ${sellPct}%)`
                            : undefined,
                        color:
                          params.showImbalances && lvl.sellImbalance
                            ? colors.imbalanceBid
                            : colors.bidText,
                        borderLeftColor: cellBorderStyle?.borderLeftColor,
                        ...pocStyle,
                      }}
                      className={`whitespace-nowrap border-b border-b-(--tsh-border)/60 px-1 py-0.5 text-right ${
                        params.showImbalances && lvl.sellImbalance
                          ? "font-bold border-l-2"
                          : ""
                      }`}
                    >
                      {formatCellShort(lvl.sellNotional)}
                    </span>
                    <CandleSpine
                      bar={bar}
                      rowLow={lvl.priceLow}
                      rowHigh={lvl.priceHigh}
                      isFirst={rowIdx === 0}
                      isLast={rowIdx === bar.levels.length - 1}
                      prevRowLow={prevRowLow}
                      candleUp={colors.candleUp}
                      candleDown={colors.candleDown}
                      bodyWidthPx={isCompact ? 4 : 6}
                      title={ohlcTitle}
                      className="relative self-stretch"
                    />
                    <span
                      style={{
                        backgroundImage:
                          lvl.buyNotional > 0
                            ? `linear-gradient(to right, ${colorWithAlpha(colors.ask, Math.max(0.08, (buyPct / 100) * colors.askFillMaxAlpha))} ${buyPct}%, transparent ${buyPct}%)`
                            : undefined,
                        color:
                          params.showImbalances && lvl.buyImbalance
                            ? colors.imbalanceAsk
                            : colors.askText,
                        borderRightColor: cellBorderStyle?.borderRightColor,
                        ...pocStyle,
                      }}
                      className={`whitespace-nowrap border-b border-b-(--tsh-border)/60 px-1 py-0.5 text-right ${
                        params.showImbalances && lvl.buyImbalance
                          ? "font-bold border-r-2"
                          : ""
                      }`}
                    >
                      {formatCellShort(lvl.buyNotional)}
                    </span>
                  </div>
                ) : effectiveMode === "profile" ? (
                  <div className="grid items-stretch gap-1.5 grid-cols-[10px_minmax(0,1fr)]">
                    <CandleSpine
                      bar={bar}
                      rowLow={lvl.priceLow}
                      rowHigh={lvl.priceHigh}
                      isFirst={rowIdx === 0}
                      isLast={rowIdx === bar.levels.length - 1}
                      prevRowLow={prevRowLow}
                      candleUp={colors.candleUp}
                      candleDown={colors.candleDown}
                      bodyWidthPx={isCompact ? 4 : 6}
                      title={ohlcTitle}
                      className="relative self-stretch"
                    />
                    <div
                      style={pocStyle}
                      className="relative flex items-center justify-end border-b border-b-(--tsh-border)/60 px-1 py-0.5"
                    >
                      {lvl.totalNotional > 0 && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-0 flex"
                          style={{ width: `${totalBarPct}%` }}
                        >
                          {sellBarPct > 0 && (
                            <span
                              style={{
                                width: `${Math.round(sellFrac * 100)}%`,
                                backgroundColor: colorWithAlpha(colors.bid, 0.52),
                              }}
                              className="h-full"
                            />
                          )}
                          <span
                            style={{
                              width: `${100 - Math.round(sellFrac * 100)}%`,
                              backgroundColor: colorWithAlpha(colors.ask, 0.52),
                            }}
                            className="h-full"
                          />
                        </div>
                      )}
                      <span
                        className={`relative z-10 whitespace-nowrap text-(--tsh-text-primary) ${
                          isPoc ? "font-bold" : ""
                        }`}
                      >
                        {formatCellShort(lvl.totalNotional)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="grid items-stretch gap-1.5 grid-cols-[10px_minmax(0,1fr)]">
                    <CandleSpine
                      bar={bar}
                      rowLow={lvl.priceLow}
                      rowHigh={lvl.priceHigh}
                      isFirst={rowIdx === 0}
                      isLast={rowIdx === bar.levels.length - 1}
                      prevRowLow={prevRowLow}
                      candleUp={colors.candleUp}
                      candleDown={colors.candleDown}
                      bodyWidthPx={isCompact ? 4 : 6}
                      title={ohlcTitle}
                      className="relative self-stretch"
                    />
                    <div
                      style={{
                        backgroundColor:
                          lvl.deltaNotional !== 0
                            ? colorWithAlpha(
                                isPos ? colors.ask : colors.bid,
                                deltaAlpha,
                              )
                            : undefined,
                        ...pocStyle,
                      }}
                      className="relative flex items-center justify-end border-b border-b-(--tsh-border)/60 px-1 py-0.5"
                    >
                      <span
                        style={{ color: deltaTextColor }}
                        className={`relative z-10 whitespace-nowrap ${
                          isPoc ? "font-bold" : ""
                        }`}
                      >
                        {formatCellShort(lvl.deltaNotional, true)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom bar: Low price */}
        <div
          title={ohlcTitle}
          className="flex items-center justify-between gap-1 border-t border-(--tsh-border) bg-(--tsh-canvas) px-1.5 py-0.5 font-mono text-[9px] tabular-nums text-(--tsh-text-muted) shrink-0"
        >
          <span className="truncate">
            L <span className="text-(--tsh-text-secondary)">{lowLabel}</span>
          </span>
          {activePriceLevel && (
            <span className="shrink-0 text-[8.5px] opacity-80">
              {activePriceLevel.fills} fills
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className={`flex flex-1 min-h-0 min-w-0 bg-(--tsh-surface) overflow-hidden ${
        isSideControls ? "flex-row" : "flex-col"
      }`}
    >
      {controlsContent}
      {effectiveLayout === "matrix"
        ? renderMatrixView()
        : renderSingleBarView()}
    </div>
  );
}
