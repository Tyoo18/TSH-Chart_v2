import type { IndicatorCatalogItem, IndicatorParams } from "../types";
import { OiRenderer } from "./OiRenderer";
import { OiSettings } from "./OiSettings";
import { DEFAULT_OI_PARAMS, getOiSummary, normalizeOiParams } from "./types";

export const openInterestCatalogItem: IndicatorCatalogItem = {
  id: "open_interest",
  name: "Open Interest (OI)",
  category: "volumes",
  description:
    "Sub-pane Open Interest (Line or Delta) with IndexedDB history cache, lazy load, and shared 5s live polling.",
  symbolScopedKeys: [],
  getDefaultParams: () => ({ ...DEFAULT_OI_PARAMS }) as unknown as IndicatorParams,
  getSummary: (params) => getOiSummary(normalizeOiParams(params)),
  Renderer: OiRenderer,
  SettingsForm: OiSettings,
};
