import { NumberInput, parseFormattedNumber } from "../components/NumberInput";
import { useEffect, useRef, useState } from "react";
import { getCachedSymbolSpec, getSymbolSpec } from "../data/binance";
import { getLatestAlertPrice } from "./alertEngine";
import {
  getNotificationPermission,
  requestNotificationPermission,
  type BrowserNotifPermission,
} from "./notifications";
import {
  addAlert,
  deleteAlert,
  resetAlert,
  setAlertPlacementMode,
  setAlertPreferences,
  setSelectedAlertId,
  toggleAlertEnabled,
  toggleAlertPlacementMode,
  updateAlert,
  useAlertsStore,
} from "./storage";
import {
  ALERT_DIRECTION_SHORT,
  formatAlertPrice,
  roundPriceToTick,
  type AlertDirection,
} from "./types";

interface AlertsMenuProps {
  activeSymbol: string;
}

export function AlertsMenu({ activeSymbol }: AlertsMenuProps) {
  const { state, placementMode } = useAlertsStore();
  const [open, setOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [priceInput, setPriceInput] = useState("");
  const [direction, setDirection] = useState<AlertDirection>("both");
  const [noteInput, setNoteInput] = useState("");
  const [notifPermission, setNotifPermission] =
    useState<BrowserNotifPermission>(() => getNotificationPermission());

  const containerRef = useRef<HTMLDivElement | null>(null);

  const sym = activeSymbol.toUpperCase();
  const [spec, setSpec] = useState(() => getCachedSymbolSpec(sym));

  useEffect(() => {
    let active = true;
    setSpec(getCachedSymbolSpec(sym));
    void getSymbolSpec(sym).then((resolved) => {
      if (active) setSpec(resolved);
    });
    return () => {
      active = false;
    };
  }, [sym]);
  const activeAlerts = state.bySymbol[sym] ?? [];
  const armedTotal = Object.values(state.bySymbol).reduce(
    (sum, list) => sum + list.filter((a) => a.enabled && !a.triggered).length,
    0,
  );

  useEffect(() => {
    if (!open) return;
    const latest = getLatestAlertPrice(sym);
    if (latest !== undefined && !priceInput) {
      setPriceInput(formatAlertPrice(latest, spec.precision));
    }
    setNotifPermission(getNotificationPermission());

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open, sym, priceInput, spec.precision]);

  const handlePlaceButtonClick = () => {
    if (open) setOpen(false);
    toggleAlertPlacementMode();
  };

  const handlePanelToggle = () => {
    if (placementMode) {
      setAlertPlacementMode(false);
    }
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const latest = getLatestAlertPrice(sym);
        setPriceInput(
          latest !== undefined ? formatAlertPrice(latest, spec.precision) : "",
        );
      }
      return next;
    });
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(priceInput.replace(/,/g, "").trim());
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    const rounded = roundPriceToTick(numeric, spec.tickSize, spec.precision);
    addAlert(sym, rounded, direction, noteInput);
    setNoteInput("");
  };

  const handleToggleDesktopNotif = async () => {
    const nextEnabled = !state.desktopNotifEnabled;
    if (nextEnabled) {
      const perm = await requestNotificationPermission();
      setNotifPermission(perm);
      setAlertPreferences({ desktopNotifEnabled: perm === "granted" });
    } else {
      setAlertPreferences({ desktopNotifEnabled: false });
    }
  };

  const cycleDirection = (current: AlertDirection): AlertDirection => {
    if (current === "cross_above") return "cross_below";
    if (current === "cross_below") return "both";
    return "cross_above";
  };

  return (
    <div
      ref={containerRef}
      data-alerts-menu
      className="relative flex h-full shrink-0 items-stretch"
    >
      <button
        type="button"
        onClick={handlePlaceButtonClick}
        title={
          placementMode
            ? "Cancel alert placement (Esc / Right-click)"
            : "Place Price Alert on Chart"
        }
        aria-label={
          placementMode ? "Cancel alert placement" : "Place Price Alert on Chart"
        }
        aria-pressed={placementMode}
        className={`relative flex h-full w-7 cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10 sm:w-9 ${
          placementMode
            ? "bg-(--tsh-subtle) text-(--tsh-highlight-text)"
            : "bg-transparent text-(--tsh-text-secondary)"
        }`}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          className="h-3.5 w-3.5"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {armedTotal > 0 && (
          <span className="absolute top-1.5 right-0.5 flex h-3 min-w-3 items-center justify-center bg-(--tsh-highlight) px-0.5 font-mono text-[9px] font-semibold leading-none text-(--tsh-canvas)">
            {armedTotal > 9 ? "9+" : armedTotal}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={handlePanelToggle}
        title="Manage Alerts"
        aria-label="Manage Alerts"
        aria-expanded={open}
        className={`flex h-full w-5 cursor-pointer items-center justify-center border-l border-(--tsh-border) transition-colors hover:bg-zinc-500/10 ${
          open
            ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
            : "bg-transparent text-(--tsh-text-muted)"
        }`}
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="h-2.5 w-2.5"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="fixed inset-x-2 top-[calc(2.5rem+env(safe-area-inset-top)+0.25rem)] z-50 mx-auto max-h-[80dvh] max-w-80 overflow-y-auto border border-(--tsh-border) bg-(--tsh-surface) p-2.5 text-(--tsh-text-primary) sm:absolute sm:inset-x-auto sm:mx-0 sm:right-0 sm:top-full sm:mt-1 sm:w-80 sm:z-40">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[10px] tracking-wider text-(--tsh-text-muted)">
              ALERTS · {sym}
            </span>
            <span className="font-mono text-[10px] text-(--tsh-text-muted)">
              {armedTotal} active
            </span>
          </div>

          <button
            type="button"
            onClick={handlePlaceButtonClick}
            className={`mb-2.5 flex h-8 w-full cursor-pointer items-center justify-center border border-(--tsh-border) font-mono text-[10px] font-semibold transition-colors sm:h-7 ${
              placementMode
                ? "bg-(--tsh-subtle) text-(--tsh-highlight-text)"
                : "bg-(--tsh-elevated) text-(--tsh-text-primary) hover:bg-(--tsh-subtle)"
            }`}
          >
            {placementMode ? "CANCEL PLACEMENT" : "PLACE ON CHART"}
          </button>

          <div className="flex flex-col gap-1.5 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-(--tsh-text-secondary)">Alert sound</span>
              <button
                type="button"
                onClick={() =>
                  setAlertPreferences({ soundEnabled: !state.soundEnabled })
                }
                className={`cursor-pointer border border-(--tsh-border) px-2 py-0.5 font-mono text-[10px] ${
                  state.soundEnabled
                    ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                    : "text-(--tsh-text-muted)"
                }`}
              >
                {state.soundEnabled ? "ON" : "OFF"}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-(--tsh-text-secondary)">
                PWA / Push notification
              </span>
              <button
                type="button"
                disabled={notifPermission === "unsupported"}
                onClick={() => void handleToggleDesktopNotif()}
                className={`cursor-pointer border border-(--tsh-border) px-2 py-0.5 font-mono text-[10px] disabled:opacity-40 ${
                  state.desktopNotifEnabled && notifPermission === "granted"
                    ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                    : "text-(--tsh-text-muted)"
                }`}
              >
                {notifPermission === "unsupported"
                  ? "N/A"
                  : notifPermission === "denied"
                    ? "BLOCKED"
                    : state.desktopNotifEnabled && notifPermission === "granted"
                      ? "ON"
                      : "ENABLE"}
              </button>
            </div>
          </div>

          <div className="my-2.5 h-px bg-(--tsh-border)" />

          <div className="flex flex-col gap-1">
            {activeAlerts.length === 0 ? (
              <div className="py-2 text-center font-mono text-[10px] text-(--tsh-text-muted)">
                No alerts for {sym}.
              </div>
            ) : (
              activeAlerts.map((alert) => (
                <div
                  key={alert.id}
                  onClick={() => setSelectedAlertId(alert.id)}
                  className="flex cursor-pointer items-center justify-between gap-1.5 border border-(--tsh-border) bg-(--tsh-canvas) px-2 py-1.5"
                >
                  <div className="flex min-w-0 flex-col">
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      <span
                        className={
                          alert.triggered
                            ? "text-(--tsh-text-muted) line-through"
                            : alert.enabled
                              ? "font-semibold text-(--tsh-highlight-text)"
                              : "text-(--tsh-text-muted)"
                        }
                      >
                        {formatAlertPrice(alert.price, spec.precision)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateAlert(sym, alert.id, {
                            direction: cycleDirection(alert.direction),
                          });
                        }}
                        title="Click to cycle direction"
                        className="cursor-pointer bg-(--tsh-subtle) px-1 py-0.5 text-[9px] text-(--tsh-text-secondary) hover:text-(--tsh-text-primary)"
                      >
                        {ALERT_DIRECTION_SHORT[alert.direction]}
                      </button>
                    </div>
                    {alert.note && (
                      <span className="truncate text-[10px] text-(--tsh-text-muted)">
                        {alert.note}
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1 font-mono text-[10px]">
                    {alert.triggered ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          resetAlert(sym, alert.id);
                        }}
                        className="cursor-pointer px-1.5 py-0.5 text-(--tsh-highlight-text) hover:bg-zinc-500/10"
                      >
                        REARM
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleAlertEnabled(sym, alert.id);
                        }}
                        className="cursor-pointer px-1 py-0.5 text-(--tsh-text-muted) hover:bg-zinc-500/10 hover:text-(--tsh-text-primary)"
                      >
                        {alert.enabled ? "ON" : "OFF"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteAlert(sym, alert.id);
                      }}
                      className="cursor-pointer px-1 py-0.5 text-(--tsh-text-muted) hover:bg-(--tsh-sell)/10 hover:text-(--tsh-sell-text)"
                    >
                      X
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="my-2.5 h-px bg-(--tsh-border)" />

          <button
            type="button"
            onClick={() => setManualOpen((prev) => !prev)}
            className="flex w-full cursor-pointer items-center justify-between py-0.5 font-mono text-[10px] text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
          >
            <span>Manual input</span>
            <span>{manualOpen ? "-" : "+"}</span>
          </button>

          {manualOpen && (
            <form onSubmit={handleCreate} className="mt-2 flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5">
                <NumberInput
                  value={parseFormattedNumber(priceInput)}
                  min={0}
                  allowEmpty
                  placeholder="Target price"
                  ariaLabel="Target price"
                  onCommit={(next) => setPriceInput(String(next))}
                  onCommitNullable={(next) => setPriceInput(next === null ? "" : String(next))}
                  className="h-8 flex-1 min-w-0 border border-(--tsh-border) bg-(--tsh-canvas) px-2 font-mono text-[11px] text-(--tsh-text-primary) sm:h-7"
                />
                <button
                  type="submit"
                  className="h-8 shrink-0 cursor-pointer border border-(--tsh-border) bg-(--tsh-elevated) px-2.5 font-mono text-[10px] font-semibold text-(--tsh-text-primary) hover:bg-(--tsh-subtle) sm:h-7"
                >
                  ADD
                </button>
              </div>

              <div className="grid grid-cols-3 border border-(--tsh-border)">
                {(["cross_above", "cross_below", "both"] as AlertDirection[]).map(
                  (dir, idx) => {
                    const active = direction === dir;
                    return (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => setDirection(dir)}
                        className={`h-7 cursor-pointer font-mono text-[10px] transition-colors sm:h-6 ${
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
                  },
                )}
              </div>

              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Optional note"
                maxLength={64}
                className="h-7 border border-(--tsh-border) bg-(--tsh-canvas) px-2 text-[11px] text-(--tsh-text-primary)"
              />
            </form>
          )}
        </div>
      )}
    </div>
  );
}
