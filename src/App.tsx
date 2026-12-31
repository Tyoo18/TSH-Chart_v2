import { initTactileListeners, triggerRatchet } from "./core/tactile";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DockableWorkspace } from "./panels/DockableWorkspace";
import { LayoutPicker } from "./components/LayoutPicker";
import { MultiChartGrid, getVisiblePaneCount } from "./chart/MultiChartGrid";
import { SettingsModal } from "./components/SettingsModal";
import { SnapshotPopover } from "./components/SnapShotPopover";
import { SymbolSearchModal } from "./components/SymbolSearchModal";
// import { HmrBadge } from "./timeline/HmrBadge";
import { IndicatorMount } from "./indicators/IndicatorMount";
import { IndicatorsMenu } from "./indicators/IndicatorsMenu";
import { IndicatorSettingsModal } from "./indicators/IndicatorSettingsModal";
import { setActiveBigTradesSync } from "./indicators/big-trades/bigTradesSync";
import { subscribeOpenFootprintPanel } from "./indicators/footprint/footprintSync";
import { AlertLayer } from "./alerts/AlertLayer";
import { AlertsMenu } from "./alerts/AlertsMenu";
import { useAlertMonitor } from "./alerts/alertEngine";
import { useIsPortraitMobile } from "./core/useIsPortraitMobile";
import { useLiveTabTitle } from "./core/useLiveTabTitle";
import { MobileBottomBar } from "./components/MobileBottomBar";
import { MobileMoreSheet } from "./components/MobileMoreSheet";
import { MobileDrawSheet } from "./drawings/MobileDrawSheet";
import { useDrawingsStore } from "./drawings/storage";
import { DrawingLayer } from "./drawings/DrawingLayer";
import {
  DrawingToolbar,
  DrawingToolbarToggle,
} from "./drawings/DrawingToolbar";
import {
  addIndicatorInstance,
  applyPresetToPane,
  cloneIndicatorInstance,
  commitLastParams,
  deletePreset,
  loadIndicatorsState,
  removeIndicatorInstance,
  replaceIndicatorInstance,
  resetIndicatorInstance,
  resolveInstanceParams,
  saveIndicatorsState,
  savePresetFromPane,
  toggleIndicatorVisibility,
  updateIndicatorInstanceParams,
} from "./indicators/storage";
import type {
  IndicatorId,
  IndicatorInstance,
  IndicatorParams,
  IndicatorsState,
} from "./indicators/types";
import { loadWorkspace, saveWorkspace } from "./core/storage";
import { DEFAULT_CHART_THEME, applyThemeCssVars } from "./core/theme";
import {
  ALL_TIMEFRAMES,
  type ChartThemeSettings,
  type ConnectionStatus,
  type DockPanelId,
  type DockPosition,
  type LayoutPreset,
  type Timeframe,
  type WorkspaceState,
} from "./core/types";

const EMPTY_INDICATORS: IndicatorInstance[] = [];

interface TimeframeGroup {
  id: "minutes" | "hours" | "days";
  title: string;
  items: Array<{ value: Timeframe; shortLabel: string; fullLabel: string }>;
}

const TIMEFRAME_GROUPS: TimeframeGroup[] = [
  {
    id: "minutes",
    title: "MINUTES",
    items: [
      { value: "1m", shortLabel: "1m", fullLabel: "1 minute" },
      { value: "3m", shortLabel: "3m", fullLabel: "3 minutes" },
      { value: "5m", shortLabel: "5m", fullLabel: "5 minutes" },
      { value: "15m", shortLabel: "15m", fullLabel: "15 minutes" },
      { value: "30m", shortLabel: "30m", fullLabel: "30 minutes" },
    ],
  },
  {
    id: "hours",
    title: "HOURS",
    items: [
      { value: "1h", shortLabel: "1h", fullLabel: "1 hour" },
      { value: "2h", shortLabel: "2h", fullLabel: "2 hours" },
      { value: "4h", shortLabel: "4h", fullLabel: "4 hours" },
    ],
  },
  {
    id: "days",
    title: "DAYS",
    items: [{ value: "1d", shortLabel: "1D", fullLabel: "1 day" }],
  },
];

const TF_SHORT_LABEL: Record<Timeframe, string> = {
  "1m": "1m",
  "3m": "3m",
  "5m": "5m",
  "15m": "15m",
  "30m": "30m",
  "1h": "1h",
  "2h": "2h",
  "4h": "4h",
  "1d": "1D",
};

const DOCK_PANELS: Array<{ id: DockPanelId; label: string; title: string }> = [
  { id: "dom", label: "DOM", title: "Order Book (DOM)" },
  { id: "ts", label: "T&S", title: "Time & Sales (T&S)" },
  { id: "fp", label: "FP", title: "Footprint Table (FP)" },
];

