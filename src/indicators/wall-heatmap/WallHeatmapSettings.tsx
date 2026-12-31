import {
  ColorField,
  NumberField,
  SegmentedField,
  SettingsSection,
  SliderField,
  ToggleField,
} from "../../components/ui";
import type { IndicatorSettingsFormProps } from "../types";
import { resolveWallHeatmapParams, type WallHeatmapStyle } from "./types";
import { clearWallTrail } from "./wallHeatmapStore";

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

  const persistLabel =
    p.minPersistSeconds === 0
      ? "Off"
      : p.minPersistSeconds >= 60 && p.minPersistSeconds % 60 === 0
        ? `${p.minPersistSeconds / 60}m`
        : `${p.minPersistSeconds}s`;

  return (
    <div className="flex flex-col gap-3 text-[11px] text-(--tsh-text-primary)">
      <div className="border border-(--tsh-border) bg-(--tsh-canvas) p-2 text-[11px] text-(--tsh-text-secondary)">
        Threshold tembok dan tick grouping mengikuti setingan panel{" "}
        <span className="font-mono font-semibold text-(--tsh-text-primary)">
          L2 DOM
        </span>
        . Naikkan <span className="font-mono">Min persist</span> atau aktifkan{" "}
        <span className="font-mono">Hide pulled</span> untuk menyisakan tembok
        yang masih aktif.
      </div>

      <SegmentedField<WallHeatmapStyle>
        label="Render style"
        value={p.renderStyle}
        options={STYLE_OPTIONS}
        onChange={(renderStyle) => patch({ renderStyle })}
      />

      {p.renderStyle === "dither" ? (
        <SliderField
          label="Pixel size"
          value={p.dotSize}
          min={1}
          max={4}
          step={1}
          formatValue={(v) => `${v}px`}
          onChange={(dotSize) => patch({ dotSize })}
        />
      ) : null}

      <SliderField
        label="Max opacity"
        value={p.maxOpacity}
        min={0.1}
        max={0.95}
        step={0.05}
        formatValue={(v) => `${Math.round(v * 100)}%`}
        onChange={(maxOpacity) => patch({ maxOpacity })}
      />

      <SettingsSection title="Filtering & History" divider>
        <NumberField
          label={`Min persist (${persistLabel})`}
          hint="Seconds (0 = Off)"
          value={p.minPersistSeconds}
          min={0}
          max={3600}
          integer
          inputClassName="w-20"
          onCommit={(minPersistSeconds) => patch({ minPersistSeconds })}
        />
        <ToggleField
          label="Hide pulled (live walls only)"
          checked={p.hidePulled}
          onChange={(hidePulled) => patch({ hidePulled })}
        />
        <NumberField
          label="Max distance (%)"
          value={p.maxDistancePct}
          min={0.2}
          max={10}
          inputClassName="w-20"
          onCommit={(maxDistancePct) => patch({ maxDistancePct })}
        />
        <NumberField
          label="History (minutes)"
          value={p.historyMinutes}
          min={5}
          max={120}
          integer
          inputClassName="w-20"
          onCommit={(historyMinutes) => patch({ historyMinutes })}
        />
        <NumberField
          label="Sample interval (ms)"
          value={p.sampleIntervalMs}
          min={1000}
          max={10000}
          integer
          inputClassName="w-20"
          onCommit={(sampleIntervalMs) => patch({ sampleIntervalMs })}
        />
      </SettingsSection>

      <SettingsSection title="Colors & Display" divider>
        <ColorField
          label="Bid color"
          value={p.bidColor}
          fallbackHex="#22e55c"
          onChange={(bidColor) => patch({ bidColor })}
        />
        <ColorField
          label="Ask color"
          value={p.askColor}
          fallbackHex="#d946ef"
          onChange={(askColor) => patch({ askColor })}
        />
        <ToggleField
          label="Extend live walls"
          checked={p.extendLiveLine}
          onChange={(extendLiveLine) => patch({ extendLiveLine })}
        />
        <ToggleField
          label="Show live USDT labels"
          checked={p.showCurrentLabels}
          onChange={(showCurrentLabels) => patch({ showCurrentLabels })}
        />
      </SettingsSection>

      <button
        type="button"
        onClick={() => clearWallTrail(symbol)}
        className="h-7 cursor-pointer border border-(--tsh-border) bg-(--tsh-canvas) font-mono text-[10px] text-(--tsh-text-secondary) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
      >
        Clear {symbol} Trail History
      </button>
    </div>
  );
}
