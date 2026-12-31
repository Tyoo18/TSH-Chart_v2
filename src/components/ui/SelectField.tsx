import { useId } from "react";

export interface SelectOption<T extends string | number> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SelectFieldProps<T extends string | number> {
  label?: string;
  hint?: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (next: T) => void;
  disabled?: boolean;
  inline?: boolean;
  ariaLabel?: string;
  className?: string;
  selectClassName?: string;
}

export function SelectField<T extends string | number>({
  label,
  hint,
  value,
  options,
  onChange,
  disabled = false,
  inline = false,
  ariaLabel,
  className = "",
  selectClassName = "",
}: SelectFieldProps<T>) {
  const id = useId();

  const selectEl = (
    <select
      id={id}
      disabled={disabled}
      value={value}
      aria-label={ariaLabel ?? label}
      onChange={(e) => {
        const raw = e.target.value;
        const match = options.find((o) => String(o.value) === raw);
        if (match) onChange(match.value);
      }}
      className={`h-7 border border-(--tsh-border) bg-(--tsh-canvas) px-2 font-mono text-[11px] text-(--tsh-text-primary) outline-none cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
        inline ? "min-w-0 max-w-48" : "w-full"
      } ${selectClassName}`}
    >
      {options.map((opt) => (
        <option key={String(opt.value)} value={opt.value} disabled={opt.disabled}>
          {opt.label}
        </option>
      ))}
    </select>
  );

  if (!label) return selectEl;

  if (inline) {
    return (
      <div className={`flex flex-col gap-1 ${className}`}>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={id}
            className={`text-[11px] shrink-0 ${
              disabled ? "text-(--tsh-text-muted)" : "text-(--tsh-text-secondary)"
            }`}
          >
            {label}
          </label>
          {selectEl}
        </div>
        {hint ? (
          <p className="text-[10px] leading-snug text-(--tsh-text-muted)">{hint}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label
        htmlFor={id}
        className="text-[10px] tracking-wider text-(--tsh-text-muted) uppercase"
      >
        {label}
      </label>
      {selectEl}
      {hint ? (
        <p className="text-[10px] leading-snug text-(--tsh-text-muted)">{hint}</p>
      ) : null}
    </div>
  );
}
