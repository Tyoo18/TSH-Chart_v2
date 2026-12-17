import { DEFAULT_CHART_THEME, sanitizeChartTheme } from "./theme";
import {
  ALL_TIMEFRAMES,
  type ChartPaneConfig,
  type DockPosition,
  type LayoutPreset,
  type PanelDockConfig,
  type Timeframe,
  type WorkspaceState,
} from "./types";

const STORAGE_KEY = "tsh_chart_v2_workspace";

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
  },
  theme: { ...DEFAULT_CHART_THEME },
};

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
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
