import { useEffect, useRef } from "react";
import type { IChartApi } from "lightweight-charts";
import { attachChartPrimitive, useChartContext } from "../chart/ChartContext";
import { DrawingsPrimitive } from "./drawingsPrimitive";
import {
  applyBodyDrag,
  applyNodeDrag,
  getPlotSize,
  hitTestDrawings,
  isInsidePlot,
} from "./geometry";
import {
  addDrawing,
  cloneDrawingsList,
  commitDrawingDrag,
  deleteDrawing,
  EMPTY_DRAWINGS,
  getDrawingsForSymbol,
  restoreDrawingsSnapshot,
  setActiveDrawingTool,
  setSelectedDrawingForPane,
  undoDrawings,
  updateDrawingLive,
  useDrawingsStore,
} from "./storage";
import {
  createDrawing,
  type Drawing,
  type DrawingDraft,
  type DrawingHoverState,
  type DrawingPoint,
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

function setChartInteractionLocked(chart: IChartApi, locked: boolean): void {
  try {
    if (locked) {
      chart.applyOptions({
        handleScroll: {
          mouseWheel: false,
          pressedMouseMove: false,
          horzTouchDrag: false,
          vertTouchDrag: false,
        },
        handleScale: {
          axisPressedMouseMove: { time: false, price: false },
          axisDoubleClickReset: { time: false, price: false },
          mouseWheel: false,
          pinch: false,
        },
      });
    } else {
      chart.applyOptions({
        handleScroll: {
          mouseWheel: true,
          pressedMouseMove: true,
          horzTouchDrag: true,
          vertTouchDrag: true,
        },
        handleScale: {
          axisPressedMouseMove: { time: true, price: true },
          axisDoubleClickReset: { time: true, price: true },
          mouseWheel: true,
          pinch: true,
        },
      });
    }
  } catch {
    // Chart may already be disposed during pane unmount
  }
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

  const primitiveRef = useRef<DrawingsPrimitive | null>(null);
  const draftRef = useRef<DrawingDraft | null>(null);
  const hoverRef = useRef<DrawingHoverState | null>(null);
  const snapMarkerRef = useRef<DrawingPoint | null>(null);
  const dragRef = useRef<ActiveDragSession | null>(null);
  const blockNextMouseDownRef = useRef(false);

  const latestRef = useRef({
    paneId,
    symbol,
    timeframe,
    theme,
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
    drawings,
    selectedId,
    activeTool: store.activeTool,
    magnetEnabled: store.magnetEnabled,
    isActivePane,
    onActivatePane,
  };

  useEffect(() => {
    if (!chart || !candleSeries) return;

    const primitive = new DrawingsPrimitive(
      latestRef.current.timeframe,
      latestRef.current.theme,
    );
    primitiveRef.current = primitive;

    primitive.setState({
      timeframe: latestRef.current.timeframe,
      theme: latestRef.current.theme,
      drawings: latestRef.current.drawings,
      selectedId: latestRef.current.selectedId,
      hover: hoverRef.current,
      draft: draftRef.current,
      snapMarker: snapMarkerRef.current,
    });

    const detach = attachChartPrimitive(candleSeries, primitive);

    return () => {
      if (dragRef.current) {
        const drag = dragRef.current;
        restoreDrawingsSnapshot(drag.symbol, drag.preDragSnapshot);
        setChartInteractionLocked(drag.chart, false);
        dragRef.current = null;
      }
      primitiveRef.current = null;
      detach();
    };
  }, [chart, candleSeries]);

  useEffect(() => {
    primitiveRef.current?.setState({
      timeframe,
      theme,
      drawings,
      selectedId,
      hover: hoverRef.current,
      draft: draftRef.current,
      snapMarker: snapMarkerRef.current,
    });
  }, [timeframe, theme, drawings, selectedId]);

  useEffect(() => {
    if (store.activeTool === "select") {
      draftRef.current = null;
      snapMarkerRef.current = null;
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
    return () => {
      if (dragRef.current) {
        const drag = dragRef.current;
        restoreDrawingsSnapshot(drag.symbol, drag.preDragSnapshot);
        setChartInteractionLocked(drag.chart, false);
        dragRef.current = null;
      }
      draftRef.current = null;
      hoverRef.current = null;
      snapMarkerRef.current = null;
      setSelectedDrawingForPane(paneId, null);
      primitiveRef.current?.setDraft(null);
      primitiveRef.current?.setHover(null);
      primitiveRef.current?.setSnapMarker(null);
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
      } else if (!commit) {
        restoreDrawingsSnapshot(drag.symbol, drag.preDragSnapshot);
      }
    };

    const handleWindowPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      const primitive = primitiveRef.current;
      if (!drag || !primitive) return;

      const mapper = primitive.getCoordMapper();
      if (!mapper) return;

      const { x, y } = getLocalCoords(event.clientX, event.clientY);
      const useMagnet =
        drag.mode === "node" ? latestRef.current.magnetEnabled : false;
      const nextPoint = mapper.pointFromXY(x, y, useMagnet);
      if (!nextPoint) return;

      const updated =
        drag.mode === "node" && drag.handleIndex !== null
          ? applyNodeDrag(drag.initialDrawing, drag.handleIndex, nextPoint)
          : applyBodyDrag(
              drag.initialDrawing,
              drag.startAnchor,
              nextPoint,
              mapper,
            );

      drag.hasMoved = true;
      updateDrawingLive(drag.symbol, updated);
    };

    const handleWindowPointerUp = () => {
      finishDrag(true);
    };

    const handleWindowPointerCancel = () => {
      finishDrag(false);
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const primitive = primitiveRef.current;
      if (!primitive) return;

      const { x, y } = getLocalCoords(event.clientX, event.clientY);
      const plot = getPlotSize(chart);
      if (!isInsidePlot(x, y, plot)) return;

      const mapper = primitive.getCoordMapper();
      if (!mapper) return;

      const cur = latestRef.current;

      if (cur.activeTool !== "select") {
        const pt = mapper.pointFromXY(x, y, cur.magnetEnabled);
        if (!pt) return;

        cur.onActivatePane();
        blockNextMouseDownRef.current = true;
        event.stopPropagation();
        event.preventDefault();

        if (cur.activeTool === "horizontal_ray") {
          const created = createDrawing("horizontal_ray", pt);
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
            p1: pt,
            p2: pt,
          };
          draftRef.current = nextDraft;
          primitive.setDraft(nextDraft);
          return;
        }

        const p1Screen = mapper.toScreen(existingDraft.p1);
        const sameSpot =
          existingDraft.p1.time === pt.time &&
          existingDraft.p1.price === pt.price;
        const tooClose =
          p1Screen !== null && Math.hypot(x - p1Screen.x, y - p1Screen.y) < 3;
        if (sameSpot && tooClose) return;

        const created = createDrawing(existingDraft.type, existingDraft.p1, pt);
        draftRef.current = null;
        snapMarkerRef.current = null;
        primitive.setDraft(null);
        primitive.setSnapMarker(null);
        addDrawing(cur.symbol, created);
        setSelectedDrawingForPane(cur.paneId, created.id);
        setActiveDrawingTool("select");
        return;
      }

      const hit = hitTestDrawings(x, y, cur.drawings, cur.selectedId, mapper);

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
      setCursor("grabbing");
      window.addEventListener("pointermove", handleWindowPointerMove);
      window.addEventListener("pointerup", handleWindowPointerUp);
      window.addEventListener("pointercancel", handleWindowPointerCancel);
    };

    const handleMouseDownCapture = (event: MouseEvent) => {
      if (!blockNextMouseDownRef.current) return;
      blockNextMouseDownRef.current = false;
      event.stopPropagation();
      event.preventDefault();
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (dragRef.current) return;
      const primitive = primitiveRef.current;
      if (!primitive) return;

      const { x, y } = getLocalCoords(event.clientX, event.clientY);
      const plot = getPlotSize(chart);
      const cur = latestRef.current;

      if (!isInsidePlot(x, y, plot)) {
        if (hoverRef.current !== null) {
          hoverRef.current = null;
          primitive.setHover(null);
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
        const pt = mapper.pointFromXY(x, y, cur.magnetEnabled);
        if (
          pt &&
          draftRef.current &&
          draftRef.current.type === cur.activeTool
        ) {
          draftRef.current = { ...draftRef.current, p2: pt };
          primitive.setDraft(draftRef.current);
        }
        const nextSnap = cur.magnetEnabled && pt ? pt : null;
        snapMarkerRef.current = nextSnap;
        primitive.setSnapMarker(nextSnap);
        setCursor("crosshair");
        return;
      }

      const hit = hitTestDrawings(x, y, cur.drawings, cur.selectedId, mapper);
      const prev = hoverRef.current;
      const changed =
        prev?.drawingId !== hit?.drawingId ||
        prev?.handleIndex !== hit?.handleIndex;

      if (changed) {
        hoverRef.current = hit;
        primitive.setHover(hit);
      }

      if (!hit) {
        setCursor("");
      } else if (hit.handleIndex !== null) {
        setCursor("crosshair");
      } else if (hit.drawingId === cur.selectedId) {
        setCursor("grab");
      } else {
        setCursor("pointer");
      }
    };

    const handlePointerLeave = () => {
      if (dragRef.current) return;
      if (hoverRef.current !== null) {
        hoverRef.current = null;
        primitiveRef.current?.setHover(null);
      }
      if (snapMarkerRef.current !== null) {
        snapMarkerRef.current = null;
        primitiveRef.current?.setSnapMarker(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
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

      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "z"
      ) {
        if (undoDrawings(cur.symbol)) {
          event.preventDefault();
        }
      }
    };

    chartEl.addEventListener("pointerdown", handlePointerDown, {
      capture: true,
    });
    chartEl.addEventListener("mousedown", handleMouseDownCapture, {
      capture: true,
    });
    chartEl.addEventListener("pointermove", handlePointerMove);
    chartEl.addEventListener("pointerleave", handlePointerLeave);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      finishDrag(false);
      chartEl.removeEventListener("pointerdown", handlePointerDown, {
        capture: true,
      });
      chartEl.removeEventListener("mousedown", handleMouseDownCapture, {
        capture: true,
      });
      chartEl.removeEventListener("pointermove", handlePointerMove);
      chartEl.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("keydown", handleKeyDown);
      chartEl.style.cursor = "";
    };
  }, [chart, candleSeries]);

  return null;
}
