import type {
  ChartThemeSettings,
  LineStyleType,
  PriceLineLength,
  ThemeMode,
} from "./types";

export const DEFAULT_SIGNAL_COLORS = {
  dark: {
    buy: "#22e55c",
    sell: "#d946ef",
    highlight: "#f59e0b",
  },
  light: {
    buy: "#15803d",
    sell: "#a21caf",
    highlight: "#b45309",
  },
} as const;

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

  buyColor: DEFAULT_SIGNAL_COLORS.dark.buy,
  sellColor: DEFAULT_SIGNAL_COLORS.dark.sell,
  highlightColor: DEFAULT_SIGNAL_COLORS.dark.highlight,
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

  buyColor: DEFAULT_SIGNAL_COLORS.light.buy,
  sellColor: DEFAULT_SIGNAL_COLORS.light.sell,
  highlightColor: DEFAULT_SIGNAL_COLORS.light.highlight,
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
    buyColor: strOr(r.buyColor, base.buyColor),
    sellColor: strOr(r.sellColor, base.sellColor),
    highlightColor: strOr(r.highlightColor, base.highlightColor),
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
  const isLight = theme.uiMode === "light";
  const buy = theme.buyColor || DEFAULT_SIGNAL_COLORS[theme.uiMode].buy;
  const sell = theme.sellColor || DEFAULT_SIGNAL_COLORS[theme.uiMode].sell;
  const highlight =
    theme.highlightColor || DEFAULT_SIGNAL_COLORS[theme.uiMode].highlight;

  const buyText = getReadableSignalText(buy, theme.uiSurface, isLight);
  const sellText = getReadableSignalText(sell, theme.uiSurface, isLight);
  const highlightText = getReadableSignalText(
    highlight,
    theme.uiSurface,
    isLight,
  );

  root.style.setProperty("--tsh-buy", buy);
  root.style.setProperty("--tsh-sell", sell);
  root.style.setProperty("--tsh-highlight", highlight);
  root.style.setProperty("--tsh-buy-text", buyText);
  root.style.setProperty("--tsh-sell-text", sellText);
  root.style.setProperty("--tsh-highlight-text", highlightText);
  root.style.setProperty("--tsh-wall-bid", buy);
  root.style.setProperty("--tsh-wall-ask", sell);
  root.style.setProperty("--tsh-wall-bid-text", buyText);
  root.style.setProperty("--tsh-wall-ask-text", sellText);
  root.style.setProperty(
    "--tsh-control-border",
    isLight ? "#83838c" : "#5e5e68",
  );
  root.style.setProperty("--tsh-focus-ring", theme.uiTextSecondary);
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

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (full.length !== 6) return null;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return null;
  return [r, g, b];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")}`;
}

function relativeLuminance(rgb: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

function contrastRatio(
  a: [number, number, number],
  b: [number, number, number],
): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function blendRgb(
  fg: [number, number, number],
  bg: [number, number, number],
  alpha: number,
): [number, number, number] {
  return [
    fg[0] * alpha + bg[0] * (1 - alpha),
    fg[1] * alpha + bg[1] * (1 - alpha),
    fg[2] * alpha + bg[2] * (1 - alpha),
  ];
}

export function getReadableSignalText(
  baseHex: string,
  surfaceHex: string,
  isLight: boolean,
  barAlpha = 0.18,
): string {
  const baseRgb = parseHexRgb(baseHex);
  const surfRgb =
    parseHexRgb(surfaceHex) ?? (isLight ? [239, 239, 236] : [12, 12, 14]);
  if (!baseRgb) return baseHex;

  const tintedBg = blendRgb(baseRgb, surfRgb, barAlpha);
  if (
    contrastRatio(baseRgb, surfRgb) >= 4.5 &&
    contrastRatio(baseRgb, tintedBg) >= 4.5
  ) {
    return baseHex;
  }

  let factor = 0.96;
  for (let i = 0; i < 20; i += 1) {
    const candidate: [number, number, number] = isLight
      ? [baseRgb[0] * factor, baseRgb[1] * factor, baseRgb[2] * factor]
      : [
          baseRgb[0] + (255 - baseRgb[0]) * (1 - factor),
          baseRgb[1] + (255 - baseRgb[1]) * (1 - factor),
          baseRgb[2] + (255 - baseRgb[2]) * (1 - factor),
        ];
    if (
      contrastRatio(candidate, surfRgb) >= 4.5 &&
      contrastRatio(candidate, tintedBg) >= 4.5
    ) {
      return rgbToHex(candidate[0], candidate[1], candidate[2]);
    }
    factor -= 0.04;
  }

  return isLight ? "#111113" : "#f4f4f5";
}

export interface SignalColors {
  buy: string;
  sell: string;
  highlight: string;
  buyText: string;
  sellText: string;
  highlightText: string;
}

export function getSignalColors(theme: ChartThemeSettings): SignalColors {
  const isLight = theme.uiMode === "light";
  const buy = theme.buyColor || DEFAULT_SIGNAL_COLORS[theme.uiMode].buy;
  const sell = theme.sellColor || DEFAULT_SIGNAL_COLORS[theme.uiMode].sell;
  const highlight =
    theme.highlightColor || DEFAULT_SIGNAL_COLORS[theme.uiMode].highlight;
  return {
    buy,
    sell,
    highlight,
    buyText: getReadableSignalText(buy, theme.uiSurface, isLight),
    sellText: getReadableSignalText(sell, theme.uiSurface, isLight),
    highlightText: getReadableSignalText(highlight, theme.uiSurface, isLight),
  };
}
