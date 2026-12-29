import { triggerTactile } from "../core/tactile";
import { useCallback, useRef, type ReactNode } from "react";
import { ChartCanvas } from "./ChartCanvas";
import type {
  ChartPaneConfig,
  ChartThemeSettings,
  ConnectionStatus,
  LayoutPreset,
} from "../core/types";

interface MultiChartGridProps {
  layout: LayoutPreset;
  panes: ChartPaneConfig[];
  activePaneId: string;
  splitRatios: [number, number];
  theme: ChartThemeSettings;
  statusLabel: string;
  onSelectPane: (paneId: string) => void;
  onSwapPane: (paneId: string) => void;
  onSoloPane: (paneId: string) => void;
  onChangeSplitRatios: (next: [number, number]) => void;
  onPaneStatusChange: (paneId: string, status: ConnectionStatus) => void;
  onOpenSettings: () => void;
  renderPaneIndicators?: (pane: ChartPaneConfig) => ReactNode;
}

export function getVisiblePaneCount(layout: LayoutPreset): number {
  if (layout === "1x1") return 1;
  if (layout === "2x1" || layout === "1x2") return 2;
  if (layout === "1+2" || layout === "2+1") return 3;
  return 4;
}

interface PaneSlotProps {
  pane: ChartPaneConfig;
  isMulti: boolean;
  isActive: boolean;
  theme: ChartThemeSettings;
  statusLabel: string;
  onSelectPane: (paneId: string) => void;
  onSwapPane: (paneId: string) => void;
  onSoloPane: (paneId: string) => void;
  onPaneStatusChange: (paneId: string, status: ConnectionStatus) => void;
  onOpenSettings: () => void;
  renderPaneIndicators?: (pane: ChartPaneConfig) => ReactNode;
}

function PaneSlot({
  pane,
  isMulti,
  isActive,
  theme,
  statusLabel,
  onSelectPane,
  onSwapPane,
  onSoloPane,
  onPaneStatusChange,
  onOpenSettings,
  renderPaneIndicators,
}: PaneSlotProps) {
  const handleStatus = useCallback(
    (status: ConnectionStatus) => {
      onPaneStatusChange(pane.id, status);
    },
    [onPaneStatusChange, pane.id],
  );

  return (
    <div
      onMouseDown={() => {
        if (!isActive) onSelectPane(pane.id);
      }}
      className={`relative flex flex-col w-full h-full min-w-0 min-h-0 overflow-hidden bg-(--tsh-canvas) ${
        isMulti
          ? isActive
            ? "ring-1 ring-inset ring-(--tsh-text-primary)"
            : "ring-1 ring-inset ring-(--tsh-border)"
          : ""
      }`}
    >
      {isMulti && (
        <div
          data-pane-header
          data-pane-label={`${pane.symbol} ${pane.timeframe.toUpperCase()}`}
          className="flex items-center justify-between h-6 px-2 border-b border-(--tsh-border) bg-(--tsh-surface) shrink-0"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`w-1.5 h-1.5 inline-block shrink-0 ${
                isActive
                  ? "bg-(--tsh-text-primary)"
                  : "bg-(--tsh-border-strong)"
              }`}
            />
            <span className="text-[10px] font-mono font-semibold text-(--tsh-text-primary) truncate">
              {pane.symbol}
            </span>
            <span className="text-[10px] font-mono text-(--tsh-text-muted)">
              {pane.timeframe.toUpperCase()}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSwapPane(pane.id);
              }}
              title={isActive ? "Swap with next pane" : "Swap with active pane"}
              className="px-1.5 py-0.5 text-[10px] font-mono text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer"
            >
              SWAP
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSoloPane(pane.id);
              }}
              title="Maximize pane"
              className="px-1.5 py-0.5 text-[10px] font-mono text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated) cursor-pointer"
            >
              MAX
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 w-full relative">
        <ChartCanvas
          paneId={pane.id}
          symbol={pane.symbol}
          timeframe={pane.timeframe}
          theme={theme}
          statusLabel={statusLabel}
          onStatusChange={handleStatus}
          onOpenSettings={onOpenSettings}
        >
          {renderPaneIndicators?.(pane)}
        </ChartCanvas>
      </div>
    </div>
  );
}

