import { useRef, useState } from "react";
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
  undoDrawings,
  useDrawingsStore,
} from "./storage";
import type { DrawingTool } from "./types";

interface MobileDrawSheetProps {
  open: boolean;
  activePaneId: string;
  activeSymbol: string;
  onClose: () => void;
}

const TOOL_ITEMS: Array<{ tool: DrawingTool; label: string }> = [
  { tool: "select", label: "Cursor" },
  { tool: "trendline", label: "Trendline" },
  { tool: "horizontal_ray", label: "Horiz Ray" },
  { tool: "ray", label: "Ray" },
  { tool: "rectangle", label: "Rectangle" },
  { tool: "fib_retracement", label: "Fib" },
  { tool: "price_range", label: "Price Range" },
  { tool: "long_position", label: "Long R:R" },
  { tool: "short_position", label: "Short R:R" },
  { tool: "frvp", label: "FRVP" },
  { tool: "avp", label: "AVP" },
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

export function MobileDrawSheet({
  open,
  activePaneId,
  activeSymbol,
  onClose,
}: MobileDrawSheetProps) {
  const store = useDrawingsStore();
  const dragStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  if (!open) return null;

  const canUndo = (store.undoDepthBySymbol[activeSymbol] ?? 0) > 0;
  const canRedo = (store.redoDepthBySymbol[activeSymbol] ?? 0) > 0;
  const selectedId = store.selectedByPane[activePaneId] ?? null;
  const canDelete =
    selectedId !== null &&
    (store.bySymbol[activeSymbol]?.some((d) => d.id === selectedId) ?? false);

  const handleSelectTool = (tool: DrawingTool) => {
    setActiveDrawingTool(tool);
    onClose();
  };

  const handleDelete = () => {
    if (!selectedId) return;
    deleteDrawing(activeSymbol, selectedId);
    setSelectedDrawingForPane(activePaneId, null);
  };

  const onHandlePointerDown = (e: React.PointerEvent) => {
    dragStartYRef.current = e.clientY;
    setDragOffsetY(0);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onHandlePointerMove = (e: React.PointerEvent) => {
    if (dragStartYRef.current === null) return;
    const dy = Math.max(0, e.clientY - dragStartYRef.current);
    setDragOffsetY(dy);
  };

  const onHandlePointerUp = () => {
    if (dragOffsetY > 64) {
      onClose();
    }
    dragStartYRef.current = null;
    setDragOffsetY(0);
  };

  return (
    <div
      data-mobile-sheet
      role="dialog"
      aria-modal="true"
      aria-label="Alat gambar"
      className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={
          dragOffsetY > 0
            ? { transform: `translateY(${dragOffsetY}px)` }
            : undefined
        }
        className="flex max-h-[75dvh] w-full flex-col border-t border-(--tsh-border) bg-(--tsh-surface) pb-[env(safe-area-inset-bottom)] text-(--tsh-text-primary)"
      >
        <div
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={onHandlePointerUp}
          onPointerCancel={onHandlePointerUp}
          className="flex shrink-0 touch-none items-center justify-center py-2.5"
        >
          <span className="h-1 w-10 rounded-full bg-(--tsh-border-strong)" />
        </div>

        <div className="flex items-center justify-between border-b border-(--tsh-border) px-3 pb-2">
          <span className="text-xs font-semibold tracking-wide text-(--tsh-text-primary)">
            Alat Gambar
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel alat gambar"
            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center text-xs text-(--tsh-text-muted) active:bg-(--tsh-elevated)"
          >
            Tutup
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 overflow-y-auto p-3">
          {TOOL_ITEMS.map(({ tool, label }) => {
            const active = store.activeTool === tool;
            return (
              <button
                key={tool}
                type="button"
                onClick={() => handleSelectTool(tool)}
                aria-pressed={active}
                className={`flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 border px-2 py-2 text-[11px] transition-colors ${
                  active
                    ? "border-(--tsh-border) bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                    : "border-(--tsh-border) bg-(--tsh-canvas) text-(--tsh-text-secondary) active:bg-(--tsh-elevated)"
                }`}
              >
                <ToolIcon tool={tool} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-4 gap-1.5 border-t border-(--tsh-border) p-2.5">
          <button
            type="button"
            onClick={() => undoDrawings(activeSymbol)}
            disabled={!canUndo}
            className={`flex min-h-11 items-center justify-center gap-1 border border-(--tsh-border) text-[11px] ${
              canUndo
                ? "cursor-pointer bg-(--tsh-canvas) text-(--tsh-text-secondary) active:bg-(--tsh-elevated)"
                : "cursor-not-allowed opacity-40"
            }`}
          >
            <UndoIcon className="h-3.5 w-3.5" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={() => redoDrawings(activeSymbol)}
            disabled={!canRedo}
            className={`flex min-h-11 items-center justify-center gap-1 border border-(--tsh-border) text-[11px] ${
              canRedo
                ? "cursor-pointer bg-(--tsh-canvas) text-(--tsh-text-secondary) active:bg-(--tsh-elevated)"
                : "cursor-not-allowed opacity-40"
            }`}
          >
            <RedoIcon className="h-3.5 w-3.5" />
            <span>Redo</span>
          </button>
          <button
            type="button"
            onClick={toggleDrawingMagnet}
            aria-pressed={store.magnetEnabled}
            className={`flex min-h-11 cursor-pointer items-center justify-center gap-1 border text-[11px] ${
              store.magnetEnabled
                ? "border-(--tsh-highlight) bg-(--tsh-subtle) text-(--tsh-highlight)"
                : "border-(--tsh-border) bg-(--tsh-canvas) text-(--tsh-text-secondary)"
            }`}
          >
            <MagnetIcon className="h-3.5 w-3.5" />
            <span>Magnet</span>
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={!canDelete}
            className={`flex min-h-11 items-center justify-center gap-1 border border-(--tsh-border) text-[11px] ${
              canDelete
                ? "cursor-pointer bg-(--tsh-canvas) text-(--tsh-sell-text) active:bg-(--tsh-sell)/15"
                : "cursor-not-allowed opacity-40"
            }`}
          >
            <TrashIcon className="h-3.5 w-3.5" />
            <span>Hapus</span>
          </button>
        </div>
      </div>
    </div>
  );
}
