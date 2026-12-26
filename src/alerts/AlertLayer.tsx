import { useEffect, useRef, useState } from "react";
import { attachChartPrimitive, useChartContext } from "../chart/ChartContext";
import { AlertLinesPrimitive } from "./alertPrimitive";
import {
  commitAlertsPersist,
  deleteAlert,
  EMPTY_ALERTS,
  resetAlert,
  setHoveredAlertId,
  setSelectedAlertId,
  toggleAlertEnabled,
  updateAlert,
  useAlertsStore,
} from "./storage";
import {
  ALERT_DIRECTION_SHORT,
  formatAlertPrice,
  type AlertDirection,
} from "./types";

const HIT_TOLERANCE_PX = 7;

interface AlertLayerProps {
  isActivePane: boolean;
}

export function AlertLayer({ isActivePane }: AlertLayerProps) {
  const { chart, candleSeries, symbol, theme } = useChartContext();
  const { state, selectedAlertId, hoveredAlertId } = useAlertsStore();
  const alerts = state.bySymbol[symbol.toUpperCase()] ?? EMPTY_ALERTS;

  const primitiveRef = useRef<AlertLinesPrimitive | null>(null);
  const draggingRef = useRef<{
    alertId: string;
    moved: boolean;
    startY: number;
  } | null>(null);
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;

  const [barPositionY, setBarPositionY] = useState<number | null>(null);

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
    });
  }, [alerts, selectedAlertId, hoveredAlertId, theme.uiMode, isActivePane]);

  const selectedAlert = isActivePane
    ? (alerts.find((a) => a.id === selectedAlertId) ?? null)
    : null;

  useEffect(() => {
    if (!selectedAlert || !candleSeries) {
      setBarPositionY(null);
      return;
    }
    const y = candleSeries.priceToCoordinate(selectedAlert.price);
    setBarPositionY(y !== null && Number.isFinite(y) ? y : null);
  }, [selectedAlert, candleSeries]);

  useEffect(() => {
    if (!chart || !candleSeries || !isActivePane) return;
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
    };

    const handlePointerMove = (e: PointerEvent) => {
      const drag = draggingRef.current;
      if (drag) {
        const rect = chartEl.getBoundingClientRect();
        const localY = e.clientY - rect.top;
        const nextPrice = candleSeries.coordinateToPrice(localY);
        if (nextPrice !== null && Number.isFinite(nextPrice) && nextPrice > 0) {
          if (Math.abs(e.clientY - drag.startY) > 2) {
            drag.moved = true;
          }
          updateAlert(symbol, drag.alertId, { price: nextPrice }, false);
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
      if (!hitId) return;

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
  }, [chart, candleSeries, isActivePane, symbol]);

  if (!selectedAlert || barPositionY === null) return null;

  const directions: AlertDirection[] = ["cross_above", "cross_below", "both"];
  const clampedTop = Math.max(8, Math.min(barPositionY - 34, 420));

  return (
    <div
      data-alert-control-bar
      style={{ top: `${clampedTop}px` }}
      className="absolute left-3 z-30 flex items-center gap-1 rounded-xs border border-(--tsh-border-strong) bg-(--tsh-surface) px-1.5 py-1 text-[10px] font-mono text-(--tsh-text-primary) select-none"
    >
      <span className="px-1 font-semibold text-amber-500">
        {formatAlertPrice(selectedAlert.price)}
      </span>

      <span className="h-3 w-px bg-(--tsh-border)" />

      {directions.map((dir) => {
        const active = selectedAlert.direction === dir;
        return (
          <button
            key={dir}
            type="button"
            onClick={() => updateAlert(symbol, selectedAlert.id, { direction: dir })}
            className={`cursor-pointer rounded-xs px-1.5 py-0.5 transition-colors ${
              active
                ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
            }`}
          >
            {ALERT_DIRECTION_SHORT[dir]}
          </button>
        );
      })}

      <span className="h-3 w-px bg-(--tsh-border)" />

      {selectedAlert.triggered ? (
        <button
          type="button"
          onClick={() => resetAlert(symbol, selectedAlert.id)}
          className="cursor-pointer rounded-xs px-1.5 py-0.5 text-amber-500 hover:bg-zinc-500/10"
        >
          REARM
        </button>
      ) : (
        <button
          type="button"
          onClick={() => toggleAlertEnabled(symbol, selectedAlert.id)}
          className="cursor-pointer rounded-xs px-1.5 py-0.5 text-(--tsh-text-secondary) hover:bg-zinc-500/10"
        >
          {selectedAlert.enabled ? "ON" : "OFF"}
        </button>
      )}

      <button
        type="button"
        onClick={() => deleteAlert(symbol, selectedAlert.id)}
        className="cursor-pointer rounded-xs px-1.5 py-0.5 text-(--tsh-text-muted) hover:bg-rose-500/10 hover:text-rose-400"
      >
        DEL
      </button>

      <button
        type="button"
        onClick={() => setSelectedAlertId(null)}
        className="cursor-pointer rounded-xs px-1 py-0.5 text-(--tsh-text-muted) hover:bg-zinc-500/10"
      >
        X
      </button>
    </div>
  );
}
