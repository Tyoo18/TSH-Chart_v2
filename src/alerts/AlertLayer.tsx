import { triggerTactile } from "../core/tactile";
import { useEffect, useRef, useState } from "react";
import { attachChartPrimitive, useChartContext } from "../chart/ChartContext";
import { getCachedSymbolSpec, getSymbolSpec } from "../data/binance";
import {
  createDrawingCoordMapper,
  getPlotSize,
  isInsidePlot,
} from "../drawings/geometry";
import { useDrawingsStore } from "../drawings/storage";
import { getLatestAlertPrice } from "./alertEngine";
import { AlertLinesPrimitive } from "./alertPrimitive";
import {
  addAlert,
  commitAlertsPersist,
  deleteAlert,
  EMPTY_ALERTS,
  resetAlert,
  setAlertPlacementMode,
  setHoveredAlertId,
  setSelectedAlertId,
  suppressAlertPlacementInteraction,
  toggleAlertEnabled,
  updateAlert,
  useAlertsStore,
} from "./storage";
import {
  ALERT_DIRECTION_SHORT,
  formatAlertPrice,
  roundPriceToTick,
  type AlertDirection,
} from "./types";

const HIT_TOLERANCE_PX = 7;

interface AlertLayerProps {
  isActivePane: boolean;
  onActivatePane?: () => void;
}

