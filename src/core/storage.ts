import { DEFAULT_CHART_THEME, sanitizeChartTheme } from "./theme";
import {
  ALL_NEWS_CURRENCIES,
  ALL_TIMEFRAMES,
  type ChartPaneConfig,
  type DockPosition,
  type LayoutPreset,
  type NewsCurrency,
  type NewsImpactFilter,
  type PanelDockConfig,
  type Timeframe,
  type TimelineMaxTimeframe,
  type TimelineSettings,
  type WorkspaceState,
} from "./types";

const STORAGE_KEY = "tsh_chart_v2_workspace";
const TIMELINE_STORAGE_KEY = "tsh_chart_v2_timeline";

const VALID_TIMEFRAMES = new Set<Timeframe>(ALL_TIMEFRAMES);
const VALID_LAYOUTS = new Set<LayoutPreset>([
  "1x1",
  "2x1",
  "1x2",
  "1+2",
  "2+1",
  "2x2",
]);
const VALID_POSITIONS = new Set<DockPosition>(["left", "right", "bottom"]);
const VALID_TIMELINE_MAX_TF = new Set<TimelineMaxTimeframe>(["1h", "4h", "1d"]);
const VALID_NEWS_IMPACT = new Set<NewsImpactFilter>(["high", "medium_high"]);
const VALID_NEWS_CURRENCIES = new Set<NewsCurrency>(ALL_NEWS_CURRENCIES);
const HH_MM_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const DEFAULT_PANES: ChartPaneConfig[] = [
  { id: "pane-1", symbol: "XAUUSDT", timeframe: "5m" },
  { id: "pane-2", symbol: "BTCUSDT", timeframe: "5m" },
  { id: "pane-3", symbol: "ETHUSDT", timeframe: "15m" },
  { id: "pane-4", symbol: "SOLUSDT", timeframe: "15m" },
];

export const DEFAULT_WORKSPACE: WorkspaceState = {
  version: 1,
  layout: "1x1",
  activePaneId: "pane-1",
  panes: DEFAULT_PANES,
  favoriteSymbols: ["XAUUSDT", "BTCUSDT", "ETHUSDT", "SOLUSDT"],
  favoriteTimeframes: ["1m", "5m", "15m", "1h", "4h"],
  splitRatios: [50, 50],
  panelDocks: {
    dom: { visible: false, position: "right", size: 280, order: 0 },
    ts: { visible: false, position: "right", size: 280, order: 1 },
    fp: { visible: false, position: "bottom", size: 260, order: 2 },
  },
  theme: { ...DEFAULT_CHART_THEME },
};

export const DEFAULT_TIMELINE_SETTINGS: TimelineSettings = {
  stripEnabled: true,
  sessionsEnabled: true,
  showAsia: true,
  showLondon: true,
  showNy: true,
  highlightLondonNy: true,
  highlightAsiaLondon: false,
  showChartLines: false,
  maxTimeframe: "4h",
  newsEnabled: true,
  newsImpactFilter: "high",
  newsCurrencies: ["USD"],
  newsEndpoint: "",
  hmrEnabled: true,
  hmrNewsEnabled: true,
  hmrNewsBeforeMin: 15,
  hmrNewsAfterMin: 5,
  hmrRolloverEnabled: false,
  hmrWeekendEnabled: false,
  hmrCustomEnabled: false,
  hmrCustomLabel: "NY Open",
  hmrCustomStart: "09:15",
  hmrCustomEnd: "09:45",
  hmrTopbarEnabled: true,
};

const timelineListeners = new Set<(next: TimelineSettings) => void>();

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function sanitizeHhMm(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return HH_MM_PATTERN.test(trimmed) ? trimmed : fallback;
}

function sanitizePanes(raw: unknown): ChartPaneConfig[] {
  const list = Array.isArray(raw) ? raw : [];
  const result: ChartPaneConfig[] = [];

  for (let i = 0; i < 4; i++) {
    const fallback = DEFAULT_PANES[i];
    const item = list[i];
    if (!item || typeof item !== "object") {
      result.push({ ...fallback });
      continue;
    }

    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" && rec.id ? rec.id : fallback.id;
    const symbol =
      typeof rec.symbol === "string" && rec.symbol.trim()
        ? rec.symbol.trim().toUpperCase()
        : fallback.symbol;
    const timeframe = VALID_TIMEFRAMES.has(rec.timeframe as Timeframe)
      ? (rec.timeframe as Timeframe)
      : fallback.timeframe;

    result.push({ id, symbol, timeframe });
  }

  return result;
}

