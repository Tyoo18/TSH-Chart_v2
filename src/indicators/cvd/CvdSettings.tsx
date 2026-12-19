import { useState } from "react";
import type { IndicatorSettingsFormProps } from "../types";
import {
  getCvdBaseAsset,
  normalizeCvdParams,
  type CvdDisplayMode,
  type CvdPalettePreset,
  type CvdPaneSize,
  type CvdParams,
  type CvdResetMode,
  type CvdUnitMode,
} from "./types";

const DISPLAY_OPTIONS: { value: CvdDisplayMode; label: string }[] = [
  { value: "candle", label: "Candle" },
  { value: "line", label: "Line" },
  { value: "delta", label: "Delta" },
  { value: "line_delta", label: "Line+Delta" },
];

const RESET_OPTIONS: { value: CvdResetMode; label: string }[] = [
  { value: "daily", label: "Daily (00:00 UTC)" },
  { value: "session", label: "Session (00/08/13 UTC)" },
  { value: "none", label: "None (Cumulative)" },
];

const PANE_SIZES: { value: CvdPaneSize; label: string }[] = [
  { value: "compact", label: "Compact" },
  { value: "normal", label: "Normal" },
  { value: "tall", label: "Tall" },
];

const PALETTE_PRESETS: { value: CvdPalettePreset; label: string }[] = [
  { value: "mono", label: "Mono" },
  { value: "classic", label: "Classic" },
  { value: "terminal", label: "Terminal" },
  { value: "custom", label: "Custom" },
];

