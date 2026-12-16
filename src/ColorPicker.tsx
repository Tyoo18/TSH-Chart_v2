import { useEffect, useRef, useState } from "react";

interface ColorPickerProps {
  value: string;
  disabled?: boolean;
  onChange: (nextColor: string) => void;
}

const SWATCHES = [
  "#ffffff",
  "#f4f4f5",
  "#e4e4e7",
  "#a1a1aa",
  "#71717a",
  "#52525b",
  "#18181b",
  "#09090b",
  "#d97706",
  "#eab308",
  "#10b981",
  "#06b6d4",
  "#3b82f6",
  "#ef4444",
];

export function ColorPicker({
  value,
  disabled = false,
  onChange,
}: ColorPickerProps) {
  const [open, setOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState(value);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHexDraft(value);
  }, [value]);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const handleHexCommit = (raw: string) => {
    setHexDraft(raw);
    const cleaned = raw.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) {
      onChange(cleaned.toLowerCase());
    }
  };

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        title={value}
        className="flex h-6 w-7 cursor-pointer items-center justify-center rounded-xs border border-(--tsh-border-strong) p-0.5 transition-opacity disabled:cursor-not-allowed disabled:opacity-35"
        style={{ backgroundColor: "var(--tsh-surface)" }}
      >
        <span
          className="h-full w-full rounded-[1px]"
          style={{ backgroundColor: value }}
        />
      </button>

      {open && !disabled && (
        <div className="absolute right-0 top-full z-50 mt-1 w-48 rounded-md border border-(--tsh-border-strong) bg-(--tsh-surface) p-2.5 shadow-xl">
          <div className="grid grid-cols-7 gap-1">
            {SWATCHES.map((swatch) => {
              const selected = value.toLowerCase() === swatch.toLowerCase();
              return (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => {
                    onChange(swatch);
                    setOpen(false);
                  }}
                  title={swatch}
                  className={`h-5 w-5 cursor-pointer rounded-xs border transition-transform hover:scale-105 ${
                    selected
                      ? "border-(--tsh-text-primary) ring-1 ring-(--tsh-text-primary)"
                      : "border-(--tsh-border-strong)"
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              );
            })}
          </div>

          <div className="mt-2.5 flex items-center gap-1.5 border-t border-(--tsh-border) pt-2">
            <input
              type="color"
              value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#f4f4f5"}
              onChange={(e) => onChange(e.target.value)}
              className="h-6 w-7 shrink-0 cursor-pointer border border-(--tsh-border) bg-transparent p-0"
            />
            <input
              type="text"
              value={hexDraft}
              onChange={(e) => handleHexCommit(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setOpen(false);
              }}
              maxLength={7}
              className="min-w-0 flex-1 rounded-xs border border-(--tsh-border) bg-(--tsh-elevated) px-2 py-1 font-mono text-[11px] text-(--tsh-text-primary) uppercase outline-none"
            />
          </div>
        </div>
      )}
    </div>
  );
}
