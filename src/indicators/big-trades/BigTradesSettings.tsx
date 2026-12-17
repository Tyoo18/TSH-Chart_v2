import { useEffect, useState } from "react";
import type { SymbolSpec } from "../../core/types";
import { getSymbolSpec } from "../../data/binance";
import type { IndicatorSettingsFormProps } from "../types";
import {
  BIG_TRADES_PRESETS,
  formatCompactUsdt,
  getNotionalPresetsForSymbol,
  normalizeBigTradesParams,
  type BigTradesPalettePreset,
  type BigTradesParams,
  type BigTradesSideFilter,
  type BigTradesStyle,
} from "./types";

type SettingsTab = "data" | "plot";

interface NumberFieldProps {
  value: number;
  min: number;
  max?: number;
  step?: number;
  onCommit: (next: number) => void;
}

function NumberField({
  value,
  min,
  max,
  step = 1,
  onCommit,
}: NumberFieldProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const clamp = (num: number): number => {
    const lower = Math.max(min, num);
    return max !== undefined ? Math.min(max, lower) : lower;
  };

  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      value={editing ? draft : String(value)}
      onFocus={() => {
        setEditing(true);
        setDraft(String(value));
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw === "") return;
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= min) {
          onCommit(max !== undefined ? Math.min(max, parsed) : parsed);
        }
      }}
      onBlur={() => {
        const parsed = Number(draft);
        if (draft !== "" && Number.isFinite(parsed)) {
          onCommit(clamp(parsed));
        }
        setEditing(false);
      }}
      className="w-full rounded-xs border border-(--tsh-border) bg-(--tsh-elevated) px-2 py-1 font-mono text-[11px] text-(--tsh-text-primary) tabular-nums focus:border-(--tsh-border-strong) focus:outline-none"
    />
  );
}

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (nextHex: string) => void;
}

function ColorField({ label, value, onChange }: ColorFieldProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] text-(--tsh-text-secondary)">{label}</span>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-6 cursor-pointer rounded-xs border border-(--tsh-border) bg-transparent p-0"
        />
        <input
          type="text"
          value={editing ? draft : value}
          onFocus={() => {
            setEditing(true);
            setDraft(value);
          }}
          onChange={(e) => {
            const raw = e.target.value.trim();
            setDraft(raw);
            if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw)) {
              onChange(raw);
            }
          }}
          onBlur={() => setEditing(false)}
          className="w-20 rounded-xs border border-(--tsh-border) bg-(--tsh-elevated) px-2 py-1 font-mono text-[11px] text-(--tsh-text-primary) focus:border-(--tsh-border-strong) focus:outline-none"
        />
      </div>
    </div>
  );
}

