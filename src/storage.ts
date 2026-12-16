import {
  ALL_TIMEFRAMES,
  type ChartPaneConfig,
  type Timeframe,
  type WorkspaceState,
} from "./types";

const STORAGE_KEY = "tsh_chart_v2_workspace";

const VALID_TIMEFRAMES = new Set<Timeframe>(ALL_TIMEFRAMES);

export const DEFAULT_WORKSPACE: WorkspaceState = {
  version: 1,
  layout: "1x1",
  activePaneId: "pane-1",
  panes: [{ id: "pane-1", symbol: "XAUUSDT", timeframe: "5m" }],
  favoriteSymbols: ["XAUUSDT", "BTCUSDT", "ETHUSDT", "SOLUSDT"],
  favoriteTimeframes: ["1m", "5m", "15m", "1h", "4h"],
  splitRatios: [50, 50],
  panelDocks: {
    dom: { visible: false, position: "right", size: 280 },
    ts: { visible: false, position: "right", size: 280 },
  },
};

function sanitizePanes(raw: unknown): ChartPaneConfig[] {
  if (!Array.isArray(raw)) return DEFAULT_WORKSPACE.panes;

  const valid: ChartPaneConfig[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id =
      typeof rec.id === "string" && rec.id
        ? rec.id
        : `pane-${valid.length + 1}`;
    const symbol =
      typeof rec.symbol === "string" && rec.symbol.trim()
        ? rec.symbol.trim().toUpperCase()
        : "XAUUSDT";
    const timeframe = VALID_TIMEFRAMES.has(rec.timeframe as Timeframe)
      ? (rec.timeframe as Timeframe)
      : "5m";
    valid.push({ id, symbol, timeframe });
  }

  return valid.length > 0 ? valid : DEFAULT_WORKSPACE.panes;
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

    return {
      version: 1,
      layout: parsed.layout ?? DEFAULT_WORKSPACE.layout,
      activePaneId,
      panes,
      favoriteSymbols,
      favoriteTimeframes:
        favoriteTimeframes.length > 0
          ? favoriteTimeframes
          : DEFAULT_WORKSPACE.favoriteTimeframes,
      splitRatios:
        Array.isArray(parsed.splitRatios) && parsed.splitRatios.length > 0
          ? parsed.splitRatios
          : DEFAULT_WORKSPACE.splitRatios,
      panelDocks: {
        dom: {
          ...DEFAULT_WORKSPACE.panelDocks.dom,
          ...(parsed.panelDocks?.dom ?? {}),
        },
        ts: {
          ...DEFAULT_WORKSPACE.panelDocks.ts,
          ...(parsed.panelDocks?.ts ?? {}),
        },
      },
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
