import { useState } from "react";
import {
  ColorField,
  SegmentedField,
  SettingsSection,
  SettingsTabs,
  SliderField,
  ToggleField,
} from "../../components/ui";
import type { IndicatorSettingsFormProps } from "../types";
import {
  getCvdBaseAsset,
  normalizeCvdParams,
  type CvdDisplayMode,
  type CvdPalettePreset,
  type CvdParams,
  type CvdResetMode,
  type CvdUnitMode,
} from "./types";

const CVD_TABS = [
  { id: "data", label: "Data" },
  { id: "plot", label: "Plot" },
] as const;

const DISPLAY_OPTIONS: { value: CvdDisplayMode; label: string }[] = [
  { value: "candle", label: "Candle" },
  { value: "line", label: "Line" },
  { value: "delta", label: "Delta" },
  { value: "line_delta", label: "Line+D" },
];

const RESET_OPTIONS: { value: CvdResetMode; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "session", label: "Session" },
  { value: "none", label: "None" },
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
      <SettingsTabs tabs={CVD_TABS} activeTab={tab} onChange={setTab} />

      {tab === "data" ? (
        <div className="flex flex-col gap-3">
          <SegmentedField<CvdDisplayMode>
            label="Display mode"
            size="xs"
            value={current.displayMode}
            options={DISPLAY_OPTIONS}
            onChange={(displayMode) => patch({ displayMode })}
          />

          <SegmentedField<CvdResetMode>
            label="Reset period"
            size="xs"
            value={current.resetMode}
            options={RESET_OPTIONS}
            hint="Daily: 00:00 UTC · Session: 00/08/13 UTC · None: Cumulative"
            onChange={(resetMode) => patch({ resetMode })}
          />

          <SegmentedField<CvdUnitMode>
            label="Volume unit"
            size="xs"
            value={current.unitMode}
            options={[
              { value: "base", label: `Base (${baseAsset})` },
              { value: "quote", label: "Quote (USDT)" },
            ]}
            onChange={(unitMode) => patch({ unitMode })}
          />

          <SettingsSection divider>
            <ToggleField
              label="Historical sub-bar wicks (1m/5m/15m)"
              checked={current.enableSubBarWicks}
              onChange={(enableSubBarWicks) => patch({ enableSubBarWicks })}
            />
            <ToggleField
              label="Live @aggTrade intra-bar wicks"
              checked={current.enableLiveWicks}
              onChange={(enableLiveWicks) => patch({ enableLiveWicks })}
            />
            <p className="text-[10px] leading-snug text-(--tsh-text-muted)">
              Open/Close selalu mengikuti taker buy volume bawaan klines. Wick
              histori dihitung dari fold sub-timeframe (maks 3000 bar); chart 1m
              hanya punya wick untuk candle yang berjalan live.
            </p>
          </SettingsSection>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <SegmentedField<CvdPalettePreset>
            label="Color preset"
            size="xs"
            value={current.palettePreset}
            options={PALETTE_PRESETS}
            onChange={(palettePreset) => patch({ palettePreset })}
          />

          {current.palettePreset === "custom" ? (
            <SettingsSection>
              <ColorField
                label="Up"
                value={current.upColor}
                fallbackHex="#22e55c"
                onChange={(upColor) => patch({ upColor })}
              />
              <ColorField
                label="Down"
                value={current.downColor}
                fallbackHex="#d946ef"
                onChange={(downColor) => patch({ downColor })}
              />
              <ColorField
                label="Line"
                value={current.lineColor}
                fallbackHex="#f4f4f5"
                onChange={(lineColor) => patch({ lineColor })}
              />
            </SettingsSection>
          ) : null}

          <SliderField
            label="Line width"
            value={current.lineWidth}
            min={1}
            max={3}
            step={1}
            formatValue={(w) => `${w}px`}
            onChange={(lineWidth) => patch({ lineWidth })}
          />

          <SliderField
            label="Delta bar opacity"
            value={Math.round(current.deltaOpacity * 100)}
            min={15}
            max={100}
            step={5}
            formatValue={(v) => `${v}%`}
            onChange={(v) => patch({ deltaOpacity: v / 100 })}
          />

          <SettingsSection divider>
            <ToggleField
              label="Show zero line (0)"
              checked={current.showZeroLine}
              onChange={(showZeroLine) => patch({ showZeroLine })}
            />
          </SettingsSection>
        </div>
      )}
    </div>
  );
}
