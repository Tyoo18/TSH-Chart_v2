import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface ColorPickerProps {
  value: string;
  disabled?: boolean;
  onChange: (nextColor: string) => void;
  ariaLabel?: string;
  title?: string;
  containerClassName?: string;
  triggerClassName?: string;
  swatchClassName?: string;
  showHex?: boolean;
  hexClassName?: string;
}

const SAVED_COLORS_KEY = "tsh_chart_v2_saved_colors";
const SAVED_COLORS_EVENT = "tsh:saved-colors-updated";
const MAX_SAVED_COLORS = 16;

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

interface Hsv {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

function normalizeHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [r, g, b] = cleaned.split("");
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`.toLowerCase();
  }
  return null;
}

function hexToHsv(hex: string): Hsv {
  const norm = normalizeHex(hex) ?? "#f4f4f5";
  const r = Number.parseInt(norm.slice(1, 3), 16) / 255;
  const g = Number.parseInt(norm.slice(3, 5), 16) / 255;
  const b = Number.parseInt(norm.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

function hsvToHex({ h, s, v }: Hsv): string {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const vn = Math.max(0, Math.min(100, v)) / 100;
  const hn = ((h % 360) + 360) % 360;

  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;

  let r: number;
  let g: number;
  let b: number;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function readSavedColors(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_COLORS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => normalizeHex(item))
      .filter((item): item is string => item !== null)
      .slice(0, MAX_SAVED_COLORS);
  } catch {
    return [];
  }
}

function writeSavedColors(colors: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVED_COLORS_KEY, JSON.stringify(colors));
    window.dispatchEvent(new Event(SAVED_COLORS_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function ColorPicker({
  value,
  disabled = false,
  onChange,
  ariaLabel,
  title,
  containerClassName = "",
  triggerClassName,
  swatchClassName = "h-full w-full",
  showHex = false,
  hexClassName = "truncate font-mono text-[10px] text-(--tsh-text-primary)",
}: ColorPickerProps) {
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const [hexDraft, setHexDraft] = useState(value);
  const [savedColors, setSavedColors] = useState<string[]>(readSavedColors);

  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const svRef = useRef<HTMLDivElement | null>(null);
  const hueRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHexDraft(value);
    const norm = normalizeHex(value);
    if (norm && norm !== hsvToHex(hsv)) {
      setHsv(hexToHsv(norm));
    }
    // Only sync from external value changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    const sync = () => setSavedColors(readSavedColors());
    window.addEventListener(SAVED_COLORS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SAVED_COLORS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const updatePopoverPosition = useCallback(() => {
    const trigger = containerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const popW = Math.min(popoverRef.current?.offsetWidth ?? 224, window.innerWidth - 16);
    const popH = Math.min(popoverRef.current?.offsetHeight ?? 316, window.innerHeight - 16);
    const pad = 8;

    let left = rect.right - popW;
    if (left < pad) left = pad;
    if (left + popW > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - popW - pad);
    }

    const spaceBelow = window.innerHeight - rect.bottom - pad;
    const spaceAbove = rect.top - pad;
    let top: number;
    if (spaceBelow >= popH || spaceBelow >= spaceAbove) {
      top = Math.min(rect.bottom + 4, window.innerHeight - popH - pad);
    } else {
      top = Math.max(pad, rect.top - popH - 4);
    }
    top = Math.max(pad, top);

    setPopoverPos({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPopoverPos(null);
      return;
    }
    updatePopoverPosition();
  }, [open, savedColors.length, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    window.addEventListener("resize", updatePopoverPosition);
    window.addEventListener("scroll", updatePopoverPosition, true);
    document.addEventListener("pointerdown", handleOutside, true);
    document.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("resize", updatePopoverPosition);
      window.removeEventListener("scroll", updatePopoverPosition, true);
      document.removeEventListener("pointerdown", handleOutside, true);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, updatePopoverPosition]);

  const commitHsv = useCallback(
    (next: Hsv) => {
      setHsv(next);
      const hex = hsvToHex(next);
      setHexDraft(hex);
      onChange(hex);
    },
    [onChange],
  );

  const updateSvFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const rect = svRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
      commitHsv({
        h: hsv.h,
        s: (x / rect.width) * 100,
        v: 100 - (y / rect.height) * 100,
      });
    },
    [commitHsv, hsv.h],
  );

  const updateHueFromClient = useCallback(
    (clientX: number) => {
      const rect = hueRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      commitHsv({
        h: (x / rect.width) * 360,
        s: hsv.s,
        v: hsv.v,
      });
    },
    [commitHsv, hsv.s, hsv.v],
  );

  const handleSvPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSvFromClient(e.clientX, e.clientY);
  };

  const handleSvPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateSvFromClient(e.clientX, e.clientY);
  };

  const handleHuePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    updateHueFromClient(e.clientX);
  };

  const handleHuePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateHueFromClient(e.clientX);
  };

  const handleHexChange = (raw: string) => {
    setHexDraft(raw);
    const norm = normalizeHex(raw);
    if (norm) {
      setHsv(hexToHsv(norm));
      onChange(norm);
    }
  };

  const handleHexBlur = () => {
    const norm = normalizeHex(hexDraft);
    if (norm) {
      setHexDraft(norm);
      if (norm !== value.toLowerCase()) {
        setHsv(hexToHsv(norm));
        onChange(norm);
      }
    } else {
      setHexDraft(value);
    }
  };

  const currentNorm = normalizeHex(value) ?? hsvToHex(hsv);
  const isCurrentSaved = savedColors.includes(currentNorm);

  const handleSaveCurrent = () => {
    const next = [
      currentNorm,
      ...savedColors.filter((c) => c !== currentNorm),
    ].slice(0, MAX_SAVED_COLORS);
    setSavedColors(next);
    writeSavedColors(next);
  };

  const handleDeleteSaved = (target: string) => {
    const next = savedColors.filter((c) => c !== target);
    setSavedColors(next);
    writeSavedColors(next);
  };

  const defaultTriggerClass = showHex
    ? "flex w-full cursor-pointer items-center gap-1.5 border border-(--tsh-border) bg-(--tsh-canvas) px-1.5 py-1 transition-opacity disabled:cursor-not-allowed disabled:opacity-35"
    : "flex h-6 w-7 cursor-pointer items-center justify-center border border-(--tsh-border) p-0.5 transition-opacity disabled:cursor-not-allowed disabled:opacity-35";

  return (
    <div ref={containerRef} className={`relative inline-flex items-center ${containerClassName}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        onMouseDown={(e) => e.stopPropagation()}
        aria-label={ariaLabel ?? title ?? `Color ${value}`}
        title={title ?? value}
        className={triggerClassName ?? defaultTriggerClass}
        style={showHex ? undefined : { backgroundColor: "var(--tsh-surface)" }}
      >
        <span
          className={showHex ? "h-4 w-5 shrink-0 border border-(--tsh-border)" : swatchClassName}
          style={{ backgroundColor: value }}
        />
        {showHex && <span className={hexClassName}>{value}</span>}
      </button>

