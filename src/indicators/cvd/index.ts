import type { IndicatorCatalogItem } from "../types";
import { CvdRenderer } from "./CvdRenderer";
import { CvdSettings } from "./CvdSettings";
import { DEFAULT_CVD_PARAMS, getCvdSummary } from "./types";

export const cvdCatalogItem: IndicatorCatalogItem = {
  id: "cvd",
  name: "CVD",
  category: "orderflow",
  description:
    "Cumulative Volume Delta sub-pane (Candle hybrid sub-bar + live aggTrade wicks, Line, Delta, Line+Delta).",
  symbolScopedKeys: [],
  getDefaultParams: () => ({ ...DEFAULT_CVD_PARAMS }),
  getSummary: (params, symbol) => getCvdSummary(params, symbol),
  Renderer: CvdRenderer,
  SettingsForm: CvdSettings,
};
