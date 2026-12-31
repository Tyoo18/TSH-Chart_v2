import { absorptionCatalogItem } from "./absorption";
import { bigTradesCatalogItem } from "./big-trades";
import { cvdCatalogItem } from "./cvd";
import { footprintCatalogItem } from "./footprint";
import { openInterestCatalogItem } from "./open-interest";
import { tpoCatalogItem } from "./tpo";
import { volumeProfileCatalogItem } from "./volume-profile";
import { wallHeatmapCatalogItem } from "./wall-heatmap";
import type { IndicatorCatalogItem, IndicatorId } from "./types";

export const ALL_INDICATOR_CATALOG: IndicatorCatalogItem[] = [
  bigTradesCatalogItem,
  cvdCatalogItem,
  absorptionCatalogItem,
  footprintCatalogItem,
  volumeProfileCatalogItem,
  wallHeatmapCatalogItem,
  tpoCatalogItem,
  openInterestCatalogItem,
];

export function getIndicatorDefinition(
  id: IndicatorId,
): IndicatorCatalogItem | undefined {
  return ALL_INDICATOR_CATALOG.find((item) => item.id === id);
}
