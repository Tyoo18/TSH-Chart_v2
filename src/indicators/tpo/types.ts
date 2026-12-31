export type TpoMode = "collapsed" | "split";
export type TpoRowStepMode = "auto" | "manual";
export type TpoDevelopingAnchor = "session_start" | "right_edge";
export type TpoProfileSide = "left" | "right";

export interface TpoParams {
  mode: TpoMode;
  sessionStartHourUtc: number;
  historySessions: number;
  rowStepMode: TpoRowStepMode;
  customRowStep: number | null;
  valueAreaPct: number;
  showDeveloping: boolean;
  developingAnchor: TpoDevelopingAnchor;
  profileSide: TpoProfileSide;
  showPoc: boolean;
  extendPoc: boolean;
  showValueArea: boolean;
  showIb: boolean;
  showSinglePrints: boolean;
  showLetterBg: boolean;
  letterBgOpacity: number;
  letterVaColor: string | null;
  letterOutColor: string | null;
  pocColor: string | null;
  vaLineColor: string | null;
  ibColor: string | null;
  singlePrintColor: string | null;
  dividerColor: string | null;
}

export interface TpoRow {
  price: number;
  letters: string[];
  periodIndices: number[];
  count: number;
  isPoc: boolean;
  isVa: boolean;
  isSinglePrint: boolean;
}

export interface TpoPeriodRange {
  periodIndex: number;
  letter: string;
  low: number;
  high: number;
  timeSec: number;
}

export interface TpoSession {
  key: string;
  startSec: number;
  endSec: number;
  isLive: boolean;
  rowStep: number;
  sessionHigh: number;
  sessionLow: number;
  pocPrice: number;
  pocCount: number;
  vahPrice: number;
  valPrice: number;
  ibHigh: number | null;
  ibLow: number | null;
  totalTpo: number;
  maxRowCount: number;
  rows: TpoRow[];
  periodRanges: TpoPeriodRange[];
}

export const TPO_SYMBOL_SCOPED_KEYS = ["rowStepMode", "customRowStep"] as const;

export const DEFAULT_TPO_PARAMS: TpoParams = {
  mode: "collapsed",
  sessionStartHourUtc: 0,
  historySessions: 5,
  rowStepMode: "auto",
  customRowStep: null,
  valueAreaPct: 70,
  showDeveloping: true,
  developingAnchor: "session_start",
  profileSide: "left",
  showPoc: true,
  extendPoc: false,
  showValueArea: true,
  showIb: true,
  showSinglePrints: true,
  showLetterBg: true,
  letterBgOpacity: 0.88,
  letterVaColor: null,
  letterOutColor: null,
  pocColor: null,
  vaLineColor: null,
  ibColor: null,
  singlePrintColor: null,
  dividerColor: null,
};

export function getDefaultTpoParams(): TpoParams {
  return { ...DEFAULT_TPO_PARAMS };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function clampFloat(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num * 100) / 100));
}

function sanitizeColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function normalizeTpoParams(raw: Record<string, unknown> | undefined): TpoParams {
  if (!raw) return getDefaultTpoParams();
  const mode: TpoMode = raw.mode === "split" ? "split" : "collapsed";
  const rowStepMode: TpoRowStepMode =
    raw.rowStepMode === "manual" ? "manual" : "auto";
  const developingAnchor: TpoDevelopingAnchor =
    raw.developingAnchor === "right_edge" ? "right_edge" : "session_start";
  const profileSide: TpoProfileSide =
    raw.profileSide === "right" ? "right" : "left";
  const customNum = Number(raw.customRowStep);
  const customRowStep =
    Number.isFinite(customNum) && customNum > 0 ? customNum : null;

  return {
    mode,
    sessionStartHourUtc: clampInt(raw.sessionStartHourUtc, 0, 23, 0),
    historySessions: clampInt(raw.historySessions, 1, 15, 5),
    rowStepMode,
    customRowStep,
    valueAreaPct: clampInt(raw.valueAreaPct, 50, 90, 70),
    showDeveloping: raw.showDeveloping !== false,
    developingAnchor,
    profileSide,
    showPoc: raw.showPoc !== false,
    extendPoc: raw.extendPoc === true,
    showValueArea: raw.showValueArea !== false,
    showIb: raw.showIb !== false,
    showSinglePrints: raw.showSinglePrints !== false,
    showLetterBg: raw.showLetterBg !== false,
    letterBgOpacity: clampFloat(raw.letterBgOpacity, 0.2, 1, 0.88),
    letterVaColor: sanitizeColor(raw.letterVaColor),
    letterOutColor: sanitizeColor(raw.letterOutColor),
    pocColor: sanitizeColor(raw.pocColor),
    vaLineColor: sanitizeColor(raw.vaLineColor),
    ibColor: sanitizeColor(raw.ibColor),
    singlePrintColor: sanitizeColor(raw.singlePrintColor),
    dividerColor: sanitizeColor(raw.dividerColor),
  };
}

export function getTpoSummary(params: TpoParams): string {
  const hh = String(params.sessionStartHourUtc).padStart(2, "0");
  const modeLabel = params.mode === "split" ? "Split" : "Collapsed";
  const sideLabel = params.profileSide === "right" ? "R->L" : "L->R";
  const stepLabel =
    params.rowStepMode === "manual" && params.customRowStep
      ? String(params.customRowStep)
      : "Auto";
  return `${modeLabel} · ${sideLabel} · ${hh}:00 UTC · Step ${stepLabel}`;
}
