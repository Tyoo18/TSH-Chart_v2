import type { IndicatorCatalogItem } from "../types";
import { BigTradesRenderer } from "./BigTradesRenderer";
import { BigTradesSettings } from "./BigTradesSettings";
import { getBigTradesSummary, getDefaultBigTradesParams } from "./types";

export const bigTradesCatalogItem: IndicatorCatalogItem = {
  id: "big_trades",
  name: "Big Trades",
  category: "orderflow",
  description:
    "AggTrade notional bubbles with optional split-fill clustering and T&S Big only sync.",
  symbolScopedKeys: ["minNotional", "clusterWindowMs", "maxTickRange"],
  getDefaultParams: (symbol) => ({ ...getDefaultBigTradesParams(symbol) }),
  getSummary: getBigTradesSummary,
  Renderer: BigTradesRenderer,
  SettingsForm: BigTradesSettings,
};
