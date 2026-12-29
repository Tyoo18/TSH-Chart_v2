import { ColorPicker } from "../../components/ColorPicker";
import { NumberInput } from "../../components/NumberInput";
import type { IndicatorSettingsFormProps } from "../types";
import { resolveWallHeatmapParams, type WallHeatmapStyle } from "./types";
import { clearWallTrail } from "./wallHeatmapStore";

function NumberField({
  value,
  min,
  max,
  step = 1,
  round = false,
  onCommit,
  className = "",
}: {
  value: number;
  min: number;
  max?: number;
  step?: number | "any";
  round?: boolean;
  onCommit: (next: number) => void;
  className?: string;
}) {
  return (
    <NumberInput
      value={value}
      min={min}
      max={max}
      integer={round || step === 1}
      onCommit={onCommit}
      className={className}
    />
  );
}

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
      <div className=" border border-(--tsh-border) bg-(--tsh-canvas) p-2 text-[11px] text-(--tsh-text-secondary)">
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
        <div className="flex border border-(--tsh-border) overflow-hidden">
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
        <div className="flex items-center justify-between gap-3">
          <span className="text-[10px] text-(--tsh-text-muted)">Seconds (0 = Off)</span>
          <NumberField
            min={0}
            max={3600}
            step={15}
            round
            value={p.minPersistSeconds}
            onCommit={(minPersistSeconds) => patch({ minPersistSeconds })}
            className="h-7 w-20 border border-(--tsh-border) bg-(--tsh-canvas) px-2 text-right font-mono text-[11px] outline-none"
          />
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
        <NumberField
          min={0.2}
          max={10}
          step={0.1}
          value={p.maxDistancePct}
          onCommit={(maxDistancePct) => patch({ maxDistancePct })}
          className="h-7 w-20 border border-(--tsh-border) bg-(--tsh-canvas) px-2 text-right font-mono text-[11px] outline-none"
        />
      </label>

      <label className="flex items-center justify-between gap-3">
        <span className="text-(--tsh-text-secondary)">History (minutes)</span>
        <NumberField
          min={5}
          max={120}
          step={5}
          round
          value={p.historyMinutes}
          onCommit={(historyMinutes) => patch({ historyMinutes })}
          className="h-7 w-20 border border-(--tsh-border) bg-(--tsh-canvas) px-2 text-right font-mono text-[11px] outline-none"
        />
      </label>

      <label className="flex items-center justify-between gap-3">
        <span className="text-(--tsh-text-secondary)">Sample interval (ms)</span>
        <NumberField
          min={1000}
          max={10000}
          step={500}
          round
          value={p.sampleIntervalMs}
          onCommit={(sampleIntervalMs) => patch({ sampleIntervalMs })}
          className="h-7 w-20 border border-(--tsh-border) bg-(--tsh-canvas) px-2 text-right font-mono text-[11px] outline-none"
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
          <ColorPicker
            value={p.bidColor}
            ariaLabel="Wall bid color"
            onChange={(next) => patch({ bidColor: next })}
            triggerClassName="flex h-6 w-8 cursor-pointer items-center justify-center border border-(--tsh-border) p-0.5"
          />
          <ColorPicker
            value={p.askColor}
            ariaLabel="Wall ask color"
            onChange={(next) => patch({ askColor: next })}
            triggerClassName="flex h-6 w-8 cursor-pointer items-center justify-center border border-(--tsh-border) p-0.5"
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
        className="mt-1 h-7 cursor-pointer border border-(--tsh-border) bg-(--tsh-canvas) font-mono text-[10px] text-(--tsh-text-secondary) hover:text-(--tsh-text-primary)"
      >
        Clear {symbol} Trail History
      </button>
    </div>
  );
}
