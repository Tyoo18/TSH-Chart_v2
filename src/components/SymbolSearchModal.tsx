import { triggerRatchet } from "../core/tactile";
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchBinanceMarkets } from "../data/binance";
import type { BinanceMarketItem } from "../core/types";

type SearchCategory = "all" | "favorites" | "top" | "metals";

const TOP_SET = new Set([
  "BTCUSDT",
  "ETHUSDT",
  "SOLUSDT",
  "BNBUSDT",
  "XRPUSDT",
  "DOGEUSDT",
  "ADAUSDT",
  "AVAXUSDT",
  "LINKUSDT",
  "SUIUSDT",
]);

const METALS_SET = new Set(["XAUUSDT", "XAGUSDT", "PAXGUSDT"]);

const CATEGORIES: Array<{ id: SearchCategory; label: string }> = [
  { id: "all", label: "ALL" },
  { id: "favorites", label: "FAVORITES" },
  { id: "top", label: "TOP" },
  { id: "metals", label: "METALS" },
];

interface SymbolSearchModalProps {
  open: boolean;
  activeSymbol: string;
  favoriteSymbols: string[];
  onSelectSymbol: (symbol: string) => void;
  onToggleFavorite: (symbol: string) => void;
  onClose: () => void;
}

function formatMarketPrice(price?: number): string {
  if (price === undefined || !Number.isFinite(price) || price <= 0) return "-";
  if (price >= 1000) return price.toFixed(2);
  if (price >= 1) return price.toFixed(3);
  return price.toFixed(5);
}

