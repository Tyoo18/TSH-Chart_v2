import type {
  ChartThemeSettings,
  LineStyleType,
  PriceLineLength,
  ThemeMode,
} from "./types";

export const OBSIDIAN_DARK_THEME: ChartThemeSettings = {
  uiMode: "dark",

  upColor: "#e4e4e7",
  downColor: "#52525b",
  showBorders: true,
  borderUpColor: "#f4f4f5",
  borderDownColor: "#71717a",
  showWicks: true,
  wickUpColor: "#a1a1aa",
  wickDownColor: "#71717a",

  noOverlappingLabels: true,
  showLastPriceLine: true,
  priceLineColor: "#d4d4d8",
  priceLineLength: "full",
  priceLineStyle: "dotted",
  showBidAskLines: true,
  bidLineColor: "#a1a1aa",
  askLineColor: "#71717a",
  showCountdown: true,

  background: "#09090b",
  showVertGrid: false,
  showHorzGrid: false,
  gridColor: "#141417",
  crosshairColor: "#52525b",

  uiSurface: "#0c0c0e",
  uiElevated: "#141418",
  uiSubtle: "#1c1c21",
  uiBorder: "#242429",
  uiBorderStrong: "#383842",
  uiTextPrimary: "#f4f4f5",
  uiTextSecondary: "#a1a1aa",
  uiTextMuted: "#909099",
  uiAccent: "#f4f4f5",
  uiAccentForeground: "#09090b",
};

export const PAPER_LIGHT_THEME: ChartThemeSettings = {
  uiMode: "light",

  upColor: "#ffffff",
  downColor: "#18181b",
  showBorders: true,
  borderUpColor: "#111113",
  borderDownColor: "#111113",
  showWicks: true,
  wickUpColor: "#3f3f46",
  wickDownColor: "#18181b",

  noOverlappingLabels: true,
  showLastPriceLine: true,
  priceLineColor: "#111113",
  priceLineLength: "full",
  priceLineStyle: "dotted",
  showBidAskLines: true,
  bidLineColor: "#3f3f46",
  askLineColor: "#71717a",
  showCountdown: true,

  background: "#f5f5f3",
  showVertGrid: false,
  showHorzGrid: false,
  gridColor: "#e7e7e3",
  crosshairColor: "#8e8e93",

  uiSurface: "#efefec",
  uiElevated: "#ffffff",
  uiSubtle: "#e4e4df",
  uiBorder: "#d4d4ce",
  uiBorderStrong: "#a8a8a0",
  uiTextPrimary: "#111113",
  uiTextSecondary: "#52525b",
  uiTextMuted: "#595962",
  uiAccent: "#111113",
  uiAccentForeground: "#f5f5f3",
};

export const DEFAULT_CHART_THEME: ChartThemeSettings = OBSIDIAN_DARK_THEME;

function strOr(raw: unknown, fallback: string): string {
  return typeof raw === "string" && raw.trim() ? raw.trim() : fallback;
}

function boolOr(raw: unknown, fallback: boolean): boolean {
  return typeof raw === "boolean" ? raw : fallback;
}

