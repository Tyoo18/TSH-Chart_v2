import { useEffect, useMemo, useState } from "react";
import { buildStepOptions, type GroupedLevel } from "./orderbook";
import { clearDomSyncSnapshot, setDomSyncSnapshot } from "./domSync";
import { useOrderBook } from "./useOrderBook";

interface DomPanelProps {
  symbol: string;
  isBottom: boolean;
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

export function DomPanel({ symbol, isBottom }: DomPanelProps) {
  const [settings, setSettings] = useState<DomSettings>(loadDomSettings);
  const [thresholdDraft, setThresholdDraft] = useState(() =>
    String(settings.wallThresholdUsdt),
  );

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
    const cleaned = raw.replace(/[^0-9.]/g, "");
    setThresholdDraft(cleaned);
    const num = Number(cleaned);
    if (Number.isFinite(num) && num > 0) {
      setSettings((prev) => ({ ...prev, wallThresholdUsdt: num }));
    }
  };

  const handlePresetClick = (value: number) => {
    setThresholdDraft(String(value));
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
    const barColor = isWall
      ? "color-mix(in srgb, var(--tsh-highlight) 26%, transparent)"
      : side === "ask"
        ? "color-mix(in srgb, var(--tsh-text-muted) 18%, transparent)"
        : "color-mix(in srgb, var(--tsh-text-primary) 13%, transparent)";
    return { isWall, widthPct, barColor };
  };

