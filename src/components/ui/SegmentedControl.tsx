import type { ReactNode } from "react";

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
  title?: string;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string | number> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  size?: "sm" | "xs";
  fullWidth?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "sm",
  fullWidth = true,
  className = "",
}: SegmentedControlProps<T>) {
  const padClass = size === "xs" ? "px-2 py-1 text-[10px]" : "px-2.5 py-1.5 text-[11px]";

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`flex overflow-hidden border border-(--tsh-border) ${
        fullWidth ? "w-full" : "w-fit"
      } ${className}`}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            disabled={opt.disabled}
            aria-pressed={active}
            title={opt.title}
            onClick={() => onChange(opt.value)}
            className={`${fullWidth ? "flex-1" : ""} whitespace-nowrap font-mono transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${padClass} ${
              idx > 0 ? "border-l border-(--tsh-border)" : ""
            } ${
              active
                ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                : "bg-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface SegmentedFieldProps<T extends string | number>
  extends SegmentedControlProps<T> {
  label: string;
  hint?: string;
  rightSlot?: ReactNode;
}

export function SegmentedField<T extends string | number>({
  label,
  hint,
  rightSlot,
  ...controlProps
}: SegmentedFieldProps<T>) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] tracking-wider text-(--tsh-text-muted) uppercase">
          {label}
        </span>
        {rightSlot}
      </div>
      <SegmentedControl ariaLabel={controlProps.ariaLabel ?? label} {...controlProps} />
      {hint ? (
        <p className="text-[10px] leading-snug text-(--tsh-text-muted)">{hint}</p>
      ) : null}
    </div>
  );
}