      {open && !disabled && typeof document !== "undefined" && createPortal(
        <div
          ref={popoverRef}
          style={
            popoverPos
              ? { top: popoverPos.top, left: popoverPos.left }
              : { top: -9999, left: -9999 }
          }
          onMouseDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()} className="fixed z-[9999] w-56 max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)] overflow-y-auto border border-(--tsh-border) bg-(--tsh-surface) p-2.5 select-none"
        >
          {/* 2D Saturation / Value plane */}
          <div
            ref={svRef}
            role="application"
            aria-label="Color saturation and brightness"
            onPointerDown={handleSvPointerDown}
            onPointerMove={handleSvPointerMove}
            className="relative h-32 w-full cursor-crosshair touch-none border border-(--tsh-border)"
            style={{
              backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
              backgroundImage:
                "linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, transparent)",
            }}
          >
            <span
              className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 border border-white"
              style={{
                left: `${hsv.s}%`,
                top: `${100 - hsv.v}%`,
                backgroundColor: currentNorm,
                boxShadow: "0 0 0 1px rgba(0,0,0,0.65)",
              }}
            />
          </div>

          {/* Hue slider */}
          <div
            ref={hueRef}
            role="slider"
            aria-label="Hue"
            aria-valuemin={0}
            aria-valuemax={360}
            aria-valuenow={Math.round(hsv.h)}
            tabIndex={0}
            onPointerDown={handleHuePointerDown}
            onPointerMove={handleHuePointerMove}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") commitHsv({ ...hsv, h: hsv.h - 5 });
              if (e.key === "ArrowRight") commitHsv({ ...hsv, h: hsv.h + 5 });
            }}
            className="relative mt-2 h-3 w-full cursor-ew-resize touch-none border border-(--tsh-border)"
            style={{
              backgroundImage:
                "linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)",
            }}
          >
            <span
              className="pointer-events-none absolute top-1/2 h-3.5 w-1.5 -translate-x-1/2 -translate-y-1/2 border border-white bg-(--tsh-surface)"
              style={{
                left: `${(hsv.h / 360) * 100}%`,
                boxShadow: "0 0 0 1px rgba(0,0,0,0.6)",
              }}
            />
          </div>

          {/* Preview + Hex input + Save */}
          <div className="mt-2.5 flex items-center gap-1.5">
            <span
              className="h-6 w-6 shrink-0 border border-(--tsh-border)"
              style={{ backgroundColor: currentNorm }}
            />
            <input
              type="text"
              value={hexDraft}
              onChange={(e) => handleHexChange(e.target.value)}
              onBlur={handleHexBlur}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleHexBlur();
                  setOpen(false);
                }
              }}
              maxLength={7}
              aria-label="Hex color value"
              className="min-w-0 flex-1 border border-(--tsh-border) bg-(--tsh-elevated) px-2 py-0.5 font-mono text-[11px] text-(--tsh-text-primary) uppercase outline-none"
            />
            <button
              type="button"
              onClick={handleSaveCurrent}
              title={isCurrentSaved ? "Update saved position" : "Save color"}
              className="h-6 shrink-0 cursor-pointer border border-(--tsh-border) bg-(--tsh-elevated) px-2 font-mono text-[10px] text-(--tsh-text-primary) hover:bg-(--tsh-subtle)"
            >
              {isCurrentSaved ? "Saved" : "+ Save"}
            </button>
          </div>

          {/* Saved colors */}
          <div className="mt-2.5 border-t border-(--tsh-border) pt-2">
            <div className="mb-1 flex items-center justify-between text-[9px] font-mono uppercase text-(--tsh-text-muted)">
              <span>Saved</span>
              <span>{savedColors.length}/{MAX_SAVED_COLORS}</span>
            </div>
            {savedColors.length > 0 ? (
              <div className="grid grid-cols-8 gap-1">
                {savedColors.map((swatch) => {
                  const selected = currentNorm === swatch;
                  return (
                    <div key={swatch} className="group relative">
                      <button
                        type="button"
                        onClick={() => {
                          setHsv(hexToHsv(swatch));
                          setHexDraft(swatch);
                          onChange(swatch);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          handleDeleteSaved(swatch);
                        }}
                        title={`${swatch} (klik kanan untuk hapus)`}
                        className={`block h-5 w-5 cursor-pointer border border-(--tsh-border) ${
                          selected ? "ring-1 ring-(--tsh-text-primary)" : ""
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSaved(swatch);
                        }}
                        aria-label={`Hapus warna ${swatch}`}
                        className="absolute -top-1 -right-1 hidden h-3 w-3 cursor-pointer items-center justify-center border border-(--tsh-border) bg-(--tsh-surface) font-mono text-[8px] leading-none text-(--tsh-text-primary) group-hover:flex"
                      >
                        x
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-[10px] text-(--tsh-text-muted)">
                Klik + Save untuk menyimpan warna.
              </div>
            )}
          </div>

          {/* Default palette swatches */}
          <div className="mt-2.5 border-t border-(--tsh-border) pt-2">
            <div className="mb-1 text-[9px] font-mono uppercase text-(--tsh-text-muted)">
              Preset
            </div>
            <div className="grid grid-cols-7 gap-1">
              {SWATCHES.map((swatch) => {
                const selected = currentNorm === swatch.toLowerCase();
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => {
                      setHsv(hexToHsv(swatch));
                      setHexDraft(swatch);
                      onChange(swatch);
                    }}
                    title={swatch}
                    className={`h-5 w-5 cursor-pointer border border-(--tsh-border) ${
                      selected ? "ring-1 ring-(--tsh-text-primary)" : ""
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                );
              })}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
