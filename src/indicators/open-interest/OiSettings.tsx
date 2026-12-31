import { useMemo } from "react";
import {
  ColorField,
  SegmentedField,
  SettingsSection,
  SliderField,
} from "../../components/ui";
import type { IndicatorParams, IndicatorSettingsFormProps } from "../types";
import {
  normalizeOiParams,
  OI_POLL_OPTIONS,
  type OiMode,
  type OiParams,
  type OiUnit,
} from "./types";

const COLOR_FIELDS: Array<{
  key: "lineColor" | "posColor" | "negColor";
  label: string;
  fallback: string;
}> = [
  { key: "lineColor", label: "Line Color", fallback: "#f4f4f5" },
  { key: "posColor", label: "Delta + Color", fallback: "#22e55c" },
  { key: "negColor", label: "Delta - Color", fallback: "#d946ef" },
];

const MODE_OPTIONS: Array<{ value: OiMode; label: string }> = [
  { value: "line", label: "Line" },
  { value: "delta", label: "Delta" },
];

const UNIT_OPTIONS: Array<{ value: OiUnit; label: string }> = [
  { value: "contracts", label: "Contracts" },
  { value: "usdt", label: "USDT (est. live)" },
];

const POLL_OPTIONS = OI_POLL_OPTIONS.map((sec) => ({
  value: sec,
  label: `${sec}s`,
}));

export function OiSettings({
  params: rawParams,
  onChange,
}: IndicatorSettingsFormProps) {
  const params = useMemo(() => normalizeOiParams(rawParams), [rawParams]);

  const update = (patch: Partial<OiParams>) => {
    onChange({ ...params, ...patch } as unknown as IndicatorParams);
  };

  return (
    <div className="flex flex-col gap-3 text-[11px] text-(--tsh-text-primary)">
      <SegmentedField<OiMode>
        label="Display Mode"
        value={params.mode}
        options={MODE_OPTIONS}
        onChange={(mode) => update({ mode })}
      />

      <SegmentedField<OiUnit>
        label="Unit"
        value={params.unit}
        options={UNIT_OPTIONS}
        onChange={(unit) => update({ unit })}
      />

      <SegmentedField<number>
        label="Poll Interval"
        value={params.pollIntervalSec}
        options={POLL_OPTIONS}
        size="xs"
        onChange={(pollIntervalSec) => update({ pollIntervalSec })}
      />

      {params.mode === "line" ? (
        <SliderField
          label="Line Width"
          value={params.lineWidth}
          min={1}
          max={4}
          step={1}
          formatValue={(v) => `${v}px`}
          onChange={(lineWidth) => update({ lineWidth })}
        />
      ) : null}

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
  );
}
