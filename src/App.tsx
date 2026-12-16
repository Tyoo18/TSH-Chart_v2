import { useEffect, useRef, useState } from "react";
import { ChartCanvas } from "./ChartCanvas";
import { SymbolSearchModal } from "./SymbolSearchModal";
import { loadWorkspace, saveWorkspace } from "./storage";
import {
  ALL_TIMEFRAMES,
  type ConnectionStatus,
  type Timeframe,
  type WorkspaceState,
} from "./types";

const STATUS_META: Record<
  ConnectionStatus,
  { label: string; dotColor: string }
> = {
  live: { label: "LIVE", dotColor: "#e4e4e7" },
  connecting: { label: "CONNECTING", dotColor: "#a1a1aa" },
  reconnecting: { label: "RECONNECTING", dotColor: "#a1a1aa" },
  disconnected: { label: "OFFLINE", dotColor: "#52525b" },
};

export function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState>(() =>
    loadWorkspace(),
  );
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [searchOpen, setSearchOpen] = useState(false);
  const [tfMenuOpen, setTfMenuOpen] = useState(false);

  const tfDropdownRef = useRef<HTMLDivElement | null>(null);

  const activePane =
    workspace.panes.find((p) => p.id === workspace.activePaneId) ??
    workspace.panes[0];

  useEffect(() => {
    saveWorkspace(workspace);
  }, [workspace]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setTfMenuOpen(false);
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (
        tfDropdownRef.current &&
        !tfDropdownRef.current.contains(e.target as Node)
      ) {
        setTfMenuOpen(false);
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    window.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
      window.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleSelectSymbol = (nextSymbol: string) => {
    setWorkspace((prev) => ({
      ...prev,
      panes: prev.panes.map((pane) =>
        pane.id === activePane.id ? { ...pane, symbol: nextSymbol } : pane,
      ),
    }));
  };

  const handleSelectTimeframe = (nextTimeframe: Timeframe) => {
    setWorkspace((prev) => ({
      ...prev,
      panes: prev.panes.map((pane) =>
        pane.id === activePane.id
          ? { ...pane, timeframe: nextTimeframe }
          : pane,
      ),
    }));
    setTfMenuOpen(false);
  };

  const handleToggleFavoriteSymbol = (targetSymbol: string) => {
    setWorkspace((prev) => {
      const exists = prev.favoriteSymbols.includes(targetSymbol);
      const nextFavorites = exists
        ? prev.favoriteSymbols.filter((s) => s !== targetSymbol)
        : [...prev.favoriteSymbols, targetSymbol];
      return {
        ...prev,
        favoriteSymbols: nextFavorites,
      };
    });
  };

  const handleToggleFavoriteTimeframe = (targetTf: Timeframe) => {
    setWorkspace((prev) => {
      const exists = prev.favoriteTimeframes.includes(targetTf);
      if (exists && prev.favoriteTimeframes.length <= 1) return prev;
      const nextFavSet = new Set(
        exists
          ? prev.favoriteTimeframes.filter((tf) => tf !== targetTf)
          : [...prev.favoriteTimeframes, targetTf],
      );
      return {
        ...prev,
        favoriteTimeframes: ALL_TIMEFRAMES.filter((tf) => nextFavSet.has(tf)),
      };
    });
  };

  const visibleTimeframes: Timeframe[] = workspace.favoriteTimeframes.includes(
    activePane.timeframe,
  )
    ? workspace.favoriteTimeframes
    : ALL_TIMEFRAMES.filter(
        (tf) =>
          workspace.favoriteTimeframes.includes(tf) ||
          tf === activePane.timeframe,
      );

  const currentStatus = STATUS_META[status];

  return (
    <div className="flex flex-col w-full h-dvh bg-(--tsh-canvas) text-(--tsh-text-primary) select-none">
      <header className="flex items-center justify-between h-11 px-3 border-b border-(--tsh-border) bg-(--tsh-surface) shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-semibold tracking-wider text-(--tsh-text-primary) shrink-0">
            TSH-CHART
          </span>

          <div className="h-4 w-px bg-(--tsh-border) shrink-0" />

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="Search pair (Ctrl+K)"
            className="flex items-center gap-2 px-2.5 py-1 text-xs font-mono border border-(--tsh-border-strong) bg-(--tsh-elevated) text-(--tsh-text-primary) hover:border-(--tsh-text-secondary) transition-colors cursor-pointer shrink-0"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="text-(--tsh-text-muted)"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <span className="font-semibold">{activePane.symbol}</span>
            <span className="text-[10px] text-(--tsh-text-muted)">CTRL+K</span>
          </button>

          <div className="h-4 w-px bg-(--tsh-border) shrink-0" />

          <div className="flex items-center gap-1 shrink-0">
            {visibleTimeframes.map((tf) => {
              const active = tf === activePane.timeframe;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => handleSelectTimeframe(tf)}
                  className={`px-2 py-1 text-xs font-mono border transition-colors cursor-pointer ${
                    active
                      ? "bg-(--tsh-elevated) text-(--tsh-text-primary) border-(--tsh-border-strong)"
                      : "bg-transparent text-(--tsh-text-muted) border-transparent hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {tf}
                </button>
              );
            })}

            <div ref={tfDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setTfMenuOpen((prev) => !prev)}
                title="All timeframes"
                className={`flex items-center justify-center h-6 w-6 text-xs font-mono border transition-colors cursor-pointer ${
                  tfMenuOpen
                    ? "bg-(--tsh-elevated) text-(--tsh-text-primary) border-(--tsh-border-strong)"
                    : "bg-transparent text-(--tsh-text-muted) border-transparent hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated)"
                }`}
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {tfMenuOpen && (
                <div className="absolute left-0 top-full mt-1 z-40 w-36 border border-(--tsh-border-strong) bg-(--tsh-surface) py-1">
                  {ALL_TIMEFRAMES.map((tf) => {
                    const isActive = tf === activePane.timeframe;
                    const isFav = workspace.favoriteTimeframes.includes(tf);
                    return (
                      <div
                        key={tf}
                        onClick={() => handleSelectTimeframe(tf)}
                        className={`flex items-center justify-between px-2.5 py-1.5 text-xs font-mono cursor-pointer transition-colors ${
                          isActive
                            ? "bg-(--tsh-elevated) text-(--tsh-text-primary) font-semibold"
                            : "text-(--tsh-text-secondary) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
                        }`}
                      >
                        <span>{tf}</span>
                        <button
                          type="button"
                          title={
                            isFav ? "Unpin timeframe" : "Pin timeframe to bar"
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleFavoriteTimeframe(tf);
                          }}
                          className="p-0.5 text-(--tsh-text-muted) hover:text-(--tsh-text-primary) cursor-pointer"
                        >
                          <svg
                            width="11"
                            height="11"
                            viewBox="0 0 24 24"
                            fill={isFav ? "#f4f4f5" : "none"}
                            stroke={isFav ? "#f4f4f5" : "currentColor"}
                            strokeWidth="1.75"
                          >
                            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                          </svg>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 px-2.5 py-1 border border-(--tsh-border) bg-(--tsh-canvas) shrink-0">
          <span
            className="w-1.5 h-1.5 inline-block"
            style={{ backgroundColor: currentStatus.dotColor }}
          />
          <span className="text-[11px] font-mono tracking-wide text-(--tsh-text-secondary)">
            {currentStatus.label}
          </span>
        </div>
      </header>

      <main className="flex-1 min-h-0 w-full relative">
        <ChartCanvas
          symbol={activePane.symbol}
          timeframe={activePane.timeframe}
          onStatusChange={setStatus}
        />
      </main>

      <SymbolSearchModal
        open={searchOpen}
        activeSymbol={activePane.symbol}
        favoriteSymbols={workspace.favoriteSymbols}
        onSelectSymbol={handleSelectSymbol}
        onToggleFavorite={handleToggleFavoriteSymbol}
        onClose={() => setSearchOpen(false)}
      />
    </div>
  );
}

export default App;
