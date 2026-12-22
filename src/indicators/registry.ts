import { absorptionCatalogItem } from "./absorption";
import { bigTradesCatalogItem } from "./big-trades";
import { cvdCatalogItem } from "./cvd";
import { footprintCatalogItem } from "./footprint";
import { volumeProfileCatalogItem } from "./volume-profile";
import type { IndicatorCatalogItem, IndicatorId } from "./types";

export const ALL_INDICATOR_CATALOG: IndicatorCatalogItem[] = [
  bigTradesCatalogItem,
  cvdCatalogItem,
  absorptionCatalogItem,
  footprintCatalogItem,
  volumeProfileCatalogItem,
];

export function getIndicatorDefinition(
  id: IndicatorId,
): IndicatorCatalogItem | undefined {
  return ALL_INDICATOR_CATALOG.find((item) => item.id === id);
}
