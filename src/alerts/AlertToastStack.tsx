import {
  dismissAlertToast,
  resetAlert,
  useAlertsStore,
} from "./storage";
import { formatAlertPrice } from "./types";

export function AlertToastStack() {
  const { toasts } = useAlertsStore();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-[calc(2.75rem+env(safe-area-inset-top))] right-3 z-50 flex w-[calc(100vw-1.5rem)] max-w-72 flex-col gap-2 pointer-events-none"
    >
      {toasts.map((toast) => {
        const isUp = toast.direction === "cross_above";
        const dirText = isUp ? "Crossed Above" : "Crossed Below";
        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex flex-col gap-1 rounded-xs border border-(--tsh-border-strong) bg-(--tsh-surface) p-2.5 text-xs text-(--tsh-text-primary)"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold">
                <span className={isUp ? "text-emerald-500" : "text-rose-500"}>
                  {toast.symbol}
                </span>
                <span className="text-(--tsh-text-muted)">{dirText}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissAlertToast(toast.id)}
                className="cursor-pointer rounded-xs px-1 py-0.5 font-mono text-[10px] text-(--tsh-text-muted) hover:bg-zinc-500/10 hover:text-(--tsh-text-primary)"
              >
                X
              </button>
            </div>

            <div className="flex items-baseline justify-between font-mono text-[11px]">
              <span className="font-semibold text-(--tsh-text-primary)">
                {formatAlertPrice(toast.price)}
              </span>
              <span className="text-[10px] text-(--tsh-text-muted)">
                at {formatAlertPrice(toast.triggerPrice)}
              </span>
            </div>

            {toast.note && (
              <div className="text-[11px] text-(--tsh-text-secondary) truncate">
                {toast.note}
              </div>
            )}

            <div className="mt-0.5 flex items-center justify-between pt-1 border-t border-(--tsh-border)">
              <span className="font-mono text-[10px] text-(--tsh-text-muted)">
                {new Date(toast.timestamp).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
              <button
                type="button"
                onClick={() => {
                  resetAlert(toast.symbol, toast.alertId);
                  dismissAlertToast(toast.id);
                }}
                className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10px] text-amber-500 hover:bg-zinc-500/10"
              >
                Re-arm
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
