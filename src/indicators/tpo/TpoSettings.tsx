import { useMemo, useState } from "react";
import {
  ColorField,
  NumberField,
  SegmentedField,
  SelectField,
  SettingsSection,
  SettingsTabs,
  SliderField,
  ToggleField,
} from "../../components/ui";
import { getCachedSymbolSpec } from "../../data/binance";
import type { IndicatorParams, IndicatorSettingsFormProps } from "../types";
import {
  normalizeTpoParams,
  type TpoDevelopingAnchor,
  type TpoMode,
  type TpoParams,
  type TpoProfileSide,
} from "./types";

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => {
  const utc = String(hour).padStart(2, "0");
  const wib = String((hour + 7) % 24).padStart(2, "0");
  return { value: hour, label: `${utc}:00 UTC (${wib}:00 WIB)` };
});

type ColorFieldKey =
  | "letterVaColor"
  | "letterOutColor"
  | "pocColor"
  | "vaLineColor"
  | "ibColor"
  | "singlePrintColor"
  | "dividerColor";

const COLOR_FIELDS: Array<{
  key: ColorFieldKey;
  label: string;
  fallback: string;
}> = [
  { key: "letterVaColor", label: "Letters (Inside VA)", fallback: "#f4f4f5" },
  { key: "letterOutColor", label: "Letters (Outside VA)", fallback: "#909099" },
  { key: "pocColor", label: "POC Line & Highlight", fallback: "#f59e0b" },
  { key: "vaLineColor", label: "VA Lines (VAH / VAL)", fallback: "#a1a1aa" },
  { key: "ibColor", label: "Initial Balance (A–B)", fallback: "#22e55c" },
  { key: "singlePrintColor", label: "Single Print Tint", fallback: "#f59e0b" },
  { key: "dividerColor", label: "Session Divider", fallback: "#242429" },
];

const TPO_TABS = [
  { id: "data", label: "Data" },
  { id: "plot", label: "Plot" },
] as const;

const MODE_OPTIONS: Array<{ value: TpoMode; label: string }> = [
  { value: "collapsed", label: "Collapsed" },
  { value: "split", label: "Split (per 30m)" },
];

const SIDE_OPTIONS: Array<{ value: TpoProfileSide; label: string }> = [
  { value: "left", label: "Open to Right" },
  { value: "right", label: "Right to Open" },
];

const ANCHOR_OPTIONS: Array<{ value: TpoDevelopingAnchor; label: string }> = [
  { value: "session_start", label: "Session Start" },
  { value: "right_edge", label: "Right Edge" },
];

const ROW_STEP_OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "manual", label: "Manual" },
] as const;

export function TpoSettings({
  symbol,
  params: rawParams,
  onChange,
}: IndicatorSettingsFormProps) {
  const params = useMemo(() => normalizeTpoParams(rawParams), [rawParams]);
  const spec = useMemo(() => getCachedSymbolSpec(symbol), [symbol]);
  const [tab, setTab] = useState<"data" | "plot">("data");

  const update = (patch: Partial<TpoParams>) => {
    onChange({ ...params, ...patch } as unknown as IndicatorParams);
  };

  return (
    <div className="flex flex-col gap-3 text-[11px] text-(--tsh-text-primary)">
      <SettingsTabs tabs={TPO_TABS} activeTab={tab} onChange={setTab} />

      {tab === "data" ? (
        <div className="flex flex-col gap-3">
          <SegmentedField<TpoMode>
            label="Display Mode"
            value={params.mode}
            options={MODE_OPTIONS}
            onChange={(mode) => update({ mode })}
          />

          <SegmentedField<TpoProfileSide>
            label="Direction"
            value={params.profileSide}
            options={SIDE_OPTIONS}
            onChange={(profileSide) => update({ profileSide })}
          />

          <SettingsSection divider>
            <ToggleField
              label="Show Developing Session"
              checked={params.showDeveloping}
              onChange={(showDeveloping) => update({ showDeveloping })}
            />

            {params.showDeveloping ? (
              <SegmentedField<TpoDevelopingAnchor>
                label="Developing Anchor"
                value={params.developingAnchor}
                options={ANCHOR_OPTIONS}
                onChange={(developingAnchor) => update({ developingAnchor })}
              />
            ) : null}
          </SettingsSection>

          <SelectField<number>
            label="Session Start"
            value={params.sessionStartHourUtc}
            options={HOUR_OPTIONS}
            onChange={(sessionStartHourUtc) => update({ sessionStartHourUtc })}
          />

          <SettingsSection divider>
            <NumberField
              label="Sessions"
              value={params.historySessions}
              min={1}
              max={15}
              integer
              inputClassName="w-20"
              ariaLabel="Number of TPO sessions"
              onCommit={(val) => update({ historySessions: Math.round(val) })}
            />
            <NumberField
              label="Value Area (%)"
              value={params.valueAreaPct}
              min={50}
              max={90}
              integer
              inputClassName="w-20"
              ariaLabel="TPO value area percentage"
              onCommit={(val) => update({ valueAreaPct: Math.round(val) })}
            />
          </SettingsSection>

          <SettingsSection divider>
            <SegmentedField<"auto" | "manual">
              label={`Row Step (${symbol}, tick ${spec.tickSize})`}
              value={params.rowStepMode}
              options={ROW_STEP_OPTIONS}
              onChange={(mode) =>
                update({
                  rowStepMode: mode,
                  customRowStep:
                    mode === "manual" && !params.customRowStep
                      ? spec.tickSize * 10
                      : params.customRowStep,
                })
              }
            />
            {params.rowStepMode === "manual" ? (
              <NumberField
                label="Custom step"
                value={params.customRowStep ?? spec.tickSize}
                min={spec.tickSize}
                inputClassName="w-24"
                ariaLabel="Custom TPO row step"
                onCommit={(val) => update({ customRowStep: val })}
              />
            ) : null}
          </SettingsSection>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <SettingsSection title="Levels & Highlights">
            {(
              [
                { key: "showPoc", label: "Show POC" },
                { key: "extendPoc", label: "Extend POC right" },
                { key: "showValueArea", label: "Show VA Lines (VAH/VAL)" },
                { key: "showIb", label: "Show Initial Balance (A–B)" },
                { key: "showSinglePrints", label: "Highlight Single Prints" },
              ] as const
            ).map((item) => (
              <ToggleField
                key={item.key}
                label={item.label}
                checked={params[item.key]}
                onChange={(checked) => update({ [item.key]: checked })}
              />
            ))}
          </SettingsSection>

          <SettingsSection divider>
            <ToggleField
              label="Letter background"
              checked={params.showLetterBg}
              onChange={(showLetterBg) => update({ showLetterBg })}
            />
            {params.showLetterBg ? (
              <SliderField
                label="Background opacity"
                value={params.letterBgOpacity}
                min={0.2}
                max={1}
                step={0.05}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(letterBgOpacity) => update({ letterBgOpacity })}
              />
            ) : null}
          </SettingsSection>

          <SettingsSection title="Colors" divider>
            {COLOR_FIELDS.map((field) => {
              const current = params[field.key];
              return (
                <ColorField
                  key={field.key}
                  label={field.label}
                  value={current ?? ""}
                  fallbackHex={field.fallback}
                  isAuto={current === null}
                  onChange={(next) => update({ [field.key]: next })}
                  onResetAuto={() => update({ [field.key]: null })}
                />
              );
            })}
          </SettingsSection>
        </div>
      )}
    </div>
  );
}