export function MultiChartGrid({
  layout,
  panes,
  activePaneId,
  splitRatios,
  theme,
  statusLabel,
  onSelectPane,
  onSwapPane,
  onSoloPane,
  onChangeSplitRatios,
  onPaneStatusChange,
  onOpenSettings,
  renderPaneIndicators,
}: MultiChartGridProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [colRatio, rowRatio] = splitRatios;

  const startResize = (axis: "col" | "row") => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const container = gridRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    document.body.style.cursor = axis === "col" ? "col-resize" : "row-resize";
    document.body.style.userSelect = "none";

    const handleMove = (moveEvent: PointerEvent) => {
      if (axis === "col" && rect.width > 0) {
        const rawPct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
        const clamped = Math.min(
          80,
          Math.max(20, Math.round(rawPct * 10) / 10),
        );
        onChangeSplitRatios([clamped, rowRatio]);
      } else if (axis === "row" && rect.height > 0) {
        const rawPct = ((moveEvent.clientY - rect.top) / rect.height) * 100;
        const clamped = Math.min(
          80,
          Math.max(20, Math.round(rawPct * 10) / 10),
        );
        onChangeSplitRatios([colRatio, clamped]);
      }
    };

    const handleUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      triggerTactile("drop");
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const renderSlot = (pane: ChartPaneConfig) => (
    <PaneSlot
      key={pane.id}
      pane={pane}
      isMulti={layout !== "1x1"}
      isActive={pane.id === activePaneId}
      theme={theme}
      statusLabel={statusLabel}
      onSelectPane={onSelectPane}
      onSwapPane={onSwapPane}
      onSoloPane={onSoloPane}
      onPaneStatusChange={onPaneStatusChange}
      onOpenSettings={onOpenSettings}
      renderPaneIndicators={renderPaneIndicators}
    />
  );

  if (layout === "1x1") {
    return (
      <div ref={gridRef} className="w-full h-full min-w-0 min-h-0">
        {renderSlot(panes[0])}
      </div>
    );
  }

  if (layout === "2x1") {
    return (
      <div
        ref={gridRef}
        className="relative flex w-full h-full min-w-0 min-h-0"
      >
        <div style={{ width: `${colRatio}%` }} className="h-full min-w-0">
          {renderSlot(panes[0])}
        </div>
        <div
          onPointerDown={startResize("col")}
          title="Drag to resize panes"
          className="w-1 h-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-col-resize shrink-0 transition-colors"
        />
        <div className="flex-1 h-full min-w-0">{renderSlot(panes[1])}</div>
      </div>
    );
  }

  if (layout === "1x2") {
    return (
      <div
        ref={gridRef}
        className="relative flex flex-col w-full h-full min-w-0 min-h-0"
      >
        <div style={{ height: `${rowRatio}%` }} className="w-full min-h-0">
          {renderSlot(panes[0])}
        </div>
        <div
          onPointerDown={startResize("row")}
          title="Drag to resize panes"
          className="h-1 w-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-row-resize shrink-0 transition-colors"
        />
        <div className="flex-1 w-full min-h-0">{renderSlot(panes[1])}</div>
      </div>
    );
  }

  if (layout === "1+2") {
    return (
      <div
        ref={gridRef}
        className="relative flex w-full h-full min-w-0 min-h-0"
      >
        <div style={{ width: `${colRatio}%` }} className="h-full min-w-0">
          {renderSlot(panes[0])}
        </div>
        <div
          onPointerDown={startResize("col")}
          title="Drag to resize columns"
          className="w-1 h-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-col-resize shrink-0 transition-colors"
        />
        <div className="flex-1 flex flex-col h-full min-w-0 min-h-0">
          <div style={{ height: `${rowRatio}%` }} className="w-full min-h-0">
            {renderSlot(panes[1])}
          </div>
          <div
            onPointerDown={startResize("row")}
            title="Drag to resize rows"
            className="h-1 w-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-row-resize shrink-0 transition-colors"
          />
          <div className="flex-1 w-full min-h-0">{renderSlot(panes[2])}</div>
        </div>
      </div>
    );
  }

  if (layout === "2+1") {
    return (
      <div
        ref={gridRef}
        className="relative flex w-full h-full min-w-0 min-h-0"
      >
        <div
          style={{ width: `${colRatio}%` }}
          className="flex flex-col h-full min-w-0 min-h-0"
        >
          <div style={{ height: `${rowRatio}%` }} className="w-full min-h-0">
            {renderSlot(panes[0])}
          </div>
          <div
            onPointerDown={startResize("row")}
            title="Drag to resize rows"
            className="h-1 w-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-row-resize shrink-0 transition-colors"
          />
          <div className="flex-1 w-full min-h-0">{renderSlot(panes[1])}</div>
        </div>
        <div
          onPointerDown={startResize("col")}
          title="Drag to resize columns"
          className="w-1 h-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-col-resize shrink-0 transition-colors"
        />
        <div className="flex-1 h-full min-w-0">{renderSlot(panes[2])}</div>
      </div>
    );
  }

  return (
    <div
      ref={gridRef}
      className="relative flex flex-col w-full h-full min-w-0 min-h-0"
    >
      <div style={{ height: `${rowRatio}%` }} className="flex w-full min-h-0">
        <div style={{ width: `${colRatio}%` }} className="h-full min-w-0">
          {renderSlot(panes[0])}
        </div>
        <div
          onPointerDown={startResize("col")}
          title="Drag to resize columns"
          className="w-1 h-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-col-resize shrink-0 transition-colors"
        />
        <div className="flex-1 h-full min-w-0">{renderSlot(panes[1])}</div>
      </div>

      <div
        onPointerDown={startResize("row")}
        title="Drag to resize rows"
        className="h-1 w-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-row-resize shrink-0 transition-colors"
      />

      <div className="flex-1 flex w-full min-h-0">
        <div style={{ width: `${colRatio}%` }} className="h-full min-w-0">
          {renderSlot(panes[2])}
        </div>
        <div
          onPointerDown={startResize("col")}
          title="Drag to resize columns"
          className="w-1 h-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-col-resize shrink-0 transition-colors"
        />
        <div className="flex-1 h-full min-w-0">{renderSlot(panes[3])}</div>
      </div>
    </div>
  );
}
