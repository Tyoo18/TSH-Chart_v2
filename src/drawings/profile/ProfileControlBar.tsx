import { ColorPicker } from "../../components/ColorPicker";
import { NumberInput } from "../../components/NumberInput";
import {
  DEFAULT_NODE_LINE_WIDTH,
  DEFAULT_VP_MIN_PROMINENCE_PCT,
  DEFAULT_VP_SMOOTH_WINDOW,
  getDefaultVpNodeColors,
} from "../../indicators/volume-profile/vpNodes";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { IChartApi } from "lightweight-charts";
import type { VpPeriodProfile } from "../../indicators/volume-profile/types";
import { formatCompactUsdt } from "../measure";
import {
  updateAvpSettings,
  updateDrawingColor,
  updateFrvpSettings,
  updateProfileNodeSettings,
} from "../storage";
import {
  isFrvpDrawing,
  type AvpDrawing,
  type AvpStyle,
  type FrvpDrawing,
  type ProfileMode,
  type ProfileNodeSettings,
  type ProfileSide,
} from "../types";
import { AVP_COLOR_FIELDS, resolveAvpColors } from "./profileColors";

interface ProfileControlBarProps {
  chart: IChartApi;
  symbol: string;
  drawing: FrvpDrawing | AvpDrawing;
  profile: VpPeriodProfile | null;
  loading: boolean;
  uiMode: "dark" | "light";
}

const FRVP_MODES: readonly {
  value: ProfileMode;
  label: string;
  title: string;
}[] = [
  { value: "vol_delta", label: "V+D", title: "Volume + Delta" },
  { value: "volume", label: "Vol", title: "Volume only" },
  { value: "delta", label: "D", title: "Delta only" },
];

const SIDES: readonly { value: ProfileSide; label: string; title: string }[] = [
  { value: "left", label: "L", title: "Anchor histogram to left edge" },
  { value: "right", label: "R", title: "Anchor histogram to right edge" },
];

function getSourceBadge(
  profile: VpPeriodProfile | null,
  loading: boolean,
): string {
  if (!profile || profile.source === "none") return loading ? "..." : "NONE";
  if (profile.source === "tick") return "TICK";
  if (profile.source === "mixed") return "MIX";
  return "EST";
}

