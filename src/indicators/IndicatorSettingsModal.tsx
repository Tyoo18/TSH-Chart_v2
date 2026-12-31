import { ModalShell } from "../components/ui";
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
    <ModalShell
      open
      title={instance.name}
      subtitle={symbol}
      maxWidthClass="max-w-md"
      onReset={() => onReset(paneId, instance.instanceId, symbol)}
      resetLabel="Reset"
      onClose={onCancel}
      closeLabel="Close"
      onApply={() => onApply(paneId, instance.instanceId, symbol)}
      applyLabel="Apply"
    >
      {SettingsForm ? (
        <SettingsForm
          symbol={symbol}
          params={resolvedParams}
          onChange={(nextParams) =>
            onLiveUpdate(paneId, instance.instanceId, nextParams, symbol)
          }
        />
      ) : (
        <div className="border border-dashed border-(--tsh-border) px-3 py-6 text-center text-[11px] text-(--tsh-text-muted)">
          No configurable settings available for this indicator.
        </div>
      )}
    </ModalShell>
  );
}
