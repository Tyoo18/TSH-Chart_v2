import { useId } from "react";

interface SliderFieldProps {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  formatValue?: (val: number) => string;
  disabled?: boolean;
  inline?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function SliderField({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  onChange,
  formatValue = (v) => String(v),
  disabled = false,
  inline = true,
  ariaLabel,
  className = "",
}: SliderFieldProps) {
  const id = useId();
  const displayValue = formatValue(value);

  const sliderEl = (
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel ?? label}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`h-1.5 accent-(--tsh-accent) cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
        inline ? "w-24 sm:w-28" : "w-full"
      }`}
    />
  );

  if (inline) {
    return (
      <div className={`flex flex-col gap-1 ${className}`}>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={id}
            className={`text-[11px] ${
              disabled ? "text-(--tsh-text-muted)" : "text-(--tsh-text-secondary)"
            }`}
          >
            {label}
          </label>
          <div className="flex items-center gap-2 shrink-0">
            {sliderEl}
            <span className="min-w-9 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary)">
              {displayValue}
            </span>
          </div>
        </div>
        {hint ? (
          <p className="text-[10px] leading-snug text-(--tsh-text-muted)">{hint}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <label
          htmlFor={id}
          className="tracking-wider text-(--tsh-text-muted) uppercase"
        >
          {label}
        </label>
        <span className="font-mono tabular-nums text-(--tsh-text-primary)">
          {displayValue}
        </span>
      </div>
      {sliderEl}
      {hint ? (
        <p className="text-[10px] leading-snug text-(--tsh-text-muted)">{hint}</p>
      ) : null}
    </div>
  );
}