export function sanitizeChartTheme(raw: unknown): ChartThemeSettings {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_CHART_THEME };
  }

  const r = raw as Record<string, unknown>;
  const uiMode: ThemeMode = r.uiMode === "light" ? "light" : "dark";
  const base = uiMode === "light" ? PAPER_LIGHT_THEME : OBSIDIAN_DARK_THEME;

  const priceLineLength: PriceLineLength =
    r.priceLineLength === "current" ? "current" : "full";
  const priceLineStyle: LineStyleType =
    r.priceLineStyle === "solid" || r.priceLineStyle === "dashed"
      ? r.priceLineStyle
      : "dotted";

  return {
    uiMode,
    upColor: strOr(r.upColor, base.upColor),
    downColor: strOr(r.downColor, base.downColor),
    showBorders: boolOr(r.showBorders, base.showBorders),
    borderUpColor: strOr(r.borderUpColor, base.borderUpColor),
    borderDownColor: strOr(r.borderDownColor, base.borderDownColor),
    showWicks: boolOr(r.showWicks, base.showWicks),
    wickUpColor: strOr(r.wickUpColor, base.wickUpColor),
    wickDownColor: strOr(r.wickDownColor, base.wickDownColor),
    noOverlappingLabels: boolOr(
      r.noOverlappingLabels,
      base.noOverlappingLabels,
    ),
    showLastPriceLine: boolOr(r.showLastPriceLine, base.showLastPriceLine),
    priceLineColor: strOr(r.priceLineColor, base.priceLineColor),
    priceLineLength,
    priceLineStyle,
    showBidAskLines: boolOr(r.showBidAskLines, base.showBidAskLines),
    bidLineColor: strOr(r.bidLineColor, base.bidLineColor),
    askLineColor: strOr(r.askLineColor, base.askLineColor),
    showCountdown: boolOr(r.showCountdown, base.showCountdown),
    background: strOr(r.background, base.background),
    showVertGrid: boolOr(r.showVertGrid, base.showVertGrid),
    showHorzGrid: boolOr(r.showHorzGrid, base.showHorzGrid),
    gridColor: strOr(r.gridColor, base.gridColor),
    crosshairColor: strOr(r.crosshairColor, base.crosshairColor),
    uiSurface: strOr(r.uiSurface, base.uiSurface),
    uiElevated: strOr(r.uiElevated, base.uiElevated),
    uiSubtle: strOr(r.uiSubtle, base.uiSubtle),
    uiBorder: strOr(r.uiBorder, base.uiBorder),
    uiBorderStrong: strOr(r.uiBorderStrong, base.uiBorderStrong),
    uiTextPrimary: strOr(r.uiTextPrimary, base.uiTextPrimary),
    uiTextSecondary: strOr(r.uiTextSecondary, base.uiTextSecondary),
    uiTextMuted: strOr(r.uiTextMuted, base.uiTextMuted),
    uiAccent: strOr(r.uiAccent, base.uiAccent),
    uiAccentForeground: strOr(r.uiAccentForeground, base.uiAccentForeground),
  };
}

export function applyThemeCssVars(theme: ChartThemeSettings): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-theme", theme.uiMode);
  root.style.setProperty("--tsh-canvas", theme.background);
  root.style.setProperty("--tsh-surface", theme.uiSurface);
  root.style.setProperty("--tsh-elevated", theme.uiElevated);
  root.style.setProperty("--tsh-subtle", theme.uiSubtle);
  root.style.setProperty("--tsh-border", theme.uiBorder);
  root.style.setProperty("--tsh-border-strong", theme.uiBorderStrong);
  root.style.setProperty("--tsh-text-primary", theme.uiTextPrimary);
  root.style.setProperty("--tsh-text-secondary", theme.uiTextSecondary);
  root.style.setProperty("--tsh-text-muted", theme.uiTextMuted);
  root.style.setProperty("--tsh-accent", theme.uiAccent);
  root.style.setProperty("--tsh-accent-fg", theme.uiAccentForeground);
  root.style.setProperty(
    "--tsh-highlight",
    theme.uiMode === "light" ? "#92400e" : "#f59e0b",
  );
  root.style.setProperty(
    "--tsh-control-border",
    theme.uiMode === "light" ? "#83838c" : "#5e5e68",
  );
  root.style.setProperty(
    "--tsh-wall-bid",
    theme.uiMode === "light" ? "#065f46" : "#34d399",
  );
  root.style.setProperty(
    "--tsh-wall-ask",
    theme.uiMode === "light" ? "#9f1239" : "#fb7185",
  );
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute("content", theme.uiSurface);
  }
}

export function getContrastTextColor(hexColor: string): string {
  const clean = hexColor.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (full.length !== 6) return "#09090b";

  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return "#09090b";

  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.55 ? "#09090b" : "#f4f4f5";
}
