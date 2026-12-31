import { ColorPicker } from "../components/ColorPicker";
import { NumberInput } from "../components/NumberInput";
import { triggerTactile } from "../core/tactile";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { IChartApi, Time } from "lightweight-charts";
import { attachChartPrimitive, useChartContext } from "../chart/ChartContext";
import { isAlertPlacementBlocking } from "../alerts/storage";
import { DrawingsPrimitive } from "./drawingsPrimitive";
import {
  applyBodyDrag,
  applyDraftPointConstraint,
  applyNodeDrag,
  createPositionPoints,
  drawingsPointsEqual,
  getHandleCursor,
  getPlotSize,
  hitTestDrawings,
  isInsidePlot,
  offsetDrawing,
  type DrawingHit,
} from "./geometry";
import {
  computePositionStats,
  formatCompactUsdt,
  formatPositionQty,
} from "./measure";
import { MobileDrawingBar } from "./MobileDrawingBar";
import { ProfileControlBar } from "./profile/ProfileControlBar";
import {
  clampToPlot,
  clearChartCrosshair,
  getActiveDrawingScreenPoint,
  resolveDrawingHandlePoint,
  setChartCrosshairAtPoint,
  setTouchPanLocked,
  TOUCH_HIT_SCALE,
  TOUCH_TAP_SLOP_PX,
} from "./touchHelpers";
import { useRangeProfiles } from "./profile/profileData";
import { ProfilePrimitive } from "./profile/profilePrimitive";
import {
  addDrawing,
  cloneDrawingsList,
  commitDrawingDrag,
  consumeDrawingClipboardPasteStep,
  copyDrawingToClipboard,
  deleteDrawing,
  EMPTY_DRAWINGS,
  getDrawingsForSymbol,
  peekDrawingClipboard,
  redoDrawings,
  restoreDrawingsSnapshot,
  setActiveDrawingTool,
  setDefaultRiskUsd,
  setSelectedDrawingForPane,
  toggleDrawingLocked,
  toggleDrawingMagnet,
  undoDrawings,
  updateDrawingColor,
  updateDrawingExtend,
  updateDrawingLive,
  updateDrawingRiskUsd,
  useDrawingsStore,
} from "./storage";
import {
  createAvpDrawing,
  createDrawing,
  createFrvpDrawing,
  createPositionDrawing,
  isPositionDrawing,
  isPositionDrawingType,
  isProfileDrawing,
  sanitizeRiskUsd,
  type Drawing,
  type DrawingDraft,
  type DrawingHoverState,
  type DrawingPoint,
  type PositionDrawing,
} from "./types";

interface DrawingLayerProps {
  isActivePane: boolean;
  onActivatePane: () => void;
}

interface ActiveDragSession {
  chart: IChartApi;
  mode: "node" | "body";
  symbol: string;
  handleIndex: number | null;
  initialDrawing: Drawing;
  preDragSnapshot: Drawing[];
  startAnchor: DrawingPoint;
  hasMoved: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

function hasTextSelection(): boolean {
  if (typeof window === "undefined") return false;
  const sel = window.getSelection();
  return sel !== null && sel.toString().length > 0;
}

function setChartInteractionLocked(chart: IChartApi, locked: boolean): void {
  try {
    const crossActive = chart.chartElement().dataset.touchCross === "active";
    chart.applyOptions({
      handleScroll: {
        mouseWheel: !locked,
        pressedMouseMove: !locked,
        horzTouchDrag: locked ? false : !crossActive,
        vertTouchDrag: locked ? false : !crossActive,
      },
      handleScale: {
        axisPressedMouseMove: { time: !locked, price: !locked },
        axisDoubleClickReset: { time: false, price: false },
        mouseWheel: !locked,
        pinch: !locked,
      },
    });
  } catch {
    // Chart may already be disposed during pane unmount
  }
}

interface PositionRiskBarProps {
  chart: IChartApi;
  symbol: string;
  drawing: PositionDrawing;
  defaultRiskUsd: number;
  uiMode: "dark" | "light";
}

function parseRiskInput(raw: string): number | undefined {
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (cleaned.length === 0) return undefined;
  const num = Number.parseFloat(cleaned);
  return sanitizeRiskUsd(num);
}

function PositionRiskBar({
  chart,
  symbol,
  drawing,
  defaultRiskUsd,
  uiMode,
}: PositionRiskBarProps) {
  const stats = computePositionStats(drawing, defaultRiskUsd);
  const [draftValue, setDraftValue] = useState(String(stats.riskUsd));
  const [focused, setFocused] = useState(false);
  const [anchor, setAnchor] = useState<{
    left: number;
    top: number;
    maxWidth: number;
  } | null>(null);

  useEffect(() => {
    if (!focused) {
      setDraftValue(String(stats.riskUsd));
    }
  }, [drawing.id, stats.riskUsd, focused]);

  useLayoutEffect(() => {
    const chartEl = (() => {
      try {
        return chart.chartElement();
      } catch {
        return null;
      }
    })();
    if (!chartEl) return;

    const measure = () => {
      if (!chartEl) return;
      const rect = chartEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        setAnchor(null);
        return;
      }
      const plotW = chart.paneSize().width;
      const effectiveW = plotW > 0 ? Math.min(plotW, rect.width) : rect.width;
      setAnchor({
        left: rect.left + effectiveW / 2,
        top: rect.top + 8,
        maxWidth: Math.max(200, effectiveW - 16),
      });
    };

    measure();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    ro?.observe(chartEl);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);

    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [chart, drawing.id]);

  if (typeof document === "undefined" || !anchor) return null;

  const commitValue = (raw: string): number | undefined => {
    const parsed = parseRiskInput(raw);
    if (parsed === undefined) {
      setDraftValue(String(stats.riskUsd));
      return undefined;
    }
    const targetOverride = parsed === defaultRiskUsd ? undefined : parsed;
    updateDrawingRiskUsd(symbol, drawing.id, targetOverride);
    setDraftValue(String(parsed));
    return parsed;
  };

  const handleSetDefault = () => {
    const parsed = parseRiskInput(draftValue) ?? stats.riskUsd;
    setDefaultRiskUsd(parsed);
    if (drawing.riskUsd !== undefined) {
      updateDrawingRiskUsd(symbol, drawing.id, undefined);
    }
    setDraftValue(String(parsed));
  };

  const handleReset = () => {
    updateDrawingRiskUsd(symbol, drawing.id, undefined);
    setDraftValue(String(defaultRiskUsd));
  };

  const dirColor = stats.isLong
    ? uiMode === "light"
      ? "#15803d"
      : "#22a06b"
    : uiMode === "light"
      ? "#b91c1c"
      : "#d64550";

