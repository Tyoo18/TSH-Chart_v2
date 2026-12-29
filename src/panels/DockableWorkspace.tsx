import { triggerTactile } from "../core/tactile";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DockPanelId, DockPosition, PanelDockConfig } from "../core/types";
import { AlertToastStack } from "../alerts/AlertToastStack";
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

const PANEL_LABELS: Record<
  DockPanelId,
  { title: string; shortLabel: string; subtitle: string }
> = {
  dom: {
    title: "L2 DOM",
    shortLabel: "DOM",
    subtitle: "Live Full L2 Order Book",
  },
  ts: {
    title: "T&S",
    shortLabel: "T&S",
    subtitle: "Live Time & Sales (aggTrade)",
  },
  fp: {
    title: "FP TABLE",
    shortLabel: "FP",
    subtitle: "Footprint Cell Table",
  },
};

const DOCK_OPTIONS: Array<{ pos: DockPosition; label: string }> = [
  { pos: "left", label: "L" },
  { pos: "right", label: "R" },
  { pos: "bottom", label: "B" },
];

const PANEL_MIN_WIDTH: Record<DockPanelId, number> = {
  dom: 196,
  ts: 196,
  fp: 176,
};

const COMPACT_DOCK_QUERY = "(max-width: 767px) and (orientation: portrait)";

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia(COMPACT_DOCK_QUERY).matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia(COMPACT_DOCK_QUERY);
    const handleChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, []);

  return isMobile;
}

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
  const isMobile = useIsMobileViewport();
  const [mobileActivePanel, setMobileActivePanel] =
    useState<DockPanelId | null>(null);
  const sheetDragStartYRef = useRef<number | null>(null);
  const [sheetDragOffsetY, setSheetDragOffsetY] = useState(0);

  const entries = (Object.keys(panelDocks) as DockPanelId[])
    .filter((id) => panelDocks[id].visible)
    .map((id) => ({ id, config: panelDocks[id] }))
    .sort((a, b) => a.config.order - b.config.order);

  const resolvedMobilePanel =
    entries.find((e) => e.id === mobileActivePanel) ?? entries[0] ?? null;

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

      const minWidth = PANEL_MIN_WIDTH[panelId];
      const handleMove = (moveEvent: PointerEvent) => {
        if (position === "left") {
          const delta = moveEvent.clientX - startX;
          onResizePanel(
            panelId,
            Math.min(560, Math.max(minWidth, Math.round(initialSize + delta))),
          );
        } else if (position === "right") {
          const delta = startX - moveEvent.clientX;
          onResizePanel(
            panelId,
            Math.min(560, Math.max(minWidth, Math.round(initialSize + delta))),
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
        triggerTactile("drop");
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
    };

  const renderPanelBody = (
    panelId: DockPanelId,
    isBottom: boolean,
    compactMobile = false,
  ) =>
    panelId === "dom" ? (
      <DomPanel
        symbol={activeSymbol}
        isBottom={isBottom}
        compactMobile={compactMobile}
      />
    ) : panelId === "ts" ? (
      <TsPanel
        symbol={activeSymbol}
        isBottom={isBottom}
        compactMobile={compactMobile}
      />
    ) : (
      <FootprintTablePanel
        paneId={activePaneId}
        symbol={activeSymbol}
        isBottom={isBottom}
        compactMobile={compactMobile}
      />
    );

  const renderPanelBox = (
    panelId: DockPanelId,
    config: PanelDockConfig,
    siblingsInDock: number,
    isBottom: boolean,
  ) => {
    const meta = PANEL_LABELS[panelId];
    const minWidth = PANEL_MIN_WIDTH[panelId];

    return (
      <aside
        key={panelId}
        data-dock-panel
        data-dock-title={meta.title}
        data-dock-symbol={activeSymbol}
        data-dock-subtitle={meta.subtitle}
        data-dock-pos={config.position}
        style={
          isBottom
            ? undefined
            : {
                width: `${Math.max(minWidth, config.size)}px`,
                minWidth: `${minWidth}px`,
              }
        }
        className={`flex flex-col bg-(--tsh-surface) overflow-hidden shrink-0 ${
          isBottom ? "flex-1 h-full min-w-0" : "h-full"
        }`}
      >
        <div className="@container flex items-center justify-between h-8 px-1.5 border-b border-(--tsh-border) bg-(--tsh-canvas) shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="shrink-0 whitespace-nowrap text-[11px] font-mono font-semibold text-(--tsh-text-primary)">
              {meta.title}
            </span>
            <span
              title={activeSymbol}
              className="hidden @[236px]:inline text-[10px] font-mono text-(--tsh-text-muted) truncate"
            >
              {activeSymbol}
            </span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {siblingsInDock > 1 && (
              <button
                type="button"
                onClick={() => onSwapDockedPanels(config.position)}
                title="Swap panel order in this dock"
                aria-label={`Swap ${meta.title} panel order`}
                className="min-h-6 px-1 py-0.5 text-[10px] font-mono text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-zinc-500/10 cursor-pointer transition-colors"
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
                  title={`Dock panel to ${opt.pos}`}
                  aria-label={`Dock ${meta.title} to ${opt.pos}`}
                  aria-pressed={active}
                  className={`flex min-h-6 min-w-5 items-center justify-center text-[10px] font-mono cursor-pointer transition-colors ${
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
              title={`Close ${meta.title} panel`}
              aria-label={`Close ${meta.title} panel`}
              className="ml-0.5 flex min-h-6 min-w-5 items-center justify-center text-[10px] font-mono text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-zinc-500/10 cursor-pointer transition-colors"
            >
              X
            </button>
          </div>
        </div>

        {renderPanelBody(panelId, isBottom)}
      </aside>
    );
  };

  if (isMobile) {
    return (
      <div className="flex flex-col w-full h-full min-w-0 min-h-0 overflow-hidden">
        <div className="relative flex-1 min-w-0 min-h-0 w-full overflow-hidden">
          {children}
          <AlertToastStack />
        </div>

        {resolvedMobilePanel && (
          <aside
            data-dock-panel
            data-dock-title={PANEL_LABELS[resolvedMobilePanel.id].title}
            data-dock-symbol={activeSymbol}
            data-dock-subtitle={PANEL_LABELS[resolvedMobilePanel.id].subtitle}
            data-dock-pos="bottom"
            style={
              sheetDragOffsetY > 0
                ? { transform: `translateY(${sheetDragOffsetY}px)` }
                : undefined
            }
            className="flex flex-col w-full h-[46%] max-h-[380px] min-h-[180px] shrink-0 border-t border-(--tsh-border) bg-(--tsh-surface) overflow-hidden"
          >
            <div
              onPointerDown={(e) => {
                sheetDragStartYRef.current = e.clientY;
                setSheetDragOffsetY(0);
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (sheetDragStartYRef.current === null) return;
                setSheetDragOffsetY(
                  Math.max(0, e.clientY - sheetDragStartYRef.current),
                );
              }}
              onPointerUp={() => {
                if (sheetDragOffsetY > 68) {
                  onClosePanel(resolvedMobilePanel.id);
                }
                sheetDragStartYRef.current = null;
                setSheetDragOffsetY(0);
              }}
              onPointerCancel={() => {
                sheetDragStartYRef.current = null;
                setSheetDragOffsetY(0);
              }}
              aria-label="Geser ke bawah untuk menutup panel"
              className="flex shrink-0 touch-none items-center justify-center bg-(--tsh-canvas) py-1.5"
            >
              <span className="h-1 w-10 rounded-full bg-(--tsh-border-strong)" />
            </div>
            <div className="flex items-center justify-between min-h-11 px-2 border-b border-(--tsh-border) bg-(--tsh-canvas) shrink-0">
              <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
                {entries.map((entry) => {
                  const active = entry.id === resolvedMobilePanel.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setMobileActivePanel(entry.id)}
                      className={` px-2 py-0.5 text-[10px] font-mono font-semibold cursor-pointer transition-colors shrink-0 ${
                        active
                          ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                          : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                      }`}
                    >
                      {PANEL_LABELS[entry.id].shortLabel}
                    </button>
                  );
                })}
                <span className="ml-1 text-[10px] font-mono text-(--tsh-text-muted) truncate">
                  {activeSymbol}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onClosePanel(resolvedMobilePanel.id)}
                title={`Close ${PANEL_LABELS[resolvedMobilePanel.id].title} panel`}
                aria-label={`Close ${PANEL_LABELS[resolvedMobilePanel.id].title} panel`}
                className="ml-1 flex min-h-6 min-w-6 items-center justify-center text-[10px] font-mono text-(--tsh-text-muted) hover:text-(--tsh-text-primary) hover:bg-zinc-500/10 cursor-pointer shrink-0 transition-colors"
              >
                X
              </button>
            </div>

            {renderPanelBody(resolvedMobilePanel.id, true, resolvedMobilePanel.id === "fp")}
          </aside>
        )}
      </div>
    );
  }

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

        <div className="relative flex-1 min-w-0 min-h-0 h-full overflow-hidden">
          {children}
          <AlertToastStack />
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
