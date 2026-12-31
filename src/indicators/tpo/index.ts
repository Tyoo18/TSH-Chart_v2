import type { IndicatorCatalogItem, IndicatorParams } from "../types";
import { TpoRenderer } from "./TpoRenderer";
import { TpoSettings } from "./TpoSettings";
import {
  getDefaultTpoParams,
  getTpoSummary,
  normalizeTpoParams,
  TPO_SYMBOL_SCOPED_KEYS,
} from "./types";

export const tpoCatalogItem: IndicatorCatalogItem = {
  id: "tpo",
  name: "TPO (Market Profile)",
  category: "orderflow",
  description:
    "30-minute Market Profile overlay with A-Z/a-v letters, POC, 70% Value Area, Initial Balance (A-B), and Single Prints.",
  symbolScopedKeys: [...TPO_SYMBOL_SCOPED_KEYS],
  getDefaultParams: () =>
    ({ ...getDefaultTpoParams() }) as unknown as IndicatorParams,
  getSummary: (params) => getTpoSummary(normalizeTpoParams(params)),
  Renderer: TpoRenderer,
  SettingsForm: TpoSettings,
};