function sanitizeDock(
  raw: unknown,
  fallback: PanelDockConfig,
): PanelDockConfig {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const rec = raw as Record<string, unknown>;
  const position = VALID_POSITIONS.has(rec.position as DockPosition)
    ? (rec.position as DockPosition)
    : fallback.position;

  return {
    visible: typeof rec.visible === "boolean" ? rec.visible : fallback.visible,
    position,
    size: clampNumber(rec.size, 140, 640, fallback.size),
    order:
      typeof rec.order === "number" && Number.isFinite(rec.order)
        ? rec.order
        : fallback.order,
  };
}

export function sanitizeTimelineSettings(raw: unknown): TimelineSettings {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_TIMELINE_SETTINGS,
      newsCurrencies: [...DEFAULT_TIMELINE_SETTINGS.newsCurrencies],
    };
  }
  const rec = raw as Record<string, unknown>;
  const d = DEFAULT_TIMELINE_SETTINGS;

  let newsCurrencies: NewsCurrency[] = [...d.newsCurrencies];
  if (Array.isArray(rec.newsCurrencies)) {
    const seen = new Set<NewsCurrency>();
    for (let i = 0; i < rec.newsCurrencies.length; i += 1) {
      const code = rec.newsCurrencies[i];
      if (
        typeof code === "string" &&
        VALID_NEWS_CURRENCIES.has(code as NewsCurrency)
      ) {
        seen.add(code as NewsCurrency);
      }
    }
    newsCurrencies = Array.from(seen);
  }

  const customLabel =
    typeof rec.hmrCustomLabel === "string" && rec.hmrCustomLabel.trim()
      ? rec.hmrCustomLabel.trim().slice(0, 24)
      : d.hmrCustomLabel;

  return {
    stripEnabled:
      typeof rec.stripEnabled === "boolean" ? rec.stripEnabled : d.stripEnabled,
    sessionsEnabled:
      typeof rec.sessionsEnabled === "boolean"
        ? rec.sessionsEnabled
        : d.sessionsEnabled,
    showAsia: typeof rec.showAsia === "boolean" ? rec.showAsia : d.showAsia,
    showLondon:
      typeof rec.showLondon === "boolean" ? rec.showLondon : d.showLondon,
    showNy: typeof rec.showNy === "boolean" ? rec.showNy : d.showNy,
    highlightLondonNy:
      typeof rec.highlightLondonNy === "boolean"
        ? rec.highlightLondonNy
        : d.highlightLondonNy,
    highlightAsiaLondon:
      typeof rec.highlightAsiaLondon === "boolean"
        ? rec.highlightAsiaLondon
        : d.highlightAsiaLondon,
    showChartLines:
      typeof rec.showChartLines === "boolean"
        ? rec.showChartLines
        : d.showChartLines,
    maxTimeframe: VALID_TIMELINE_MAX_TF.has(
      rec.maxTimeframe as TimelineMaxTimeframe,
    )
      ? (rec.maxTimeframe as TimelineMaxTimeframe)
      : d.maxTimeframe,
    newsEnabled:
      typeof rec.newsEnabled === "boolean" ? rec.newsEnabled : d.newsEnabled,
    newsImpactFilter: VALID_NEWS_IMPACT.has(
      rec.newsImpactFilter as NewsImpactFilter,
    )
      ? (rec.newsImpactFilter as NewsImpactFilter)
      : d.newsImpactFilter,
    newsCurrencies,
    newsEndpoint:
      typeof rec.newsEndpoint === "string"
        ? rec.newsEndpoint.trim()
        : d.newsEndpoint,
    hmrEnabled:
      typeof rec.hmrEnabled === "boolean" ? rec.hmrEnabled : d.hmrEnabled,
    hmrNewsEnabled:
      typeof rec.hmrNewsEnabled === "boolean"
        ? rec.hmrNewsEnabled
        : d.hmrNewsEnabled,
    hmrNewsBeforeMin: Math.round(
      clampNumber(rec.hmrNewsBeforeMin, 0, 120, d.hmrNewsBeforeMin),
    ),
    hmrNewsAfterMin: Math.round(
      clampNumber(rec.hmrNewsAfterMin, 0, 120, d.hmrNewsAfterMin),
    ),
    hmrRolloverEnabled:
      typeof rec.hmrRolloverEnabled === "boolean"
        ? rec.hmrRolloverEnabled
        : d.hmrRolloverEnabled,
    hmrWeekendEnabled:
      typeof rec.hmrWeekendEnabled === "boolean"
        ? rec.hmrWeekendEnabled
        : d.hmrWeekendEnabled,
    hmrCustomEnabled:
      typeof rec.hmrCustomEnabled === "boolean"
        ? rec.hmrCustomEnabled
        : d.hmrCustomEnabled,
    hmrCustomLabel: customLabel,
    hmrCustomStart: sanitizeHhMm(rec.hmrCustomStart, d.hmrCustomStart),
    hmrCustomEnd: sanitizeHhMm(rec.hmrCustomEnd, d.hmrCustomEnd),
    hmrTopbarEnabled:
      typeof rec.hmrTopbarEnabled === "boolean"
        ? rec.hmrTopbarEnabled
        : d.hmrTopbarEnabled,
  };
}