export function AlertLayer({ isActivePane, onActivatePane }: AlertLayerProps) {
  const { chart, candleSeries, symbol, timeframe, theme } = useChartContext();
  const { state, selectedAlertId, hoveredAlertId, placementMode } =
    useAlertsStore();
  const { magnetEnabled } = useDrawingsStore();
  const alerts = state.bySymbol[symbol.toUpperCase()] ?? EMPTY_ALERTS;
  const [spec, setSpec] = useState(() => getCachedSymbolSpec(symbol));
  const specRef = useRef(spec);
  specRef.current = spec;

  useEffect(() => {
    let active = true;
    const cached = getCachedSymbolSpec(symbol);
    setSpec(cached);
    void getSymbolSpec(symbol).then((resolved) => {
      if (active) setSpec(resolved);
    });
    return () => {
      active = false;
    };
  }, [symbol]);

  const primitiveRef = useRef<AlertLinesPrimitive | null>(null);
  const draggingRef = useRef<{
    alertId: string;
    moved: boolean;
    startY: number;
  } | null>(null);
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  const magnetEnabledRef = useRef(magnetEnabled);
  magnetEnabledRef.current = magnetEnabled;
  const onActivatePaneRef = useRef(onActivatePane);
  onActivatePaneRef.current = onActivatePane;

  useEffect(() => {
    if (!candleSeries) return;
    const primitive = new AlertLinesPrimitive();
    primitiveRef.current = primitive;
    const detach = attachChartPrimitive(candleSeries, primitive);
    return () => {
      detach();
      primitiveRef.current = null;
    };
  }, [candleSeries]);

  useEffect(() => {
    primitiveRef.current?.setData({
      alerts,
      selectedAlertId: isActivePane ? selectedAlertId : null,
      hoveredAlertId: isActivePane ? hoveredAlertId : null,
      isLight: theme.uiMode === "light",
      highlightColor: theme.highlightColor,
      surfaceColor: theme.uiSurface,
      mutedColor: theme.uiTextMuted,
      precision: spec.precision,
    });
  }, [
    alerts,
    selectedAlertId,
    hoveredAlertId,
    theme.uiMode,
    theme.highlightColor,
    theme.uiSurface,
    theme.uiTextMuted,
    isActivePane,
    spec.precision,
  ]);

  // Placement mode: active across all panes so clicking any pane sets an alert for that pane's symbol.
  useEffect(() => {
    if (!chart || !candleSeries || !placementMode) {
      primitiveRef.current?.setPreview(null);
      return;
    }

    const chartEl = chart.chartElement();
    const prevCursor = chartEl.style.cursor;
    const prevTouchAction = chartEl.style.touchAction;
    chartEl.style.cursor = "crosshair";
    chartEl.style.touchAction = "none";

    const setScrollEnabled = (enabled: boolean) => {
      try {
        chart.applyOptions({
          handleScroll: {
            mouseWheel: enabled,
            pressedMouseMove: enabled,
            horzTouchDrag: enabled,
            vertTouchDrag: enabled,
          },
          handleScale: {
            mouseWheel: enabled,
            pinch: enabled,
          },
        });
      } catch {
        // Chart may already be disposed
      }
    };

    setScrollEnabled(false);

    const resolveReferencePrice = (): number | undefined => {
      const livePrice = getLatestAlertPrice(symbol);
      if (typeof livePrice === "number" && Number.isFinite(livePrice) && livePrice > 0) {
        return livePrice;
      }
      const bars = candleSeries.data();
      for (let i = bars.length - 1; i >= 0; i -= 1) {
        const bar = bars[i];
        if ("close" in bar && typeof bar.close === "number" && Number.isFinite(bar.close) && bar.close > 0) {
          return bar.close;
        }
      }
      return undefined;
    };

    const resolveAutoDirection = (targetPrice: number): AlertDirection => {
      const refPrice = resolveReferencePrice();
      if (refPrice === undefined) return "both";
      if (targetPrice > refPrice) return "cross_above";
      if (targetPrice < refPrice) return "cross_below";
      return "both";
    };

    const resolvePriceAtLocal = (localX: number, localY: number): number | null => {
      const currentSpec = specRef.current;
      let rawPrice: number | null = null;

      if (magnetEnabledRef.current) {
        const mapper = createDrawingCoordMapper(chart, candleSeries, timeframe);
        const pt = mapper?.pointFromXY(localX, localY, true);
        if (pt && Number.isFinite(pt.price) && pt.price > 0) {
          rawPrice = pt.price;
        }
      }

      if (rawPrice === null) {
        const coordPrice = candleSeries.coordinateToPrice(localY);
        if (coordPrice !== null && Number.isFinite(coordPrice) && coordPrice > 0) {
          rawPrice = coordPrice;
        }
      }

      if (rawPrice === null) return null;
      const rounded = roundPriceToTick(
        rawPrice,
        currentSpec.tickSize,
        currentSpec.precision,
      );
      return Number.isFinite(rounded) && rounded > 0 ? rounded : null;
    };

    const getLocalIfInsidePlot = (
      clientX: number,
      clientY: number,
    ): { x: number; y: number } | null => {
      const rect = chartEl.getBoundingClientRect();
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const plot = getPlotSize(chart);
      if (!isInsidePlot(localX, localY, plot)) return null;
      return { x: localX, y: localY };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const local = getLocalIfInsidePlot(e.clientX, e.clientY);
      if (!local) {
        primitiveRef.current?.setPreview(null);
        return;
      }
      const price = resolvePriceAtLocal(local.x, local.y);
      if (price === null) {
        primitiveRef.current?.setPreview(null);
        return;
      }
      primitiveRef.current?.setPreview({
        price,
        direction: resolveAutoDirection(price),
        precision: specRef.current.precision,
      });
    };

    const handlePointerLeave = () => {
      primitiveRef.current?.setPreview(null);
    };

    const handlePointerDownCapture = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-alert-control-bar],[data-alerts-menu]")) {
        return;
      }

      const local = getLocalIfInsidePlot(e.clientX, e.clientY);
      if (!local) return;

      if (e.button === 2) {
        e.preventDefault();
        e.stopPropagation();
        suppressAlertPlacementInteraction(350);
        setAlertPlacementMode(false);
        return;
      }

      if (e.button !== 0 && e.pointerType !== "touch") return;

      e.preventDefault();
      e.stopPropagation();
      suppressAlertPlacementInteraction(350);

      const price = resolvePriceAtLocal(local.x, local.y);
      if (price !== null) {
        const direction = resolveAutoDirection(price);
        addAlert(symbol, price, direction);
        onActivatePaneRef.current?.();
      }
      primitiveRef.current?.setPreview(null);
      setAlertPlacementMode(false);
    };

    const handleMouseEventCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-alert-control-bar],[data-alerts-menu]")) {
        return;
      }
      if (!getLocalIfInsidePlot(e.clientX, e.clientY)) return;
      e.preventDefault();
      e.stopPropagation();
    };

    const handleContextMenuCapture = (e: MouseEvent) => {
      if (!getLocalIfInsidePlot(e.clientX, e.clientY)) return;
      e.preventDefault();
      e.stopPropagation();
      suppressAlertPlacementInteraction(350);
      setAlertPlacementMode(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setAlertPlacementMode(false);
      }
    };

    chartEl.addEventListener("pointermove", handlePointerMove);
    chartEl.addEventListener("pointerleave", handlePointerLeave);
    chartEl.addEventListener("pointerdown", handlePointerDownCapture, {
      capture: true,
    });
    chartEl.addEventListener("mousedown", handleMouseEventCapture, {
      capture: true,
    });
    chartEl.addEventListener("click", handleMouseEventCapture, {
      capture: true,
    });
    chartEl.addEventListener("contextmenu", handleContextMenuCapture, {
      capture: true,
    });
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      chartEl.removeEventListener("pointermove", handlePointerMove);
      chartEl.removeEventListener("pointerleave", handlePointerLeave);
      chartEl.removeEventListener("pointerdown", handlePointerDownCapture, {
        capture: true,
      });
      chartEl.removeEventListener("mousedown", handleMouseEventCapture, {
        capture: true,
      });
      chartEl.removeEventListener("click", handleMouseEventCapture, {
        capture: true,
      });
      chartEl.removeEventListener("contextmenu", handleContextMenuCapture, {
        capture: true,
      });
      window.removeEventListener("keydown", handleKeyDown);
      chartEl.style.cursor = prevCursor;
      chartEl.style.touchAction = prevTouchAction;
      primitiveRef.current?.setPreview(null);
      setScrollEnabled(true);
    };
  }, [chart, candleSeries, placementMode, symbol, timeframe]);

  const selectedAlert = isActivePane
    ? (alerts.find((a) => a.id === selectedAlertId) ?? null)
    : null;

  useEffect(() => {
    if (!chart || !candleSeries || !isActivePane || placementMode) return;
    const chartEl = chart.chartElement();

    const findHitAlertId = (clientX: number, clientY: number): string | null => {
      const rect = chartEl.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      const localY = clientY - rect.top;
      let closestId: string | null = null;
      let closestDist = HIT_TOLERANCE_PX + 1;

      for (const alert of alertsRef.current) {
        const y = candleSeries.priceToCoordinate(alert.price);
        if (y === null || !Number.isFinite(y)) continue;
        const dist = Math.abs(y - localY);
        if (dist <= HIT_TOLERANCE_PX && dist < closestDist) {
          closestDist = dist;
          closestId = alert.id;
        }
      }
      return closestId;
    };

    const setScrollEnabled = (enabled: boolean) => {
      try {
        chart.applyOptions({
          handleScroll: {
            mouseWheel: enabled,
            pressedMouseMove: enabled,
            horzTouchDrag: enabled,
            vertTouchDrag: enabled,
          },
          handleScale: {
            mouseWheel: enabled,
            pinch: enabled,
          },
        });
      } catch {
        // Chart may already be disposed
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const drag = draggingRef.current;
      if (drag) {
        const rect = chartEl.getBoundingClientRect();
        const localY = e.clientY - rect.top;
        const nextPrice = candleSeries.coordinateToPrice(localY);
        if (nextPrice !== null && Number.isFinite(nextPrice) && nextPrice > 0) {
          const currentSpec = specRef.current;
          const rounded = roundPriceToTick(
            nextPrice,
            currentSpec.tickSize,
            currentSpec.precision,
          );
          if (Math.abs(e.clientY - drag.startY) > 2) {
            drag.moved = true;
          }
          updateAlert(symbol, drag.alertId, { price: rounded }, false);
        }
        return;
      }

      const hitId = findHitAlertId(e.clientX, e.clientY);
      setHoveredAlertId(hitId);
      if (hitId) {
        chartEl.style.cursor = "ns-resize";
      } else if (chartEl.style.cursor === "ns-resize") {
        chartEl.style.cursor = "";
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-alert-control-bar]")) return;

      const hitId = findHitAlertId(e.clientX, e.clientY);
      if (!hitId) {
        setSelectedAlertId(null);
        return;
      }

      draggingRef.current = {
        alertId: hitId,
        moved: false,
        startY: e.clientY,
      };
      setSelectedAlertId(hitId);
      setScrollEnabled(false);
    };

    const handlePointerUp = () => {
      const drag = draggingRef.current;
      if (!drag) return;
      draggingRef.current = null;
      setScrollEnabled(true);
      if (drag.moved) {
        commitAlertsPersist();
        triggerTactile("drop");
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedAlertId(null);
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("keydown", handleKeyDown);
      if (chartEl.style.cursor === "ns-resize") {
        chartEl.style.cursor = "";
      }
      if (draggingRef.current) {
        draggingRef.current = null;
        setScrollEnabled(true);
      }
    };
  }, [chart, candleSeries, isActivePane, symbol, placementMode]);

  if (!selectedAlert) return null;

  const directions: AlertDirection[] = ["cross_above", "cross_below", "both"];

  return (
    <div
      data-alert-control-bar
      className="absolute bottom-10 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 border border-(--tsh-border) bg-(--tsh-surface) px-1.5 py-1 text-[10px] font-mono text-(--tsh-text-primary) select-none"
    >
      <span className="px-1 font-semibold text-(--tsh-highlight-text)">
        {formatAlertPrice(selectedAlert.price, spec.precision)}
      </span>

      <span className="h-3 w-px bg-(--tsh-border)" />

      <div className="flex items-center border border-(--tsh-border)">
        {directions.map((dir, idx) => {
          const active = selectedAlert.direction === dir;
          return (
            <button
              key={dir}
              type="button"
              onClick={() => updateAlert(symbol, selectedAlert.id, { direction: dir })}
              className={`cursor-pointer px-1.5 py-0.5 transition-colors ${
                idx > 0 ? "border-l border-(--tsh-border)" : ""
              } ${
                active
                  ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                  : "bg-(--tsh-canvas) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
              }`}
            >
              {ALERT_DIRECTION_SHORT[dir]}
            </button>
          );
        })}
      </div>

      <span className="h-3 w-px bg-(--tsh-border)" />

      {selectedAlert.triggered ? (
        <button
          type="button"
          onClick={() => resetAlert(symbol, selectedAlert.id)}
          className="cursor-pointer px-1.5 py-0.5 text-(--tsh-highlight-text) hover:bg-zinc-500/10"
        >
          REARM
        </button>
      ) : (
        <button
          type="button"
          onClick={() => toggleAlertEnabled(symbol, selectedAlert.id)}
          className="cursor-pointer px-1.5 py-0.5 text-(--tsh-text-secondary) hover:bg-zinc-500/10"
        >
          {selectedAlert.enabled ? "ON" : "OFF"}
        </button>
      )}

      <button
        type="button"
        onClick={() => deleteAlert(symbol, selectedAlert.id)}
        className="cursor-pointer px-1.5 py-0.5 text-(--tsh-text-muted) hover:bg-(--tsh-sell)/10 hover:text-(--tsh-sell-text)"
      >
        DEL
      </button>

      <button
        type="button"
        onClick={() => setSelectedAlertId(null)}
        className="cursor-pointer px-1 py-0.5 text-(--tsh-text-muted) hover:bg-zinc-500/10"
      >
        X
      </button>
    </div>
  );
}
