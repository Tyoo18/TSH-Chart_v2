import type { IndicatorCatalogItem } from "../types";
import { AbsorptionRenderer } from "./AbsorptionRenderer";
import { AbsorptionSettings } from "./AbsorptionSettings";
import { getAbsorptionSummary, getDefaultAbsorptionParams } from "./types";

export const absorptionCatalogItem: IndicatorCatalogItem = {
  id: "absorption",
  name: "Absorption Detector",
  category: "orderflow",
  description:
    "Deteksi absorption level harga berbasis bucketing @aggTrade dengan Tick Step mandiri.",
  symbolScopedKeys: ["tickMultiplier", "customTickStep", "minBucketNotional"],
  getDefaultParams: (symbol) => ({ ...getDefaultAbsorptionParams(symbol) }),
  getSummary: (params, symbol) => getAbsorptionSummary(params, symbol),
  Renderer: AbsorptionRenderer,
  SettingsForm: AbsorptionSettings,
};