export function loadTimelineSettings(): TimelineSettings {
  if (typeof window === "undefined") {
    return {
      ...DEFAULT_TIMELINE_SETTINGS,
      newsCurrencies: [...DEFAULT_TIMELINE_SETTINGS.newsCurrencies],
    };
  }
  try {
    const raw = window.localStorage.getItem(TIMELINE_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_TIMELINE_SETTINGS,
        newsCurrencies: [...DEFAULT_TIMELINE_SETTINGS.newsCurrencies],
      };
    }
    return sanitizeTimelineSettings(JSON.parse(raw));
  } catch {
    return {
      ...DEFAULT_TIMELINE_SETTINGS,
      newsCurrencies: [...DEFAULT_TIMELINE_SETTINGS.newsCurrencies],
    };
  }
}

export function saveTimelineSettings(next: TimelineSettings): void {
  const clean = sanitizeTimelineSettings(next);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(TIMELINE_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Abaikan jika storage penuh atau diblokir browser
    }
  }
  timelineListeners.forEach((listener) => listener(clean));
}

export function subscribeTimelineSettings(
  listener: (next: TimelineSettings) => void,
): () => void {
  timelineListeners.add(listener);
  return () => {
    timelineListeners.delete(listener);
  };
}

export function loadWorkspace(): WorkspaceState {
  if (typeof window === "undefined") return DEFAULT_WORKSPACE;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_WORKSPACE;

    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    if (!parsed || parsed.version !== 1) return DEFAULT_WORKSPACE;

    const panes = sanitizePanes(parsed.panes);
    const activePaneId = panes.some((p) => p.id === parsed.activePaneId)
      ? (parsed.activePaneId as string)
      : panes[0].id;

    const layout = VALID_LAYOUTS.has(parsed.layout as LayoutPreset)
      ? (parsed.layout as LayoutPreset)
      : DEFAULT_WORKSPACE.layout;

    const favoriteSymbols = Array.isArray(parsed.favoriteSymbols)
      ? parsed.favoriteSymbols.filter(
          (s): s is string => typeof s === "string" && s.length > 0,
        )
      : DEFAULT_WORKSPACE.favoriteSymbols;

    const favoriteTimeframes = Array.isArray(parsed.favoriteTimeframes)
      ? parsed.favoriteTimeframes.filter((tf): tf is Timeframe =>
          VALID_TIMEFRAMES.has(tf as Timeframe),
        )
      : DEFAULT_WORKSPACE.favoriteTimeframes;

    const rawRatios = Array.isArray(parsed.splitRatios)
      ? parsed.splitRatios
      : [];
    const splitRatios: [number, number] = [
      clampNumber(rawRatios[0], 20, 80, 50),
      clampNumber(rawRatios[1], 20, 80, 50),
    ];

    return {
      version: 1,
      layout,
      activePaneId,
      panes,
      favoriteSymbols,
      favoriteTimeframes:
        favoriteTimeframes.length > 0
          ? favoriteTimeframes
          : DEFAULT_WORKSPACE.favoriteTimeframes,
      splitRatios,
      panelDocks: {
        dom: sanitizeDock(
          parsed.panelDocks?.dom,
          DEFAULT_WORKSPACE.panelDocks.dom,
        ),
        ts: sanitizeDock(
          parsed.panelDocks?.ts,
          DEFAULT_WORKSPACE.panelDocks.ts,
        ),
        fp: sanitizeDock(
          parsed.panelDocks?.fp,
          DEFAULT_WORKSPACE.panelDocks.fp,
        ),
      },
      theme: sanitizeChartTheme(parsed.theme),
    };
  } catch {
    return DEFAULT_WORKSPACE;
  }
}

export function saveWorkspace(state: WorkspaceState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Abaikan jika storage penuh atau diblokir browser
  }
}
