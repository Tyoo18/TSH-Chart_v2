import { useEffect, useMemo, useState } from "react";
import { buildStepOptions, type GroupedLevel } from "./orderbook";
import { clearDomSyncSnapshot, setDomSyncSnapshot } from "./domSync";
import { useOrderBook } from "./useOrderBook";

interface DomPanelProps {
  symbol: string;
  isBottom: boolean;
  compactMobile?: boolean;
}

interface DomSettings {
  wallEnabled: boolean;
  wallThresholdUsdt: number;
  rowCount: number;
  stepBySymbol: Record<string, number>;
}

const STORAGE_KEY = "tsh-chart:dom-settings:v1";
const ROW_OPTIONS = [10, 15, 20, 30, 50, 100];
const WALL_PRESETS = [
  { label: "50K", value: 50_000 },
  { label: "100K", value: 100_000 },
  { label: "250K", value: 250_000 },
  { label: "500K", value: 500_000 },
  { label: "1M", value: 1_000_000 },
];

const DOM_VERTICAL_GRID =
  "grid-cols-[minmax(58px,1.2fr)_minmax(44px,1fr)_minmax(44px,0.9fr)] gap-1.5 px-2 border-l-2";
const DOM_BOTTOM_BID_GRID =
  "grid-cols-[minmax(44px,0.9fr)_minmax(44px,1fr)_minmax(58px,1.2fr)] gap-1.5 px-2 border-r-2";
const DOM_BOTTOM_ASK_GRID =
  "grid-cols-[minmax(58px,1.2fr)_minmax(44px,1fr)_minmax(44px,0.9fr)] gap-1.5 px-2 border-l-2";

const DEFAULT_SETTINGS: DomSettings = {
  wallEnabled: false,
  wallThresholdUsdt: 100_000,
  rowCount: 20,
  stepBySymbol: {},
};

function loadDomSettings(): DomSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<DomSettings>;
    const rowCount = ROW_OPTIONS.includes(Number(parsed.rowCount))
      ? Number(parsed.rowCount)
      : DEFAULT_SETTINGS.rowCount;
    const threshold = Number(parsed.wallThresholdUsdt);
    const stepBySymbol =
      parsed.stepBySymbol && typeof parsed.stepBySymbol === "object"
        ? parsed.stepBySymbol
        : {};
    return {
      wallEnabled: Boolean(parsed.wallEnabled),
      wallThresholdUsdt:
        Number.isFinite(threshold) && threshold > 0
          ? threshold
          : DEFAULT_SETTINGS.wallThresholdUsdt,
      rowCount,
      stepBySymbol,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function formatQty(value: number): string {
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 1 : 2)}K`;
  }
  if (value >= 10) return value.toFixed(2);
  return value.toFixed(3);
}

function formatCompactUsdt(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 1 : 2)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 100_000 ? 0 : 1)}K`;
  }
  return value.toFixed(0);
}

function formatThresholdDisplay(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  return Math.round(value).toLocaleString("en-US");
}

