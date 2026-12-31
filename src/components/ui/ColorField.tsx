import { ColorPicker } from "../ColorPicker";

interface ColorFieldProps {
  label: string;
  value: string;
  fallbackHex?: string;
  disabled?: boolean;
  isAuto?: boolean;
  onChange: (nextColor: string) => void;
  onResetAuto?: () => void;
  showHex?: boolean;
  className?: string;
}

export function ColorField({
  label,
  value,
  fallbackHex = "#f4f4f5",
  disabled = false,
  isAuto = false,
  onChange,
  onResetAuto,
  showHex = true,
  className = "",
}: ColorFieldProps) {
  const effectiveValue = value && value.trim() !== "" ? value : fallbackHex;

  return (
    <div
      className={`flex items-center justify-between gap-2 ${
        disabled ? "opacity-45" : ""
      } ${className}`}
    >
      <span className="text-[11px] text-(--tsh-text-secondary)">{label}</span>
      <div className="flex items-center gap-1.5 shrink-0">
        <ColorPicker
          value={effectiveValue}
          disabled={disabled}
          ariaLabel={label}
          onChange={onChange}
          showHex={showHex}
          containerClassName="shrink-0"
          triggerClassName={
            showHex
              ? "flex h-7 w-24 cursor-pointer items-center gap-1.5 border border-(--tsh-border) bg-(--tsh-canvas) px-1.5 disabled:cursor-not-allowed"
              : "flex h-6 w-7 cursor-pointer items-center justify-center border border-(--tsh-border) p-0.5 disabled:cursor-not-allowed"
          }
          hexClassName="truncate font-mono text-[10px] uppercase text-(--tsh-text-primary)"
        />
        {onResetAuto ? (
          <button
            type="button"
            disabled={disabled || isAuto}
            onClick={onResetAuto}
            className="h-7 border border-(--tsh-border) bg-(--tsh-canvas) px-2 font-mono text-[10px] text-(--tsh-text-secondary) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary) cursor-pointer disabled:cursor-default disabled:opacity-40"
          >
            Auto
          </button>
        ) : null}
      </div>
    </div>
  );
}
