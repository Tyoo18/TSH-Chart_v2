import type { PairSymbol, SessionId, Timeframe } from "../../core/types";

export type VpPeriodMode = "daily" | "weekly" | "monthly" | "session";

export type VpDayAnchor = "utc" | "ny" | "asia";

export type VpSessionFilter = "all" | SessionId;

export type VpProfileMode = "vol_delta" | "volume" | "delta";

export type VpHistogramSide = "left" | "right";

export type VpDevelopingAnchor = "session_start" | "right_edge";

export type VpPreviousLevelsMode = "off" | "current_period" | "until_touched";

export type VpRowStepMode = "auto" | "manual";

export type VpFallbackTimeframe = "5m" | "15m";

export type VpDataSource = "tick" | "kline_est" | "mixed" | "none";

export interface VolumeProfileParams {
  period: VpPeriodMode;
  dayAnchor: VpDayAnchor;
  sessionFilter: VpSessionFilter;
  profileMode: VpProfileMode;
  histogramSide: VpHistogramSide;
  showDeveloping: boolean;
  developingAnchor: VpDevelopingAnchor;
  previousLevels: VpPreviousLevelsMode;
  showDevelopingLevels: boolean;
  valueAreaPct: number;
  rowStepMode: VpRowStepMode;
  targetRows: number;
  customRowStep: number;
  historyPeriods: number;
  profileWidthPct: number;
  useKlineFallback: boolean;
  fallbackTimeframe: VpFallbackTimeframe;
  showLabels: boolean;
  showTooltip: boolean;
  volOpacityPct: number;
  deltaOpacityPct: number;
  vaFillOpacityPct: number;
  volumeColor: string;
  deltaPosColor: string;
  deltaNegColor: string;
  pocColor: string;
  vaLineColor: string;
  showVwap: boolean;
  showPeak: boolean;
  showValley: boolean;
  vwapColor: string;
  peakColor: string;
  valleyColor: string;
  vwapLineWidth: number;
  peakLineWidth: number;
  valleyLineWidth: number;
  nodeSmoothWindow: number;
  nodeMinProminencePct: number;
}

export interface VpRow {
  bucketIdx: number;
  priceLow: number;
  priceHigh: number;
  priceMid: number;
  buyNotional: number;
  sellNotional: number;
  totalNotional: number;
  deltaNotional: number;
  fills: number;
  isPoc: boolean;
  inValueArea: boolean;
}

export interface VpPeriodBounds {
  id: string;
  kind: VpPeriodMode;
  sessionId: SessionId | null;
  label: string;
  startTimeSec: number;
  endTimeSec: number;
  isDeveloping: boolean;
}

export interface VpPeriodProfile extends VpPeriodBounds {
  tickStep: number;
  rows: VpRow[];
  maxRowVolume: number;
  maxRowAbsDelta: number;
  totalBuyNotional: number;
  totalSellNotional: number;
  totalVolume: number;
  deltaNotional: number;
  pocPrice: number | null;
  pocBucketIdx: number | null;
  vahPrice: number | null;
  valPrice: number | null;
  vwapPrice: number | null;
  peakBucketIndices: number[];
  valleyBucketIndices: number[];
  totalFills: number;
  source: VpDataSource;
  tickMinuteCount: number;
  expectedMinuteCount: number;
  fallbackBarCount: number;
}

export type VpLevelKind = "poc" | "vah" | "val";

export interface VpExtendedLevel {
  kind: VpLevelKind;
  price: number;
  periodId: string;
  label: string;
  startTimeSec: number;
  endTimeSec: number;
  touched: boolean;
  touchedAtSec: number | null;
  source: VpDataSource;
}

export interface VolumeProfileFeedMeta {
  symbol: PairSymbol;
  minuteCount: number;
  tradeCount: number;
  oldestTimeMs: number | null;
  periodCount: number;
  tickPeriodCount: number;
  fallbackPeriodCount: number;
  resolvedRowStep: number;
  scanning: boolean;
  paused: boolean;
  reachedHistoryLimit: boolean;
  backoffUntil: number;
  stoppedByError: boolean;
  errorMessage: string | null;
}

export interface VpResolvedFallbackRange {
  timeframe: Timeframe;
  startTimeSec: number;
  endTimeSec: number;
}