export function DomPanel({ symbol, isBottom, compactMobile = false }: DomPanelProps) {
  const [settings, setSettings] = useState<DomSettings>(loadDomSettings);
  const [thresholdDraft, setThresholdDraft] = useState(() =>
    formatThresholdDisplay(settings.wallThresholdUsdt),
  );
  const [thresholdError, setThresholdError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Abaikan jika storage penuh atau diblokir
    }
  }, [settings]);

  const savedMult = settings.stepBySymbol[symbol] ?? 1;
  const { book, spec, status } = useOrderBook(
    symbol,
    savedMult,
    settings.rowCount,
  );

  const stepOptions = useMemo(
    () => buildStepOptions(spec.tickSize, spec.precision),
    [spec.tickSize, spec.precision],
  );

  const activeStep =
    stepOptions.find((opt) => opt.multiplier === savedMult) ?? stepOptions[0];

  const handleStepChange = (multiplier: number) => {
    setSettings((prev) => ({
      ...prev,
      stepBySymbol: {
        ...prev.stepBySymbol,
        [symbol]: multiplier,
      },
    }));
  };

  const handleThresholdInput = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, "");
    if (!digitsOnly) {
      setThresholdDraft("");
      setThresholdError("Enter a positive USDT amount");
      return;
    }
    const num = Number(digitsOnly);
    if (!Number.isFinite(num) || num <= 0) {
      setThresholdDraft(digitsOnly);
      setThresholdError("Amount must be greater than 0");
      return;
    }
    setThresholdDraft(formatThresholdDisplay(num));
    setThresholdError(null);
    setSettings((prev) => ({ ...prev, wallThresholdUsdt: num }));
  };

  const handlePresetClick = (value: number) => {
    setThresholdDraft(formatThresholdDisplay(value));
    setThresholdError(null);
    setSettings((prev) => ({ ...prev, wallThresholdUsdt: value }));
  };

  const totalNotional = book.bidTotalUsdt + book.askTotalUsdt;
  const bidPct =
    totalNotional > 0
      ? Math.round((book.bidTotalUsdt / totalNotional) * 100)
      : 50;
  const askPct = 100 - bidPct;
  const midPrice =
    book.bestBid !== null && book.bestAsk !== null
      ? (book.bestBid + book.bestAsk) / 2
      : null;

  useEffect(() => {
    setDomSyncSnapshot({
      symbol,
      midPrice,
      tickStep: activeStep ? activeStep.step : spec.tickSize * savedMult,
      wallEnabled: settings.wallEnabled,
      wallThresholdUsdt: settings.wallThresholdUsdt,
      rowCount: settings.rowCount,
      status,
      bids: book.bids,
      asks: book.asks,
      updatedAt: Date.now(),
    });
  }, [
    symbol,
    midPrice,
    activeStep,
    spec.tickSize,
    savedMult,
    settings.wallEnabled,
    settings.wallThresholdUsdt,
    settings.rowCount,
    status,
    book.bids,
    book.asks,
  ]);

  useEffect(() => {
    return () => {
      clearDomSyncSnapshot(symbol);
    };
  }, [symbol]);

  const displayAsks = isBottom ? book.asks : [...book.asks].reverse();
  const hasLevels = book.asks.length > 0 || book.bids.length > 0;

  const statusDotClass =
    status === "live"
      ? "bg-(--tsh-text-primary)"
      : status === "disconnected"
        ? "bg-(--tsh-text-muted)"
        : "bg-(--tsh-accent)";

  const getDepthStyle = (level: GroupedLevel, side: "ask" | "bid") => {
    const isWall =
      settings.wallEnabled && level.notional >= settings.wallThresholdUsdt;
    const widthPct =
      book.maxLevelUsdt > 0
        ? Math.min(100, (level.notional / book.maxLevelUsdt) * 100)
        : 0;
    const wallVar = side === "bid" ? "var(--tsh-buy)" : "var(--tsh-sell)";
    const wallBorderClass =
      side === "bid" ? "border-(--tsh-buy)" : "border-(--tsh-sell)";
    const wallTextClass =
      side === "bid"
        ? "text-(--tsh-buy-text) font-semibold"
        : "text-(--tsh-sell-text) font-semibold";
    const barColor = isWall
      ? `color-mix(in srgb, ${wallVar} 18%, transparent)`
      : side === "ask"
        ? "color-mix(in srgb, var(--tsh-text-muted) 18%, transparent)"
        : "color-mix(in srgb, var(--tsh-text-primary) 13%, transparent)";
    return { isWall, widthPct, barColor, wallBorderClass, wallTextClass };
  };

  const renderSelectControls = (
    <div className="flex items-center gap-1 min-w-0">
      <span
        role="status"
        aria-label={`Orderbook feed status: ${status}`}
        title={`Orderbook feed: ${status}`}
        className={`h-1.5 w-1.5 rounded-full shrink-0 ${statusDotClass}`}
      />
      <select
        aria-label="Price step grouping interval"
        title="Price step grouping interval"
        value={activeStep.multiplier}
        onChange={(e) => handleStepChange(Number(e.target.value))}
        className="min-h-6 rounded-xs border border-(--tsh-control-border) bg-(--tsh-surface) px-1.5 font-mono text-[10px] text-(--tsh-text-primary) hover:border-(--tsh-text-secondary) cursor-pointer transition-colors"
      >
        {stepOptions.map((opt) => (
          <option key={opt.multiplier} value={opt.multiplier}>
            {opt.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Orderbook depth rows per side"
        title="Visible levels per side (Ask/Bid)"
        value={settings.rowCount}
        onChange={(e) =>
          setSettings((prev) => ({
            ...prev,
            rowCount: Number(e.target.value),
          }))
        }
        className="min-h-6 rounded-xs border border-(--tsh-control-border) bg-(--tsh-surface) px-1.5 font-mono text-[10px] text-(--tsh-text-secondary) hover:border-(--tsh-text-secondary) hover:text-(--tsh-text-primary) cursor-pointer transition-colors"
      >
        {ROW_OPTIONS.map((count) => (
          <option key={count} value={count}>
            {count}L
          </option>
        ))}
      </select>
    </div>
  );

  const renderWallToggle = (
    <div className="flex items-center justify-between gap-1.5 shrink-0">
      <span className="font-mono text-[10px] text-(--tsh-text-muted) uppercase">
        Wall
      </span>
      <div
        role="group"
        aria-label="Wall highlight toggle"
        className="flex border border-(--tsh-control-border) rounded-xs overflow-hidden"
      >
        <button
          type="button"
          aria-pressed={!settings.wallEnabled}
          onClick={() =>
            setSettings((prev) => ({ ...prev, wallEnabled: false }))
          }
          className={`min-h-6 min-w-7 px-1.5 font-mono text-[10px] cursor-pointer transition-colors ${
            !settings.wallEnabled
              ? "bg-(--tsh-subtle) text-(--tsh-text-primary) font-semibold"
              : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
          }`}
        >
          Off
        </button>
        <button
          type="button"
          aria-pressed={settings.wallEnabled}
          onClick={() =>
            setSettings((prev) => ({ ...prev, wallEnabled: true }))
          }
          className={`min-h-6 min-w-7 border-l border-(--tsh-control-border) px-1.5 font-mono text-[10px] cursor-pointer transition-colors ${
            settings.wallEnabled
              ? "bg-(--tsh-subtle) text-(--tsh-accent) font-semibold"
              : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
          }`}
        >
          On
        </button>
      </div>
    </div>
  );

  const renderWallThreshold = settings.wallEnabled && (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <label
          htmlFor="dom-wall-threshold"
          className="font-mono text-[10px] text-(--tsh-text-muted) shrink-0"
          title="Minimum resting notional size to highlight as a wall"
        >
          Min
        </label>
        <input
          id="dom-wall-threshold"
          type="text"
          inputMode="numeric"
          value={thresholdDraft}
          onChange={(e) => handleThresholdInput(e.target.value)}
          onBlur={() => {
            setThresholdDraft(formatThresholdDisplay(settings.wallThresholdUsdt));
            setThresholdError(null);
          }}
          aria-invalid={thresholdError !== null}
          aria-label="Minimum wall highlight threshold in USDT"
          className={`min-h-6 flex-1 min-w-0 rounded-xs border bg-(--tsh-surface) px-1.5 font-mono text-[10px] text-(--tsh-text-primary) tabular-nums transition-colors ${
            thresholdError
              ? "border-(--tsh-sell)"
              : "border-(--tsh-control-border) hover:border-(--tsh-text-secondary) focus:border-(--tsh-accent)"
          }`}
        />
        <span className="font-mono text-[10px] text-(--tsh-text-muted) shrink-0">
          USDT
        </span>
      </div>
      {thresholdError && (
        <span
          role="alert"
          className="font-mono text-[10px] text-(--tsh-sell-text)"
        >
          {thresholdError}
        </span>
      )}
      <div
        role="group"
        aria-label="Wall threshold presets"
        className="grid grid-cols-5 gap-1"
      >
        {WALL_PRESETS.map((preset) => {
          const active = settings.wallThresholdUsdt === preset.value;
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={active}
              onClick={() => handlePresetClick(preset.value)}
              className={`min-h-6 rounded-xs border px-0.5 font-mono text-[10px] cursor-pointer transition-colors ${
                active
                  ? "border-(--tsh-accent) bg-(--tsh-subtle) text-(--tsh-accent) font-semibold"
                  : "border-(--tsh-control-border) text-(--tsh-text-muted) hover:border-(--tsh-text-secondary) hover:text-(--tsh-text-primary)"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderVerticalRow = (level: GroupedLevel, side: "ask" | "bid") => {
    const { isWall, widthPct, barColor, wallBorderClass, wallTextClass } =
      getDepthStyle(level, side);

    return (
      <div
        key={`${side}-${level.price}`}
        className={`relative grid ${DOM_VERTICAL_GRID} items-center h-5 font-mono text-[10px] leading-none tabular-nums shrink-0 ${
          isWall ? wallBorderClass : "border-transparent"
        }`}
      >
        <div
          style={{ width: `${widthPct}%`, backgroundColor: barColor }}
          className="pointer-events-none absolute inset-y-0 right-0"
        />
        <span
          className={`relative z-10 text-right whitespace-nowrap ${
            isWall
              ? wallTextClass
              : side === "bid"
                ? "text-(--tsh-text-primary)"
                : "text-(--tsh-text-secondary)"
          }`}
        >
          {level.price.toFixed(activeStep.precision)}
        </span>
        <span
          className={`relative z-10 text-right whitespace-nowrap ${
            isWall ? wallTextClass : "text-(--tsh-text-secondary)"
          }`}
        >
          {formatQty(level.qty)}
        </span>
        <span
          className={`relative z-10 text-right whitespace-nowrap ${
            isWall ? wallTextClass : "text-(--tsh-text-muted)"
          }`}
        >
          {formatCompactUsdt(level.notional)}
        </span>
      </div>
    );
  };

  const renderBottomRow = (level: GroupedLevel, side: "ask" | "bid") => {
    const { isWall, widthPct, barColor, wallBorderClass, wallTextClass } =
      getDepthStyle(level, side);
    const isBid = side === "bid";

    return (
      <div
        key={`${side}-${level.price}`}
        className={`relative grid items-center h-5 font-mono text-[10px] leading-none tabular-nums shrink-0 ${
          isBid
            ? `${DOM_BOTTOM_BID_GRID} ${
                isWall ? wallBorderClass : "border-transparent"
              }`
            : `${DOM_BOTTOM_ASK_GRID} ${
                isWall ? wallBorderClass : "border-transparent"
              }`
        }`}
      >
        <div
          style={{ width: `${widthPct}%`, backgroundColor: barColor }}
          className={`pointer-events-none absolute inset-y-0 ${
            isBid ? "right-0" : "left-0"
          }`}
        />
        {isBid ? (
          <>
            <span
              className={`relative z-10 text-right whitespace-nowrap ${
                isWall
                  ? wallTextClass
                  : "text-(--tsh-text-muted)"
              }`}
            >
              {formatCompactUsdt(level.notional)}
            </span>
            <span
              className={`relative z-10 text-right whitespace-nowrap ${
                isWall
                  ? wallTextClass
                  : "text-(--tsh-text-secondary)"
              }`}
            >
              {formatQty(level.qty)}
            </span>
            <span
              className={`relative z-10 text-right whitespace-nowrap ${
                isWall
                  ? wallTextClass
                  : "text-(--tsh-text-primary)"
              }`}
            >
              {level.price.toFixed(activeStep.precision)}
            </span>
          </>
        ) : (
          <>
            <span
              className={`relative z-10 text-right whitespace-nowrap ${
                isWall
                  ? wallTextClass
                  : "text-(--tsh-text-secondary)"
              }`}
            >
              {level.price.toFixed(activeStep.precision)}
            </span>
            <span
              className={`relative z-10 text-right whitespace-nowrap ${
                isWall
                  ? wallTextClass
                  : "text-(--tsh-text-secondary)"
              }`}
            >
              {formatQty(level.qty)}
            </span>
            <span
              className={`relative z-10 text-right whitespace-nowrap ${
                isWall
                  ? wallTextClass
                  : "text-(--tsh-text-muted)"
              }`}
            >
              {formatCompactUsdt(level.notional)}
            </span>
          </>
        )}
      </div>
    );
  };

  const emptyState = (
    <div
      role="status"
      className="flex-1 flex items-center justify-center p-4 text-center"
    >
      <span className="font-mono text-[11px] text-(--tsh-text-muted)">
        {status === "disconnected"
          ? "L2 orderbook disconnected. Waiting to reconnect..."
          : status === "reconnecting"
            ? "Reconnecting L2 orderbook..."
            : "Loading L2 orderbook..."}
      </span>
    </div>
  );

  const staleBanner = hasLevels && status !== "live" && (
    <div
      role="status"
      className="flex items-center justify-center px-2 py-0.5 border-b border-(--tsh-border) bg-(--tsh-subtle) font-mono text-[10px] text-(--tsh-text-primary) shrink-0"
    >
      {status === "disconnected"
        ? "Feed disconnected — showing last snapshot"
        : status === "reconnecting"
          ? "Reconnecting — book may be stale"
          : "Syncing orderbook..."}
    </div>
  );

  if (isBottom && !compactMobile) {
    return (
      <div className="flex flex-1 min-h-0 min-w-0 bg-(--tsh-surface) overflow-hidden">
        <div className="flex flex-col gap-1.5 w-48 p-2 border-r border-(--tsh-border) bg-(--tsh-canvas) shrink-0 overflow-y-auto">
          {renderSelectControls}
          <div className="pt-1 border-t border-(--tsh-border)">
            {renderWallToggle}
          </div>
          {renderWallThreshold}
        </div>

        {!hasLevels ? (
          emptyState
        ) : (
          <div className="flex flex-1 min-w-0 min-h-0 overflow-y-auto">
            <div className="flex flex-1 flex-col min-w-0">
              <div className={`sticky top-0 z-20 grid ${DOM_BOTTOM_BID_GRID} py-1 border-transparent border-b border-b-(--tsh-border) bg-(--tsh-canvas) font-mono text-[10px] tabular-nums text-(--tsh-text-muted) uppercase`}>
                <span className="text-right whitespace-nowrap">USDT</span>
                <span className="text-right whitespace-nowrap">Size</span>
                <span className="text-right whitespace-nowrap">Bid</span>
              </div>
              {book.bids.map((level) => renderBottomRow(level, "bid"))}
            </div>

            <div className="sticky top-0 self-start flex flex-col items-center justify-between w-18 h-full py-1.5 px-1 border-x border-(--tsh-border) bg-(--tsh-canvas) font-mono text-[10px] tabular-nums shrink-0">
              <div className="flex flex-col items-center max-w-full leading-tight">
                <span className="text-(--tsh-text-muted) uppercase">
                  Spread
                </span>
                <span className="max-w-full truncate font-semibold text-(--tsh-text-primary)">
                  {book.spread !== null
                    ? book.spread.toFixed(spec.precision)
                    : "-"}
                </span>
              </div>

              <div className="flex flex-1 flex-col items-center justify-center gap-1 w-full min-h-8 py-1">
                <span className="text-[10px] leading-none text-(--tsh-text-muted)">
                  A {askPct}%
                </span>
                <div className="flex flex-col flex-1 w-1 min-h-4 bg-(--tsh-subtle) overflow-hidden">
                  <div
                    style={{ height: `${askPct}%` }}
                    className="w-full bg-(--tsh-text-muted) opacity-45 transition-[height] duration-150"
                  />
                  <div
                    style={{ height: `${bidPct}%` }}
                    className="w-full bg-(--tsh-text-primary) transition-[height] duration-150"
                  />
                </div>
                <span className="text-[10px] leading-none text-(--tsh-text-primary)">
                  B {bidPct}%
                </span>
              </div>

              <div className="flex flex-col items-center max-w-full leading-tight">
                <span className="text-(--tsh-text-muted) uppercase">Mid</span>
                <span className="max-w-full truncate font-medium text-(--tsh-text-secondary)">
                  {midPrice !== null ? midPrice.toFixed(spec.precision) : "-"}
                </span>
              </div>
            </div>

            <div className="flex flex-1 flex-col min-w-0">
              <div className={`sticky top-0 z-20 grid ${DOM_BOTTOM_ASK_GRID} py-1 border-transparent border-b border-b-(--tsh-border) bg-(--tsh-canvas) font-mono text-[10px] tabular-nums text-(--tsh-text-muted) uppercase`}>
                <span className="text-right whitespace-nowrap">Ask</span>
                <span className="text-right whitespace-nowrap">Size</span>
                <span className="text-right whitespace-nowrap">USDT</span>
              </div>
              {displayAsks.map((level) => renderBottomRow(level, "ask"))}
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
          {renderSelectControls}
          {renderWallToggle}
        </div>

        {settings.wallEnabled && (
          <div className="border-t border-(--tsh-border) px-2 py-1.5">
            {renderWallThreshold}
          </div>
        )}
      </div>

      {staleBanner}
      {!hasLevels ? (
        emptyState
      ) : (
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className={`grid ${DOM_VERTICAL_GRID} py-1 border-transparent border-b border-b-(--tsh-border) bg-(--tsh-surface) font-mono text-[10px] tabular-nums text-(--tsh-text-muted) uppercase shrink-0`}>
            <span className="text-right whitespace-nowrap">Price</span>
            <span className="text-right whitespace-nowrap">Size</span>
            <span className="text-right whitespace-nowrap">USDT</span>
          </div>
          <div className="flex-1 flex flex-col-reverse min-h-0 overflow-y-auto overflow-x-hidden py-0.5 scroll-py-1">
            <div className="flex flex-col shrink-0">
              {displayAsks.map((level) => renderVerticalRow(level, "ask"))}
            </div>
          </div>
          <div
            className="relative flex flex-col border-y border-(--tsh-border) bg-(--tsh-canvas) shrink-0"
            title={
              book.bestBid !== null && book.bestAsk !== null
                ? `Live Best Bid: ${book.bestBid.toFixed(spec.precision)} | Best Ask: ${book.bestAsk.toFixed(spec.precision)}`
                : "Spread between best bid and best ask"
            }
          >
            <div className="flex items-center justify-between gap-2 px-2 h-6 font-mono text-[10px] tabular-nums">
              <span className="text-(--tsh-text-secondary) truncate">
                SPREAD{" "}
                <span className="text-(--tsh-text-primary) font-semibold">
                  {book.spread !== null
                    ? book.spread.toFixed(spec.precision)
                    : "-"}
                </span>
              </span>
              <span
                className="text-(--tsh-text-muted) shrink-0"
                title="Bid vs Ask notional imbalance across visible levels"
              >
                B {bidPct}% / A {askPct}%
              </span>
            </div>
            <div className="flex h-0.5 w-full bg-(--tsh-subtle)">
              <div
                style={{ width: `${bidPct}%` }}
                className="h-full bg-(--tsh-text-primary) transition-[width] duration-150"
              />
              <div
                style={{ width: `${askPct}%` }}
                className="h-full bg-(--tsh-text-muted) opacity-45 transition-[width] duration-150"
              />
            </div>
          </div>
          <div className="flex-1 flex flex-col justify-start min-h-0 overflow-y-auto overflow-x-hidden py-0.5 scroll-py-1">
            {book.bids.map((level) => renderVerticalRow(level, "bid"))}
          </div>
        </div>
      )}
    </div>
  );
}
