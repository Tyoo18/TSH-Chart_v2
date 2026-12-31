import { Fragment } from "react";
import {
  AvpToolIcon,
  CursorToolIcon,
  FibToolIcon,
  FrvpToolIcon,
  HorizontalRayToolIcon,
  LongPosToolIcon,
  MagnetIcon,
  PriceRangeToolIcon,
  RayToolIcon,
  RectToolIcon,
  RedoIcon,
  ShortPosToolIcon,
  TrashIcon,
  TrendlineToolIcon,
  UndoIcon,
} from "./icons";
import {
  deleteDrawing,
  redoDrawings,
  setActiveDrawingTool,
  setSelectedDrawingForPane,
  toggleDrawingMagnet,
  toggleDrawingToolbar,
  undoDrawings,
  useDrawingsStore,
} from "./storage";
import { DRAWING_TOOL_LABELS, type DrawingTool } from "./types";

interface DrawingToolbarProps {
  activePaneId: string;
  activeSymbol: string;
}

const TOOL_ORDER: DrawingTool[] = [
  "select",
  "trendline",
  "horizontal_ray",
  "ray",
  "rectangle",
  "fib_retracement",
  "price_range",
  "long_position",
  "short_position",
  "frvp",
  "avp",
];

function ToolIcon({ tool }: { tool: DrawingTool }) {
  switch (tool) {
    case "select":
      return <CursorToolIcon className="h-4 w-4" />;
    case "trendline":
      return <TrendlineToolIcon className="h-4 w-4" />;
    case "horizontal_ray":
      return <HorizontalRayToolIcon className="h-4 w-4" />;
    case "ray":
      return <RayToolIcon className="h-4 w-4" />;
    case "rectangle":
      return <RectToolIcon className="h-4 w-4" />;
    case "fib_retracement":
      return <FibToolIcon className="h-4 w-4" />;
    case "price_range":
      return <PriceRangeToolIcon className="h-4 w-4" />;
    case "long_position":
      return <LongPosToolIcon className="h-4 w-4" />;
    case "short_position":
      return <ShortPosToolIcon className="h-4 w-4" />;
    case "frvp":
      return <FrvpToolIcon className="h-4 w-4" />;
    case "avp":
      return <AvpToolIcon className="h-4 w-4" />;
  }
}

export function DrawingToolbarToggle() {
  const { toolbarVisible } = useDrawingsStore();

  return (
    <button
      type="button"
      data-header-cell
      data-border="right"
      data-active={toolbarVisible ? "true" : "false"}
      onClick={toggleDrawingToolbar}
      title={toolbarVisible ? "Hide Drawing Toolbar" : "Show Drawing Toolbar"}
      aria-label={
        toolbarVisible ? "Hide Drawing Toolbar" : "Show Drawing Toolbar"
      }
      aria-pressed={toolbarVisible}
      className={`flex h-full w-9 shrink-0 cursor-pointer items-center justify-center border-r border-(--tsh-border) transition-colors hover:bg-zinc-500/10 ${
        toolbarVisible
          ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
          : "bg-transparent text-(--tsh-text-muted)"
      }`}
    >
      <TrendlineToolIcon className="h-4 w-4" />
    </button>
  );
}

export function DrawingToolbar({
  activePaneId,
  activeSymbol,
}: DrawingToolbarProps) {
  const store = useDrawingsStore();
  if (!store.toolbarVisible) return null;

  const canUndo = (store.undoDepthBySymbol[activeSymbol] ?? 0) > 0;
  const canRedo = (store.redoDepthBySymbol[activeSymbol] ?? 0) > 0;
  const selectedId = store.selectedByPane[activePaneId] ?? null;
  const canDelete =
    selectedId !== null &&
    (store.bySymbol[activeSymbol]?.some((d) => d.id === selectedId) ?? false);

  const handleDeleteSelected = () => {
    if (!selectedId) return;
    deleteDrawing(activeSymbol, selectedId);
    setSelectedDrawingForPane(activePaneId, null);
  };

  return (
    <aside
      aria-label="Drawing tools"
      data-drawing-toolbar
      className="flex h-full w-9 shrink-0 flex-col items-center justify-between overflow-y-auto no-scrollbar border-r border-(--tsh-border) bg-(--tsh-surface) select-none"
    >
      <div className="flex w-full flex-col items-center">
        {TOOL_ORDER.map((tool, idx) => {
          const active = store.activeTool === tool;
          const showGroupDivider = idx === 0 || idx === 6 || idx === 8;

          return (
            <Fragment key={tool}>
              <button
                type="button"
                onClick={() => setActiveDrawingTool(tool)}
                title={DRAWING_TOOL_LABELS[tool]}
                aria-label={DRAWING_TOOL_LABELS[tool]}
                aria-pressed={active}
                className={`relative flex h-8 w-full cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10 ${
                  active
                    ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                    : "bg-transparent text-(--tsh-text-secondary)"
                }`}
              >
                {active && (
                  <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 bg-(--tsh-accent)" />
                )}
                <ToolIcon tool={tool} />
              </button>

              {showGroupDivider && (
                <div className="h-px w-full bg-(--tsh-border)" />
              )}
            </Fragment>
          );
        })}
      </div>

      <div className="flex w-full flex-col items-center">
        <div className="h-px w-full bg-(--tsh-border)" />

        <button
          type="button"
          onClick={() => undoDrawings(activeSymbol)}
          disabled={!canUndo}
          title={`Undo (${activeSymbol}, Ctrl+Z)`}
          aria-label="Undo drawing action"
          className={`flex h-8 w-full items-center justify-center text-(--tsh-text-secondary) transition-colors ${
            canUndo
              ? "cursor-pointer hover:bg-zinc-500/10 hover:text-(--tsh-text-primary)"
              : "cursor-not-allowed opacity-35"
          }`}
        >
          <UndoIcon className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => redoDrawings(activeSymbol)}
          disabled={!canRedo}
          title={`Redo (${activeSymbol}, Ctrl+Shift+Z / Ctrl+Y)`}
          aria-label="Redo drawing action"
          className={`flex h-8 w-full items-center justify-center text-(--tsh-text-secondary) transition-colors ${
            canRedo
              ? "cursor-pointer hover:bg-zinc-500/10 hover:text-(--tsh-text-primary)"
              : "cursor-not-allowed opacity-35"
          }`}
        >
          <RedoIcon className="h-3.5 w-3.5" />
        </button>

        <div className="h-px w-full bg-(--tsh-border)" />

        <button
          type="button"
          onClick={toggleDrawingMagnet}
          title={
            store.magnetEnabled ? "Disable OHLC Magnet" : "Enable OHLC Magnet"
          }
          aria-label="Toggle OHLC Magnet"
          aria-pressed={store.magnetEnabled}
          className={`relative flex h-8 w-full cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10 ${
            store.magnetEnabled
              ? "bg-(--tsh-subtle) text-(--tsh-highlight)"
              : "bg-transparent text-(--tsh-text-secondary)"
          }`}
        >
          {store.magnetEnabled && (
            <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 bg-(--tsh-accent)" />
          )}
          <MagnetIcon className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={handleDeleteSelected}
          disabled={!canDelete}
          title="Delete selected drawing (Delete)"
          aria-label="Delete selected drawing"
          className={`flex h-8 w-full items-center justify-center text-(--tsh-text-secondary) transition-colors ${
            canDelete
              ? "cursor-pointer hover:bg-(--tsh-sell)/10 hover:text-(--tsh-sell-text)"
              : "cursor-not-allowed opacity-35"
          }`}
        >
          <TrashIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
}
