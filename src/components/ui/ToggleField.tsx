import { useId } from "react";

interface ToggleFieldProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function ToggleField({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
  className = "",
}: ToggleFieldProps) {
  const id = useId();

  return (
    <div
      className={`flex items-start justify-between gap-3 ${
        disabled ? "opacity-50" : ""
      } ${className}`}
    >
      <label
        htmlFor={id}
        className={`flex min-w-0 flex-1 flex-col gap-0.5 select-none ${
          disabled ? "cursor-not-allowed" : "cursor-pointer"
        }`}
      >
        <span className="text-[11px] text-(--tsh-text-secondary)">{label}</span>
        {hint ? (
          <span className="text-[10px] leading-snug text-(--tsh-text-muted)">
            {hint}
          </span>
        ) : null}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-4 w-7 shrink-0 items-center border transition-colors cursor-pointer disabled:cursor-not-allowed ${
          checked
            ? "border-(--tsh-accent) bg-(--tsh-accent)"
            : "border-(--tsh-control-border) bg-(--tsh-canvas)"
        }`}
      >
        <span
          className={`inline-block h-2.5 w-2.5 transition-transform ${
            checked
              ? "translate-x-3.5 bg-(--tsh-accent-fg)"
              : "translate-x-0.5 bg-(--tsh-text-muted)"
          }`}
        />
      </button>
    </div>
  );
}
