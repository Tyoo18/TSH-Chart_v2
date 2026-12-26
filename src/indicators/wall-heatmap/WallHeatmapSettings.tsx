import type { IndicatorSettingsFormProps } from "../types";
import { resolveWallHeatmapParams, type WallHeatmapStyle } from "./types";
import { clearWallTrail } from "./wallHeatmapStore";

const PERSIST_PRESETS = [
  { label: "Off", value: 0 },
  { label: "30s", value: 30 },
  { label: "60s", value: 60 },
  { label: "2m", value: 120 },
  { label: "5m", value: 300 },
  { label: "10m", value: 600 },
  { label: "15m", value: 900 },
];

const STYLE_OPTIONS: Array<{ label: string; value: WallHeatmapStyle }> = [
  { label: "Dither", value: "dither" },
  { label: "Solid", value: "solid" },
];

export function WallHeatmapSettings({
  symbol,
  params,
  onChange,
}: IndicatorSettingsFormProps) {
  const p = resolveWallHeatmapParams(params);

  const patch = (next: Partial<typeof p>) => {
    onChange({ ...p, ...next });
  };

  return (
    <div className="flex flex-col gap-3 text-xs text-(--tsh-text-primary)">
      <div className="rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) p-2 text-[11px] text-(--tsh-text-secondary)">
        Threshold tembok dan tick grouping mengikuti setingan panel{" "}
        <span className="font-mono font-semibold text-(--tsh-text-primary)">
          L2 DOM
        </span>
        . Naikkan <span className="font-mono">Min persist</span> atau aktifkan{" "}
        <span className="font-mono">Hide pulled</span> untuk menyisakan tembok
        yang masih aktif.
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="text-(--tsh-text-secondary)">Render style</span>
        <div className="flex border border-(--tsh-border) rounded-xs overflow-hidden">
          {STYLE_OPTIONS.map((opt, idx) => {
            const active = p.renderStyle === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => patch({ renderStyle: opt.value })}
                className={`h-6 px-2.5 font-mono text-[10px] cursor-pointer transition-colors ${
                  idx > 0 ? "border-l border-(--tsh-border)" : ""
                } ${
                  active
                    ? "bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                    : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {p.renderStyle === "dither" && (
        <label className="flex items-center justify-between gap-3">
          <span className="text-(--tsh-text-secondary)">
            Pixel size ({p.dotSize}px)
          </span>
          <input
            type="range"
            min={1}
            max={4}
            step={1}
            value={p.dotSize}
            onChange={(e) => patch({ dotSize: Number(e.target.value) })}
            className="w-28 accent-amber-500"
          />
        </label>
      )}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-(--tsh-text-secondary)">
            Min persist (dwell filter)
          </span>
          <span className="font-mono text-[10px] text-(--tsh-text-muted)">
            {p.minPersistSeconds === 0
              ? "Off"
              : p.minPersistSeconds >= 60 && p.minPersistSeconds % 60 === 0
                ? `${p.minPersistSeconds / 60}m`
                : `${p.minPersistSeconds}s`}
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {PERSIST_PRESETS.map((preset) => {
            const active = p.minPersistSeconds === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => patch({ minPersistSeconds: preset.value })}
                className={`h-6 cursor-pointer rounded-xs border font-mono text-[9.5px] transition-colors ${
                  active
                    ? "border-(--tsh-border-strong) bg-(--tsh-subtle) font-semibold text-(--tsh-text-primary)"
                    : "border-(--tsh-border) bg-(--tsh-canvas) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <label className="flex cursor-pointer items-center justify-between">
        <span className="text-(--tsh-text-secondary)">
          Hide pulled (live walls only)
        </span>
        <input
          type="checkbox"
          checked={p.hidePulled}
          onChange={(e) => patch({ hidePulled: e.target.checked })}
        />
      </label>

      <label className="flex items-center justify-between gap-3">
        <span className="text-(--tsh-text-secondary)">Max distance (%)</span>
        <input
          type="number"
          min={0.2}
          max={10}
          step={0.1}
          value={p.maxDistancePct}
          onChange={(e) =>
            patch({ maxDistancePct: Number(e.target.value) || 2 })
          }
          className="h-7 w-20 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2 text-right font-mono text-[11px] outline-none focus:border-(--tsh-border-strong)"
        />
      </label>

      <label className="flex items-center justify-between gap-3">
        <span className="text-(--tsh-text-secondary)">History (minutes)</span>
        <input
          type="number"
          min={5}
          max={120}
          step={5}
          value={p.historyMinutes}
          onChange={(e) =>
            patch({ historyMinutes: Number(e.target.value) || 30 })
          }
          className="h-7 w-20 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2 text-right font-mono text-[11px] outline-none focus:border-(--tsh-border-strong)"
        />
      </label>

      <label className="flex items-center justify-between gap-3">
        <span className="text-(--tsh-text-secondary)">Sample interval (ms)</span>
        <input
          type="number"
          min={1000}
          max={10000}
          step={500}
          value={p.sampleIntervalMs}
          onChange={(e) =>
            patch({ sampleIntervalMs: Number(e.target.value) || 2000 })
          }
          className="h-7 w-20 rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) px-2 text-right font-mono text-[11px] outline-none focus:border-(--tsh-border-strong)"
        />
      </label>

      <label className="flex items-center justify-between gap-3">
        <span className="text-(--tsh-text-secondary)">
          Max opacity ({Math.round(p.maxOpacity * 100)}%)
        </span>
        <input
          type="range"
          min={0.1}
          max={0.95}
          step={0.05}
          value={p.maxOpacity}
          onChange={(e) => patch({ maxOpacity: Number(e.target.value) })}
          className="w-28 accent-amber-500"
        />
      </label>

      <div className="flex items-center justify-between gap-3">
        <span className="text-(--tsh-text-secondary)">Bid / Ask color</span>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={p.bidColor}
            onChange={(e) => patch({ bidColor: e.target.value })}
            className="h-6 w-8 cursor-pointer border border-(--tsh-border) bg-transparent p-0"
          />
          <input
            type="color"
            value={p.askColor}
            onChange={(e) => patch({ askColor: e.target.value })}
            className="h-6 w-8 cursor-pointer border border-(--tsh-border) bg-transparent p-0"
          />
        </div>
      </div>

      <label className="flex cursor-pointer items-center justify-between">
        <span className="text-(--tsh-text-secondary)">Extend live walls</span>
        <input
          type="checkbox"
          checked={p.extendLiveLine}
          onChange={(e) => patch({ extendLiveLine: e.target.checked })}
        />
      </label>

      <label className="flex cursor-pointer items-center justify-between">
        <span className="text-(--tsh-text-secondary)">Show live USDT labels</span>
        <input
          type="checkbox"
          checked={p.showCurrentLabels}
          onChange={(e) => patch({ showCurrentLabels: e.target.checked })}
        />
      </label>

      <button
        type="button"
        onClick={() => clearWallTrail(symbol)}
        className="mt-1 h-7 cursor-pointer rounded-xs border border-(--tsh-border) bg-(--tsh-canvas) font-mono text-[10px] text-(--tsh-text-secondary) hover:border-(--tsh-border-strong) hover:text-(--tsh-text-primary)"
      >
        Clear {symbol} Trail History
      </button>
    </div>
  );
}
