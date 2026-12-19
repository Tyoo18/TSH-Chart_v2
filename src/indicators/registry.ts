import { absorptionCatalogItem } from "./absorption";
import { bigTradesCatalogItem } from "./big-trades";
import { cvdCatalogItem } from "./cvd";
import type { IndicatorCatalogItem, IndicatorId } from "./types";

export const ALL_INDICATOR_CATALOG: IndicatorCatalogItem[] = [
  bigTradesCatalogItem,
  cvdCatalogItem,
  absorptionCatalogItem,
];

export function getIndicatorDefinition(
  id: IndicatorId,
): IndicatorCatalogItem | undefined {
  return ALL_INDICATOR_CATALOG.find((item) => item.id === id);
}
