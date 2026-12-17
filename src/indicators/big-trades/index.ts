import type { IndicatorCatalogItem } from "../types";
import { BigTradesRenderer } from "./BigTradesRenderer";
import { BigTradesSettings } from "./BigTradesSettings";
import { getBigTradesSummary, getDefaultBigTradesParams } from "./types";

export const bigTradesCatalogItem: IndicatorCatalogItem = {
  id: "big_trades",
  name: "Big Trades",
  category: "orderflow",
  description:
    "AggTrade bubbles with session/N-candle backfill, qty or USDT filter, hover tooltip, and T&S Big only sync.",
  symbolScopedKeys: [
    "unitMode",
    "minNotional",
    "minQty",
    "maxFilter",
    "clusterWindowMs",
    "maxTickRange",
  ],
  getDefaultParams: (symbol) => ({ ...getDefaultBigTradesParams(symbol) }),
  getSummary: getBigTradesSummary,
  Renderer: BigTradesRenderer,
  SettingsForm: BigTradesSettings,
};