  const renderSelectControls = (
    <div className="flex items-center gap-1 min-w-0">
      <span
        title={`Orderbook feed: ${status}`}
        className={`h-1.5 w-1.5 rounded-full shrink-0 ${statusDotClass}`}
      />
      <select
        aria-label="Price step grouping"
        title="Price step grouping"
        value={activeStep.multiplier}
        onChange={(e) => handleStepChange(Number(e.target.value))}
        className="h-5 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-1 font-mono text-[10px] text-(--tsh-text-primary) outline-none cursor-pointer"
      >
        {stepOptions.map((opt) => (
          <option key={opt.multiplier} value={opt.multiplier}>
            {opt.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Rows per side"
        title="Rows per side"
        value={settings.rowCount}
        onChange={(e) =>
          setSettings((prev) => ({
            ...prev,
            rowCount: Number(e.target.value),
          }))
        }
        className="h-5 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-1 font-mono text-[10px] text-(--tsh-text-secondary) outline-none cursor-pointer"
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
      <span className="font-mono text-[9px] text-(--tsh-text-muted) uppercase">
        Wall
      </span>
      <div className="flex border border-(--tsh-border) rounded-xs overflow-hidden">
        <button
          type="button"
          onClick={() =>
            setSettings((prev) => ({ ...prev, wallEnabled: false }))
          }
          className={`px-1.5 py-0.5 font-mono text-[9px] cursor-pointer transition-colors ${
            !settings.wallEnabled
              ? "bg-(--tsh-subtle) text-(--tsh-text-primary) font-semibold"
              : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
          }`}
        >
          Off
        </button>
        <button
          type="button"
          onClick={() =>
            setSettings((prev) => ({ ...prev, wallEnabled: true }))
          }
          className={`border-l border-(--tsh-border) px-1.5 py-0.5 font-mono text-[9px] cursor-pointer transition-colors ${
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
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[9px] text-(--tsh-text-muted) shrink-0">
          &gt;=
        </span>
        <input
          type="text"
          inputMode="numeric"
          value={thresholdDraft}
          onChange={(e) => handleThresholdInput(e.target.value)}
          onBlur={() => setThresholdDraft(String(settings.wallThresholdUsdt))}
          aria-label="Wall highlight threshold in USDT"
          className="h-5 flex-1 min-w-0 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-1.5 font-mono text-[10px] text-(--tsh-text-primary) tabular-nums outline-none focus:border-(--tsh-highlight)"
        />
        <span className="font-mono text-[9px] text-(--tsh-text-muted) shrink-0">
          USDT
        </span>
      </div>
      <div className="flex flex-wrap gap-1">
        {WALL_PRESETS.map((preset) => {
          const active = settings.wallThresholdUsdt === preset.value;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => handlePresetClick(preset.value)}
              className={`rounded-xs border px-1.5 py-0.5 font-mono text-[9px] cursor-pointer transition-colors ${
                active
                  ? "border-(--tsh-subtle) bg-(--tsh-subtle) text-(--tsh-accent) font-semibold"
                  : "border-(--tsh-border) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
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
    const { isWall, widthPct, barColor } = getDepthStyle(level, side);

    return (
      <div
        key={`${side}-${level.price}`}
        className={`relative grid grid-cols-[1.2fr_1fr_0.9fr] items-center gap-1 h-4.75 px-2 font-mono text-[10px] leading-none tabular-nums shrink-0 ${
          isWall
            ? "border-l-2 border-(--tsh-highlight)"
            : "border-l-2 border-transparent"
        }`}
      >
        <div
          style={{ width: `${widthPct}%`, backgroundColor: barColor }}
          className="pointer-events-none absolute inset-y-0 right-0"
        />
        <span
          className={`relative z-10 truncate ${
            isWall
              ? "text-(--tsh-highlight) font-semibold"
              : side === "bid"
                ? "text-(--tsh-text-primary)"
                : "text-(--tsh-text-secondary)"
          }`}
        >
          {level.price.toFixed(activeStep.precision)}
        </span>
        <span
          className={`relative z-10 text-right truncate ${
            isWall
              ? "text-(--tsh-highlight) font-semibold"
              : "text-(--tsh-text-secondary)"
          }`}
        >
          {formatQty(level.qty)}
        </span>
        <span
          className={`relative z-10 text-right truncate ${
            isWall
              ? "text-(--tsh-highlight) font-semibold"
              : "text-(--tsh-text-muted)"
          }`}
        >
          {formatCompactUsdt(level.notional)}
        </span>
      </div>
    );
  };

  const renderBottomRow = (level: GroupedLevel, side: "ask" | "bid") => {
    const { isWall, widthPct, barColor } = getDepthStyle(level, side);
    const isBid = side === "bid";

    return (
      <div
        key={`${side}-${level.price}`}
        className={`relative grid items-center gap-1.5 h-4.75 px-2 font-mono text-[10px] leading-none tabular-nums shrink-0 ${
          isBid
            ? `grid-cols-[0.9fr_1fr_1.2fr] border-r-2 ${
                isWall ? "border-(--tsh-highlight)" : "border-transparent"
              }`
            : `grid-cols-[1.2fr_1fr_0.9fr] border-l-2 ${
                isWall ? "border-(--tsh-highlight)" : "border-transparent"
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
              className={`relative z-10 truncate ${
                isWall
                  ? "text-(--tsh-highlight) font-semibold"
                  : "text-(--tsh-text-muted)"
              }`}
            >
              {formatCompactUsdt(level.notional)}
            </span>
            <span
              className={`relative z-10 text-right truncate ${
                isWall
                  ? "text-(--tsh-highlight) font-semibold"
                  : "text-(--tsh-text-secondary)"
              }`}
            >
              {formatQty(level.qty)}
            </span>
            <span
              className={`relative z-10 text-right truncate ${
                isWall
                  ? "text-(--tsh-highlight) font-semibold"
                  : "text-(--tsh-text-primary)"
              }`}
            >
              {level.price.toFixed(activeStep.precision)}
            </span>
          </>
        ) : (
          <>
            <span
              className={`relative z-10 truncate ${
                isWall
                  ? "text-(--tsh-highlight) font-semibold"
                  : "text-(--tsh-text-secondary)"
              }`}
            >
              {level.price.toFixed(activeStep.precision)}
            </span>
            <span
              className={`relative z-10 text-right truncate ${
                isWall
                  ? "text-(--tsh-highlight) font-semibold"
                  : "text-(--tsh-text-secondary)"
              }`}
            >
              {formatQty(level.qty)}
            </span>
            <span
              className={`relative z-10 text-right truncate ${
                isWall
                  ? "text-(--tsh-highlight) font-semibold"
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
    <div className="flex-1 flex items-center justify-center p-4 text-center">
      <span className="font-mono text-[11px] text-(--tsh-text-muted)">
        {status === "reconnecting"
          ? "Reconnecting L2 orderbook..."
          : "Loading L2 orderbook..."}
      </span>
    </div>
  );

  if (isBottom) {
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
              <div className="sticky top-0 z-20 grid grid-cols-[0.9fr_1fr_1.2fr] gap-1.5 px-2 py-1 border-r-2 border-transparent border-b border-b-(--tsh-border) bg-(--tsh-canvas) font-mono text-[9px] text-(--tsh-text-muted) uppercase">
                <span>USDT</span>
                <span className="text-right">Size</span>
                <span className="text-right">Bid</span>
              </div>
              {book.bids.map((level) => renderBottomRow(level, "bid"))}
            </div>

            <div className="sticky top-0 self-start flex flex-col items-center justify-between w-18 h-full py-1.5 px-1 border-x border-(--tsh-border) bg-(--tsh-canvas) font-mono text-[9px] tabular-nums shrink-0">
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
                <span className="text-[8px] leading-none text-(--tsh-text-muted)">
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
                <span className="text-[8px] leading-none text-(--tsh-text-primary)">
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
              <div className="sticky top-0 z-20 grid grid-cols-[1.2fr_1fr_0.9fr] gap-1.5 px-2 py-1 border-l-2 border-transparent border-b border-b-(--tsh-border) bg-(--tsh-canvas) font-mono text-[9px] text-(--tsh-text-muted) uppercase">
                <span>Ask</span>
                <span className="text-right">Size</span>
                <span className="text-right">USDT</span>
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

      {!hasLevels ? (
        emptyState
      ) : (
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="grid grid-cols-[1.2fr_1fr_0.9fr] gap-1 px-2 py-1 border-b border-(--tsh-border) bg-(--tsh-surface) font-mono text-[9px] text-(--tsh-text-muted) uppercase shrink-0">
            <span>Price</span>
            <span className="text-right">Size</span>
            <span className="text-right">USDT</span>
          </div>
          <div className="flex-1 flex flex-col-reverse min-h-0 overflow-y-auto overflow-x-hidden">
            <div className="flex flex-col shrink-0">
              {displayAsks.map((level) => renderVerticalRow(level, "ask"))}
            </div>
          </div>
          <div className="relative flex flex-col border-y border-(--tsh-border) bg-(--tsh-canvas) shrink-0">
            <div className="flex items-center justify-between gap-2 px-2 h-6 font-mono text-[10px] tabular-nums">
              <span className="text-(--tsh-text-secondary) truncate">
                SPREAD{" "}
                <span className="text-(--tsh-text-primary) font-semibold">
                  {book.spread !== null
                    ? book.spread.toFixed(spec.precision)
                    : "-"}
                </span>
              </span>
              <span className="text-(--tsh-text-muted) shrink-0">
                {bidPct}% / {askPct}%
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
          <div className="flex-1 flex flex-col justify-start min-h-0 overflow-y-auto overflow-x-hidden">
            {book.bids.map((level) => renderVerticalRow(level, "bid"))}
          </div>
        </div>
      )}
    </div>
  );
}
