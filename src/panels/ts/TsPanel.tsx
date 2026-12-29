import { Fragment, useState } from "react";
import type { AggTrade } from "../../core/types";
import {
  matchesBigTradeSync,
  useBigTradesSync,
} from "../../indicators/big-trades/bigTradesSync";
import {
  formatCompactQty,
  formatCompactUsdt,
  getBaseAsset,
} from "../../indicators/big-trades/types";
import { useBigTradesFeedMeta } from "../../indicators/big-trades/useBigTradesFeed";
import { useTimeAndSales } from "./useTimeAndSales";

interface TsPanelProps {
  symbol: string;
  isBottom: boolean;
  compactMobile?: boolean;
}

const MAX_TRADES = 150;
const TS_SIDE_GRID =
  "grid-cols-[48px_minmax(56px,max-content)_minmax(40px,max-content)] @[236px]:grid-cols-[48px_minmax(56px,max-content)_minmax(40px,max-content)_minmax(40px,max-content)] gap-2.5 px-2 border-l-2";
const TS_BOTTOM_GRID =
  "grid-cols-[74px_34px_minmax(56px,max-content)_minmax(40px,max-content)_minmax(40px,max-content)] gap-2.5 px-2 border-l-2";

function formatTradeTime(ms: number, includeMs: boolean): string {
  const date = new Date(ms);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  if (!includeMs) return `${hh}:${mm}:${ss}`;
  const mmm = String(date.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${mmm}`;
}

function getLocalDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDayLabel(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return "Today";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
  });
}

function formatTradeDateTime(ms: number): string {
  return `${formatDayLabel(ms)} ${formatTradeTime(ms, true)}`;
}

function formatQty(value: number): string {
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 1 : 2)}K`;
  }
  if (value >= 10) return value.toFixed(2);
  return value.toFixed(3);
}

