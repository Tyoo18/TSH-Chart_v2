import type { IndicatorCatalogItem } from "../types";
import { FootprintRenderer } from "./FootprintRenderer";
import { FootprintSettings } from "./FootprintSettings";
import {
  FOOTPRINT_SYMBOL_SCOPED_KEYS,
  getDefaultFootprintParams,
  getFootprintSummary,
} from "./types";

export const footprintCatalogItem: IndicatorCatalogItem = {
  id: "footprint",
  name: "Footprint",
  category: "orderflow",
  description:
    "Bid x Ask, profile, and delta clusters per candle from shared 1m orderflow buckets.",
  symbolScopedKeys: [...FOOTPRINT_SYMBOL_SCOPED_KEYS],
  getDefaultParams: getDefaultFootprintParams,
  getSummary: getFootprintSummary,
  Renderer: FootprintRenderer,
  SettingsForm: FootprintSettings,
};
