import { useCallback, useEffect, useRef, useState } from "react";
import { DockableWorkspace } from "./DockableWorkspace";
import { LayoutPicker } from "./LayoutPicker";
import { MultiChartGrid, getVisiblePaneCount } from "./MultiChartGrid";
import { SnapshotPopover } from "./SnapShotPopover";
import { SymbolSearchModal } from "./SymbolSearchModal";
import { loadWorkspace, saveWorkspace } from "./storage";
import {
  ALL_TIMEFRAMES,
  type ConnectionStatus,
  type DockPanelId,
  type DockPosition,
  type LayoutPreset,
  type Timeframe,
  type WorkspaceState,
} from "./types";

const DOCK_PANELS: Array<{ id: DockPanelId; label: string }> = [
  { id: "dom", label: "DOM" },
  { id: "ts", label: "T&S" },
];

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
  const [paneStatuses, setPaneStatuses] = useState<
    Record<string, ConnectionStatus>
  >({});
  const [searchOpen, setSearchOpen] = useState(false);
  const [tfMenuOpen, setTfMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const tfDropdownRef = useRef<HTMLDivElement | null>(null);

  const visiblePaneCount = getVisiblePaneCount(workspace.layout);
  const visiblePanes = workspace.panes.slice(0, visiblePaneCount);
  const activePane =
    visiblePanes.find((p) => p.id === workspace.activePaneId) ??
    visiblePanes[0];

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

    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    window.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
      window.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Abaikan jika fullscreen diblokir browser
    }
  };

  const handlePaneStatusChange = useCallback(
    (paneId: string, status: ConnectionStatus) => {
      setPaneStatuses((prev) =>
        prev[paneId] === status ? prev : { ...prev, [paneId]: status },
      );
    },
    [],
  );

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

  const handleSelectLayout = (nextLayout: LayoutPreset) => {
    setWorkspace((prev) => {
      const nextCount = getVisiblePaneCount(nextLayout);
      const stillVisible = prev.panes
        .slice(0, nextCount)
        .some((p) => p.id === prev.activePaneId);
      return {
        ...prev,
        layout: nextLayout,
        activePaneId: stillVisible ? prev.activePaneId : prev.panes[0].id,
      };
    });
  };

  const handleSelectPane = useCallback((paneId: string) => {
    setWorkspace((prev) =>
      prev.activePaneId === paneId ? prev : { ...prev, activePaneId: paneId },
    );
  }, []);

  const handleSwapPane = useCallback((paneId: string) => {
    setWorkspace((prev) => {
      const count = getVisiblePaneCount(prev.layout);
      if (count <= 1) return prev;

      const clickedIdx = prev.panes.findIndex((p) => p.id === paneId);
      if (clickedIdx === -1) return prev;

      const activeIdx = prev.panes.findIndex((p) => p.id === prev.activePaneId);
      const partnerIdx =
        paneId !== prev.activePaneId && activeIdx !== -1
          ? activeIdx
          : (clickedIdx + 1) % count;

      if (clickedIdx === partnerIdx) return prev;

      const nextPanes = [...prev.panes];
      const temp = nextPanes[clickedIdx];
      nextPanes[clickedIdx] = nextPanes[partnerIdx];
      nextPanes[partnerIdx] = temp;

      return {
        ...prev,
        panes: nextPanes,
      };
    });
  }, []);

  const handleSoloPane = useCallback((paneId: string) => {
    setWorkspace((prev) => {
      const targetIdx = prev.panes.findIndex((p) => p.id === paneId);
      const nextPanes = [...prev.panes];
      if (targetIdx > 0) {
        const temp = nextPanes[0];
        nextPanes[0] = nextPanes[targetIdx];
        nextPanes[targetIdx] = temp;
      }

      return {
        ...prev,
        layout: "1x1",
        activePaneId: nextPanes[0].id,
        panes: nextPanes,
      };
    });
  }, []);

  const handleChangeSplitRatios = useCallback(
    (nextRatios: [number, number]) => {
      setWorkspace((prev) => ({
        ...prev,
        splitRatios: nextRatios,
      }));
    },
    [],
  );

  const handleToggleDockPanel = (panelId: DockPanelId) => {
    setWorkspace((prev) => ({
      ...prev,
      panelDocks: {
        ...prev.panelDocks,
        [panelId]: {
          ...prev.panelDocks[panelId],
          visible: !prev.panelDocks[panelId].visible,
        },
      },
    }));
  };

  const handleMoveDockPanel = (
    panelId: DockPanelId,
    position: DockPosition,
  ) => {
    setWorkspace((prev) => ({
      ...prev,
      panelDocks: {
        ...prev.panelDocks,
        [panelId]: {
          ...prev.panelDocks[panelId],
          position,
        },
      },
    }));
  };

  const handleResizeDockPanel = (panelId: DockPanelId, size: number) => {
    setWorkspace((prev) => ({
      ...prev,
      panelDocks: {
        ...prev.panelDocks,
        [panelId]: {
          ...prev.panelDocks[panelId],
          size,
        },
      },
    }));
  };

  const handleSwapDockedPanels = (position: DockPosition) => {
    setWorkspace((prev) => {
      const inPos = (Object.keys(prev.panelDocks) as DockPanelId[]).filter(
        (id) =>
          prev.panelDocks[id].visible &&
          prev.panelDocks[id].position === position,
      );
      if (inPos.length < 2) return prev;

      const [first, second] = inPos;
      return {
        ...prev,
        panelDocks: {
          ...prev.panelDocks,
          [first]: {
            ...prev.panelDocks[first],
            order: prev.panelDocks[second].order,
          },
          [second]: {
            ...prev.panelDocks[second],
            order: prev.panelDocks[first].order,
          },
        },
      };
    });
  };

  const handleCloseDockPanel = (panelId: DockPanelId) => {
    setWorkspace((prev) => ({
      ...prev,
      panelDocks: {
        ...prev.panelDocks,
        [panelId]: {
          ...prev.panelDocks[panelId],
          visible: false,
        },
      },
    }));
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

  const activeStatus = paneStatuses[activePane.id] ?? "connecting";
  const currentStatus = STATUS_META[activeStatus];

  return (
    <div
      data-workspace-root
      className="flex flex-col w-full h-dvh bg-(--tsh-canvas) text-(--tsh-text-primary) select-none"
    >
      <header
        data-workspace-header
        className="flex items-center justify-between h-8 px-2.5 border-b border-(--tsh-border) bg-(--tsh-surface) shrink-0 gap-2"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-semibold tracking-wider text-(--tsh-text-primary) shrink-0">
            TSH-Chart
          </span>

          <div className="h-3.5 w-px bg-(--tsh-border) shrink-0" />

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="Search pair (Ctrl+K)"
            className="flex items-center gap-1.5 h-6 px-2 text-xs font-mono text-(--tsh-text-primary) hover:bg-(--tsh-elevated) transition-colors cursor-pointer shrink-0"
          >
            <svg
              width="11"
              height="11"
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
          </button>

          <div className="h-3.5 w-px bg-(--tsh-border) shrink-0" />

          <div className="flex items-center gap-0.5 shrink-0">
            {visibleTimeframes.map((tf) => {
              const active = tf === activePane.timeframe;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => handleSelectTimeframe(tf)}
                  className={`h-6 px-1.5 text-[11px] font-mono transition-colors cursor-pointer ${
                    active
                      ? "bg-(--tsh-elevated) text-(--tsh-text-primary) font-semibold"
                      : "bg-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated)"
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
                className={`flex items-center justify-center h-6 w-5 text-xs font-mono transition-colors cursor-pointer ${
                  tfMenuOpen
                    ? "bg-(--tsh-elevated) text-(--tsh-text-primary)"
                    : "bg-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated)"
                }`}
              >
                <svg
                  width="11"
                  height="11"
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

          <div className="h-3.5 w-px bg-(--tsh-border) shrink-0" />

          <LayoutPicker
            value={workspace.layout}
            onChange={handleSelectLayout}
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5 px-1.5 h-6">
            <span
              className="w-1.5 h-1.5 inline-block"
              style={{ backgroundColor: currentStatus.dotColor }}
            />
            <span className="text-[10px] font-mono tracking-wide text-(--tsh-text-secondary)">
              {currentStatus.label}
            </span>
          </div>

          <div className="h-3.5 w-px bg-(--tsh-border) shrink-0" />

          <SnapshotPopover
            layout={workspace.layout}
            activeSymbol={activePane.symbol}
            activeTimeframe={activePane.timeframe}
            statusLabel={currentStatus.label}
          />

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            className="flex items-center justify-center w-6 h-6 text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated) transition-colors cursor-pointer"
          >
            {isFullscreen ? (
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.85"
              >
                <polyline points="4 14 10 14 10 20" />
                <polyline points="20 10 14 10 14 4" />
                <line x1="14" y1="10" x2="21" y2="3" />
                <line x1="3" y1="21" x2="10" y2="14" />
              </svg>
            ) : (
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.85"
              >
                <polyline points="15 3 21 3 21 9" />
                <polyline points="9 21 3 21 3 15" />
                <line x1="21" y1="3" x2="14" y2="10" />
                <line x1="3" y1="21" x2="10" y2="14" />
              </svg>
            )}
          </button>

          <div className="h-3.5 w-px bg-(--tsh-border) shrink-0" />

          <div className="flex items-center gap-0.5">
            {DOCK_PANELS.map((panel) => {
              const active = workspace.panelDocks[panel.id].visible;
              return (
                <button
                  key={panel.id}
                  type="button"
                  onClick={() => handleToggleDockPanel(panel.id)}
                  title={`Toggle ${panel.label} panel`}
                  className={`flex items-center gap-1.5 h-6 px-2 text-[11px] font-mono transition-colors cursor-pointer ${
                    active
                      ? "bg-(--tsh-elevated) text-(--tsh-text-primary) font-semibold"
                      : "bg-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated)"
                  }`}
                >
                  <span
                    className={`w-1 h-1 inline-block ${
                      active
                        ? "bg-(--tsh-text-primary)"
                        : "bg-(--tsh-border-strong)"
                    }`}
                  />
                  <span>{panel.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1 min-h-0 w-full relative overflow-hidden">
        <DockableWorkspace
          activeSymbol={activePane.symbol}
          panelDocks={workspace.panelDocks}
          onMovePanel={handleMoveDockPanel}
          onResizePanel={handleResizeDockPanel}
          onSwapDockedPanels={handleSwapDockedPanels}
          onClosePanel={handleCloseDockPanel}
        >
          <MultiChartGrid
            layout={workspace.layout}
            panes={workspace.panes}
            activePaneId={activePane.id}
            splitRatios={workspace.splitRatios}
            onSelectPane={handleSelectPane}
            onSwapPane={handleSwapPane}
            onSoloPane={handleSoloPane}
            onChangeSplitRatios={handleChangeSplitRatios}
            onPaneStatusChange={handlePaneStatusChange}
          />
        </DockableWorkspace>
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
