import { useEffect, useRef, useState } from "react";
import type { LayoutPreset } from "../core/types";

interface LayoutPickerProps {
  value: LayoutPreset;
  onChange: (layout: LayoutPreset) => void;
}

const LAYOUT_ITEMS: Array<{ id: LayoutPreset; label: string }> = [
  { id: "1x1", label: "Single (1)" },
  { id: "2x1", label: "Split Vertical (2)" },
  { id: "1x2", label: "Split Horizontal (2)" },
  { id: "1+2", label: "Main Left + 2 Right (3)" },
  { id: "2+1", label: "2 Left + Main Right (3)" },
  { id: "2x2", label: "Quad Grid (4)" },
];

function LayoutWireframe({
  preset,
  active,
}: {
  preset: LayoutPreset;
  active: boolean;
}) {
  const stroke = active ? "#f4f4f5" : "#71717a";
  const fill = active ? "#242429" : "#141418";

  return (
    <svg
      width="24"
      height="16"
      viewBox="0 0 28 20"
      fill="none"
      className="shrink-0"
    >
      {preset === "1x1" && (
        <rect
          x="1.5"
          y="1.5"
          width="25"
          height="17"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.35"
        />
      )}

      {preset === "2x1" && (
        <>
          <rect
            x="1.5"
            y="1.5"
            width="11.5"
            height="17"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
          <rect
            x="15"
            y="1.5"
            width="11.5"
            height="17"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
        </>
      )}

      {preset === "1x2" && (
        <>
          <rect
            x="1.5"
            y="1.5"
            width="25"
            height="7.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
          <rect
            x="1.5"
            y="11"
            width="25"
            height="7.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
        </>
      )}

      {preset === "1+2" && (
        <>
          <rect
            x="1.5"
            y="1.5"
            width="11.5"
            height="17"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
          <rect
            x="15"
            y="1.5"
            width="11.5"
            height="7.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
          <rect
            x="15"
            y="11"
            width="11.5"
            height="7.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
        </>
      )}

      {preset === "2+1" && (
        <>
          <rect
            x="1.5"
            y="1.5"
            width="11.5"
            height="7.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
          <rect
            x="1.5"
            y="11"
            width="11.5"
            height="7.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
          <rect
            x="15"
            y="1.5"
            width="11.5"
            height="17"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
        </>
      )}

      {preset === "2x2" && (
        <>
          <rect
            x="1.5"
            y="1.5"
            width="11.5"
            height="7.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
          <rect
            x="15"
            y="1.5"
            width="11.5"
            height="7.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
          <rect
            x="1.5"
            y="11"
            width="11.5"
            height="7.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
          <rect
            x="15"
            y="11"
            width="11.5"
            height="7.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.35"
          />
        </>
      )}
    </svg>
  );
}

export function LayoutPicker({ value, onChange }: LayoutPickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Chart grid layout"
        className={`flex items-center gap-1 h-6 px-1.5 transition-colors cursor-pointer ${
          open
            ? "bg-(--tsh-elevated)"
            : "bg-transparent hover:bg-(--tsh-elevated)"
        }`}
      >
        <LayoutWireframe preset={value} active={true} />
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="text-(--tsh-text-muted) shrink-0"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && (
        <div className="fixed top-[calc(2.5rem+env(safe-area-inset-top)+0.25rem)] left-2 z-50 w-max border border-(--tsh-border-strong) bg-(--tsh-surface) p-2.5 sm:absolute sm:left-0 sm:top-full sm:mt-1 sm:z-40">
          <div className="mb-2 px-0.5 text-[10px] font-mono tracking-wider text-(--tsh-text-muted)">
            GRID LAYOUT
          </div>
          <div className="grid grid-cols-3 gap-2">
            {LAYOUT_ITEMS.map((item) => {
              const active = item.id === value;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => {
                    onChange(item.id);
                    setOpen(false);
                  }}
                  className={`flex items-center justify-center p-2 border transition-colors cursor-pointer ${
                    active
                      ? "bg-(--tsh-elevated) border-(--tsh-text-primary)"
                      : "bg-(--tsh-canvas) border-(--tsh-border) hover:border-(--tsh-border-strong)"
                  }`}
                >
                  <LayoutWireframe preset={item.id} active={active} />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