function formatSignedUsdt(value: number): string {
  const prefix = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${prefix}${formatCompactUsdt(Math.abs(value))}`;
}

export function TsPanel({ symbol, isBottom, compactMobile = false }: TsPanelProps) {
  const useBottomLayout = isBottom && !compactMobile;
  const [filterMode, setFilterMode] = useState<"all" | "big">("all");
  const bigSync = useBigTradesSync(symbol);
  const feedMeta = useBigTradesFeedMeta(symbol);

  const { trades, bigTrades, stats, bigStats, spec, status } = useTimeAndSales(
    symbol,
    MAX_TRADES,
    bigSync.enabled ? bigSync : null,
  );

  const effectiveMode = bigSync.enabled ? filterMode : "all";
  const displayedTrades = effectiveMode === "big" ? bigTrades : trades;
  const displayedStats = effectiveMode === "big" ? bigStats : stats;
  const thresholdLabel =
    bigSync.unitMode === "qty"
      ? `${formatCompactQty(bigSync.minThreshold)} ${getBaseAsset(symbol)}`
      : `${formatCompactUsdt(bigSync.minThreshold)} USDT`;

  const statusDotClass =
    status === "live"
      ? "bg-(--tsh-text-primary)"
      : status === "disconnected"
        ? "bg-(--tsh-text-muted)"
        : "bg-(--tsh-accent)";

  const renderFilterToggle = (
    <div className="flex items-center justify-between gap-1.5 shrink-0">
      <div className="flex border border-(--tsh-border) overflow-hidden">
        <button
          type="button"
          onClick={() => setFilterMode("all")}
          className={`px-1.5 py-0.5 font-mono text-[9px] cursor-pointer ${
            effectiveMode === "all"
              ? "bg-(--tsh-subtle) text-(--tsh-text-primary) font-semibold"
              : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
          }`}
        >
          All
        </button>
        <button
          type="button"
          disabled={!bigSync.enabled}
          onClick={() => {
            if (bigSync.enabled) setFilterMode("big");
          }}
          title={
            bigSync.enabled
              ? `Filter trades >= ${thresholdLabel} (sinkron cache Big Trades, print mentah)`
              : "Aktifkan indikator Big Trades pada chart aktif untuk memakai Big only"
          }
          className={`border-l border-(--tsh-border) px-1.5 py-0.5 font-mono text-[9px] ${
            !bigSync.enabled
              ? "text-(--tsh-text-muted) opacity-45 cursor-not-allowed"
              : effectiveMode === "big"
                ? "bg-(--tsh-subtle) text-(--tsh-text-primary) font-semibold cursor-pointer"
                : "text-(--tsh-text-secondary) hover:text-(--tsh-text-primary) cursor-pointer"
          }`}
        >
          Big only
        </button>
      </div>
    </div>
  );

  const renderPressureBar = (
    <div className="flex h-0.5 w-full bg-(--tsh-subtle)">
      <div
        style={{ width: `${displayedStats.buyPct}%` }}
        className="h-full bg-(--tsh-text-primary) transition-[width] duration-150"
      />
      <div
        style={{ width: `${displayedStats.sellPct}%` }}
        className="h-full bg-(--tsh-text-muted) opacity-45 transition-[width] duration-150"
      />
    </div>
  );

  const renderTradeRow = (trade: AggTrade) => {
    const isSell = trade.isBuyerMaker;
    const isBig = matchesBigTradeSync(trade, bigSync);
    const widthPct =
      displayedStats.maxNotional > 0
        ? Math.min(100, (trade.notional / displayedStats.maxNotional) * 100)
        : 0;
    const isBigOnlyMode = effectiveMode === "big";
    const barColor =
      isBig && !isBigOnlyMode
        ? "color-mix(in srgb, var(--tsh-highlight) 18%, transparent)"
        : isSell
          ? `color-mix(in srgb, var(--tsh-sell) ${isBigOnlyMode ? "15%" : "10%"}, transparent)`
          : `color-mix(in srgb, var(--tsh-buy) ${isBigOnlyMode ? "15%" : "10%"}, transparent)`;
    const bigValueTextClass = isBigOnlyMode
      ? isSell
        ? "text-(--tsh-sell-text) font-semibold"
        : "text-(--tsh-buy-text) font-semibold"
      : "text-(--tsh-highlight-text) font-semibold";

    if (useBottomLayout) {
      return (
        <div
          key={trade.id}
          title={`${isSell ? "Sell" : "Buy"} · ${formatTradeDateTime(trade.time)}`}
          className={`relative grid ${TS_BOTTOM_GRID} items-center h-4.75 font-mono text-[10px] leading-none tabular-nums shrink-0 ${
            isSell
              ? "border-(--tsh-sell)"
              : "border-(--tsh-buy)"
          }`}
        >
          <div
            style={{ width: `${widthPct}%`, backgroundColor: barColor }}
            className="pointer-events-none absolute inset-y-0 right-0"
          />
          <span className="relative z-10 text-(--tsh-text-muted) whitespace-nowrap">
            {formatTradeTime(trade.time, true)}
          </span>
          <span
            className={`relative z-10 whitespace-nowrap ${
              isSell
                ? "text-(--tsh-sell-text) font-semibold"
                : "text-(--tsh-buy-text) font-semibold"
            }`}
          >
            {isSell ? "SELL" : "BUY"}
          </span>
          <span
            className={`relative z-10 text-right whitespace-nowrap ${
              isSell
                ? "text-(--tsh-sell-text) font-medium"
                : "text-(--tsh-buy-text) font-medium"
            }`}
          >
            {trade.price.toFixed(spec.precision)}
          </span>
          <span
            className={`relative z-10 text-right whitespace-nowrap ${
              isBig && bigSync.unitMode === "qty"
                ? bigValueTextClass
                : "text-(--tsh-text-secondary)"
            }`}
          >
            {formatQty(trade.qty)}
          </span>
          <span
            className={`relative z-10 text-right whitespace-nowrap ${
              isBig && bigSync.unitMode === "notional"
                ? bigValueTextClass
                : "text-(--tsh-text-muted)"
            }`}
          >
            {formatCompactUsdt(trade.notional)}
          </span>
        </div>
      );
    }

    return (
      <div
        key={trade.id}
        title={`${isSell ? "Sell" : "Buy"} · ${formatTradeDateTime(trade.time)}`}
        className={`relative grid ${TS_SIDE_GRID} items-center h-4.75 font-mono text-[10px] leading-none tabular-nums shrink-0 ${
          isSell
            ? "border-(--tsh-sell)"
            : "border-(--tsh-buy)"
        }`}
      >
        <div
          style={{ width: `${widthPct}%`, backgroundColor: barColor }}
          className="pointer-events-none absolute inset-y-0 right-0"
        />
        <span className="relative z-10 text-(--tsh-text-muted) whitespace-nowrap">
          {formatTradeTime(trade.time, false)}
        </span>
        <span
          className={`relative z-10 text-right whitespace-nowrap ${
            isSell
              ? "text-(--tsh-sell-text) font-medium"
              : "text-(--tsh-buy-text) font-medium"
          }`}
        >
          {trade.price.toFixed(spec.precision)}
        </span>
        <span
          className={`relative z-10 text-right whitespace-nowrap ${
            isBig && bigSync.unitMode === "qty"
              ? bigValueTextClass
              : "text-(--tsh-text-secondary)"
          }`}
        >
          {formatQty(trade.qty)}
        </span>
        <span
          className={`relative z-10 hidden @[244px]:block text-right whitespace-nowrap ${
            isBig && bigSync.unitMode === "notional"
              ? bigValueTextClass
              : "text-(--tsh-text-muted)"
          }`}
        >
          {formatCompactUsdt(trade.notional)}
        </span>
      </div>
    );
  };

  const todayKey = getLocalDayKey(Date.now());
  let prevDayKey = "";
  const tradeRows = displayedTrades.map((trade, idx) => {
    const dayKey = getLocalDayKey(trade.time);
    const showDivider =
      effectiveMode === "big" &&
      ((idx === 0 && dayKey !== todayKey) ||
        (idx > 0 && dayKey !== prevDayKey));
    prevDayKey = dayKey;
    if (!showDivider) return renderTradeRow(trade);
    return (
      <Fragment key={trade.id}>
        <div className="flex items-center px-2 h-4 border-y border-(--tsh-border) bg-(--tsh-canvas) font-mono text-[9px] text-(--tsh-text-muted) uppercase shrink-0">
          {formatDayLabel(trade.time)}
        </div>
        {renderTradeRow(trade)}
      </Fragment>
    );
  });

  const emptyState = (
    <div className="flex-1 flex items-center justify-center p-4 text-center">
      <span className="font-mono text-[11px] text-(--tsh-text-muted)">
        {status === "reconnecting"
          ? "Reconnecting aggTrade stream..."
          : effectiveMode === "big" && bigSync.enabled
            ? feedMeta.backfilling
              ? `Scanning history >= ${thresholdLabel}...`
              : `No trades >= ${thresholdLabel} in loaded range`
            : "Waiting for trades..."}
      </span>
    </div>
  );

  if (useBottomLayout) {
    return (
      <div className="flex flex-1 min-h-0 min-w-0 bg-(--tsh-surface) overflow-hidden">
        <div className="flex flex-col gap-2 w-36 sm:w-48 p-2 border-r border-(--tsh-border) bg-(--tsh-canvas) shrink-0 overflow-y-auto">
          <div className="flex items-center justify-between gap-1.5 font-mono text-[9px] text-(--tsh-text-muted) tabular-nums">
            <div className="flex items-center gap-1.5">
              <span
                title={`Trade stream: ${status}`}
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${statusDotClass}`}
              />
              <span className="uppercase">{status}</span>
            </div>
            <span>{displayedTrades.length} prints</span>
          </div>

          <div className="flex flex-col gap-1 pt-1.5 border-t border-(--tsh-border)">
            <span className="font-mono text-[9px] text-(--tsh-text-muted) uppercase">
              Filter
            </span>
            {renderFilterToggle}
            <span className="font-mono text-[9px] text-(--tsh-text-muted) leading-tight">
              {bigSync.enabled
                ? `Threshold: >= ${thresholdLabel} (cache, raw prints)`
                : "Big only menunggu indikator Big Trades"}
            </span>
          </div>

          <div className="flex flex-col gap-1 pt-1.5 border-t border-(--tsh-border) font-mono text-[9px] tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-(--tsh-text-primary)">
                B {displayedStats.buyPct}%
              </span>
              <span className="text-(--tsh-text-muted)">
                S {displayedStats.sellPct}%
              </span>
            </div>
            {renderPressureBar}
            <div className="flex items-center justify-between pt-0.5 text-(--tsh-text-muted)">
              <span>DELTA</span>
              <span
                className={
                  displayedStats.deltaUsdt >= 0
                    ? "text-(--tsh-text-primary) font-semibold"
                    : "text-(--tsh-text-secondary)"
                }
              >
                {formatSignedUsdt(displayedStats.deltaUsdt)}
              </span>
            </div>
          </div>
        </div>

        {displayedTrades.length === 0 ? (
          emptyState
        ) : (
          <div className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
            <div className={`grid ${TS_BOTTOM_GRID} py-1 border-transparent border-b border-b-(--tsh-border) bg-(--tsh-canvas) font-mono text-[9px] tabular-nums text-(--tsh-text-muted) uppercase shrink-0`}>
              <span className="whitespace-nowrap">Time</span>
              <span className="whitespace-nowrap">Side</span>
              <span className="text-right whitespace-nowrap">Price</span>
              <span className="text-right whitespace-nowrap">Size</span>
              <span className="text-right whitespace-nowrap">USDT</span>
            </div>
            <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
              {tradeRows}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 min-w-0 bg-(--tsh-surface) overflow-hidden">
      <div className="flex flex-col border-b border-(--tsh-border) bg-(--tsh-canvas) shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              title={`Trade stream: ${status}`}
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${statusDotClass}`}
            />
            {renderFilterToggle}
          </div>
          <span className="font-mono text-[9px] text-(--tsh-text-muted) tabular-nums shrink-0">
            B {displayedStats.buyPct}% /{" "}
            {formatSignedUsdt(displayedStats.deltaUsdt)}
          </span>
        </div>
        {renderPressureBar}
      </div>

      {displayedTrades.length === 0 ? (
        emptyState
      ) : (
        <div className="@container flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className={`grid ${TS_SIDE_GRID} py-1 border-transparent border-b border-b-(--tsh-border) bg-(--tsh-surface) font-mono text-[9px] tabular-nums text-(--tsh-text-muted) uppercase shrink-0`}>
            <span className="whitespace-nowrap">Time</span>
            <span className="text-right whitespace-nowrap">Price</span>
            <span className="text-right whitespace-nowrap">Size</span>
            <span className="hidden @[244px]:block text-right whitespace-nowrap">USDT</span>
          </div>
          <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
            {tradeRows}
          </div>
        </div>
      )}
    </div>
  );
}