  return createPortal(
    <div
      data-position-risk-bar
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        left: anchor.left,
        top: anchor.top,
        maxWidth: anchor.maxWidth,
        transform: "translateX(-50%)",
      }}
      className="fixed z-20 flex flex-wrap items-center gap-2 border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-[11px] font-mono tabular-nums text-(--tsh-text-primary) select-none"
    >
      <span className="flex items-center gap-1.5 font-semibold">
        <span
          className="inline-block h-1.5 w-1.5 shrink-0"
          style={{ backgroundColor: dirColor }}
        />
        {stats.isLong ? "LONG" : "SHORT"}
      </span>

      <span className="h-3 w-px bg-(--tsh-border)" />

      <label className="flex items-center gap-1 text-(--tsh-text-muted)">
        <span>Risk $</span>
        <NumberInput
          value={stats.riskUsd}
          min={0.01}
          ariaLabel="Position risk in USDT"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onCommit={(next) => {
            setDraftValue(String(next));
            commitValue(String(next));
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
          }}
          className="w-16 border border-(--tsh-border) bg-(--tsh-canvas) px-1 py-0.5 text-[11px] text-(--tsh-text-primary) outline-none"
        />
      </label>

      {stats.riskUsd !== defaultRiskUsd && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleSetDefault}
          title="Save as default risk for new positions"
          className="cursor-pointer border border-(--tsh-border) bg-(--tsh-subtle) px-1.5 py-0.5 text-[10px] text-(--tsh-text-secondary) transition-colors hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
        >
          Def
        </button>
      )}

      {drawing.riskUsd !== undefined && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleReset}
          title={`Reset to default ($${defaultRiskUsd})`}
          className="cursor-pointer border border-(--tsh-border) bg-transparent px-1.5 py-0.5 text-[10px] text-(--tsh-text-muted) transition-colors hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
        >
          Rst
        </button>
      )}

      <span className="h-3 w-px bg-(--tsh-border)" />

      <span className="text-(--tsh-text-secondary)">
        {stats.rr.toFixed(2)}R
      </span>
      <span className="text-(--tsh-text-secondary)">
        Size {formatCompactUsdt(stats.notionalUsdt)} (
        {formatPositionQty(stats.qty)})
      </span>
      <span style={{ color: dirColor }}>
        TP {formatCompactUsdt(stats.profitUsd, true)}
      </span>

      <span className="h-3 w-px bg-(--tsh-border)" />

      <ColorPicker
        ariaLabel="Position color"
        title="Entry line color"
        value={drawing.color ?? (uiMode === "light" ? "#111113" : "#f4f4f5")}
        onChange={(next) => updateDrawingColor(symbol, drawing.id, next)}
        triggerClassName="flex h-4 w-4 cursor-pointer items-center justify-center border border-(--tsh-border) p-0"
      />

      {drawing.color && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => updateDrawingColor(symbol, drawing.id, null)}
          title="Reset color"
          className="cursor-pointer border border-(--tsh-border) bg-transparent px-1 py-0.5 text-[10px] text-(--tsh-text-muted) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
        >
          Rst
        </button>
      )}

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => updateDrawingExtend(symbol, drawing.id, !drawing.extend)}
        aria-pressed={Boolean(drawing.extend)}
        className={`cursor-pointer border border-(--tsh-border) px-1.5 py-0.5 text-[10px] transition-colors ${
          drawing.extend
            ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
            : "bg-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
        }`}
      >
        Extend
      </button>
    </div>,
    document.body,
  );
}

function isExtendableDrawingType(type: Drawing["type"]): boolean {
  return (
    type === "trendline" ||
    type === "rectangle" ||
    type === "fib_retracement" ||
    type === "price_range" ||
    type === "long_position" ||
    type === "short_position"
  );
}

function DrawingStyleBar({
  chart,
  symbol,
  drawing,
  uiMode,
}: {
  chart: IChartApi;
  symbol: string;
  drawing: Drawing;
  uiMode: "dark" | "light";
}) {
  const [anchor, setAnchor] = useState<{
    left: number;
    top: number;
    maxWidth: number;
  } | null>(null);

  useLayoutEffect(() => {
    let chartEl: HTMLElement | null = null;
    try {
      chartEl = chart.chartElement();
    } catch {
      return;
    }

    const measure = () => {
      if (!chartEl) return;
      const rect = chartEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        setAnchor(null);
        return;
      }
      const plotW = chart.paneSize().width;
      const effectiveW = plotW > 0 ? Math.min(plotW, rect.width) : rect.width;
      setAnchor({
        left: rect.left + effectiveW / 2,
        top: rect.top + 8,
        maxWidth: Math.max(180, effectiveW - 16),
      });
    };

    measure();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    ro?.observe(chartEl);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);

    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [chart, drawing.id]);

  if (typeof document === "undefined" || !anchor) return null;

  const defaultHex = uiMode === "light" ? "#b45309" : "#d97706";
  const canExtend = isExtendableDrawingType(drawing.type);

  return createPortal(
    <div
      data-drawing-style-bar
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        left: anchor.left,
        top: anchor.top,
        maxWidth: anchor.maxWidth,
        transform: "translateX(-50%)",
      }}
      className="fixed z-20 flex flex-wrap items-center gap-2 border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-[11px] font-mono text-(--tsh-text-primary) select-none"
    >
      <div className="flex items-center gap-1.5" title="Drawing color">
        <ColorPicker
          ariaLabel="Drawing color"
          title="Drawing color"
          value={drawing.color ?? defaultHex}
          onChange={(next) => updateDrawingColor(symbol, drawing.id, next)}
          triggerClassName="flex h-4 w-4 cursor-pointer items-center justify-center border border-(--tsh-border) p-0"
        />
        <span className="text-[10px] text-(--tsh-text-secondary)">Color</span>
      </div>

      {drawing.color && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => updateDrawingColor(symbol, drawing.id, null)}
          title="Reset color"
          className="cursor-pointer border border-(--tsh-border) bg-transparent px-1.5 py-0.5 text-[10px] text-(--tsh-text-muted) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
        >
          Rst
        </button>
      )}

      {canExtend && (
        <>
          <span className="h-3 w-px bg-(--tsh-border)" />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => updateDrawingExtend(symbol, drawing.id, !drawing.extend)}
            aria-pressed={Boolean(drawing.extend)}
            className={`cursor-pointer border border-(--tsh-border) px-1.5 py-0.5 text-[10px] transition-colors ${
              drawing.extend
                ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                : "bg-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
            }`}
          >
            Extend
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}

