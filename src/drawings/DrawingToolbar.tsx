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
];

function ToolIcon({ tool }: { tool: DrawingTool }) {
  switch (tool) {
    case "select":
      return (
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="square"
          strokeLinejoin="miter"
        >
          <path d="M3.5 2.5L12.5 8L8 9L6.5 13.5L3.5 2.5Z" />
        </svg>
      );
    case "trendline":
      return (
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="square"
        >
          <line x1="3" y1="13" x2="13" y2="3" />
          <rect
            x="2"
            y="11.5"
            width="2.5"
            height="2.5"
            fill="var(--tsh-surface)"
          />
          <rect
            x="11.5"
            y="2"
            width="2.5"
            height="2.5"
            fill="var(--tsh-surface)"
          />
        </svg>
      );
    case "horizontal_ray":
      return (
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="square"
        >
          <line x1="4" y1="8" x2="14" y2="8" />
          <rect
            x="2"
            y="6.75"
            width="2.5"
            height="2.5"
            fill="var(--tsh-surface)"
          />
        </svg>
      );
    case "ray":
      return (
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="square"
        >
          <line x1="3" y1="13" x2="14" y2="2" />
          <rect
            x="2"
            y="11.5"
            width="2.5"
            height="2.5"
            fill="var(--tsh-surface)"
          />
          <rect
            x="6.75"
            y="6.75"
            width="2.5"
            height="2.5"
            fill="var(--tsh-surface)"
          />
        </svg>
      );
    case "rectangle":
      return (
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="square"
        >
          <rect x="2.5" y="4" width="11" height="8" />
        </svg>
      );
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
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="square"
      >
        <line x1="2.5" y1="13.5" x2="13.5" y2="2.5" />
        <rect
          x="1.5"
          y="12"
          width="2.5"
          height="2.5"
          fill="var(--tsh-surface)"
        />
        <rect
          x="12"
          y="1.5"
          width="2.5"
          height="2.5"
          fill="var(--tsh-surface)"
        />
      </svg>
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
      className="flex h-full w-9 shrink-0 flex-col items-center border-r border-(--tsh-border) bg-(--tsh-surface) py-1.5 select-none"
    >
      <div className="flex flex-col items-center gap-1">
        {TOOL_ORDER.map((tool) => {
          const active = store.activeTool === tool;
          return (
            <button
              key={tool}
              type="button"
              onClick={() => setActiveDrawingTool(tool)}
              title={DRAWING_TOOL_LABELS[tool]}
              aria-label={DRAWING_TOOL_LABELS[tool]}
              aria-pressed={active}
              className={`flex h-7 w-7 cursor-pointer items-center justify-center border transition-colors ${
                active
                  ? "border-(--tsh-border-strong) bg-(--tsh-subtle) text-(--tsh-text-primary)"
                  : "border-transparent bg-transparent text-(--tsh-text-muted) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
              }`}
            >
              <ToolIcon tool={tool} />
            </button>
          );
        })}
      </div>

      <div className="my-1.5 h-px w-5 bg-(--tsh-border)" />

      <div className="flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={toggleDrawingMagnet}
          title={
            store.magnetEnabled ? "Disable OHLC Magnet" : "Enable OHLC Magnet"
          }
          aria-label="Toggle OHLC Magnet"
          aria-pressed={store.magnetEnabled}
          className={`flex h-7 w-7 cursor-pointer items-center justify-center border transition-colors ${
            store.magnetEnabled
              ? "border-(--tsh-border-strong) bg-(--tsh-subtle) text-(--tsh-highlight)"
              : "border-transparent bg-transparent text-(--tsh-text-muted) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
          }`}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="square"
          >
            <path d="M4 3V8.5C4 10.985 5.79 13 8 13C10.21 13 12 10.985 12 8.5V3" />
            <line x1="2.75" y1="3" x2="5.25" y2="3" />
            <line x1="10.75" y1="3" x2="13.25" y2="3" />
          </svg>
        </button>

        <button
          type="button"
          onClick={() => undoDrawings(activeSymbol)}
          disabled={!canUndo}
          title={`Undo (${activeSymbol}, Ctrl+Z)`}
          aria-label="Undo drawing action"
          className={`flex h-7 w-7 items-center justify-center border border-transparent transition-colors ${
            canUndo
              ? "cursor-pointer text-(--tsh-text-secondary) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
              : "cursor-default text-(--tsh-text-muted) opacity-40"
          }`}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="square"
            strokeLinejoin="miter"
          >
            <path d="M6 4L2.5 7.5L6 11" />
            <path d="M3 7.5H9.5C11.71 7.5 13.5 9.29 13.5 11.5V12.5" />
          </svg>
        </button>

        <button
          type="button"
          onClick={() => redoDrawings(activeSymbol)}
          disabled={!canRedo}
          title={`Redo (${activeSymbol}, Ctrl+Shift+Z / Ctrl+Y)`}
          aria-label="Redo drawing action"
          className={`flex h-7 w-7 items-center justify-center border border-transparent transition-colors ${
            canRedo
              ? "cursor-pointer text-(--tsh-text-secondary) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
              : "cursor-default text-(--tsh-text-muted) opacity-40"
          }`}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="square"
            strokeLinejoin="miter"
          >
            <path d="M10 4L13.5 7.5L10 11" />
            <path d="M13 7.5H6.5C4.29 7.5 2.5 9.29 2.5 11.5V12.5" />
          </svg>
        </button>

        <button
          type="button"
          onClick={handleDeleteSelected}
          disabled={!canDelete}
          title="Delete selected drawing (Delete)"
          aria-label="Delete selected drawing"
          className={`flex h-7 w-7 items-center justify-center border border-transparent transition-colors ${
            canDelete
              ? "cursor-pointer text-(--tsh-text-secondary) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
              : "cursor-default text-(--tsh-text-muted) opacity-40"
          }`}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="square"
          >
            <line x1="3" y1="4.5" x2="13" y2="4.5" />
            <path d="M6 4.5V2.75H10V4.5" />
            <path d="M4.5 4.5L5 13H11L11.5 4.5" />
          </svg>
        </button>
      </div>
    </aside>
  );
}