const STATUS_META: Record<
  ConnectionStatus,
  { label: string; dotClass: string; dotHex: string }
> = {
  live: { label: "LIVE", dotClass: "bg-(--tsh-buy-text)", dotHex: "#10b981" },
  connecting: {
    label: "SYNC",
    dotClass: "bg-(--tsh-highlight-text) animate-pulse",
    dotHex: "#f59e0b",
  },
  reconnecting: {
    label: "SYNC",
    dotClass: "bg-(--tsh-highlight-text) animate-pulse",
    dotHex: "#f59e0b",
  },
  disconnected: {
    label: "OFFLINE",
    dotClass: "bg-(--tsh-sell-text)",
    dotHex: "#f43f5e",
  },
};

export function App() {
  useEffect(() => initTactileListeners(), []);

  const [workspace, setWorkspace] = useState<WorkspaceState>(() =>
    loadWorkspace(),
  );
  const [paneStatuses, setPaneStatuses] = useState<
    Record<string, ConnectionStatus>
  >({});
  const [searchOpen, setSearchOpen] = useState(false);
  const [tfMenuOpen, setTfMenuOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isPortraitMobile = useIsPortraitMobile();
  const drawingsStore = useDrawingsStore();
  const [drawSheetOpen, setDrawSheetOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [mobileIndicatorsOpen, setMobileIndicatorsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
  const [swUpdateReady, setSwUpdateReady] = useState<ServiceWorker | null>(
    null,
  );

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    const handleSwUpdate = (e: Event) => {
      const worker = (e as CustomEvent<ServiceWorker>).detail;
      if (worker) setSwUpdateReady(worker);
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("tsh:sw-update", handleSwUpdate);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("tsh:sw-update", handleSwUpdate);
    };
  }, []);

  const tfDropdownRef = useRef<HTMLDivElement | null>(null);

  const visiblePaneCount = getVisiblePaneCount(workspace.layout);
  const visiblePanes = workspace.panes.slice(0, visiblePaneCount);
  const visibleSymbols = useMemo(
    () => visiblePanes.map((p) => p.symbol),
    [visiblePanes],
  );
  useAlertMonitor(visibleSymbols);
  const activePane =
    visiblePanes.find((p) => p.id === workspace.activePaneId) ??
    visiblePanes[0];

  const [indicatorsState, setIndicatorsState] =
    useState<IndicatorsState>(loadIndicatorsState);
  const [indicatorSettingsTarget, setIndicatorSettingsTarget] = useState<{
    paneId: string;
    instanceId: string;
    snapshot: IndicatorInstance;
  } | null>(null);

  useEffect(() => {
    saveIndicatorsState(indicatorsState);
  }, [indicatorsState]);

  const activePaneBigTrades = useMemo(() => {
    const sym = activePane.symbol.toUpperCase();
    const list = indicatorsState.byPane[activePane.id] ?? EMPTY_INDICATORS;
    let count = 0;
    let selectedUnit: "notional" | "qty" = "notional";
    let selectedMin = Infinity;
    let selectedMax = 0;

    for (const inst of list) {
      if (!inst.visible || inst.indicatorId !== "big_trades") continue;
      const resolved = resolveInstanceParams(
        inst,
        sym,
        indicatorsState.lastParamsBySymbol,
      );
      const unitMode = resolved.unitMode === "qty" ? "qty" : "notional";
      const minThreshold = Number(
        unitMode === "qty" ? resolved.minQty : resolved.minNotional,
      );
      const maxThreshold = Math.max(0, Number(resolved.maxFilter) || 0);
      if (!Number.isFinite(minThreshold) || minThreshold <= 0) continue;

      count += 1;
      if (count === 1) {
        selectedUnit = unitMode;
        selectedMin = minThreshold;
        selectedMax = maxThreshold;
      } else if (unitMode === selectedUnit && minThreshold < selectedMin) {
        selectedMin = minThreshold;
        selectedMax = maxThreshold;
      }
    }

    return {
      symbol: sym,
      enabled: count > 0,
      unitMode: selectedUnit,
      minThreshold: count > 0 ? selectedMin : 0,
      maxThreshold: count > 0 ? selectedMax : 0,
      activeCount: count,
    };
  }, [activePane.id, activePane.symbol, indicatorsState]);

  useEffect(() => {
    setActiveBigTradesSync(activePaneBigTrades);
  }, [activePaneBigTrades]);

  const handleAddIndicator = useCallback(
    (paneId: string, indicatorId: IndicatorId) => {
      const targetPane = workspace.panes.find((p) => p.id === paneId);
      const sym = targetPane?.symbol ?? activePane.symbol;
      setIndicatorsState((prev) =>
        addIndicatorInstance(prev, paneId, indicatorId, sym),
      );
    },
    [workspace.panes, activePane.symbol],
  );

  const handleRemoveIndicator = useCallback(
    (paneId: string, instanceId: string) => {
      setIndicatorsState((prev) =>
        removeIndicatorInstance(prev, paneId, instanceId),
      );
    },
    [],
  );

  const handleToggleIndicatorVisibility = useCallback(
    (paneId: string, instanceId: string) => {
      setIndicatorsState((prev) =>
        toggleIndicatorVisibility(prev, paneId, instanceId),
      );
    },
    [],
  );

  const handleApplyIndicatorPreset = useCallback(
    (paneId: string, presetId: string) => {
      setIndicatorsState((prev) => applyPresetToPane(prev, paneId, presetId));
    },
    [],
  );

  const handleSaveIndicatorPreset = useCallback(
    (name: string, paneId: string) => {
      setIndicatorsState((prev) => savePresetFromPane(prev, name, paneId));
    },
    [],
  );

  const handleDeleteIndicatorPreset = useCallback((presetId: string) => {
    setIndicatorsState((prev) => deletePreset(prev, presetId));
  }, []);

  const handleOpenIndicatorSettings = useCallback(
    (paneId: string, instanceId: string) => {
      const found = indicatorsState.byPane[paneId]?.find(
        (item) => item.instanceId === instanceId,
      );
      if (!found) return;
      setIndicatorSettingsTarget({
        paneId,
        instanceId,
        snapshot: cloneIndicatorInstance(found),
      });
    },
    [indicatorsState.byPane],
  );

  const handleLiveUpdateIndicator = useCallback(
    (
      paneId: string,
      instanceId: string,
      nextParams: IndicatorParams,
      symbol: string,
    ) => {
      setIndicatorsState((prev) =>
        updateIndicatorInstanceParams(
          prev,
          paneId,
          instanceId,
          nextParams,
          symbol,
        ),
      );
    },
    [],
  );

  const handleResetIndicator = useCallback(
    (paneId: string, instanceId: string, symbol: string) => {
      const result = resetIndicatorInstance(
        indicatorsState,
        paneId,
        instanceId,
        symbol,
      );
      setIndicatorsState(result.state);
      if (result.nextInstance) {
        setIndicatorSettingsTarget({
          paneId,
          instanceId,
          snapshot: result.nextInstance,
        });
      }
    },
    [indicatorsState],
  );

  const handleApplyIndicatorSettings = useCallback(
    (paneId: string, instanceId: string, symbol: string) => {
      setIndicatorsState((prev) =>
        commitLastParams(prev, paneId, instanceId, symbol),
      );
      setIndicatorSettingsTarget(null);
    },
    [],
  );

  const handleCancelIndicatorSettings = useCallback(() => {
    if (indicatorSettingsTarget) {
      setIndicatorsState((prev) =>
        replaceIndicatorInstance(
          prev,
          indicatorSettingsTarget.paneId,
          indicatorSettingsTarget.snapshot,
        ),
      );
    }
    setIndicatorSettingsTarget(null);
  }, [indicatorSettingsTarget]);

  const editingIndicatorInstance = indicatorSettingsTarget
    ? (indicatorsState.byPane[indicatorSettingsTarget.paneId]?.find(
        (item) => item.instanceId === indicatorSettingsTarget.instanceId,
      ) ?? null)
    : null;
  const editingIndicatorPaneSymbol = indicatorSettingsTarget
    ? (workspace.panes.find((p) => p.id === indicatorSettingsTarget.paneId)
        ?.symbol ?? activePane.symbol)
    : activePane.symbol;

  useEffect(() => {
    saveWorkspace(workspace);
  }, [workspace]);

  useEffect(() => {
    applyThemeCssVars(workspace.theme);
  }, [workspace.theme]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (!isTyping && e.key === "/") {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        setTfMenuOpen(false);
      }
    };

    const handleClickOutside = (e: PointerEvent) => {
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
    window.addEventListener("pointerdown", handleClickOutside, true);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
      window.removeEventListener("pointerdown", handleClickOutside, true);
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

  useEffect(() => {
    return subscribeOpenFootprintPanel(() => {
      setWorkspace((prev) => {
        if (prev.panelDocks.fp.visible) return prev;
        return {
          ...prev,
          panelDocks: {
            ...prev.panelDocks,
            fp: {
              ...prev.panelDocks.fp,
              visible: true,
            },
          },
        };
      });
    });
  }, []);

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

  const handleUpdateTheme = useCallback(
    (patch: Partial<ChartThemeSettings>) => {
      setWorkspace((prev) => ({
        ...prev,
        theme: { ...prev.theme, ...patch },
      }));
    },
    [],
  );

  const handleReplaceTheme = useCallback((nextTheme: ChartThemeSettings) => {
    setWorkspace((prev) => ({
      ...prev,
      theme: { ...nextTheme },
    }));
  }, []);

  const handleResetTheme = useCallback(() => {
    setWorkspace((prev) => ({
      ...prev,
      theme: { ...DEFAULT_CHART_THEME },
    }));
  }, []);

  const visibleTimeframes: Timeframe[] = ALL_TIMEFRAMES.filter(
    (tf) =>
      workspace.favoriteTimeframes.includes(tf) || tf === activePane.timeframe,
  );

  const activeStatus = paneStatuses[activePane.id] ?? "connecting";
  useLiveTabTitle(activePane.symbol, activeStatus);
  const currentStatus = STATUS_META[activeStatus];

  return (
    <div
      data-workspace-root
      className="flex flex-col w-full h-dvh pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] bg-(--tsh-canvas) text-(--tsh-text-primary) select-none"
    >
      {isPortraitMobile ? (
        <header
          data-workspace-header
          className="relative flex h-11 shrink-0 items-center justify-between border-b border-(--tsh-border) bg-(--tsh-surface) text-xs text-(--tsh-text-primary) whitespace-nowrap select-none"
        >
          <div className="flex h-full min-w-0 items-center">
            <button
              type="button"
              data-header-cell
              data-border="right"
              onClick={() => setSearchOpen(true)}
              title="Cari simbol"
              className="flex h-full min-h-11 shrink-0 cursor-pointer items-center gap-1.5 border-r border-(--tsh-border) px-2.5 font-mono text-xs font-semibold text-(--tsh-text-primary) active:bg-(--tsh-elevated)"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-3.5 w-3.5 shrink-0 text-(--tsh-text-muted)"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <span>{activePane.symbol}.P</span>
            </button>

            <div
              ref={tfDropdownRef}
              onMouseDown={(e) => e.stopPropagation()}
              className="relative flex h-full shrink-0 items-center border-r border-(--tsh-border)"
            >
              <button
                type="button"
                onClick={() => setTfMenuOpen((v) => !v)}
                aria-expanded={tfMenuOpen}
                className="flex h-full min-h-11 min-w-11 cursor-pointer items-center gap-1 px-2.5 font-mono text-xs font-semibold text-(--tsh-text-primary) active:bg-(--tsh-elevated)"
              >
                <span>{TF_SHORT_LABEL[activePane.timeframe]}</span>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-3 w-3 text-(--tsh-text-muted)"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {tfMenuOpen && (
                <div onScroll={() => triggerRatchet()} onPointerOver={(e) => { if ((e.target as HTMLElement).closest("button")) triggerRatchet(); }} className="fixed top-[calc(2.75rem+env(safe-area-inset-top))] left-2 z-50 max-h-[70dvh] w-52 overflow-y-auto border border-(--tsh-border) bg-(--tsh-surface) py-1.5 text-(--tsh-text-primary)">
                  {TIMEFRAME_GROUPS.map((group, gIdx) => {
                    const isCollapsed = !!collapsedGroups[group.id];
                    return (
                      <div
                        key={group.id}
                        className={
                          gIdx > 0
                            ? "mt-1 border-t border-(--tsh-border) pt-1"
                            : ""
                        }
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedGroups((prev) => ({
                              ...prev,
                              [group.id]: !prev[group.id],
                            }))
                          }
                          className="flex min-h-10 w-full cursor-pointer items-center justify-between px-3 text-[10px] font-semibold tracking-wider text-(--tsh-text-muted)"
                        >
                          <span>{group.title}</span>
                        </button>
                        {!isCollapsed && (
                          <div className="space-y-0.5 px-1.5">
                            {group.items.map((item) => {
                              const isActive =
                                activePane.timeframe === item.value;
                              return (
                                <button
                                  key={item.value}
                                  type="button"
                                  onClick={() =>
                                    handleSelectTimeframe(item.value)
                                  }
                                  className={`flex min-h-11 w-full cursor-pointer items-center justify-between px-2.5 text-xs ${
                                    isActive
                                      ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                                      : "text-(--tsh-text-secondary)"
                                  }`}
                                >
                                  <span>{item.fullLabel}</span>
                                  <span className="font-mono text-[10px] text-(--tsh-text-muted)">
                                    {item.shortLabel}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex h-full shrink-0 items-center">
            <div
              title={`Connection: ${currentStatus.label}`}
              className="flex h-full items-center gap-1.5 border-l border-(--tsh-border) px-2.5 font-mono text-[10px] text-(--tsh-text-secondary)"
            >
              <span
                className={`h-2 w-2 rounded-full ${currentStatus.dotClass}`}
              />
              <span>{currentStatus.label}</span>
            </div>

            <button
              type="button"
              onClick={() => setMoreSheetOpen(true)}
              aria-label="Menu lainnya"
              className="flex h-full min-h-11 min-w-11 cursor-pointer items-center justify-center border-l border-(--tsh-border) text-(--tsh-text-primary) active:bg-(--tsh-elevated)"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="h-4 w-4"
              >
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </button>
          </div>
        </header>
      ) : (
      <div className="relative shrink-0">
      <header
        data-workspace-header
        className="flex h-10 shrink-0 items-center justify-between overflow-x-auto no-scrollbar sm:overflow-visible border-b border-(--tsh-border) bg-(--tsh-surface) text-xs text-(--tsh-text-primary) whitespace-nowrap select-none sm:h-9"
      >
        <div className="flex h-full shrink-0 items-center">
          <div
            data-header-cell
            data-border="right"
            className="flex h-full shrink-0 items-center border-r border-(--tsh-border)"
          >
            <DrawingToolbarToggle />
          </div>
          <div
            data-header-cell
            data-border="right"
            className="hidden h-full shrink-0 items-center gap-2 border-r border-(--tsh-border) px-3 sm:flex"
          >
            <svg
              data-header-icon="brand"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-3.5 w-3.5 text-(--tsh-text-primary)"
            >
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
            <span
              data-header-text
              data-tone="primary"
              data-size="12"
              data-weight="600"
              className="font-semibold tracking-tight whitespace-nowrap text-(--tsh-text-primary)"
            >
              TSH-Chart
            </span>
          </div>

          <button
            type="button"
            data-header-cell
            data-border="right"
            onClick={() => setSearchOpen(true)}
            title="Search Crypto USDT Pair (Shortcut: / or Ctrl+K)"
            className="flex h-full shrink-0 cursor-pointer items-center gap-1.5 border-r border-(--tsh-border) px-2 font-mono text-[11px] font-semibold text-(--tsh-text-primary) transition-colors hover:bg-zinc-500/10 sm:gap-2 sm:px-3 sm:text-xs"
          >
            <svg
              data-header-icon="search"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-3.5 w-3.5 text-(--tsh-text-muted)"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <span
              data-header-text
              data-mono="true"
              data-tone="primary"
              data-size="12"
              data-weight="600"
            >
              {activePane.symbol}.P
            </span>
          </button>

          <div
            ref={tfDropdownRef}
            data-header-cell
            data-border="right"
            onMouseDown={(e) => e.stopPropagation()}
            className="relative flex h-full shrink-0 items-center gap-0.5 border-r border-(--tsh-border) px-1.5 md:px-2"
          >
            <button
              type="button"
              onClick={() => setTfMenuOpen((v) => !v)}
              className="cursor-pointer bg-(--tsh-subtle) px-1.5 py-1 font-mono text-[11px] font-semibold text-(--tsh-text-primary) transition-colors hover:bg-zinc-500/10 md:hidden"
            >
              {TF_SHORT_LABEL[activePane.timeframe]}
            </button>

            <div className="hidden items-center gap-0.5 md:flex">
              {visibleTimeframes.map((tf) => {
                const active = activePane.timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    data-header-pill
                    data-active={active ? "true" : "false"}
                    onClick={() => handleSelectTimeframe(tf)}
                    className={`cursor-pointer px-2 py-1 font-mono text-[11px] transition-colors hover:bg-zinc-500/10 ${
                      active
                        ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                        : "bg-transparent font-normal text-(--tsh-text-secondary)"
                    }`}
                  >
                    {TF_SHORT_LABEL[tf]}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setTfMenuOpen((v) => !v)}
              title="Select interval"
              className={`ml-0.5 flex h-6 w-5 cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10 md:w-6 ${
                tfMenuOpen
                  ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                  : "bg-transparent text-(--tsh-text-muted)"
              }`}
            >
              <svg
                data-header-icon="chevron"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-3.5 w-3.5"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {tfMenuOpen && (
              <div onScroll={() => triggerRatchet()} onPointerOver={(e) => { if ((e.target as HTMLElement).closest("button")) triggerRatchet(); }} className="fixed top-[calc(2.5rem+env(safe-area-inset-top))] left-2 z-50 max-h-[75dvh] w-52 overflow-y-auto border border-(--tsh-border) bg-(--tsh-surface) py-1.5 text-(--tsh-text-primary) md:absolute md:top-full md:left-0 md:mt-1">
                {TIMEFRAME_GROUPS.map((group, gIdx) => {
                  const isCollapsed = !!collapsedGroups[group.id];
                  return (
                    <div
                      key={group.id}
                      className={
                        gIdx > 0
                          ? "mt-1 border-t border-(--tsh-border) pt-1"
                          : ""
                      }
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedGroups((prev) => ({
                            ...prev,
                            [group.id]: !prev[group.id],
                          }))
                        }
                        className="flex w-full cursor-pointer items-center justify-between px-3 py-1 text-[10px] font-semibold tracking-wider text-(--tsh-text-muted) transition-colors hover:bg-zinc-500/10"
                      >
                        <span>{group.title}</span>
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="h-3 w-3"
                        >
                          {isCollapsed ? (
                            <polyline points="9 18 15 12 9 6" />
                          ) : (
                            <polyline points="6 9 12 15 18 9" />
                          )}
                        </svg>
                      </button>

                      {!isCollapsed && (
                        <div className="mt-0.5 space-y-0.5 px-1.5">
                          {group.items.map((item) => {
                            const isActive =
                              activePane.timeframe === item.value;
                            const isFav = workspace.favoriteTimeframes.includes(
                              item.value,
                            );

                            return (
                              <div
                                key={item.value}
                                onClick={() =>
                                  handleSelectTimeframe(item.value)
                                }
                                className={`group flex cursor-pointer items-center justify-between px-2.5 py-1.5 text-xs transition-colors hover:bg-zinc-500/10 ${
                                  isActive
                                    ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                                    : "bg-transparent font-normal text-(--tsh-text-secondary)"
                                }`}
                              >
                                <span>{item.fullLabel}</span>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleFavoriteTimeframe(item.value);
                                  }}
                                  title={
                                    isFav
                                      ? "Remove from favorites"
                                      : "Add to favorites"
                                  }
                                  className={`cursor-pointer p-0.5 transition-opacity ${
                                    isFav
                                      ? "text-(--tsh-text-primary) opacity-100"
                                      : "text-(--tsh-text-muted) opacity-60 sm:opacity-0 sm:group-hover:opacity-100"
                                  }`}
                                >
                                  <svg
                                    width="14"
                                    height="14"
                                    viewBox="0 0 24 24"
                                    fill={isFav ? "currentColor" : "none"}
                                    stroke="currentColor"
                                    strokeWidth="1.75"
                                    className="h-3.5 w-3.5"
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
                  );
                })}
              </div>
            )}
          </div>

          <div
            data-header-cell
            data-border="right"
            className="flex h-full shrink-0 items-center border-r border-(--tsh-border) px-1.5 sm:px-2"
          >
            <div data-header-icon="layout">
              <LayoutPicker
                value={workspace.layout}
                onChange={handleSelectLayout}
              />
            </div>
          </div>

          <div
            data-header-cell
            data-border="right"
            className="flex h-full shrink-0 items-center border-r border-(--tsh-border)"
          >
            <IndicatorsMenu
              visiblePanes={visiblePanes}
              activePaneId={activePane.id}
              byPane={indicatorsState.byPane}
              lastParamsBySymbol={indicatorsState.lastParamsBySymbol}
              presets={indicatorsState.presets}
              onAddIndicator={handleAddIndicator}
              onRemoveIndicator={handleRemoveIndicator}
              onToggleVisibility={handleToggleIndicatorVisibility}
              onOpenSettings={handleOpenIndicatorSettings}
              onApplyPreset={handleApplyIndicatorPreset}
              onSavePreset={handleSaveIndicatorPreset}
              onDeletePreset={handleDeleteIndicatorPreset}
            />
          </div>
        </div>

        <div className="flex h-full shrink-0 items-center">
          <div
            data-header-cell
            data-border="left"
            title={`Connection: ${currentStatus.label}`}
            className="flex h-full items-center gap-1.5 border-l border-(--tsh-border) px-2 font-mono text-[10px] text-(--tsh-text-secondary) sm:px-3"
          >
            <span
              data-header-dot
              data-dot-color={currentStatus.dotHex}
              className={`h-1.5 w-1.5 rounded-full ${currentStatus.dotClass}`}
            />
            <span
              data-header-text
              data-mono="true"
              data-tone="secondary"
              data-size="10"
              data-weight="500"
              className="hidden md:inline"
            >
              {currentStatus.label}
            </span>
          </div>

          <div
            data-header-cell
            data-border="left"
            className="flex h-full items-center border-l border-(--tsh-border)"
          >
            <AlertsMenu activeSymbol={activePane.symbol} />
          </div>

          <div
            data-header-cell
            data-border="left"
            className="flex h-full items-center border-l border-(--tsh-border) px-1 sm:px-1.5"
          >
            <div data-header-icon="camera">
              <SnapshotPopover
                layout={workspace.layout}
                activeSymbol={activePane.symbol}
                activeTimeframe={activePane.timeframe}
                statusLabel={currentStatus.label}
              />
            </div>
          </div>

          <button
            type="button"
            data-header-cell
            data-border="left"
            data-active={isFullscreen ? "true" : "false"}
            onClick={() => void handleToggleFullscreen()}
            title={isFullscreen ? "Exit Fullscreen (Esc)" : "Enter Fullscreen"}
            className={`flex h-full w-7 cursor-pointer items-center justify-center border-l border-(--tsh-border) transition-colors hover:bg-zinc-500/10 sm:w-9 ${
              isFullscreen
                ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                : "bg-transparent text-(--tsh-text-secondary)"
            }`}
          >
            {isFullscreen ? (
              <svg
                data-header-icon="fullscreen"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.85"
                className="h-3.5 w-3.5"
              >
                <polyline points="4 14 10 14 10 20" />
                <polyline points="20 10 14 10 14 4" />
                <line x1="14" y1="10" x2="21" y2="3" />
                <line x1="3" y1="21" x2="10" y2="14" />
              </svg>
            ) : (
              <svg
                data-header-icon="fullscreen"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.85"
                className="h-3.5 w-3.5"
              >
                <polyline points="15 3 21 3 21 9" />
                <polyline points="9 21 3 21 3 15" />
                <line x1="21" y1="3" x2="14" y2="10" />
                <line x1="3" y1="21" x2="10" y2="14" />
              </svg>
            )}
          </button>

          <button
            type="button"
            data-header-cell
            data-border="left"
            data-active={settingsOpen ? "true" : "false"}
            onClick={() => setSettingsOpen(true)}
            title="Chart Appearance Settings"
            className={`flex h-full w-7 cursor-pointer items-center justify-center border-l border-(--tsh-border) transition-colors hover:bg-zinc-500/10 sm:w-9 ${
              settingsOpen
                ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                : "bg-transparent text-(--tsh-text-secondary)"
            }`}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.85"
              className="h-3.5 w-3.5"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>

          {DOCK_PANELS.map((panel) => {
            const active = workspace.panelDocks[panel.id].visible;
            return (
              <button
                key={panel.id}
                type="button"
                data-header-cell
                data-border="left"
                data-active={active ? "true" : "false"}
                onClick={() => handleToggleDockPanel(panel.id)}
                title={active ? `Hide ${panel.title}` : `Show ${panel.title}`}
                className={`flex h-full cursor-pointer items-center gap-1.5 border-l border-(--tsh-border) px-2 font-mono text-[10px] font-semibold tracking-wide transition-colors hover:bg-zinc-500/10 sm:px-3 ${
                  active
                    ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                    : "bg-transparent text-(--tsh-text-muted)"
                }`}
              >
                <span
                  data-header-dot
                  data-dot-color={active ? "#f4f4f5" : "#383842"}
                  className={`hidden h-1.5 w-1.5 rounded-full sm:inline-block ${
                    active
                      ? "bg-(--tsh-text-primary)"
                      : "bg-(--tsh-border-strong)"
                  }`}
                />
                <span
                  data-header-text
                  data-mono="true"
                  data-tone={active ? "primary" : "muted"}
                  data-size="10"
                  data-weight="600"
                >
                  {panel.label}
                </span>
              </button>
            );
          })}
        </div>
      </header>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-5 bg-linear-to-l from-(--tsh-surface) to-transparent sm:hidden"
        />
      </div>
      )}

      {(isOffline || swUpdateReady) && (
        <div
          role="status"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-(--tsh-border) bg-(--tsh-elevated) px-3 py-1 font-mono text-[10px] text-(--tsh-text-primary)"
        >
          <span>
            {isOffline
              ? "Offline — live market data paused"
              : "App update available"}
          </span>
          {swUpdateReady && !isOffline && (
            <button
              type="button"
              onClick={() => {
                swUpdateReady.postMessage({ type: "SKIP_WAITING" });
                setSwUpdateReady(null);
                window.location.reload();
              }}
              className="cursor-pointer border border-(--tsh-border) bg-(--tsh-subtle) px-2 py-0.5 text-[10px] font-semibold text-(--tsh-text-primary)"
            >
              Update
            </button>
          )}
        </div>
      )}

      <main className="flex flex-1 min-h-0 w-full relative overflow-hidden">
        {!isPortraitMobile && (
          <DrawingToolbar
            activePaneId={activePane.id}
            activeSymbol={activePane.symbol}
          />
        )}
        <div className="flex-1 min-w-0 min-h-0 relative overflow-hidden">
          <DockableWorkspace
            activePaneId={activePane.id}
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
              theme={workspace.theme}
              statusLabel={currentStatus.label}
              onSelectPane={handleSelectPane}
              onSwapPane={handleSwapPane}
              onSoloPane={handleSoloPane}
              onChangeSplitRatios={handleChangeSplitRatios}
              onPaneStatusChange={handlePaneStatusChange}
              onOpenSettings={() => setSettingsOpen(true)}
              renderPaneIndicators={(pane) => (
                <>
                  <IndicatorMount
                    instances={
                      indicatorsState.byPane[pane.id] ?? EMPTY_INDICATORS
                    }
                    lastParamsBySymbol={indicatorsState.lastParamsBySymbol}
                  />
                  <DrawingLayer
                    isActivePane={pane.id === activePane.id}
                    onActivatePane={() => handleSelectPane(pane.id)}
                  />
                  <AlertLayer
                    isActivePane={pane.id === activePane.id}
                    onActivatePane={() => handleSelectPane(pane.id)}
                  />
                </>
              )}
            />
          </DockableWorkspace>
        </div>
      </main>

      {isPortraitMobile && (
        <>
          <MobileBottomBar
            drawActive={drawSheetOpen || drawingsStore.activeTool !== "select"}
            indicatorsActive={mobileIndicatorsOpen}
            dockVisible={{
              dom: workspace.panelDocks.dom.visible,
              ts: workspace.panelDocks.ts.visible,
              fp: workspace.panelDocks.fp.visible,
            }}
            onOpenDraw={() => {
              setMobileIndicatorsOpen(false);
              setMoreSheetOpen(false);
              setDrawSheetOpen(true);
            }}
            onOpenIndicators={() => {
              setDrawSheetOpen(false);
              setMoreSheetOpen(false);
              setMobileIndicatorsOpen((v) => !v);
            }}
            onToggleDock={(panelId) => handleToggleDockPanel(panelId)}
          />

          <div className="pointer-events-none fixed top-0 left-0 z-50 h-0 w-0">
            <div className="pointer-events-auto">
              <IndicatorsMenu
                visiblePanes={visiblePanes}
                activePaneId={activePane.id}
                byPane={indicatorsState.byPane}
                lastParamsBySymbol={indicatorsState.lastParamsBySymbol}
                presets={indicatorsState.presets}
                onAddIndicator={handleAddIndicator}
                onRemoveIndicator={handleRemoveIndicator}
                onToggleVisibility={handleToggleIndicatorVisibility}
                onOpenSettings={handleOpenIndicatorSettings}
                onApplyPreset={handleApplyIndicatorPreset}
                onSavePreset={handleSaveIndicatorPreset}
                onDeletePreset={handleDeleteIndicatorPreset}
                controlledOpen={mobileIndicatorsOpen}
                onControlledOpenChange={setMobileIndicatorsOpen}
                hideTrigger
              />
            </div>
          </div>

          <MobileDrawSheet
            open={drawSheetOpen}
            activePaneId={activePane.id}
            activeSymbol={activePane.symbol}
            onClose={() => setDrawSheetOpen(false)}
          />

          <MobileMoreSheet
            open={moreSheetOpen}
            layout={workspace.layout}
            activeSymbol={activePane.symbol}
            activeTimeframe={activePane.timeframe}
            statusLabel={currentStatus.label}
            isFullscreen={isFullscreen}
            onSelectLayout={handleSelectLayout}
            onToggleFullscreen={() => void handleToggleFullscreen()}
            onOpenSettings={() => setSettingsOpen(true)}
            onClose={() => setMoreSheetOpen(false)}
          />
        </>
      )}

      <SymbolSearchModal
        open={searchOpen}
        activeSymbol={activePane.symbol}
        favoriteSymbols={workspace.favoriteSymbols}
        onSelectSymbol={handleSelectSymbol}
        onToggleFavorite={handleToggleFavoriteSymbol}
        onClose={() => setSearchOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        theme={workspace.theme}
        onUpdateTheme={handleUpdateTheme}
        onReplaceTheme={handleReplaceTheme}
        onResetDefault={handleResetTheme}
        onClose={() => setSettingsOpen(false)}
      />

      <IndicatorSettingsModal
        paneId={indicatorSettingsTarget?.paneId ?? null}
        instance={editingIndicatorInstance}
        symbol={editingIndicatorPaneSymbol}
        lastParamsBySymbol={indicatorsState.lastParamsBySymbol}
        onLiveUpdate={handleLiveUpdateIndicator}
        onReset={handleResetIndicator}
        onApply={handleApplyIndicatorSettings}
        onCancel={handleCancelIndicatorSettings}
      />
    </div>
  );
}

export default App;
