import type { ReactNode } from "react";
import type { DockPanelId, DockPosition, PanelDockConfig } from "../core/types";
import { DomPanel } from "./dom/DomPanel";
import { FootprintTablePanel } from "./footprint/FootprintTablePanel";
import { TsPanel } from "./ts/TsPanel";

interface DockableWorkspaceProps {
  activePaneId?: string;
  activeSymbol: string;
  panelDocks: Record<DockPanelId, PanelDockConfig>;
  onMovePanel: (panelId: DockPanelId, position: DockPosition) => void;
  onResizePanel: (panelId: DockPanelId, size: number) => void;
  onSwapDockedPanels: (position: DockPosition) => void;
  onClosePanel: (panelId: DockPanelId) => void;
  children: ReactNode;
}

const PANEL_LABELS: Record<DockPanelId, { title: string; subtitle: string }> = {
  dom: {
    title: "L2 DOM",
    subtitle: "Live Full L2 Order Book",
  },
  ts: {
    title: "T&S",
    subtitle: "Live Time & Sales (aggTrade)",
  },
  fp: {
    title: "FP TABLE",
    subtitle: "Footprint Cell Table (Sync)",
  },
};

const DOCK_OPTIONS: Array<{ pos: DockPosition; label: string }> = [
  { pos: "left", label: "L" },
  { pos: "right", label: "R" },
  { pos: "bottom", label: "B" },
];

export function DockableWorkspace({
  activePaneId,
  activeSymbol,
  panelDocks,
  onMovePanel,
  onResizePanel,
  onSwapDockedPanels,
  onClosePanel,
  children,
}: DockableWorkspaceProps) {
  const entries = (Object.keys(panelDocks) as DockPanelId[])
    .filter((id) => panelDocks[id].visible)
    .map((id) => ({ id, config: panelDocks[id] }))
    .sort((a, b) => a.config.order - b.config.order);

  const leftPanels = entries.filter((item) => item.config.position === "left");
  const rightPanels = entries.filter(
    (item) => item.config.position === "right",
  );
  const bottomPanels = entries.filter(
    (item) => item.config.position === "bottom",
  );

  const startResize =
    (panelId: DockPanelId, position: DockPosition, initialSize: number) =>
    (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const isHorizontal = position === "left" || position === "right";

      document.body.style.cursor = isHorizontal ? "col-resize" : "row-resize";
      document.body.style.userSelect = "none";

      const handleMove = (moveEvent: PointerEvent) => {
        if (position === "left") {
          const delta = moveEvent.clientX - startX;
          onResizePanel(
            panelId,
            Math.min(560, Math.max(180, Math.round(initialSize + delta))),
          );
        } else if (position === "right") {
          const delta = startX - moveEvent.clientX;
          onResizePanel(
            panelId,
            Math.min(560, Math.max(180, Math.round(initialSize + delta))),
          );
        } else {
          const delta = startY - moveEvent.clientY;
          onResizePanel(
            panelId,
            Math.min(460, Math.max(140, Math.round(initialSize + delta))),
          );
        }
      };

      const handleUp = () => {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
    };

  const renderPanelBox = (
    panelId: DockPanelId,
    config: PanelDockConfig,
    siblingsInDock: number,
    isBottom: boolean,
  ) => {
    const meta = PANEL_LABELS[panelId];

    return (
      <aside
        key={panelId}
        data-dock-panel
        data-dock-title={meta.title}
        data-dock-symbol={activeSymbol}
        data-dock-subtitle={meta.subtitle}
        data-dock-pos={config.position}
        style={isBottom ? undefined : { width: `${config.size}px` }}
        className={`flex flex-col bg-(--tsh-surface) overflow-hidden shrink-0 ${
          isBottom ? "flex-1 h-full min-w-0" : "h-full"
        }`}
      >
        <div className="flex items-center justify-between h-7 px-2 border-b border-(--tsh-border) bg-(--tsh-canvas) shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] font-mono font-semibold text-(--tsh-text-primary)">
              {meta.title}
            </span>
            <span className="text-[10px] font-mono text-(--tsh-text-muted) truncate">
              {activeSymbol}
            </span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {siblingsInDock > 1 && (
              <button
                type="button"
                onClick={() => onSwapDockedPanels(config.position)}
                title="Swap panel order"
                className="rounded-xs px-1 py-0.5 text-[10px] font-mono text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-zinc-500/10 cursor-pointer"
              >
                SWAP
              </button>
            )}

            {DOCK_OPTIONS.map((opt) => {
              const active = config.position === opt.pos;
              return (
                <button
                  key={opt.pos}
                  type="button"
                  onClick={() => onMovePanel(panelId, opt.pos)}
                  title={`Dock ${opt.pos}`}
                  className={`rounded-xs px-1 py-0.5 text-[10px] font-mono cursor-pointer transition-colors ${
                    active
                      ? "bg-(--tsh-subtle) text-(--tsh-text-primary) font-semibold"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-zinc-500/10"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => onClosePanel(panelId)}
              title="Close panel"
              className="ml-0.5 rounded-xs px-1.5 py-0.5 text-[10px] font-mono text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-zinc-500/10 cursor-pointer"
            >
              X
            </button>
          </div>
        </div>

        {panelId === "dom" ? (
          <DomPanel symbol={activeSymbol} isBottom={isBottom} />
        ) : panelId === "ts" ? (
          <TsPanel symbol={activeSymbol} isBottom={isBottom} />
        ) : (
          <FootprintTablePanel
            paneId={activePaneId}
            symbol={activeSymbol}
            isBottom={isBottom}
          />
        )}
      </aside>
    );
  };

  const bottomHeight =
    bottomPanels.length > 0
      ? Math.max(...bottomPanels.map((p) => p.config.size))
      : 0;

  return (
    <div className="flex flex-col w-full h-full min-w-0 min-h-0 overflow-hidden">
      <div className="flex-1 flex w-full min-w-0 min-h-0 overflow-hidden">
        {leftPanels.map(({ id, config }) => (
          <div key={id} className="flex h-full shrink-0">
            {renderPanelBox(id, config, leftPanels.length, false)}
            <div
              onPointerDown={startResize(id, "left", config.size)}
              title="Drag to resize panel"
              className="w-1 h-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-col-resize shrink-0 transition-colors"
            />
          </div>
        ))}

        <div className="flex-1 min-w-0 min-h-0 h-full overflow-hidden">
          {children}
        </div>

        {rightPanels.map(({ id, config }) => (
          <div key={id} className="flex h-full shrink-0">
            <div
              onPointerDown={startResize(id, "right", config.size)}
              title="Drag to resize panel"
              className="w-1 h-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-col-resize shrink-0 transition-colors"
            />
            {renderPanelBox(id, config, rightPanels.length, false)}
          </div>
        ))}
      </div>

      {bottomPanels.length > 0 && (
        <div
          style={{ height: `${bottomHeight}px` }}
          className="flex flex-col w-full shrink-0 overflow-hidden"
        >
          <div
            onPointerDown={startResize(
              bottomPanels[0].id,
              "bottom",
              bottomPanels[0].config.size,
            )}
            title="Drag to resize bottom dock"
            className="h-1 w-full bg-(--tsh-border) hover:bg-(--tsh-text-secondary) cursor-row-resize shrink-0 transition-colors"
          />
          <div className="flex-1 flex w-full min-h-0 divide-x divide-(--tsh-border)">
            {bottomPanels.map(({ id, config }) =>
              renderPanelBox(id, config, bottomPanels.length, true),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
