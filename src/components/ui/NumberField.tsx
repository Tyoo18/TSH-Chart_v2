import { NumberInput } from "../NumberInput";

interface NumberFieldProps {
  label: string;
  hint?: string;
  value: number;
  min?: number;
  max?: number;
  integer?: boolean;
  disabled?: boolean;
  onCommit: (next: number) => void;
  ariaLabel?: string;
  suffix?: string;
  inputClassName?: string;
  className?: string;
}

export function NumberField({
  label,
  hint,
  value,
  min,
  max,
  integer = false,
  disabled = false,
  onCommit,
  ariaLabel,
  suffix,
  inputClassName = "w-24",
  className = "",
}: NumberFieldProps) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[11px] ${
            disabled ? "text-(--tsh-text-muted)" : "text-(--tsh-text-secondary)"
          }`}
        >
          {label}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <NumberInput
            value={value}
            min={min}
            max={max}
            integer={integer}
            disabled={disabled}
            ariaLabel={ariaLabel ?? label}
            onCommit={onCommit}
            className={`h-7 border border-(--tsh-border) bg-(--tsh-canvas) px-2 text-right font-mono text-[11px] tabular-nums text-(--tsh-text-primary) outline-none disabled:cursor-not-allowed disabled:opacity-45 ${inputClassName}`}
          />
          {suffix ? (
            <span className="font-mono text-[10px] text-(--tsh-text-muted)">
              {suffix}
            </span>
          ) : null}
        </div>
      </div>
      {hint ? (
        <p className="text-[10px] leading-snug text-(--tsh-text-muted)">{hint}</p>
      ) : null}
    </div>
  );
}
