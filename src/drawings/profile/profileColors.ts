import type { ChartThemeSettings } from "../../core/types";
import type { AvpStyle } from "../types";

export interface ResolvedAvpColors {
  upColor: string;
  downColor: string;
  vaUpColor: string;
  vaDownColor: string;
  pocColor: string;
  vaLineColor: string;
  anchorLineColor: string;
}

export interface FrvpPalette {
  isLight: boolean;
  volume: string;
  deltaPos: string;
  deltaNeg: string;
  poc: string;
  vaLine: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  labelBg: string;
}

export interface AvpColorFieldMeta {
  key: keyof AvpStyle;
  label: string;
  group: "bars" | "lines";
}

export const AVP_COLOR_FIELDS: readonly AvpColorFieldMeta[] = [
  { key: "upColor", label: "Up", group: "bars" },
  { key: "downColor", label: "Down", group: "bars" },
  { key: "vaUpColor", label: "VA Up", group: "bars" },
  { key: "vaDownColor", label: "VA Down", group: "bars" },
  { key: "pocColor", label: "POC", group: "lines" },
  { key: "vaLineColor", label: "VA Line", group: "lines" },
  { key: "anchorLineColor", label: "Anchor", group: "lines" },
];

export function getDefaultAvpColors(
  uiMode: "dark" | "light",
): ResolvedAvpColors {
  if (uiMode === "light") {
    return {
      upColor: "#65a38d",
      downColor: "#c97a82",
      vaUpColor: "#15803d",
      vaDownColor: "#b91c1c",
      pocColor: "#b45309",
      vaLineColor: "#52525b",
      anchorLineColor: "#b45309",
    };
  }
  return {
    upColor: "#2c6e5c",
    downColor: "#7a3740",
    vaUpColor: "#22a06b",
    vaDownColor: "#d64550",
    pocColor: "#d97706",
    vaLineColor: "#a1a1aa",
    anchorLineColor: "#d97706",
  };
}

export function resolveAvpColors(
  style: AvpStyle | undefined,
  uiMode: "dark" | "light",
): ResolvedAvpColors {
  const defaults = getDefaultAvpColors(uiMode);
  return {
    upColor: style?.upColor ?? defaults.upColor,
    downColor: style?.downColor ?? defaults.downColor,
    vaUpColor: style?.vaUpColor ?? defaults.vaUpColor,
    vaDownColor: style?.vaDownColor ?? defaults.vaDownColor,
    pocColor: style?.pocColor ?? defaults.pocColor,
    vaLineColor: style?.vaLineColor ?? defaults.vaLineColor,
    anchorLineColor: style?.anchorLineColor ?? defaults.anchorLineColor,
  };
}

export function resolveFrvpPalette(theme: ChartThemeSettings): FrvpPalette {
  const isLight = theme.uiMode === "light";
  return {
    isLight,
    volume: isLight ? "#71717a" : "#a1a1aa",
    deltaPos: isLight ? "#1b7a5e" : "#269978",
    deltaNeg: isLight ? "#a63a46" : "#b84a55",
    poc: isLight ? "#b45309" : "#d97706",
    vaLine: isLight ? "#52525b" : "#a1a1aa",
    border: isLight ? "rgba(24, 24, 27, 0.25)" : "rgba(244, 244, 245, 0.22)",
    textPrimary: isLight ? "#111113" : "#f4f4f5",
    textMuted: isLight ? "#71717a" : "#a1a1aa",
    labelBg: isLight ? "rgba(255, 255, 255, 0.92)" : "rgba(12, 12, 14, 0.9)",
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    const r = Number.parseInt(clean[0] + clean[0], 16);
    const g = Number.parseInt(clean[1] + clean[1], 16);
    const b = Number.parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  if (clean.length === 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(161, 161, 170, ${alpha})`;
}