export function DrawingLayer({
  isActivePane,
  onActivatePane,
}: DrawingLayerProps) {
  const { chart, candleSeries, paneId, symbol, timeframe, theme } =
    useChartContext();
  const store = useDrawingsStore();

  const drawings = store.bySymbol[symbol] ?? EMPTY_DRAWINGS;
  const selectedId = store.selectedByPane[paneId] ?? null;

  const rangeProfiles = useRangeProfiles(symbol, drawings, candleSeries);

  const primitiveRef = useRef<DrawingsPrimitive | null>(null);
  const profilePrimitiveRef = useRef<ProfilePrimitive | null>(null);
  const draftRef = useRef<DrawingDraft | null>(null);
  const hoverRef = useRef<DrawingHoverState | null>(null);
  const snapMarkerRef = useRef<DrawingPoint | null>(null);
  const dragRef = useRef<ActiveDragSession | null>(null);
  const blockNextMouseDownRef = useRef(false);
  const shiftPressedRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const [touchModeActive, setTouchModeActive] = useState(false);
  const [touchActivePointY, setTouchActivePointY] = useState<number | null>(
    null,
  );
  const touchModeRef = useRef(false);
  const touchActivePointersRef = useRef<Set<number>>(new Set());
  const touchTargetRef = useRef<{
    drawingId: string;
    mode: "node" | "body";
    handleIndex: number | null;
  } | null>(null);
  const touchCursorRef = useRef<{ x: number; y: number } | null>(null);
  const touchGrabTimerRef = useRef<number | null>(null);
  const touchPendingRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    grabbed: boolean;
    hit: DrawingHit | null;
  } | null>(null);
  const touchDragRef = useRef<{
    symbol: string;
    drawingId: string;
    mode: "node" | "body";
    handleIndex: number | null;
    initialDrawing: Drawing;
    preDragSnapshot: Drawing[];
    startAnchor: DrawingPoint;
    virtualX: number;
    virtualY: number;
    hasMoved: boolean;
  } | null>(null);

  const latestRef = useRef({
    paneId,
    symbol,
    timeframe,
    theme,
    defaultRiskUsd: store.defaultRiskUsd,
    drawings,
    selectedId,
    activeTool: store.activeTool,
    magnetEnabled: store.magnetEnabled,
    isActivePane,
    onActivatePane,
  });

  latestRef.current = {
    paneId,
    symbol,
    timeframe,
    theme,
    defaultRiskUsd: store.defaultRiskUsd,
    drawings,
    selectedId,
    activeTool: store.activeTool,
    magnetEnabled: store.magnetEnabled,
    isActivePane,
    onActivatePane,
  };

  useEffect(() => {
    if (!chart || !isActivePane) return;
    let chartEl: HTMLElement;
    try {
      chartEl = chart.chartElement();
    } catch {
      return;
    }
    const toolActive = store.activeTool !== "select";
    const hasSelection = selectedId !== null;
    if (toolActive) chartEl.dataset.drawingToolActive = "true";
    else delete chartEl.dataset.drawingToolActive;
    if (hasSelection) chartEl.dataset.drawingSelected = "true";
    else delete chartEl.dataset.drawingSelected;

    const prevTouchAction = chartEl.style.touchAction;
    if (toolActive || hasSelection) {
      chartEl.style.touchAction = "none";
    }
    return () => {
      delete chartEl.dataset.drawingToolActive;
      delete chartEl.dataset.drawingSelected;
      if (toolActive || hasSelection) {
        chartEl.style.touchAction = prevTouchAction;
      }
    };
  }, [chart, isActivePane, store.activeTool, selectedId]);

  useEffect(() => {
    if (!chart || !candleSeries) return;

    const primitive = new DrawingsPrimitive(
      latestRef.current.timeframe,
      latestRef.current.theme,
    );
    const profilePrimitive = new ProfilePrimitive(
      latestRef.current.timeframe,
      latestRef.current.theme,
    );
    primitiveRef.current = primitive;
    profilePrimitiveRef.current = profilePrimitive;

    primitive.setState({
      timeframe: latestRef.current.timeframe,
      theme: latestRef.current.theme,
      defaultRiskUsd: latestRef.current.defaultRiskUsd,
      drawings: latestRef.current.drawings,
      selectedId: latestRef.current.selectedId,
      hover: hoverRef.current,
      draft: draftRef.current,
      snapMarker: snapMarkerRef.current,
    });
    profilePrimitive.setState({
      timeframe: latestRef.current.timeframe,
      theme: latestRef.current.theme,
      drawings: latestRef.current.drawings,
      profilesById: {},
      loadingIds: {},
      selectedId: latestRef.current.selectedId,
      hover: hoverRef.current,
    });

    const detach = attachChartPrimitive(candleSeries, primitive);
    const detachProfile = attachChartPrimitive(candleSeries, profilePrimitive);

    return () => {
      if (dragRef.current) {
        const drag = dragRef.current;
        restoreDrawingsSnapshot(drag.symbol, drag.preDragSnapshot);
        setChartInteractionLocked(drag.chart, false);
        dragRef.current = null;
      }
      primitiveRef.current = null;
      profilePrimitiveRef.current = null;
      detachProfile();
      detach();
    };
  }, [chart, candleSeries]);

  useEffect(() => {
    primitiveRef.current?.setState({
      timeframe,
      theme,
      defaultRiskUsd: store.defaultRiskUsd,
      drawings,
      selectedId,
      hover: hoverRef.current,
      draft: draftRef.current,
      snapMarker: snapMarkerRef.current,
    });
  }, [timeframe, theme, store.defaultRiskUsd, drawings, selectedId]);

  useEffect(() => {
    profilePrimitiveRef.current?.setState({
      timeframe,
      theme,
      drawings,
      profilesById: rangeProfiles.byId,
      loadingIds: rangeProfiles.loadingIds,
      selectedId,
      hover: hoverRef.current,
    });
  }, [timeframe, theme, drawings, rangeProfiles, selectedId]);

  useEffect(() => {
    if (store.activeTool === "select") {
      draftRef.current = null;
      snapMarkerRef.current = null;
      touchCursorRef.current = null;
      primitiveRef.current?.setDraft(null);
      primitiveRef.current?.setSnapMarker(null);
    }
    if (!chart) return;
    try {
      chart.chartElement().style.cursor =
        store.activeTool === "select" ? "" : "crosshair";
    } catch {
      // Ignore disposed chart
    }
  }, [store.activeTool, chart]);

  useEffect(() => {
    if (!chart) return;
    let chartEl: HTMLElement;
    try {
      chartEl = chart.chartElement();
    } catch {
      return;
    }
    const active =
      touchModeActive && (selectedId !== null || store.activeTool !== "select");
    if (active) {
      chartEl.dataset.drawingInteraction = "active";
      setTouchPanLocked(chart, true);
    } else {
      delete chartEl.dataset.drawingInteraction;
      setTouchPanLocked(chart, false);
      if (touchModeRef.current && !dragRef.current && !touchDragRef.current) {
        clearChartCrosshair(chart);
      }
      if (selectedId === null) {
        touchTargetRef.current = null;
        setTouchActivePointY(null);
      }
    }
    return () => {
      try {
        delete chart.chartElement().dataset.drawingInteraction;
      } catch {
        // Ignore disposed chart
      }
    };
  }, [chart, touchModeActive, selectedId, store.activeTool]);

  useEffect(() => {
    const activeTouchPointers = touchActivePointersRef.current;
    return () => {
      if (dragRef.current) {
        const drag = dragRef.current;
        restoreDrawingsSnapshot(drag.symbol, drag.preDragSnapshot);
        setChartInteractionLocked(drag.chart, false);
        dragRef.current = null;
      }
      if (touchDragRef.current) {
        const tDrag = touchDragRef.current;
        restoreDrawingsSnapshot(tDrag.symbol, tDrag.preDragSnapshot);
        touchDragRef.current = null;
      }
      if (touchGrabTimerRef.current !== null) {
        window.clearTimeout(touchGrabTimerRef.current);
        touchGrabTimerRef.current = null;
      }
      touchPendingRef.current = null;
      touchTargetRef.current = null;
      touchCursorRef.current = null;
      activeTouchPointers.clear();
      draftRef.current = null;
      hoverRef.current = null;
      snapMarkerRef.current = null;
      lastPointerRef.current = null;
      setSelectedDrawingForPane(paneId, null);
      primitiveRef.current?.setDraft(null);
      primitiveRef.current?.setHover(null);
      primitiveRef.current?.setSnapMarker(null);
      profilePrimitiveRef.current?.setHover(null);
    };
  }, [paneId, symbol]);

  useEffect(() => {
    if (!chart || !candleSeries) return;

    const chartEl = chart.chartElement();

    const getLocalCoords = (clientX: number, clientY: number) => {
      const rect = chartEl.getBoundingClientRect();
      return {
        x: clientX - rect.left,
        y: clientY - rect.top,
      };
    };

    const setCursor = (cursor: string) => {
      chartEl.style.cursor = cursor;
    };

    const applyDragAt = (x: number, y: number, shiftKey: boolean) => {
      const drag = dragRef.current;
      const primitive = primitiveRef.current;
      if (!drag || !primitive) return;

      const mapper = primitive.getCoordMapper();
      if (!mapper) return;

      const useMagnet =
        drag.mode === "node" && !shiftKey
          ? latestRef.current.magnetEnabled
          : false;
      const nextPoint = mapper.pointFromXY(x, y, useMagnet);
      if (!nextPoint) return;

      const updated =
        drag.mode === "node" && drag.handleIndex !== null
          ? applyNodeDrag(
              drag.initialDrawing,
              drag.handleIndex,
              nextPoint,
              shiftKey,
              mapper,
            )
          : applyBodyDrag(
              drag.initialDrawing,
              drag.startAnchor,
              nextPoint,
              mapper,
              shiftKey,
            );

      drag.hasMoved = !drawingsPointsEqual(drag.initialDrawing, updated);
      updateDrawingLive(drag.symbol, updated);
    };

    const applyDraftAt = (x: number, y: number, shiftKey: boolean) => {
      const primitive = primitiveRef.current;
      const draft = draftRef.current;
      if (!primitive || !draft) return;

      const cur = latestRef.current;
      if (draft.type !== cur.activeTool) return;

      const mapper = primitive.getCoordMapper();
      if (!mapper) return;

      const useMagnet = !shiftKey && cur.magnetEnabled;
      const rawPt = mapper.pointFromXY(x, y, useMagnet);
      if (!rawPt) return;

      const nextPt = applyDraftPointConstraint(
        draft.type,
        draft.p1,
        rawPt,
        shiftKey,
        mapper,
      );
      draftRef.current = { ...draft, p2: nextPt };
      primitive.setDraft(draftRef.current);
      const nextSnap = useMagnet ? nextPt : null;
      snapMarkerRef.current = nextSnap;
      primitive.setSnapMarker(nextSnap);
    };

    const finishDrag = (commit: boolean) => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerUp);
      window.removeEventListener("pointercancel", handleWindowPointerCancel);
      setChartInteractionLocked(drag.chart, false);
      setCursor(latestRef.current.activeTool === "select" ? "" : "crosshair");

      if (commit && drag.hasMoved) {
        commitDrawingDrag(drag.symbol, drag.preDragSnapshot);
        triggerTactile("drop");
      } else if (!commit || !drag.hasMoved) {
        restoreDrawingsSnapshot(drag.symbol, drag.preDragSnapshot);
      }
    };

    const handleWindowPointerMove = (event: PointerEvent) => {
      shiftPressedRef.current = event.shiftKey;
      const { x, y } = getLocalCoords(event.clientX, event.clientY);
      lastPointerRef.current = { x, y };
      applyDragAt(x, y, event.shiftKey);
      const mapper = primitiveRef.current?.getCoordMapper();
      const price = mapper?.priceFromY(y) ?? null;
      const logical = mapper?.xToLogical(x) ?? null;
      const time =
        logical !== null ? (mapper?.logicalToTime(logical) ?? null) : null;
      if (price !== null && time !== null) {
        chart.setCrosshairPosition(price, time as Time, candleSeries);
      }
    };

    const handleWindowPointerUp = () => {
      finishDrag(true);
    };

    const handleWindowPointerCancel = () => {
      finishDrag(false);
    };

    let touchDraftPointerId: number | null = null;
    let touchDraftStart: { x: number; y: number } | null = null;

    const finishTouchDraft = (clientX: number, clientY: number) => {
      const activePointer = touchDraftPointerId;
      const start = touchDraftStart;
      touchDraftPointerId = null;
      touchDraftStart = null;
      window.removeEventListener("pointermove", handleTouchDraftMove);
      window.removeEventListener("pointerup", handleTouchDraftUp);
      window.removeEventListener("pointercancel", handleTouchDraftCancel);
      window.removeEventListener("pointermove", handleTouchWindowMove);
      window.removeEventListener("pointerup", handleTouchWindowUp);
      window.removeEventListener("pointercancel", handleTouchWindowCancel);
      setChartInteractionLocked(chart, false);
      if (activePointer === null || !start) return;

      const draft = draftRef.current;
      const primitive = primitiveRef.current;
      const cur = latestRef.current;
      if (!draft || !primitive) return;

      const { x, y } = getLocalCoords(clientX, clientY);
      if (Math.hypot(x - start.x, y - start.y) < 12) return;

      const mapper = primitive.getCoordMapper();
      if (!mapper) return;
      const rawPt = mapper.pointFromXY(x, y, cur.magnetEnabled);
      if (!rawPt) return;

      const endPt = applyDraftPointConstraint(
        draft.type,
        draft.p1,
        rawPt,
        false,
        mapper,
      );
      if (
        draft.type === "frvp" &&
        Math.floor(draft.p1.time) === Math.floor(endPt.time)
      ) {
        return;
      }

      const created =
        draft.type === "frvp"
          ? createFrvpDrawing(draft.p1, endPt)
          : createDrawing(draft.type, draft.p1, endPt);
      draftRef.current = null;
      snapMarkerRef.current = null;
      primitive.setDraft(null);
      primitive.setSnapMarker(null);
      addDrawing(cur.symbol, created);
      setSelectedDrawingForPane(cur.paneId, created.id);
      setActiveDrawingTool("select");
    };

    const handleTouchDraftMove = (event: PointerEvent) => {
      if (event.pointerId !== touchDraftPointerId) return;
      const { x, y } = getLocalCoords(event.clientX, event.clientY);
      lastPointerRef.current = { x, y };
      applyDraftAt(x, y, false);
      const mapper = primitiveRef.current?.getCoordMapper();
      const price = mapper?.priceFromY(y) ?? null;
      const logical = mapper?.xToLogical(x) ?? null;
      const time = logical !== null ? mapper?.logicalToTime(logical) ?? null : null;
      if (price !== null && time !== null) {
        chart.setCrosshairPosition(price, time as Time, candleSeries);
      }
    };

    const handleTouchDraftUp = (event: PointerEvent) => {
      if (event.pointerId !== touchDraftPointerId) return;
      finishTouchDraft(event.clientX, event.clientY);
    };

    const handleTouchDraftCancel = (event: PointerEvent) => {
      if (event.pointerId !== touchDraftPointerId) return;
      touchDraftPointerId = null;
      touchDraftStart = null;
      window.removeEventListener("pointermove", handleTouchDraftMove);
      window.removeEventListener("pointerup", handleTouchDraftUp);
      window.removeEventListener("pointercancel", handleTouchDraftCancel);
      setChartInteractionLocked(chart, false);
    };

    const updateTouchActiveY = (y: number | null) => {
      setTouchActivePointY((prev) => {
        if (prev === null || y === null) return y;
        return Math.abs(prev - y) >= 12 ? y : prev;
      });
    };

    const syncTouchCrosshair = (
      x: number,
      y: number,
      useMagnet: boolean,
      showSnapMarker: boolean,
    ): DrawingPoint | null => {
      const primitive = primitiveRef.current;
      const mapper = primitive?.getCoordMapper();
      if (!primitive || !mapper) return null;
      const pt = mapper.pointFromXY(x, y, useMagnet);
      if (!pt) return null;
      setChartCrosshairAtPoint(chart, candleSeries, pt);
      if (showSnapMarker) {
        const nextSnap = useMagnet ? pt : null;
        snapMarkerRef.current = nextSnap;
        primitive.setSnapMarker(nextSnap);
      }
      const screen = mapper.toScreen(pt);
      updateTouchActiveY(screen ? screen.y : y);
      return pt;
    };

    const finishTouchDrag = (commit: boolean) => {
      const tDrag = touchDragRef.current;
      if (!tDrag) return;
      touchDragRef.current = null;
      if (commit && tDrag.hasMoved) {
        commitDrawingDrag(tDrag.symbol, tDrag.preDragSnapshot);
        triggerTactile("drop");
      } else {
        restoreDrawingsSnapshot(tDrag.symbol, tDrag.preDragSnapshot);
      }
    };

    const cancelTouchGrabTimer = () => {
      if (touchGrabTimerRef.current !== null) {
        window.clearTimeout(touchGrabTimerRef.current);
        touchGrabTimerRef.current = null;
      }
    };

    const beginTouchRelativeDrag = (
      startX: number,
      startY: number,
      hitOverride?: DrawingHit | null,
    ): boolean => {
      const cur = latestRef.current;
      const primitive = primitiveRef.current;
      const targetId = hitOverride?.drawingId ?? cur.selectedId;
      if (!primitive || !targetId) return false;
      const targetDrawing = cur.drawings.find((d) => d.id === targetId);
      if (!targetDrawing || targetDrawing.locked) return false;

      const mapper = primitive.getCoordMapper();
      if (!mapper) return false;
      const plot = getPlotSize(chart);

      const savedTarget = hitOverride
        ? {
            drawingId: hitOverride.drawingId,
            mode: (hitOverride.handleIndex !== null ? "node" : "body") as
              | "node"
              | "body",
            handleIndex: hitOverride.handleIndex,
          }
        : touchTargetRef.current &&
            touchTargetRef.current.drawingId === targetDrawing.id
          ? touchTargetRef.current
          : { drawingId: targetDrawing.id, mode: "body" as const, handleIndex: null };

      touchTargetRef.current = savedTarget;

      const activeScreen =
        savedTarget.mode === "node"
          ? getActiveDrawingScreenPoint(
              targetDrawing,
              savedTarget.handleIndex,
              mapper,
              plot.height,
            )
          : { x: startX, y: startY };
      const virtualStart = activeScreen ?? { x: startX, y: startY };
      const startAnchor = mapper.pointFromXY(
        virtualStart.x,
        virtualStart.y,
        false,
      );
      if (!startAnchor) return false;

      const preDragSnapshot = cloneDrawingsList(
        getDrawingsForSymbol(cur.symbol),
      );
      touchDragRef.current = {
        symbol: cur.symbol,
        drawingId: targetDrawing.id,
        mode: savedTarget.mode,
        handleIndex: savedTarget.handleIndex,
        initialDrawing: cloneDrawingsList([targetDrawing])[0],
        preDragSnapshot,
        startAnchor,
        virtualX: virtualStart.x,
        virtualY: virtualStart.y,
        hasMoved: false,
      };
      return true;
    };

    const handleTouchPointTap = (x: number, y: number, hit: DrawingHit | null) => {
      const cur = latestRef.current;
      const primitive = primitiveRef.current;
      if (!primitive) return;
      const mapper = primitive.getCoordMapper();
      if (!mapper) return;
      const plot = getPlotSize(chart);

      if (cur.activeTool !== "select") {
        const cursor = touchCursorRef.current ?? { x, y };
        const useMagnet = cur.magnetEnabled;
        const rawPt = mapper.pointFromXY(cursor.x, cursor.y, useMagnet);
        if (!rawPt) return;

        cur.onActivatePane();

        if (cur.activeTool === "horizontal_ray") {
          const created = createDrawing("horizontal_ray", rawPt);
          addDrawing(cur.symbol, created);
          setSelectedDrawingForPane(cur.paneId, created.id);
          touchTargetRef.current = {
            drawingId: created.id,
            mode: "node",
            handleIndex: 0,
          };
          snapMarkerRef.current = null;
          primitive.setSnapMarker(null);
          touchCursorRef.current = null;
          setActiveDrawingTool("select");
          return;
        }

        if (isPositionDrawingType(cur.activeTool)) {
          const pts = createPositionPoints(
            cur.activeTool,
            rawPt,
            mapper,
            plot.height,
          );
          if (!pts) return;
          const created = createPositionDrawing(
            cur.activeTool,
            pts[0],
            pts[1],
            pts[2],
          );
          addDrawing(cur.symbol, created);
          setSelectedDrawingForPane(cur.paneId, created.id);
          touchTargetRef.current = {
            drawingId: created.id,
            mode: "body",
            handleIndex: null,
          };
          snapMarkerRef.current = null;
          primitive.setSnapMarker(null);
          touchCursorRef.current = null;
          setActiveDrawingTool("select");
          return;
        }

        if (cur.activeTool === "avp") {
          const created = createAvpDrawing(rawPt);
          addDrawing(cur.symbol, created);
          setSelectedDrawingForPane(cur.paneId, created.id);
          touchTargetRef.current = {
            drawingId: created.id,
            mode: "node",
            handleIndex: 0,
          };
          snapMarkerRef.current = null;
          primitive.setSnapMarker(null);
          touchCursorRef.current = null;
          setActiveDrawingTool("select");
          return;
        }

        const existingDraft = draftRef.current;
        if (!existingDraft || existingDraft.type !== cur.activeTool) {
          const nextDraft: DrawingDraft = {
            type: cur.activeTool,
            p1: rawPt,
            p2: rawPt,
          };
          draftRef.current = nextDraft;
          primitive.setDraft(nextDraft);
          touchCursorRef.current = cursor;
          setChartCrosshairAtPoint(chart, candleSeries, rawPt);
          return;
        }

        const endPt = applyDraftPointConstraint(
          existingDraft.type,
          existingDraft.p1,
          rawPt,
          false,
          mapper,
        );
        if (
          existingDraft.type === "frvp" &&
          Math.floor(existingDraft.p1.time) === Math.floor(endPt.time)
        ) {
          return;
        }
        const created =
          existingDraft.type === "frvp"
            ? createFrvpDrawing(existingDraft.p1, endPt)
            : createDrawing(existingDraft.type, existingDraft.p1, endPt);
        draftRef.current = null;
        snapMarkerRef.current = null;
        touchCursorRef.current = null;
        primitive.setDraft(null);
        primitive.setSnapMarker(null);
        addDrawing(cur.symbol, created);
        setSelectedDrawingForPane(cur.paneId, created.id);
        touchTargetRef.current = {
          drawingId: created.id,
          mode: "body",
          handleIndex: null,
        };
        setActiveDrawingTool("select");
        clearChartCrosshair(chart);
        return;
      }

      if (!hit) {
        if (cur.selectedId !== null) {
          setSelectedDrawingForPane(cur.paneId, null);
          touchTargetRef.current = null;
          setTouchActivePointY(null);
          clearChartCrosshair(chart);
        }
        return;
      }

      const targetDrawing = cur.drawings.find((d) => d.id === hit.drawingId);
      if (!targetDrawing) return;

      cur.onActivatePane();
      setSelectedDrawingForPane(cur.paneId, hit.drawingId);
      touchTargetRef.current = {
        drawingId: hit.drawingId,
        mode: hit.handleIndex !== null ? "node" : "body",
        handleIndex: hit.handleIndex,
      };

      const activeScreen = getActiveDrawingScreenPoint(
        targetDrawing,
        hit.handleIndex,
        mapper,
        plot.height,
      );
      if (activeScreen) {
        updateTouchActiveY(activeScreen.y);
      }
      if (hit.handleIndex !== null) {
        const activePt = resolveDrawingHandlePoint(
          targetDrawing,
          hit.handleIndex,
          mapper,
          plot.height,
        );
        if (activePt) {
          setChartCrosshairAtPoint(chart, candleSeries, activePt);
        }
      }
    };

    const handleTouchWindowMove = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      if (touchActivePointersRef.current.size >= 2) {
        cancelTouchGrabTimer();
        touchPendingRef.current = null;
        finishTouchDrag(false);
        return;
      }

      const pending = touchPendingRef.current;
      if (!pending || event.pointerId !== pending.pointerId) return;

      const { x, y } = getLocalCoords(event.clientX, event.clientY);
      const dx = x - pending.lastX;
      const dy = y - pending.lastY;
      pending.lastX = x;
      pending.lastY = y;

      const cur = latestRef.current;
      const plot = getPlotSize(chart);

      if (!pending.moved) {
        if (Math.hypot(x - pending.startX, y - pending.startY) < TOUCH_TAP_SLOP_PX) {
          return;
        }
        cancelTouchGrabTimer();
        pending.moved = true;
        if (cur.activeTool === "select") {
          if (pending.grabbed && pending.hit) {
            beginTouchRelativeDrag(pending.startX, pending.startY, pending.hit);
          } else if (cur.selectedId !== null) {
            beginTouchRelativeDrag(pending.startX, pending.startY, pending.hit);
          }
        }
      }

      if (cur.activeTool !== "select") {
        const base = touchCursorRef.current ?? {
          x: pending.startX,
          y: pending.startY,
        };
        const nextCursor = clampToPlot(base.x + dx, base.y + dy, plot.width, plot.height);
        touchCursorRef.current = nextCursor;

        if (draftRef.current && draftRef.current.type === cur.activeTool) {
          applyDraftAt(nextCursor.x, nextCursor.y, false);
          if (draftRef.current) {
            setChartCrosshairAtPoint(chart, candleSeries, draftRef.current.p2);
            const mapper = primitiveRef.current?.getCoordMapper();
            const s = mapper?.toScreen(draftRef.current.p2);
            updateTouchActiveY(s ? s.y : nextCursor.y);
          }
        } else {
          syncTouchCrosshair(nextCursor.x, nextCursor.y, cur.magnetEnabled, true);
        }
        return;
      }

      const tDrag = touchDragRef.current;
      if (!tDrag) return;
      const primitive = primitiveRef.current;
      const mapper = primitive?.getCoordMapper();
      if (!primitive || !mapper) return;

      const nextVirtual = clampToPlot(
        tDrag.virtualX + dx,
        tDrag.virtualY + dy,
        plot.width,
        plot.height,
      );
      tDrag.virtualX = nextVirtual.x;
      tDrag.virtualY = nextVirtual.y;

      const useMagnet = tDrag.mode === "node" && cur.magnetEnabled;
      const nextPt = mapper.pointFromXY(nextVirtual.x, nextVirtual.y, useMagnet);
      if (!nextPt) return;

      const updated =
        tDrag.mode === "node" && tDrag.handleIndex !== null
          ? applyNodeDrag(
              tDrag.initialDrawing,
              tDrag.handleIndex,
              nextPt,
              false,
              mapper,
            )
          : applyBodyDrag(
              tDrag.initialDrawing,
              tDrag.startAnchor,
              nextPt,
              mapper,
              false,
            );

      tDrag.hasMoved = !drawingsPointsEqual(tDrag.initialDrawing, updated);
      updateDrawingLive(tDrag.symbol, updated);

      const activePt =
        tDrag.mode === "node" && tDrag.handleIndex !== null
          ? resolveDrawingHandlePoint(
              updated,
              tDrag.handleIndex,
              mapper,
              plot.height,
            )
          : nextPt;
      if (activePt) {
        setChartCrosshairAtPoint(chart, candleSeries, activePt);
      }
      if (useMagnet) {
        snapMarkerRef.current = nextPt;
        primitive.setSnapMarker(nextPt);
      } else if (snapMarkerRef.current !== null) {
        snapMarkerRef.current = null;
        primitive.setSnapMarker(null);
      }
      const activeScreen = getActiveDrawingScreenPoint(
        updated,
        tDrag.mode === "node" ? tDrag.handleIndex : null,
        mapper,
        plot.height,
      );
      updateTouchActiveY(activeScreen ? activeScreen.y : nextVirtual.y);
    };

    const handleTouchWindowUp = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      touchActivePointersRef.current.delete(event.pointerId);

      const pending = touchPendingRef.current;
      if (!pending || event.pointerId !== pending.pointerId) return;
      cancelTouchGrabTimer();
      touchPendingRef.current = null;

      window.removeEventListener("pointermove", handleTouchWindowMove);
      window.removeEventListener("pointerup", handleTouchWindowUp);
      window.removeEventListener("pointercancel", handleTouchWindowCancel);

      if (touchDragRef.current) {
        finishTouchDrag(true);
        snapMarkerRef.current = null;
        primitiveRef.current?.setSnapMarker(null);
        return;
      }

      if (!pending.moved) {
        handleTouchPointTap(pending.startX, pending.startY, pending.hit);
      }
    };

    const handleTouchWindowCancel = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      touchActivePointersRef.current.delete(event.pointerId);
      const pending = touchPendingRef.current;
      if (pending && event.pointerId !== pending.pointerId) return;
      cancelTouchGrabTimer();
      touchPendingRef.current = null;
      finishTouchDrag(false);
      window.removeEventListener("pointermove", handleTouchWindowMove);
      window.removeEventListener("pointerup", handleTouchWindowUp);
      window.removeEventListener("pointercancel", handleTouchWindowCancel);
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (isAlertPlacementBlocking()) return;
      if (event.button !== 0 && event.pointerType !== "touch") return;
      const isTouch = event.pointerType === "touch";

      if (isTouch) {
        if (!touchModeRef.current) {
          touchModeRef.current = true;
          setTouchModeActive(true);
        }
        // While MT5 relative CROSS mode is active, ChartCanvas owns touch drags.
        if (chartEl.dataset.touchCross === "active") return;

        touchActivePointersRef.current.add(event.pointerId);
        // Second finger down = pinch zoom takes immediate priority.
        if (touchActivePointersRef.current.size >= 2) {
          touchPendingRef.current = null;
          finishTouchDrag(false);
          return;
        }

        const primitive = primitiveRef.current;
        if (!primitive) return;
        const { x, y } = getLocalCoords(event.clientX, event.clientY);
        const plot = getPlotSize(chart);
        if (!isInsidePlot(x, y, plot)) {
          touchActivePointersRef.current.delete(event.pointerId);
          return;
        }
        const mapper = primitive.getCoordMapper();
        if (!mapper) return;

        const cur = latestRef.current;
        const hit =
          cur.activeTool === "select"
            ? hitTestDrawings(
                x,
                y,
                cur.drawings,
                cur.selectedId,
                mapper,
                plot.height,
                TOUCH_HIT_SCALE,
              )
            : null;

        if (cur.activeTool !== "select") {
          if (!touchCursorRef.current) {
            touchCursorRef.current = { x, y };
            syncTouchCrosshair(x, y, cur.magnetEnabled, true);
          }
          event.stopPropagation();
          event.preventDefault();
          blockNextMouseDownRef.current = true;
        } else if (cur.selectedId !== null) {
          if (hit) {
            touchTargetRef.current = {
              drawingId: hit.drawingId,
              mode: hit.handleIndex !== null ? "node" : "body",
              handleIndex: hit.handleIndex,
            };
          }
          event.stopPropagation();
          event.preventDefault();
          blockNextMouseDownRef.current = true;
        } else if (hit) {
          blockNextMouseDownRef.current = true;
        }

        cancelTouchGrabTimer();
        const pendingObj = {
          pointerId: event.pointerId,
          startX: x,
          startY: y,
          lastX: x,
          lastY: y,
          moved: false,
          grabbed: false,
          hit,
        };
        touchPendingRef.current = pendingObj;

        if (cur.activeTool === "select" && hit) {
          const hitDrawing = cur.drawings.find((d) => d.id === hit.drawingId);
          if (hitDrawing && !hitDrawing.locked) {
            touchGrabTimerRef.current = window.setTimeout(() => {
              touchGrabTimerRef.current = null;
              if (
                touchPendingRef.current !== pendingObj ||
                touchActivePointersRef.current.size !== 1 ||
                pendingObj.moved
              ) {
                return;
              }
              pendingObj.grabbed = true;
              cur.onActivatePane();
              setSelectedDrawingForPane(cur.paneId, hit.drawingId);
              touchTargetRef.current = {
                drawingId: hit.drawingId,
                mode: hit.handleIndex !== null ? "node" : "body",
                handleIndex: hit.handleIndex,
              };
              chartEl.dataset.drawingInteraction = "active";
              setTouchPanLocked(chart, true);
              const targetMapper = primitiveRef.current?.getCoordMapper();
              if (hit.handleIndex !== null && targetMapper) {
                const handlePt = resolveDrawingHandlePoint(
                  hitDrawing,
                  hit.handleIndex,
                  targetMapper,
                  getPlotSize(chart).height,
                );
                if (handlePt) {
                  setChartCrosshairAtPoint(chart, candleSeries, handlePt);
                }
              } else if (targetMapper) {
                const bodyPt = targetMapper.pointFromXY(x, y, false);
                if (bodyPt) {
                  setChartCrosshairAtPoint(chart, candleSeries, bodyPt);
                }
              }
              try {
                navigator.vibrate?.(12);
              } catch {
                // Ignore unsupported vibration
              }
            }, 220);
          }
        }

        window.addEventListener("pointermove", handleTouchWindowMove);
        window.addEventListener("pointerup", handleTouchWindowUp);
        window.addEventListener("pointercancel", handleTouchWindowCancel);
        return;
      }

      if (touchModeRef.current) {
        touchModeRef.current = false;
        setTouchModeActive(false);
      }
      shiftPressedRef.current = event.shiftKey;
      const primitive = primitiveRef.current;
      if (!primitive) return;

      const { x, y } = getLocalCoords(event.clientX, event.clientY);
      lastPointerRef.current = { x, y };
      const plot = getPlotSize(chart);
      if (!isInsidePlot(x, y, plot)) return;

      const mapper = primitive.getCoordMapper();
      if (!mapper) return;

      const cur = latestRef.current;

      if (cur.activeTool !== "select") {
        const useMagnet = !event.shiftKey && cur.magnetEnabled;
        const rawPt = mapper.pointFromXY(x, y, useMagnet);
        if (!rawPt) return;

        cur.onActivatePane();
        blockNextMouseDownRef.current = true;
        event.stopPropagation();
        event.preventDefault();

        if (cur.activeTool === "horizontal_ray") {
          const created = createDrawing("horizontal_ray", rawPt);
          addDrawing(cur.symbol, created);
          setSelectedDrawingForPane(cur.paneId, created.id);
          snapMarkerRef.current = null;
          primitive.setSnapMarker(null);
          setActiveDrawingTool("select");
          return;
        }

        if (isPositionDrawingType(cur.activeTool)) {
          const pts = createPositionPoints(
            cur.activeTool,
            rawPt,
            mapper,
            plot.height,
          );
          if (!pts) return;
          const created = createPositionDrawing(
            cur.activeTool,
            pts[0],
            pts[1],
            pts[2],
          );
          addDrawing(cur.symbol, created);
          setSelectedDrawingForPane(cur.paneId, created.id);
          snapMarkerRef.current = null;
          primitive.setSnapMarker(null);
          setActiveDrawingTool("select");
          return;
        }

        if (cur.activeTool === "avp") {
          const created = createAvpDrawing(rawPt);
          addDrawing(cur.symbol, created);
          setSelectedDrawingForPane(cur.paneId, created.id);
          snapMarkerRef.current = null;
          primitive.setSnapMarker(null);
          setActiveDrawingTool("select");
          return;
        }

        const existingDraft = draftRef.current;
        if (!existingDraft || existingDraft.type !== cur.activeTool) {
          const nextDraft: DrawingDraft = {
            type: cur.activeTool,
            p1: rawPt,
            p2: rawPt,
          };
          draftRef.current = nextDraft;
          primitive.setDraft(nextDraft);
          return;
        }

        const endPt = applyDraftPointConstraint(
          existingDraft.type,
          existingDraft.p1,
          rawPt,
          event.shiftKey,
          mapper,
        );
        const p1Screen = mapper.toScreen(existingDraft.p1);
        if (existingDraft.type === "frvp") {
          if (Math.floor(existingDraft.p1.time) === Math.floor(endPt.time)) {
            return;
          }
        } else {
          const sameSpot =
            existingDraft.p1.time === endPt.time &&
            existingDraft.p1.price === endPt.price;
          const tooClose =
            p1Screen !== null && Math.hypot(x - p1Screen.x, y - p1Screen.y) < 3;
          if (sameSpot && tooClose) return;
        }

        const created =
          existingDraft.type === "frvp"
            ? createFrvpDrawing(existingDraft.p1, endPt)
            : createDrawing(existingDraft.type, existingDraft.p1, endPt);
        draftRef.current = null;
        snapMarkerRef.current = null;
        primitive.setDraft(null);
        primitive.setSnapMarker(null);
        addDrawing(cur.symbol, created);
        setSelectedDrawingForPane(cur.paneId, created.id);
        setActiveDrawingTool("select");
        return;
      }

      const hit = hitTestDrawings(
        x,
        y,
        cur.drawings,
        cur.selectedId,
        mapper,
        plot.height,
        isTouch ? 2.2 : 1,
      );

      if (!hit) {
        if (cur.selectedId !== null) {
          setSelectedDrawingForPane(cur.paneId, null);
        }
        return;
      }

      const targetDrawing = cur.drawings.find((d) => d.id === hit.drawingId);
      if (!targetDrawing) return;

      const startAnchor = mapper.pointFromXY(x, y, false);
      if (!startAnchor) return;

      cur.onActivatePane();
      blockNextMouseDownRef.current = true;
      event.stopPropagation();
      event.preventDefault();

      setSelectedDrawingForPane(cur.paneId, hit.drawingId);

      const currentSymbolList = getDrawingsForSymbol(cur.symbol);
      const preDragSnapshot = cloneDrawingsList(currentSymbolList);

      dragRef.current = {
        chart,
        mode: hit.handleIndex !== null ? "node" : "body",
        symbol: cur.symbol,
        handleIndex: hit.handleIndex,
        initialDrawing: cloneDrawingsList([targetDrawing])[0],
        preDragSnapshot,
        startAnchor,
        hasMoved: false,
      };

      setChartInteractionLocked(chart, true);
      setCursor(
        hit.handleIndex !== null
          ? getHandleCursor(targetDrawing, hit.handleIndex)
          : "grabbing",
      );
      window.addEventListener("pointermove", handleWindowPointerMove);
      window.addEventListener("pointerup", handleWindowPointerUp);
      window.addEventListener("pointercancel", handleWindowPointerCancel);
    };

    const handleMouseDownCapture = (event: MouseEvent) => {
      if (isAlertPlacementBlocking()) return;
      if (!blockNextMouseDownRef.current) return;
      blockNextMouseDownRef.current = false;
      event.stopPropagation();
      event.preventDefault();
    };

    const handlePointerMove = (event: PointerEvent) => {
      shiftPressedRef.current = event.shiftKey;
      if (dragRef.current) return;
      const primitive = primitiveRef.current;
      if (!primitive) return;

      const { x, y } = getLocalCoords(event.clientX, event.clientY);
      lastPointerRef.current = { x, y };
      const plot = getPlotSize(chart);
      const cur = latestRef.current;

      if (!isInsidePlot(x, y, plot)) {
        if (hoverRef.current !== null) {
          hoverRef.current = null;
          primitive.setHover(null);
          profilePrimitiveRef.current?.setHover(null);
        }
        if (snapMarkerRef.current !== null) {
          snapMarkerRef.current = null;
          primitive.setSnapMarker(null);
        }
        return;
      }

      const mapper = primitive.getCoordMapper();
      if (!mapper) return;

      if (cur.activeTool !== "select") {
        if (draftRef.current && draftRef.current.type === cur.activeTool) {
          applyDraftAt(x, y, event.shiftKey);
        } else {
          const useMagnet = !event.shiftKey && cur.magnetEnabled;
          const pt = mapper.pointFromXY(x, y, useMagnet);
          const nextSnap = useMagnet && pt ? pt : null;
          snapMarkerRef.current = nextSnap;
          primitive.setSnapMarker(nextSnap);
        }
        setCursor("crosshair");
        return;
      }

      const hit = hitTestDrawings(
        x,
        y,
        cur.drawings,
        cur.selectedId,
        mapper,
        plot.height,
      );
      const prev = hoverRef.current;
      const changed =
        prev?.drawingId !== hit?.drawingId ||
        prev?.handleIndex !== hit?.handleIndex;

      if (changed) {
        hoverRef.current = hit;
        primitive.setHover(hit);
        profilePrimitiveRef.current?.setHover(hit);
      }

      if (!hit) {
        setCursor("");
      } else if (hit.handleIndex !== null) {
        const hitDrawing = cur.drawings.find((d) => d.id === hit.drawingId);
        setCursor(
          hitDrawing
            ? getHandleCursor(hitDrawing, hit.handleIndex)
            : "crosshair",
        );
      } else if (hit.drawingId === cur.selectedId) {
        setCursor("grab");
      } else {
        setCursor("pointer");
      }
    };

    const handlePointerLeave = () => {
      if (dragRef.current) return;
      lastPointerRef.current = null;
      if (hoverRef.current !== null) {
        hoverRef.current = null;
        primitiveRef.current?.setHover(null);
        profilePrimitiveRef.current?.setHover(null);
      }
      if (snapMarkerRef.current !== null) {
        snapMarkerRef.current = null;
        primitiveRef.current?.setSnapMarker(null);
      }
    };

    const syncShiftPreview = (shiftKey: boolean) => {
      shiftPressedRef.current = shiftKey;
      const last = lastPointerRef.current;
      if (!last) return;
      if (dragRef.current) {
        applyDragAt(last.x, last.y, shiftKey);
      } else if (draftRef.current) {
        applyDraftAt(last.x, last.y, shiftKey);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Shift") {
        syncShiftPreview(false);
      }
    };

    const handleWindowBlur = () => {
      shiftPressedRef.current = false;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Shift") {
        syncShiftPreview(true);
        return;
      }

      const cur = latestRef.current;
      if (!cur.isActivePane) return;
      if (isEditableTarget(event.target)) return;

      if (event.key === "Escape") {
        if (dragRef.current) {
          event.preventDefault();
          finishDrag(false);
          return;
        }
        if (draftRef.current) {
          event.preventDefault();
          draftRef.current = null;
          primitiveRef.current?.setDraft(null);
          return;
        }
        if (cur.activeTool !== "select") {
          event.preventDefault();
          setActiveDrawingTool("select");
          return;
        }
        if (hoverRef.current !== null) {
          hoverRef.current = null;
          primitiveRef.current?.setHover(null);
          profilePrimitiveRef.current?.setHover(null);
        }
        if (cur.selectedId !== null) {
          event.preventDefault();
          setSelectedDrawingForPane(cur.paneId, null);
        }
        return;
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        if (cur.selectedId) {
          event.preventDefault();
          deleteDrawing(cur.symbol, cur.selectedId);
          setSelectedDrawingForPane(cur.paneId, null);
        }
        return;
      }

      const mod = event.ctrlKey || event.metaKey;
      if (!mod || event.altKey) return;
      const key = event.key.toLowerCase();

      if (key === "z") {
        if (event.shiftKey) {
          if (redoDrawings(cur.symbol)) {
            event.preventDefault();
          }
        } else if (undoDrawings(cur.symbol)) {
          event.preventDefault();
        }
        return;
      }

      if (event.shiftKey) return;

      if (key === "y") {
        if (redoDrawings(cur.symbol)) {
          event.preventDefault();
        }
        return;
      }

      if (key === "d") {
        if (!cur.selectedId) return;
        const target = cur.drawings.find((d) => d.id === cur.selectedId);
        const mapper = primitiveRef.current?.getCoordMapper();
        if (!target || !mapper) return;
        event.preventDefault();
        const plot = getPlotSize(chart);
        const duplicated = offsetDrawing(target, mapper, plot.height, 1);
        addDrawing(cur.symbol, duplicated);
        setSelectedDrawingForPane(cur.paneId, duplicated.id);
        return;
      }

      if (key === "c") {
        if (hasTextSelection() || !cur.selectedId) return;
        const target = cur.drawings.find((d) => d.id === cur.selectedId);
        if (!target) return;
        event.preventDefault();
        copyDrawingToClipboard(cur.symbol, target);
        return;
      }

      if (key === "v") {
        const entry = peekDrawingClipboard();
        if (!entry || entry.symbol !== cur.symbol) return;
        const mapper = primitiveRef.current?.getCoordMapper();
        if (!mapper) return;
        const consumed = consumeDrawingClipboardPasteStep();
        if (!consumed) return;
        event.preventDefault();
        const plot = getPlotSize(chart);
        const pasted = offsetDrawing(
          consumed.drawing,
          mapper,
          plot.height,
          consumed.step,
        );
        addDrawing(cur.symbol, pasted);
        setSelectedDrawingForPane(cur.paneId, pasted.id);
      }
    };

    const handleTouchCrossTap = (event: Event) => {
      if (isAlertPlacementBlocking()) return;
      const detail = (
        event as CustomEvent<{ x: number; y: number; grabLabel: string | null }>
      ).detail;
      if (!detail) return;
      const primitive = primitiveRef.current;
      if (!primitive) return;
      const mapper = primitive.getCoordMapper();
      if (!mapper) return;
      const cur = latestRef.current;

      // If already dragging a drawing via cross, drop/commit it
      if (dragRef.current) {
        finishDrag(true);
        detail.grabLabel = null;
        return;
      }

      const plot = getPlotSize(chart);
      if (cur.activeTool !== "select") {
        handleTouchPointTap(detail.x, detail.y, null);
        detail.grabLabel = draftRef.current ? "P2" : null;
        return;
      }

      const hit = hitTestDrawings(
        detail.x,
        detail.y,
        cur.drawings,
        cur.selectedId,
        mapper,
        plot.height,
        2.4,
      );
      if (!hit) {
        if (cur.selectedId !== null) {
          setSelectedDrawingForPane(cur.paneId, null);
        }
        detail.grabLabel = null;
        return;
      }

      const targetDrawing = cur.drawings.find((d) => d.id === hit.drawingId);
      if (!targetDrawing || targetDrawing.locked) {
        setSelectedDrawingForPane(cur.paneId, hit.drawingId);
        detail.grabLabel = targetDrawing?.locked ? "LOCKED" : null;
        return;
      }
      const startAnchor = mapper.pointFromXY(detail.x, detail.y, false);
      if (!startAnchor) return;

      cur.onActivatePane();
      setSelectedDrawingForPane(cur.paneId, hit.drawingId);
      const currentSymbolList = getDrawingsForSymbol(cur.symbol);
      dragRef.current = {
        chart,
        mode: hit.handleIndex !== null ? "node" : "body",
        symbol: cur.symbol,
        handleIndex: hit.handleIndex,
        initialDrawing: cloneDrawingsList([targetDrawing])[0],
        preDragSnapshot: cloneDrawingsList(currentSymbolList),
        startAnchor,
        hasMoved: false,
      };
      detail.grabLabel = hit.handleIndex !== null ? "NODE" : "MOVE";
    };

    const handleTouchCrossMove = (event: Event) => {
      const detail = (event as CustomEvent<{ x: number; y: number }>).detail;
      if (!detail) return;
      if (dragRef.current) {
        applyDragAt(detail.x, detail.y, false);
      } else if (draftRef.current) {
        applyDraftAt(detail.x, detail.y, false);
      }
    };

    const handleTouchCrossExit = () => {
      if (dragRef.current) {
        finishDrag(true);
      }
    };

    chartEl.addEventListener("tsh:touch-cross-tap", handleTouchCrossTap);
    chartEl.addEventListener("tsh:touch-cross-move", handleTouchCrossMove);
    chartEl.addEventListener("tsh:touch-cross-exit", handleTouchCrossExit);
    chartEl.addEventListener("pointerdown", handlePointerDown, {
      capture: true,
    });
    chartEl.addEventListener("mousedown", handleMouseDownCapture, {
      capture: true,
    });
    chartEl.addEventListener("pointermove", handlePointerMove);
    chartEl.addEventListener("pointerleave", handlePointerLeave);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      cancelTouchGrabTimer();
      finishDrag(false);
      window.removeEventListener("pointermove", handleTouchDraftMove);
      window.removeEventListener("pointerup", handleTouchDraftUp);
      window.removeEventListener("pointercancel", handleTouchDraftCancel);
      chartEl.removeEventListener("tsh:touch-cross-tap", handleTouchCrossTap);
      chartEl.removeEventListener("tsh:touch-cross-move", handleTouchCrossMove);
      chartEl.removeEventListener("tsh:touch-cross-exit", handleTouchCrossExit);
      chartEl.removeEventListener("pointerdown", handlePointerDown, {
        capture: true,
      });
      chartEl.removeEventListener("mousedown", handleMouseDownCapture, {
        capture: true,
      });
      chartEl.removeEventListener("pointermove", handlePointerMove);
      chartEl.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
      chartEl.style.cursor = "";
    };
  }, [chart, candleSeries]);

  const selectedDrawing = selectedId
    ? (drawings.find((d) => d.id === selectedId) ?? null)
    : null;
  if (!isActivePane || !chart) return null;

  const hasTopBar = Boolean(selectedDrawing);
  const showMobileBar =
    touchModeActive && (selectedDrawing !== null || store.activeTool !== "select");
  const canUndo = (store.undoDepthBySymbol[symbol] ?? 0) > 0;
  const canRedo = (store.redoDepthBySymbol[symbol] ?? 0) > 0;

  const handleMobileDone = () => {
    if (touchDragRef.current) {
      restoreDrawingsSnapshot(
        touchDragRef.current.symbol,
        touchDragRef.current.preDragSnapshot,
      );
      touchDragRef.current = null;
    }
    draftRef.current = null;
    snapMarkerRef.current = null;
    touchCursorRef.current = null;
    touchTargetRef.current = null;
    setTouchActivePointY(null);
    primitiveRef.current?.setDraft(null);
    primitiveRef.current?.setSnapMarker(null);
    clearChartCrosshair(chart);
    setSelectedDrawingForPane(paneId, null);
    if (store.activeTool !== "select") {
      setActiveDrawingTool("select");
    }
  };

  const handleMobileToggleLock = () => {
    if (!selectedDrawing) return;
    toggleDrawingLocked(symbol, selectedDrawing.id);
  };

  const handleMobileDelete = () => {
    if (!selectedDrawing) return;
    deleteDrawing(symbol, selectedDrawing.id);
    touchTargetRef.current = null;
    setTouchActivePointY(null);
    clearChartCrosshair(chart);
    setSelectedDrawingForPane(paneId, null);
  };

  return (
    <>
      {selectedDrawing && isPositionDrawing(selectedDrawing) && (
        <PositionRiskBar
          chart={chart}
          symbol={symbol}
          drawing={selectedDrawing}
          defaultRiskUsd={store.defaultRiskUsd}
          uiMode={theme.uiMode}
        />
      )}
      {selectedDrawing &&
        !isPositionDrawing(selectedDrawing) &&
        !isProfileDrawing(selectedDrawing) && (
          <DrawingStyleBar
            chart={chart}
            symbol={symbol}
            drawing={selectedDrawing}
            uiMode={theme.uiMode}
          />
        )}
      {selectedDrawing && isProfileDrawing(selectedDrawing) && (
        <ProfileControlBar
          chart={chart}
          symbol={symbol}
          drawing={selectedDrawing}
          profile={rangeProfiles.byId[selectedDrawing.id] ?? null}
          loading={Boolean(rangeProfiles.loadingIds[selectedDrawing.id])}
          uiMode={theme.uiMode}
        />
      )}
      {showMobileBar && (
        <MobileDrawingBar
          chart={chart}
          canUndo={canUndo}
          canRedo={canRedo}
          magnetEnabled={store.magnetEnabled}
          isLocked={Boolean(selectedDrawing?.locked)}
          canDelete={selectedDrawing !== null}
          hasTopBar={hasTopBar}
          activePointY={touchActivePointY}
          onDone={handleMobileDone}
          onUndo={() => undoDrawings(symbol)}
          onRedo={() => redoDrawings(symbol)}
          onToggleMagnet={toggleDrawingMagnet}
          onToggleLock={handleMobileToggleLock}
          onDelete={handleMobileDelete}
        />
      )}
    </>
  );
}
