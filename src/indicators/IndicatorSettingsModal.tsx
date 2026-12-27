import { useEffect } from "react";
import type { PairSymbol } from "../core/types";
import { getIndicatorDefinition } from "./registry";
import { resolveInstanceParams } from "./storage";
import type { IndicatorInstance, IndicatorParams } from "./types";

interface IndicatorSettingsModalProps {
  paneId: string | null;
  instance: IndicatorInstance | null;
  symbol: PairSymbol;
  lastParamsBySymbol: Record<string, IndicatorParams>;
  onLiveUpdate: (
    paneId: string,
    instanceId: string,
    nextParams: IndicatorParams,
    symbol: PairSymbol,
  ) => void;
  onReset: (paneId: string, instanceId: string, symbol: PairSymbol) => void;
  onApply: (paneId: string, instanceId: string, symbol: PairSymbol) => void;
  onCancel: () => void;
}

export function IndicatorSettingsModal({
  paneId,
  instance,
  symbol,
  lastParamsBySymbol,
  onLiveUpdate,
  onReset,
  onApply,
  onCancel,
}: IndicatorSettingsModalProps) {
  useEffect(() => {
    if (!paneId || !instance) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [paneId, instance, onCancel]);

  if (!paneId || !instance) {
    return null;
  }

  const def = getIndicatorDefinition(instance.indicatorId);
  const SettingsForm = def?.SettingsForm;
  const resolvedParams = resolveInstanceParams(
    instance,
    symbol,
    lastParamsBySymbol,
  );

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
    >
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col rounded-md border border-(--tsh-border) bg-(--tsh-surface) text-(--tsh-text-primary)">
        <div className="flex shrink-0 items-center justify-between border-b border-(--tsh-border) px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="truncate text-[13px] font-semibold">
              {instance.name}
            </h2>
            <span className="font-mono text-[10px] text-(--tsh-text-muted)">
              {symbol}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            title="Close"
            className="rounded-xs px-1.5 py-0.5 text-[12px] text-(--tsh-text-muted) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary) cursor-pointer"
          >
            X
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          {SettingsForm ? (
            <SettingsForm
              symbol={symbol}
              params={resolvedParams}
              onChange={(nextParams) =>
                onLiveUpdate(paneId, instance.instanceId, nextParams, symbol)
              }
            />
          ) : (
            <div className="rounded-xs border border-dashed border-(--tsh-border) px-3 py-6 text-center text-[11px] text-(--tsh-text-muted)">
              No configurable settings available for this indicator.
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-(--tsh-border) px-4 py-2.5">
          <button
            type="button"
            onClick={() => onReset(paneId, instance.instanceId, symbol)}
            className="rounded-xs border border-(--tsh-border) px-3 py-1.5 text-[11px] font-medium text-(--tsh-text-secondary) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary) cursor-pointer"
          >
            Reset
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xs border border-(--tsh-border) px-3 py-1.5 text-[11px] font-medium text-(--tsh-text-secondary) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary) cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => onApply(paneId, instance.instanceId, symbol)}
              className="rounded-xs bg-(--tsh-accent) px-3 py-1.5 text-[11px] font-semibold text-(--tsh-accent-fg) hover:opacity-90 cursor-pointer"
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