const VALID_PERIODS = new Set<VpPeriodMode>(["daily", "weekly", "monthly", "session"]);
const VALID_DAY_ANCHORS = new Set<VpDayAnchor>(["utc", "ny", "asia"]);
const VALID_SESSION_FILTERS = new Set<VpSessionFilter>([
  "all",
  "asia",
  "london",
  "ny",
]);
const VALID_PROFILE_MODES = new Set<VpProfileMode>([
  "vol_delta",
  "volume",
  "delta",
]);
const VALID_HISTOGRAM_SIDES = new Set<VpHistogramSide>(["left", "right"]);
const VALID_DEVELOPING_ANCHORS = new Set<VpDevelopingAnchor>([
  "session_start",
  "right_edge",
]);
const VALID_PREVIOUS_LEVELS = new Set<VpPreviousLevelsMode>([
  "off",
  "current_period",
  "until_touched",
]);
const VALID_ROW_STEP_MODES = new Set<VpRowStepMode>(["auto", "manual"]);
const VALID_FALLBACK_TIMEFRAMES = new Set<VpFallbackTimeframe>(["5m", "15m"]);
const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function pickEnum<T extends string>(
  value: unknown,
  allowed: ReadonlySet<T>,
  fallback: T,
): T {
  return typeof value === "string" && allowed.has(value as T)
    ? (value as T)
    : fallback;
}

function clampNum(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function pickColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (trimmed.length === 0 || HEX_COLOR_RE.test(trimmed)) return trimmed;
  return fallback;
}

export function getDefaultVolumeProfileParams(): VolumeProfileParams {
  return {
    period: "daily",
    dayAnchor: "utc",
    sessionFilter: "all",
    profileMode: "vol_delta",
    histogramSide: "right",
    showDeveloping: true,
    developingAnchor: "session_start",
    previousLevels: "current_period",
    showDevelopingLevels: true,
    valueAreaPct: 70,
    rowStepMode: "auto",
    targetRows: 60,
    customRowStep: 0,
    historyPeriods: 5,
    profileWidthPct: 35,
    useKlineFallback: true,
    fallbackTimeframe: "5m",
    showLabels: true,
    showTooltip: true,
    volOpacityPct: 100,
    deltaOpacityPct: 100,
    vaFillOpacityPct: 0,
    volumeColor: "",
    deltaPosColor: "",
    deltaNegColor: "",
    pocColor: "",
    vaLineColor: "",
    showVwap: true,
    showPeak: true,
    showValley: true,
    vwapColor: "",
    peakColor: "",
    valleyColor: "",
    vwapLineWidth: 1.5,
    peakLineWidth: 1.5,
    valleyLineWidth: 1.5,
    nodeSmoothWindow: 5,
    nodeMinProminencePct: 10,
  };
}