export function BigTradesSettings({
  symbol,
  params,
  onChange,
}: IndicatorSettingsFormProps) {
  const [tab, setTab] = useState<SettingsTab>("data");
  const [spec, setSpec] = useState<SymbolSpec>({
    tickSize: 0.01,
    precision: 2,
  });

  const current = normalizeBigTradesParams(params, symbol);
  const presets = getNotionalPresetsForSymbol(symbol);

  useEffect(() => {
    let cancelled = false;
    getSymbolSpec(symbol)
      .then((next) => {
        if (!cancelled) setSpec(next);
      })
      .catch(() => {
        // Keep fallback spec
      });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  const update = (patch: Partial<BigTradesParams>) => {
    onChange({ ...current, ...patch });
  };

  const spanPrice = (current.maxTickRange * spec.tickSize).toFixed(
    spec.precision,
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex border-b border-(--tsh-border)">
        {(["data", "plot"] as const).map((id) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`border-b-2 px-3 py-1.5 text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                active
                  ? "border-(--tsh-accent) text-(--tsh-text-primary)"
                  : "border-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
              }`}
            >
              {id}
            </button>
          );
        })}
      </div>

      {tab === "data" ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-(--tsh-text-secondary)">
                Min Notional (USDT)
              </span>
              <span className="font-mono text-[10px] text-(--tsh-text-muted)">
                Scoped to {symbol}
              </span>
            </div>
            <NumberField
              value={current.minNotional}
              min={100}
              step={1000}
              onCommit={(minNotional) => update({ minNotional })}
            />
            <div className="flex flex-wrap gap-1">
              {presets.map((val) => {
                const active = current.minNotional === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => update({ minNotional: val })}
                    className={`rounded-xs border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                      active
                        ? "border-(--tsh-accent) bg-(--tsh-accent) font-semibold text-(--tsh-accent-fg)"
                        : "border-(--tsh-border) bg-(--tsh-elevated) text-(--tsh-text-secondary) hover:text-(--tsh-text-primary)"
                    }`}
                  >
                    {formatCompactUsdt(val)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-(--tsh-border)">
            <span className="text-[11px] text-(--tsh-text-secondary)">
              Side Filter
            </span>
            <div className="flex overflow-hidden rounded-xs border border-(--tsh-border)">
              {(["both", "buy", "sell"] as BigTradesSideFilter[]).map(
                (side, idx) => {
                  const active = current.sideFilter === side;
                  return (
                    <button
                      key={side}
                      type="button"
                      onClick={() => update({ sideFilter: side })}
                      className={`px-2.5 py-1 font-mono text-[10px] uppercase cursor-pointer ${
                        idx > 0 ? "border-l border-(--tsh-border)" : ""
                      } ${
                        active
                          ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                          : "bg-(--tsh-surface) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                      }`}
                    >
                      {side}
                    </button>
                  );
                },
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2 border-t border-(--tsh-border)">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-[11px] text-(--tsh-text-secondary)">
                Group split fills (clustering)
              </span>
              <input
                type="checkbox"
                checked={current.clusterEnabled}
                onChange={(e) => update({ clusterEnabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-(--tsh-accent) cursor-pointer"
              />
            </label>

            {current.clusterEnabled && (
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-(--tsh-text-muted)">
                    Window (ms)
                  </span>
                  <NumberField
                    value={current.clusterWindowMs}
                    min={10}
                    max={5000}
                    step={10}
                    onCommit={(clusterWindowMs) => update({ clusterWindowMs })}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-(--tsh-text-muted)">
                    Max Tick Range ({spanPrice})
                  </span>
                  <NumberField
                    value={current.maxTickRange}
                    min={0}
                    max={200}
                    step={1}
                    onCommit={(maxTickRange) => update({ maxTickRange })}
                  />
                </div>
              </div>
            )}

            <p className="text-[10px] leading-snug text-(--tsh-text-muted)">
              Menggabungkan fill searah sebelum dicek ke Min Notional. Data awal
              memuat 1000 aggTrade terbaru lalu lanjut stream live.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-(--tsh-border)">
            <span className="text-[11px] text-(--tsh-text-secondary) shrink-0">
              Max Bubbles
            </span>
            <div className="w-24">
              <NumberField
                value={current.maxBubbles}
                min={20}
                max={1000}
                step={20}
                onCommit={(maxBubbles) => update({ maxBubbles })}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-(--tsh-text-secondary)">
              Palette
            </span>
            <div className="flex overflow-hidden rounded-xs border border-(--tsh-border)">
              {(["terminal", "classic"] as const).map((presetKey, idx) => {
                const preset = BIG_TRADES_PRESETS[presetKey];
                const active = current.palettePreset === presetKey;
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() =>
                      update({
                        palettePreset: presetKey as BigTradesPalettePreset,
                        buyColor: preset.buyColor,
                        sellColor: preset.sellColor,
                      })
                    }
                    className={`px-2.5 py-1 font-mono text-[10px] cursor-pointer ${
                      idx > 0 ? "border-l border-(--tsh-border)" : ""
                    } ${
                      active
                        ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                        : "bg-(--tsh-surface) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <ColorField
              label="Buy Color"
              value={current.buyColor}
              onChange={(buyColor) =>
                update({ palettePreset: "custom", buyColor })
              }
            />
            <ColorField
              label="Sell Color"
              value={current.sellColor}
              onChange={(sellColor) =>
                update({ palettePreset: "custom", sellColor })
              }
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-(--tsh-border)">
            <span className="text-[11px] text-(--tsh-text-secondary)">
              Style
            </span>
            <div className="flex overflow-hidden rounded-xs border border-(--tsh-border)">
              {(["filled", "ring"] as BigTradesStyle[]).map((style, idx) => {
                const active = current.plotStyle === style;
                return (
                  <button
                    key={style}
                    type="button"
                    onClick={() => update({ plotStyle: style })}
                    className={`px-2.5 py-1 font-mono text-[10px] uppercase cursor-pointer ${
                      idx > 0 ? "border-l border-(--tsh-border)" : ""
                    } ${
                      active
                        ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                        : "bg-(--tsh-surface) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                    }`}
                  >
                    {style}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-(--tsh-text-secondary)">Opacity</span>
              <span className="font-mono text-[10px] text-(--tsh-text-muted) tabular-nums">
                {Math.round(current.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={95}
              value={Math.round(current.opacity * 100)}
              onChange={(e) =>
                update({ opacity: Number(e.target.value) / 100 })
              }
              className="w-full accent-(--tsh-accent) cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-[10px] text-(--tsh-text-muted)">
                Min Radius (px)
              </span>
              <NumberField
                value={current.minRadius}
                min={3}
                max={20}
                onCommit={(minRadius) =>
                  update({
                    minRadius,
                    maxRadius: Math.max(minRadius, current.maxRadius),
                  })
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] text-(--tsh-text-muted)">
                Max Radius (px)
              </span>
              <NumberField
                value={current.maxRadius}
                min={current.minRadius}
                max={48}
                onCommit={(maxRadius) => update({ maxRadius })}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2 border-t border-(--tsh-border)">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-[11px] text-(--tsh-text-secondary)">
                Show notional label
              </span>
              <input
                type="checkbox"
                checked={current.showLabels}
                onChange={(e) => update({ showLabels: e.target.checked })}
                className="h-3.5 w-3.5 accent-(--tsh-accent) cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-[11px] text-(--tsh-text-secondary)">
                Show outline halo
              </span>
              <input
                type="checkbox"
                checked={current.showHalo}
                onChange={(e) => update({ showHalo: e.target.checked })}
                className="h-3.5 w-3.5 accent-(--tsh-accent) cursor-pointer"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