export function SymbolSearchModal({
  open,
  activeSymbol,
  favoriteSymbols,
  onSelectSymbol,
  onToggleFavorite,
  onClose,
}: SymbolSearchModalProps) {
  const [markets, setMarkets] = useState<BinanceMarketItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<SearchCategory>("all");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    setQuery("");
    setSelectedIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 10);

    let cancelled = false;
    setLoading(true);

    fetchBinanceMarkets()
      .then((items) => {
        if (!cancelled) setMarkets(items);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open]);

  const filteredMarkets = useMemo(() => {
    const q = query.trim().toUpperCase().replace(/\.P$/, "");
    const favSet = new Set(favoriteSymbols);

    return markets
      .filter((item) => {
        if (category === "favorites" && !favSet.has(item.symbol)) return false;
        if (category === "top" && !TOP_SET.has(item.symbol)) return false;
        if (category === "metals" && !METALS_SET.has(item.symbol)) return false;

        if (!q) return true;
        return (
          item.symbol.includes(q) ||
          item.baseAsset.includes(q) ||
          item.description.toUpperCase().includes(q)
        );
      })
      .slice(0, 120);
  }, [markets, query, category, favoriteSymbols]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, category]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeRow = listRef.current.querySelector(
      `[data-row-index="${selectedIndex}"]`,
    );
    if (activeRow instanceof HTMLElement) {
      activeRow.scrollIntoView({ block: "nearest" });
    }
  }, [selectedIndex, open]);

  if (!open) return null;

  const favSet = new Set(favoriteSymbols);

  const handleSelect = (symbol: string) => {
    onSelectSymbol(symbol);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((idx) =>
        Math.min(Math.max(0, filteredMarkets.length - 1), idx + 1),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((idx) => Math.max(0, idx - 1));
    } else if (e.key === "Enter" && filteredMarkets[selectedIndex]) {
      e.preventDefault();
      handleSelect(filteredMarkets[selectedIndex].symbol);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-14 px-3"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onKeyDown={handleKeyDown}
        className="flex flex-col w-full max-w-xl max-h-[75dvh] overflow-hidden border border-(--tsh-border) bg-(--tsh-surface) text-(--tsh-text-primary)"
      >
        <div className="flex items-center justify-between px-3 py-2 border-b border-(--tsh-border)">
          <span className="text-[11px] font-mono tracking-wider text-(--tsh-text-secondary)">
            SYMBOL SEARCH — BINANCE FUTURES
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-1.5 py-0.5 text-[11px] font-mono text-(--tsh-text-muted) border border-(--tsh-border) hover:text-(--tsh-text-primary) cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="px-3 py-2 border-b border-(--tsh-border) bg-(--tsh-canvas)">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol or asset (e.g. XAUUSDT, BTC, ETH)..."
            className="w-full bg-transparent text-xs font-mono text-(--tsh-text-primary) placeholder:text-(--tsh-text-muted) focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 px-3 py-1.5 border-b border-(--tsh-border) bg-(--tsh-surface)">
          {CATEGORIES.map((cat) => {
            const active = cat.id === category;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-2 py-0.5 text-[11px] font-mono border transition-colors cursor-pointer ${
                  active
                    ? "bg-(--tsh-elevated) text-(--tsh-text-primary) border-(--tsh-border)"
                    : "bg-transparent text-(--tsh-text-muted) border-transparent hover:text-(--tsh-text-primary)"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div
          ref={listRef}
          onScroll={() => triggerRatchet()}
          className="flex-1 overflow-y-auto divide-y divide-(--tsh-border)"
        >
          {loading && markets.length === 0 ? (
            <div className="py-10 text-center text-xs font-mono text-(--tsh-text-muted)">
              Loading Binance Futures markets...
            </div>
          ) : filteredMarkets.length === 0 ? (
            <div className="py-10 text-center text-xs font-mono text-(--tsh-text-muted)">
              {category === "favorites"
                ? "No favorite pairs yet. Pin a pair using the star button."
                : "No matching USDT perpetual contracts."}
            </div>
          ) : (
            filteredMarkets.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              const isCurrent = item.symbol === activeSymbol;
              const isFav = favSet.has(item.symbol);
              const pct = item.priceChangePercent;
              const hasPct = pct !== undefined && Number.isFinite(pct);

              return (
                <div
                  key={item.symbol}
                  data-row-index={idx}
                  onMouseEnter={() => { if (selectedIndex !== idx) { setSelectedIndex(idx); triggerRatchet(); } }}
                  onClick={() => handleSelect(item.symbol)}
                  className={`flex items-center justify-between px-3 py-2 cursor-pointer transition-colors ${
                    isSelected ? "bg-(--tsh-elevated)" : "bg-transparent"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      title={
                        isFav ? "Remove from favorites" : "Add to favorites"
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(item.symbol);
                      }}
                      className="p-0.5 text-(--tsh-text-muted) hover:text-(--tsh-text-primary) cursor-pointer shrink-0"
                    >
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill={isFav ? "#f4f4f5" : "none"}
                        stroke={isFav ? "#f4f4f5" : "currentColor"}
                        strokeWidth="1.75"
                      >
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                      </svg>
                    </button>

                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-mono font-semibold text-(--tsh-text-primary)">
                          {item.symbol}
                        </span>
                        <span className="px-1 text-[10px] font-mono border border-(--tsh-border) text-(--tsh-text-muted)">
                          PERP
                        </span>
                        {isCurrent && (
                          <span className="px-1 text-[10px] font-mono bg-(--tsh-accent) text-(--tsh-accent-fg)">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-(--tsh-text-muted) truncate">
                        {item.description}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end font-mono text-xs tabular-nums shrink-0 ml-3">
                    <span className="text-(--tsh-text-primary)">
                      {formatMarketPrice(item.lastPrice)}
                    </span>
                    <span
                      className={`text-[10px] ${
                        !hasPct
                          ? "text-(--tsh-text-muted)"
                          : pct >= 0
                            ? "text-[#e4e4e7]"
                            : "text-[#71717a]"
                      }`}
                    >
                      {hasPct
                        ? `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`
                        : "-"}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between px-3 py-1.5 border-t border-(--tsh-border) bg-(--tsh-canvas) text-[10px] font-mono text-(--tsh-text-muted)">
          <span>UP/DOWN NAVIGATE · ENTER SELECT</span>
          <span>{filteredMarkets.length} CONTRACTS</span>
        </div>
      </div>
    </div>
  );
}