export function CvdSettings({
  symbol,
  params,
  onChange,
}: IndicatorSettingsFormProps) {
  const [tab, setTab] = useState<"data" | "plot">("data");
  const current = normalizeCvdParams(params);
  const baseAsset = getCvdBaseAsset(symbol);

  const patch = (next: Partial<CvdParams>) => {
    onChange({ ...current, ...next });
  };

  return (
    <div className="flex flex-col gap-3 text-[11px] text-(--tsh-text-primary)">
      <div className="flex border-b border-(--tsh-border)">
        {(["data", "plot"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 text-[11px] font-medium capitalize border-b-2 -mb-px cursor-pointer ${
              tab === key
                ? "border-(--tsh-accent) text-(--tsh-text-primary)"
                : "border-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
            }`}
          >
            {key}
          </button>
        ))}
      </div>

      {tab === "data" ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] uppercase text-(--tsh-text-muted)">
              Display mode
            </label>
            <div className="grid grid-cols-4 border border-(--tsh-border) rounded-xs overflow-hidden">
              {DISPLAY_OPTIONS.map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => patch({ displayMode: opt.value })}
                  className={`py-1.5 text-[10px] font-mono cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.displayMode === opt.value
                      ? "bg-(--tsh-subtle) text-(--tsh-text-primary) font-semibold"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] uppercase text-(--tsh-text-muted)">
              Reset period
            </label>
            <select
              value={current.resetMode}
              onChange={(e) =>
                patch({ resetMode: e.target.value as CvdResetMode })
              }
              className="rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2.5 py-1.5 text-[11px] text-(--tsh-text-primary) outline-none focus:border-(--tsh-border-strong)"
            >
              {RESET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] uppercase text-(--tsh-text-muted)">
              Volume unit
            </label>
            <div className="grid grid-cols-2 border border-(--tsh-border) rounded-xs overflow-hidden">
              {(
                [
                  { value: "base", label: `Base Qty (${baseAsset})` },
                  { value: "quote", label: "Quote (USDT)" },
                ] as { value: CvdUnitMode; label: string }[]
              ).map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => patch({ unitMode: opt.value })}
                  className={`py-1.5 text-[10px] font-mono cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.unitMode === opt.value
                      ? "bg-(--tsh-subtle) text-(--tsh-text-primary) font-semibold"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-1 border-t border-(--tsh-border)">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Historical sub-bar wicks (1m/5m/15m)</span>
              <input
                type="checkbox"
                checked={current.enableSubBarWicks}
                onChange={(e) => patch({ enableSubBarWicks: e.target.checked })}
                className="accent-(--tsh-accent) cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Live @aggTrade intra-bar wicks</span>
              <input
                type="checkbox"
                checked={current.enableLiveWicks}
                onChange={(e) => patch({ enableLiveWicks: e.target.checked })}
                className="accent-(--tsh-accent) cursor-pointer"
              />
            </label>
            <p className="text-[10px] leading-snug text-(--tsh-text-muted)">
              Open/Close selalu mengikuti taker buy volume bawaan klines. Wick
              histori dihitung dari fold sub-timeframe (maks 3000 bar); chart 1m
              hanya punya wick untuk candle yang berjalan live.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] uppercase text-(--tsh-text-muted)">
              Color preset
            </label>
            <div className="grid grid-cols-4 border border-(--tsh-border) rounded-xs overflow-hidden">
              {PALETTE_PRESETS.map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => patch({ palettePreset: opt.value })}
                  className={`py-1.5 text-[10px] font-mono cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.palettePreset === opt.value
                      ? "bg-(--tsh-subtle) text-(--tsh-text-primary) font-semibold"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {current.palettePreset === "custom" ? (
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: "upColor", label: "Up" },
                  { key: "downColor", label: "Down" },
                  { key: "lineColor", label: "Line" },
                ] as const
              ).map(({ key, label }) => (
                <label
                  key={key}
                  className="flex flex-col gap-1 text-[10px] text-(--tsh-text-muted)"
                >
                  <span>{label}</span>
                  <div className="flex items-center gap-1.5 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-1.5 py-1">
                    <input
                      type="color"
                      value={current[key]}
                      onChange={(e) => patch({ [key]: e.target.value })}
                      className="h-4 w-5 border-0 bg-transparent p-0 cursor-pointer"
                    />
                    <span className="font-mono text-[10px] text-(--tsh-text-primary)">
                      {current[key]}
                    </span>
                  </div>
                </label>
              ))}
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] uppercase text-(--tsh-text-muted)">
              Sub-pane height
            </label>
            <div className="grid grid-cols-3 border border-(--tsh-border) rounded-xs overflow-hidden">
              {PANE_SIZES.map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => patch({ paneSize: opt.value })}
                  className={`py-1.5 text-[10px] font-mono cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.paneSize === opt.value
                      ? "bg-(--tsh-subtle) text-(--tsh-text-primary) font-semibold"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] uppercase text-(--tsh-text-muted)">
              Line width
            </label>
            <div className="flex border border-(--tsh-border) rounded-xs overflow-hidden">
              {[1, 2, 3].map((w, idx) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => patch({ lineWidth: w })}
                  className={`px-2.5 py-1 text-[10px] font-mono cursor-pointer ${
                    idx > 0 ? "border-l border-(--tsh-border)" : ""
                  } ${
                    current.lineWidth === w
                      ? "bg-(--tsh-subtle) text-(--tsh-text-primary) font-semibold"
                      : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {w}px
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] text-(--tsh-text-muted)">
              <span className="uppercase">Delta bar opacity</span>
              <span className="font-mono tabular-nums text-(--tsh-text-primary)">
                {Math.round(current.deltaOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              value={Math.round(current.deltaOpacity * 100)}
              onChange={(e) =>
                patch({ deltaOpacity: Number(e.target.value) / 100 })
              }
              className="accent-(--tsh-accent) cursor-pointer"
            />
          </div>

          <label className="flex items-center justify-between gap-2 pt-1 border-t border-(--tsh-border) cursor-pointer">
            <span>Show zero line (0)</span>
            <input
              type="checkbox"
              checked={current.showZeroLine}
              onChange={(e) => patch({ showZeroLine: e.target.checked })}
              className="accent-(--tsh-accent) cursor-pointer"
            />
          </label>
        </div>
      )}
    </div>
  );
}
