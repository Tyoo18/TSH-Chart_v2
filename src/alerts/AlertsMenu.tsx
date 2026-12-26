import { useEffect, useRef, useState } from "react";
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
  setAlertPreferences,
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

interface AlertsMenuProps {
  activeSymbol: string;
}

export function AlertsMenu({ activeSymbol }: AlertsMenuProps) {
  const { state } = useAlertsStore();
  const [open, setOpen] = useState(false);
  const [priceInput, setPriceInput] = useState("");
  const [direction, setDirection] = useState<AlertDirection>("both");
  const [noteInput, setNoteInput] = useState("");
  const [notifPermission, setNotifPermission] =
    useState<BrowserNotifPermission>(() => getNotificationPermission());

  const containerRef = useRef<HTMLDivElement | null>(null);

  const sym = activeSymbol.toUpperCase();
  const activeAlerts = state.bySymbol[sym] ?? [];
  const armedTotal = Object.values(state.bySymbol).reduce(
    (sum, list) => sum + list.filter((a) => a.enabled && !a.triggered).length,
    0,
  );

  useEffect(() => {
    if (!open) return;
    const latest = getLatestAlertPrice(sym);
    if (latest !== undefined && !priceInput) {
      setPriceInput(formatAlertPrice(latest));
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
  }, [open, sym, priceInput]);

  const handleOpenToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const latest = getLatestAlertPrice(sym);
        setPriceInput(latest !== undefined ? formatAlertPrice(latest) : "");
      }
      return next;
    });
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(priceInput.replace(/,/g, "").trim());
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    addAlert(sym, numeric, direction, noteInput);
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
    <div ref={containerRef} className="relative h-full shrink-0">
      <button
        type="button"
        onClick={handleOpenToggle}
        title="Price Alerts"
        aria-label="Price Alerts"
        className={`relative flex h-full w-7 cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10 sm:w-9 ${
          open
            ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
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
          <span className="absolute top-1.5 right-1 flex h-3 min-w-3 items-center justify-center rounded-full bg-amber-600 px-0.5 font-mono text-[9px] font-semibold leading-none text-white">
            {armedTotal > 9 ? "9+" : armedTotal}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-2 top-[calc(2.5rem+env(safe-area-inset-top)+0.25rem)] z-50 mx-auto max-h-[80dvh] max-w-80 overflow-y-auto border border-(--tsh-border-strong) bg-(--tsh-surface) p-2.5 text-(--tsh-text-primary) sm:absolute sm:inset-x-auto sm:mx-0 sm:right-0 sm:top-full sm:mt-1 sm:w-80 sm:z-40">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[10px] tracking-wider text-(--tsh-text-muted)">
              ALERTS · {sym}
            </span>
            <span className="font-mono text-[10px] text-(--tsh-text-muted)">
              {armedTotal} active
            </span>
          </div>

          <form onSubmit={handleCreate} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                inputMode="decimal"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder="Target price"
                className="h-8 flex-1 min-w-0 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2 font-mono text-[11px] text-(--tsh-text-primary) outline-none focus:border-(--tsh-border-strong) sm:h-7"
              />
              <button
                type="submit"
                className="h-8 shrink-0 cursor-pointer rounded-xs border border-(--tsh-border-strong) bg-(--tsh-elevated) px-2.5 font-mono text-[10px] font-semibold text-(--tsh-text-primary) hover:bg-(--tsh-subtle) sm:h-7"
              >
                ADD
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(["cross_above", "cross_below", "both"] as AlertDirection[]).map(
                (dir) => {
                  const active = direction === dir;
                  return (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => setDirection(dir)}
                      className={`h-7 cursor-pointer rounded-xs border font-mono text-[10px] transition-colors sm:h-6 ${
                        active
                          ? "border-amber-600 bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                          : "border-(--tsh-border) bg-(--tsh-canvas) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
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
              className="h-7 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2 text-[11px] text-(--tsh-text-primary) outline-none focus:border-(--tsh-border-strong)"
            />
          </form>

          <div className="my-2.5 h-px bg-(--tsh-border)" />

          <div className="flex flex-col gap-1.5 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-(--tsh-text-secondary)">Alert sound</span>
              <button
                type="button"
                onClick={() =>
                  setAlertPreferences({ soundEnabled: !state.soundEnabled })
                }
                className={`cursor-pointer rounded-xs border px-2 py-0.5 font-mono text-[10px] ${
                  state.soundEnabled
                    ? "border-(--tsh-border-strong) bg-(--tsh-subtle) text-(--tsh-text-primary)"
                    : "border-(--tsh-border) text-(--tsh-text-muted)"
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
                className={`cursor-pointer rounded-xs border px-2 py-0.5 font-mono text-[10px] disabled:opacity-40 ${
                  state.desktopNotifEnabled && notifPermission === "granted"
                    ? "border-(--tsh-border-strong) bg-(--tsh-subtle) text-(--tsh-text-primary)"
                    : "border-(--tsh-border) text-(--tsh-text-muted)"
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
                  className="flex cursor-pointer items-center justify-between gap-1.5 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2 py-1.5 hover:border-(--tsh-border-strong)"
                >
                  <div className="flex min-w-0 flex-col">
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      <span
                        className={
                          alert.triggered
                            ? "text-(--tsh-text-muted) line-through"
                            : alert.enabled
                              ? "font-semibold text-amber-500"
                              : "text-(--tsh-text-muted)"
                        }
                      >
                        {formatAlertPrice(alert.price)}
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
                        className="cursor-pointer rounded-xs bg-(--tsh-subtle) px-1 py-0.5 text-[9px] text-(--tsh-text-secondary) hover:text-(--tsh-text-primary)"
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
                        className="cursor-pointer rounded-xs px-1.5 py-0.5 text-amber-500 hover:bg-zinc-500/10"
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
                        className="cursor-pointer rounded-xs px-1 py-0.5 text-(--tsh-text-muted) hover:bg-zinc-500/10 hover:text-(--tsh-text-primary)"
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
                      className="cursor-pointer rounded-xs px-1 py-0.5 text-(--tsh-text-muted) hover:bg-rose-500/10 hover:text-rose-400"
                    >
                      X
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