export function ProfileControlBar({
  chart,
  symbol,
  drawing,
  profile,
  loading,
  uiMode,
}: ProfileControlBarProps) {
  const [styleOpen, setStyleOpen] = useState(false);
  const [nodesOpen, setNodesOpen] = useState(false);
  const [draftStyle, setDraftStyle] = useState<AvpStyle>(
    drawing.type === "avp" ? (drawing.style ?? {}) : {},
  );
  const [anchor, setAnchor] = useState<{
    left: number;
    top: number;
    maxWidth: number;
  } | null>(null);

  const pendingRef = useRef<{
    symbol: string;
    drawingId: string;
    patch: AvpStyle;
  } | null>(null);
  const debounceRef = useRef<number | null>(null);

  const flushPending = () => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const pending = pendingRef.current;
    if (pending) {
      pendingRef.current = null;
      updateAvpSettings(pending.symbol, pending.drawingId, {
        style: pending.patch,
      });
    }
  };

  useEffect(() => {
    setStyleOpen(false);
    setNodesOpen(false);
    setDraftStyle(drawing.type === "avp" ? (drawing.style ?? {}) : {});
    return () => {
      flushPending();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing.id, symbol]);

  useEffect(() => {
    if (drawing.type === "avp" && !pendingRef.current) {
      setDraftStyle(drawing.style ?? {});
    }
  }, [drawing]);

  useLayoutEffect(() => {
    let chartEl: HTMLElement | null = null;
    try {
      chartEl = chart.chartElement();
    } catch {
      return;
    }

    const measure = () => {
      if (!chartEl) return;
      const rect = chartEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        setAnchor(null);
        return;
      }
      const plotW = chart.paneSize().width;
      const effectiveW = plotW > 0 ? Math.min(plotW, rect.width) : rect.width;
      setAnchor({
        left: rect.left + effectiveW / 2,
        top: rect.top + 8,
        maxWidth: Math.max(220, effectiveW - 16),
      });
    };

    measure();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    ro?.observe(chartEl);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);

    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [chart, drawing.id]);

  if (typeof document === "undefined" || !anchor) return null;

  const side: ProfileSide = drawing.histogramSide ?? "right";
  const srcBadge = getSourceBadge(profile, loading);
  const isEst = profile?.source === "kline_est";
  const totalVolLabel =
    profile && profile.totalVolume > 0
      ? formatCompactUsdt(profile.totalVolume)
      : null;

  const handleFrvpMode = (profileMode: ProfileMode) => {
    updateFrvpSettings(symbol, drawing.id, { profileMode });
  };

  const handleSide = (histogramSide: ProfileSide) => {
    if (isFrvpDrawing(drawing)) {
      updateFrvpSettings(symbol, drawing.id, { histogramSide });
    } else {
      updateAvpSettings(symbol, drawing.id, { histogramSide });
    }
  };

  const handleAvpColor = (key: keyof AvpStyle, hex: string) => {
    setDraftStyle((prev) => ({ ...prev, [key]: hex }));
    const prevPatch =
      pendingRef.current &&
      pendingRef.current.symbol === symbol &&
      pendingRef.current.drawingId === drawing.id
        ? pendingRef.current.patch
        : {};
    pendingRef.current = {
      symbol,
      drawingId: drawing.id,
      patch: { ...prevPatch, [key]: hex },
    };
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      flushPending();
    }, 150);
  };

  const handleResetColors = () => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    pendingRef.current = null;
    setDraftStyle({});
    updateAvpSettings(symbol, drawing.id, { style: null });
  };

  const resolvedAvp = resolveAvpColors(draftStyle, uiMode);
  const barFields = AVP_COLOR_FIELDS.filter((f) => f.group === "bars");
  const lineFields = AVP_COLOR_FIELDS.filter((f) => f.group === "lines");
  const isFrvpDeltaOnly =
    isFrvpDrawing(drawing) && (drawing.profileMode ?? "vol_delta") === "delta";
  const ns: ProfileNodeSettings = drawing.nodeSettings ?? {};
  const nodeDefaults = getDefaultVpNodeColors(uiMode === "light");
  const showVwap = ns.showVwap ?? true;
  const showPeak = ns.showPeak ?? true;
  const showValley = ns.showValley ?? true;
  const updateNodes = (patch: ProfileNodeSettings) => {
    updateProfileNodeSettings(symbol, drawing.id, patch);
  };

  return createPortal(
    <div
      data-profile-control-bar
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        left: anchor.left,
        top: anchor.top,
        maxWidth: anchor.maxWidth,
        transform: "translateX(-50%)",
      }}
      className="fixed z-20 flex flex-col items-center gap-1 select-none"
    >
      <div className="flex flex-wrap items-center gap-1.5 border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-[11px] font-mono tabular-nums text-(--tsh-text-primary)">
        <span className="font-semibold">
          {isFrvpDrawing(drawing) ? "FRVP" : "AVP"}
        </span>

        <span className=" border border-(--tsh-border) bg-(--tsh-subtle) px-1 py-0.5 text-[10px] text-(--tsh-text-secondary)">
          {srcBadge}
        </span>

        {isFrvpDrawing(drawing) && (
          <>
            <span className="h-3 w-px bg-(--tsh-border)" />
            <div className="flex items-center overflow-hidden border border-(--tsh-border)">
              {FRVP_MODES.map((item) => {
                const active =
                  (drawing.profileMode ?? "vol_delta") === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    title={item.title}
                    aria-label={item.title}
                    aria-pressed={active}
                    onClick={() => handleFrvpMode(item.value)}
                    className={`cursor-pointer px-1.5 py-0.5 text-[10px] transition-colors ${
                      active
                        ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                        : "bg-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </>
        )}

        <span className="h-3 w-px bg-(--tsh-border)" />

        <div className="flex items-center overflow-hidden border border-(--tsh-border)">
          {SIDES.map((item) => {
            const active = side === item.value;
            return (
              <button
                key={item.value}
                type="button"
                title={item.title}
                aria-label={item.title}
                aria-pressed={active}
                onClick={() => handleSide(item.value)}
                className={`cursor-pointer px-1.5 py-0.5 text-[10px] transition-colors ${
                  active
                    ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                    : "bg-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {isFrvpDrawing(drawing) && (
          <>
            <span className="h-3 w-px bg-(--tsh-border)" />
            <ColorPicker
              ariaLabel="FRVP color"
              title="FRVP color"
              value={drawing.color ?? (uiMode === "light" ? "#71717a" : "#a1a1aa")}
              onChange={(next) => updateDrawingColor(symbol, drawing.id, next)}
              triggerClassName="flex h-4 w-4 cursor-pointer items-center justify-center border border-(--tsh-border) p-0"
            />
            {drawing.color && (
              <button
                type="button"
                onClick={() => updateDrawingColor(symbol, drawing.id, null)}
                title="Reset FRVP color"
                className="cursor-pointer border border-(--tsh-border) bg-transparent px-1 py-0.5 text-[10px] text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
              >
                Rst
              </button>
            )}
          </>
        )}

        {!isFrvpDrawing(drawing) && (
          <>
            <span className="h-3 w-px bg-(--tsh-border)" />
            <button
              type="button"
              aria-expanded={styleOpen}
              onClick={() => setStyleOpen((prev) => !prev)}
              className={`cursor-pointer border border-(--tsh-border) px-1.5 py-0.5 text-[10px] transition-colors ${
                styleOpen
                  ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                  : "bg-transparent text-(--tsh-text-secondary) hover:text-(--tsh-text-primary)"
              }`}
            >
              Style
            </button>
          </>
        )}

        <span className="h-3 w-px bg-(--tsh-border)" />
        <button
          type="button"
          disabled={isFrvpDeltaOnly}
          aria-expanded={nodesOpen}
          title={
            isFrvpDeltaOnly
              ? "VWAP/Peak/Valley hanya untuk histogram volume"
              : "VWAP, Peak (HVN), Valley (LVN)"
          }
          onClick={() => setNodesOpen((prev) => !prev)}
          className={`cursor-pointer border border-(--tsh-border) px-1.5 py-0.5 text-[10px] transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
            nodesOpen && !isFrvpDeltaOnly
              ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
              : "bg-transparent text-(--tsh-text-secondary) hover:text-(--tsh-text-primary)"
          }`}
        >
          Nodes
        </button>

        {totalVolLabel && (
          <>
            <span className="h-3 w-px bg-(--tsh-border)" />
            <span className="text-(--tsh-text-secondary)">{totalVolLabel}</span>
          </>
        )}

        {isFrvpDrawing(drawing) &&
          isEst &&
          (drawing.profileMode ?? "vol_delta") !== "volume" && (
            <span className="text-[10px] text-(--tsh-text-muted)">
              No delta
            </span>
          )}
      </div>

      {!isFrvpDrawing(drawing) && styleOpen && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-2 text-[10px] font-mono text-(--tsh-text-secondary)">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-(--tsh-text-muted)">Bars</span>
            {barFields.map((field) => (
              <label
                key={field.key}
                className="flex cursor-pointer items-center gap-1"
              >
                <ColorPicker
                  ariaLabel={`AVP ${field.label} color`}
                  title={`AVP ${field.label} color`}
                  value={resolvedAvp[field.key]}
                  onChange={(next) => handleAvpColor(field.key, next)}
                  triggerClassName="flex h-4 w-4 cursor-pointer items-center justify-center border border-(--tsh-border) p-0"
                />
                <span>{field.label}</span>
              </label>
            ))}
          </div>

          <span className="h-3 w-px bg-(--tsh-border)" />

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-(--tsh-text-muted)">Lines</span>
            {lineFields.map((field) => (
              <label
                key={field.key}
                className="flex cursor-pointer items-center gap-1"
              >
                <ColorPicker
                  ariaLabel={`AVP ${field.label} color`}
                  title={`AVP ${field.label} color`}
                  value={resolvedAvp[field.key]}
                  onChange={(next) => handleAvpColor(field.key, next)}
                  triggerClassName="flex h-4 w-4 cursor-pointer items-center justify-center border border-(--tsh-border) p-0"
                />
                <span>{field.label}</span>
              </label>
            ))}
          </div>

          <button
            type="button"
            onClick={handleResetColors}
            title="Reset AVP colors to theme defaults"
            className="cursor-pointer border border-(--tsh-border) bg-transparent px-1.5 py-0.5 text-[10px] text-(--tsh-text-muted) transition-colors hover:bg-(--tsh-subtle) hover:text-(--tsh-text-primary)"
          >
            Reset
          </button>
        </div>
      )}

      {nodesOpen && !isFrvpDeltaOnly && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-2 text-[10px] font-mono text-(--tsh-text-secondary)">
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={showVwap}
              aria-label="Show VWAP"
              onChange={(e) => updateNodes({ showVwap: e.target.checked })}
              className="h-3 w-3 cursor-pointer accent-(--tsh-text-primary)"
            />
            <span>VWAP</span>
            <ColorPicker
              ariaLabel="VWAP color"
              title="VWAP color"
              value={ns.vwapColor ?? nodeDefaults.vwapColor}
              onChange={(next) => updateNodes({ vwapColor: next })}
              triggerClassName="flex h-4 w-4 cursor-pointer items-center justify-center border border-(--tsh-border) p-0"
            />
            <NumberInput
              value={ns.vwapLineWidth ?? DEFAULT_NODE_LINE_WIDTH}
              min={1}
              max={5}
              integer={false}
              ariaLabel="VWAP line width"
              onCommit={(vwapLineWidth) => updateNodes({ vwapLineWidth })}
              className="w-10 border border-(--tsh-border) bg-(--tsh-canvas) px-1 py-0.5 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary)"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={showPeak}
              aria-label="Show Peak (HVN)"
              onChange={(e) => updateNodes({ showPeak: e.target.checked })}
              className="h-3 w-3 cursor-pointer accent-(--tsh-text-primary)"
            />
            <span>Peak</span>
            <ColorPicker
              ariaLabel="Peak color"
              title="Peak color"
              value={ns.peakColor ?? nodeDefaults.peakColor}
              onChange={(next) => updateNodes({ peakColor: next })}
              triggerClassName="flex h-4 w-4 cursor-pointer items-center justify-center border border-(--tsh-border) p-0"
            />
            <NumberInput
              value={ns.peakLineWidth ?? DEFAULT_NODE_LINE_WIDTH}
              min={1}
              max={5}
              integer={false}
              ariaLabel="Peak line width"
              onCommit={(peakLineWidth) => updateNodes({ peakLineWidth })}
              className="w-10 border border-(--tsh-border) bg-(--tsh-canvas) px-1 py-0.5 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary)"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={showValley}
              aria-label="Show Valley (LVN)"
              onChange={(e) => updateNodes({ showValley: e.target.checked })}
              className="h-3 w-3 cursor-pointer accent-(--tsh-text-primary)"
            />
            <span>Valley</span>
            <ColorPicker
              ariaLabel="Valley color"
              title="Valley color"
              value={ns.valleyColor ?? nodeDefaults.valleyColor}
              onChange={(next) => updateNodes({ valleyColor: next })}
              triggerClassName="flex h-4 w-4 cursor-pointer items-center justify-center border border-(--tsh-border) p-0"
            />
            <NumberInput
              value={ns.valleyLineWidth ?? DEFAULT_NODE_LINE_WIDTH}
              min={1}
              max={5}
              integer={false}
              ariaLabel="Valley line width"
              onCommit={(valleyLineWidth) => updateNodes({ valleyLineWidth })}
              className="w-10 border border-(--tsh-border) bg-(--tsh-canvas) px-1 py-0.5 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary)"
            />
          </div>

          <span className="h-3 w-px bg-(--tsh-border)" />

          <div className="flex items-center gap-1">
            <span className="text-(--tsh-text-muted)">Sm</span>
            <NumberInput
              value={ns.nodeSmoothWindow ?? DEFAULT_VP_SMOOTH_WINDOW}
              min={1}
              max={21}
              integer
              ariaLabel="Smoothing bars"
              onCommit={(nodeSmoothWindow) => updateNodes({ nodeSmoothWindow })}
              className="w-10 border border-(--tsh-border) bg-(--tsh-canvas) px-1 py-0.5 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary)"
            />
          </div>

          <div className="flex items-center gap-1">
            <span className="text-(--tsh-text-muted)">Min%</span>
            <NumberInput
              value={ns.nodeMinProminencePct ?? DEFAULT_VP_MIN_PROMINENCE_PCT}
              min={1}
              max={50}
              integer={false}
              ariaLabel="Min diff percent of POC"
              onCommit={(nodeMinProminencePct) =>
                updateNodes({ nodeMinProminencePct })
              }
              className="w-10 border border-(--tsh-border) bg-(--tsh-canvas) px-1 py-0.5 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-primary)"
            />
          </div>

          <button
            type="button"
            onClick={() => updateProfileNodeSettings(symbol, drawing.id, null)}
            title="Reset VWAP/Peak/Valley settings to defaults"
            className="cursor-pointer border border-(--tsh-border) bg-transparent px-1.5 py-0.5 text-[10px] text-(--tsh-text-muted) transition-colors hover:bg-(--tsh-subtle) hover:text-(--tsh-text-primary)"
          >
            Reset
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