export function normalizeVolumeProfileParams(
  raw?: Record<string, unknown>,
): VolumeProfileParams {
  const base = getDefaultVolumeProfileParams();
  if (!raw || typeof raw !== "object") return base;

  return {
    period: pickEnum(raw.period, VALID_PERIODS, base.period),
    dayAnchor: pickEnum(raw.dayAnchor, VALID_DAY_ANCHORS, base.dayAnchor),
    sessionFilter: pickEnum(
      raw.sessionFilter,
      VALID_SESSION_FILTERS,
      base.sessionFilter,
    ),
    profileMode: pickEnum(
      raw.profileMode,
      VALID_PROFILE_MODES,
      base.profileMode,
    ),
    histogramSide: pickEnum(
      raw.histogramSide,
      VALID_HISTOGRAM_SIDES,
      base.histogramSide,
    ),
    showDeveloping:
      typeof raw.showDeveloping === "boolean"
        ? raw.showDeveloping
        : base.showDeveloping,
    developingAnchor: pickEnum(
      raw.developingAnchor,
      VALID_DEVELOPING_ANCHORS,
      base.developingAnchor,
    ),
    previousLevels: pickEnum(
      raw.previousLevels,
      VALID_PREVIOUS_LEVELS,
      base.previousLevels,
    ),
    showDevelopingLevels:
      typeof raw.showDevelopingLevels === "boolean"
        ? raw.showDevelopingLevels
        : base.showDevelopingLevels,
    valueAreaPct: Math.round(
      clampNum(raw.valueAreaPct, 50, 95, base.valueAreaPct),
    ),
    rowStepMode: pickEnum(
      raw.rowStepMode,
      VALID_ROW_STEP_MODES,
      base.rowStepMode,
    ),
    targetRows: Math.round(clampNum(raw.targetRows, 20, 160, base.targetRows)),
    customRowStep: Math.max(0, clampNum(raw.customRowStep, 0, 1_000_000, 0)),
    historyPeriods: Math.round(
      clampNum(raw.historyPeriods, 1, 30, base.historyPeriods),
    ),
    profileWidthPct: Math.round(
      clampNum(raw.profileWidthPct, 10, 80, base.profileWidthPct),
    ),
    useKlineFallback:
      typeof raw.useKlineFallback === "boolean"
        ? raw.useKlineFallback
        : base.useKlineFallback,
    fallbackTimeframe: pickEnum(
      raw.fallbackTimeframe,
      VALID_FALLBACK_TIMEFRAMES,
      base.fallbackTimeframe,
    ),
    showLabels:
      typeof raw.showLabels === "boolean" ? raw.showLabels : base.showLabels,
    showTooltip:
      typeof raw.showTooltip === "boolean" ? raw.showTooltip : base.showTooltip,
    volOpacityPct: Math.round(
      clampNum(raw.volOpacityPct, 10, 100, base.volOpacityPct),
    ),
    deltaOpacityPct: Math.round(
      clampNum(raw.deltaOpacityPct, 15, 100, base.deltaOpacityPct),
    ),
    vaFillOpacityPct: Math.round(
      clampNum(raw.vaFillOpacityPct, 0, 35, base.vaFillOpacityPct),
    ),
    volumeColor: pickColor(raw.volumeColor, base.volumeColor),
    deltaPosColor: pickColor(raw.deltaPosColor, base.deltaPosColor),
    deltaNegColor: pickColor(raw.deltaNegColor, base.deltaNegColor),
    pocColor: pickColor(raw.pocColor, base.pocColor),
    vaLineColor: pickColor(raw.vaLineColor, base.vaLineColor),
    showVwap: typeof raw.showVwap === "boolean" ? raw.showVwap : base.showVwap,
    showPeak: typeof raw.showPeak === "boolean" ? raw.showPeak : base.showPeak,
    showValley:
      typeof raw.showValley === "boolean" ? raw.showValley : base.showValley,
    vwapColor: pickColor(raw.vwapColor, base.vwapColor),
    peakColor: pickColor(raw.peakColor, base.peakColor),
    valleyColor: pickColor(raw.valleyColor, base.valleyColor),
    vwapLineWidth: Math.round(clampNum(raw.vwapLineWidth, 1, 5, base.vwapLineWidth) * 2) / 2,
    peakLineWidth: Math.round(clampNum(raw.peakLineWidth, 1, 5, base.peakLineWidth) * 2) / 2,
    valleyLineWidth: Math.round(clampNum(raw.valleyLineWidth, 1, 5, base.valleyLineWidth) * 2) / 2,
    nodeSmoothWindow: Math.round(clampNum(raw.nodeSmoothWindow, 1, 21, base.nodeSmoothWindow)),
    nodeMinProminencePct: clampNum(raw.nodeMinProminencePct, 1, 50, base.nodeMinProminencePct),
  };
}

export function getVolumeProfileSummary(params: VolumeProfileParams): string {
  const anchorSuffix =
    params.dayAnchor === "utc"
      ? "UTC"
      : params.dayAnchor === "ny"
        ? "NY"
        : "Asia";
  const periodLabel =
    params.period === "daily"
      ? `Daily ${anchorSuffix}`
      : params.period === "weekly"
        ? `Weekly ${anchorSuffix}`
        : params.period === "monthly"
          ? `Monthly ${anchorSuffix}`
          : params.sessionFilter === "all"
            ? "Session All"
            : `Session ${params.sessionFilter.toUpperCase()}`;

  const modeLabel =
    params.profileMode === "vol_delta"
      ? "Vol+Delta"
      : params.profileMode === "volume"
        ? `Vol (${params.histogramSide === "left" ? "L" : "R"})`
        : `Delta (${params.histogramSide === "left" ? "L" : "R"})`;

  return `${periodLabel} · ${modeLabel}`;
}

export function formatVpCompactUsd(value: number, withSign = false): string {
  if (!Number.isFinite(value) || value === 0) return "$0";
  const sign = value < 0 ? "-" : withSign && value > 0 ? "+" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000)
    return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000)
    return `${sign}$${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
  return `${sign}$${Math.round(abs)}`;
}
