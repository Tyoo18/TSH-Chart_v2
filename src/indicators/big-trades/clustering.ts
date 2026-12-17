import type { AggTrade } from "../../core/types";
import {
  getActiveMinThreshold,
  getTradeMetric,
  type BigTradesParams,
  type ClusteredBigTrade,
} from "./types";

function matchesSide(
  isBuyerMaker: boolean,
  sideFilter: BigTradesParams["sideFilter"],
): boolean {
  if (sideFilter === "buy") return !isBuyerMaker;
  if (sideFilter === "sell") return isBuyerMaker;
  return true;
}

function matchesThreshold(
  item: { qty: number; notional: number },
  params: BigTradesParams,
): boolean {
  const metric = getTradeMetric(item, params.unitMode);
  const minThreshold = getActiveMinThreshold(params);
  if (metric < minThreshold) return false;
  if (params.maxFilter > 0 && metric > params.maxFilter) return false;
  return true;
}

function createCluster(trade: AggTrade): ClusteredBigTrade {
  return {
    id: trade.id,
    price: trade.price,
    minPrice: trade.price,
    maxPrice: trade.price,
    qty: trade.qty,
    notional: trade.notional,
    time: trade.time,
    firstTime: trade.time,
    isBuyerMaker: trade.isBuyerMaker,
    fillCount: 1,
  };
}

function mergeIntoCluster(cluster: ClusteredBigTrade, trade: AggTrade): void {
  const nextQty = cluster.qty + trade.qty;
  const nextNotional = cluster.notional + trade.notional;
  cluster.minPrice = Math.min(cluster.minPrice, trade.price);
  cluster.maxPrice = Math.max(cluster.maxPrice, trade.price);
  cluster.qty = nextQty;
  cluster.notional = nextNotional;
  cluster.price = nextQty > 0 ? nextNotional / nextQty : trade.price;
  cluster.time = trade.time;
  cluster.id = trade.id;
  cluster.fillCount += 1;
}

export function clusterAggTrades(
  tradesAsc: AggTrade[],
  tickSize: number,
  params: BigTradesParams,
  startTimeMs = 0,
): ClusteredBigTrade[] {
  if (tradesAsc.length === 0) return [];

  const output: ClusteredBigTrade[] = [];

  if (!params.clusterEnabled) {
    for (let i = 0; i < tradesAsc.length; i += 1) {
      const trade = tradesAsc[i];
      if (trade.time < startTimeMs) continue;
      if (!matchesThreshold(trade, params)) continue;
      if (!matchesSide(trade.isBuyerMaker, params.sideFilter)) continue;
      output.push(createCluster(trade));
    }
    return output.length > params.maxBubbles
      ? output.slice(output.length - params.maxBubbles)
      : output;
  }

  const maxSpan =
    Math.max(0, params.maxTickRange) * Math.max(tickSize, 0) + 1e-9;
  const windowMs = params.clusterWindowMs;

  let pendingBuy: ClusteredBigTrade | null = null;
  let pendingSell: ClusteredBigTrade | null = null;

  const flushCluster = (cluster: ClusteredBigTrade | null) => {
    if (!cluster) return;
    if (!matchesThreshold(cluster, params)) return;
    if (!matchesSide(cluster.isBuyerMaker, params.sideFilter)) return;
    output.push(cluster);
  };

  for (let i = 0; i < tradesAsc.length; i += 1) {
    const trade = tradesAsc[i];
    if (trade.time < startTimeMs) continue;

    const isSell = trade.isBuyerMaker;
    const pending = isSell ? pendingSell : pendingBuy;

    if (!pending) {
      const created = createCluster(trade);
      if (isSell) {
        pendingSell = created;
      } else {
        pendingBuy = created;
      }
      continue;
    }

    const withinTime = trade.time - pending.time <= windowMs;
    const nextMin = Math.min(pending.minPrice, trade.price);
    const nextMax = Math.max(pending.maxPrice, trade.price);
    const withinPrice = nextMax - nextMin <= maxSpan;

    if (withinTime && withinPrice) {
      mergeIntoCluster(pending, trade);
    } else {
      flushCluster(pending);
      const created = createCluster(trade);
      if (isSell) {
        pendingSell = created;
      } else {
        pendingBuy = created;
      }
    }
  }

  flushCluster(pendingBuy);
  flushCluster(pendingSell);

  output.sort((a, b) => a.time - b.time || a.id - b.id);
  return output.length > params.maxBubbles
    ? output.slice(output.length - params.maxBubbles)
    : output;
}
