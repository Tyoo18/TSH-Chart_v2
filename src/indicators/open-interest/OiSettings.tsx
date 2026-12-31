import { useMemo } from "react";
import type { IndicatorParams, IndicatorSettingsFormProps } from "../types";
import {
  normalizeOiParams,
  OI_POLL_OPTIONS,
  type OiMode,
  type OiPaneSize,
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

export function OiSettings({
  params: rawParams,
  onChange,
}: IndicatorSettingsFormProps) {
  const params = useMemo(() => normalizeOiParams(rawParams), [rawParams]);

  const update = (patch: Partial<OiParams>) => {
    onChange({ ...params, ...patch } as unknown as IndicatorParams);
  };

  return (
    <div className="flex flex-col gap-3 text-xs text-(--tsh-text-primary)">
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] uppercase text-(--tsh-text-muted)">
          Display Mode
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: "line", label: "Line" },
              { id: "delta", label: "Delta" },
            ] as Array<{ id: OiMode; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => update({ mode: opt.id })}
              className={`h-7 px-2 border rounded-(--tsh-radius-control) text-[11px] cursor-pointer transition-colors ${
                params.mode === opt.id
                  ? "bg-(--tsh-accent) text-(--tsh-accent-fg) border-(--tsh-accent) font-medium"
                  : "bg-(--tsh-surface) text-(--tsh-text-secondary) border-(--tsh-border) hover:text-(--tsh-text-primary)"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] uppercase text-(--tsh-text-muted)">
          Unit
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: "contracts", label: "Contracts" },
              { id: "usdt", label: "USDT (est. live)" },
            ] as Array<{ id: OiUnit; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => update({ unit: opt.id })}
              className={`h-7 px-2 border rounded-(--tsh-radius-control) text-[11px] cursor-pointer transition-colors ${
                params.unit === opt.id
                  ? "bg-(--tsh-accent) text-(--tsh-accent-fg) border-(--tsh-accent) font-medium"
                  : "bg-(--tsh-surface) text-(--tsh-text-secondary) border-(--tsh-border) hover:text-(--tsh-text-primary)"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <span className="text-[10px] uppercase text-(--tsh-text-muted)">
            Poll Interval
          </span>
          <div className="grid grid-cols-4 gap-1">
            {OI_POLL_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => update({ pollIntervalSec: sec })}
                className={`h-7 border rounded-(--tsh-radius-control) text-[10px] cursor-pointer transition-colors ${
                  params.pollIntervalSec === sec
                    ? "bg-(--tsh-accent) text-(--tsh-accent-fg) border-(--tsh-accent) font-medium"
                    : "bg-(--tsh-surface) text-(--tsh-text-secondary) border-(--tsh-border) hover:text-(--tsh-text-primary)"
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[10px] uppercase text-(--tsh-text-muted)">
            Pane Size
          </span>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: "sm", label: "S" },
                { id: "md", label: "M" },
                { id: "lg", label: "L" },
              ] as Array<{ id: OiPaneSize; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => update({ paneSize: opt.id })}
                className={`h-7 border rounded-(--tsh-radius-control) text-[10px] cursor-pointer transition-colors ${
                  params.paneSize === opt.id
                    ? "bg-(--tsh-accent) text-(--tsh-accent-fg) border-(--tsh-accent) font-medium"
                    : "bg-(--tsh-surface) text-(--tsh-text-secondary) border-(--tsh-border) hover:text-(--tsh-text-primary)"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {params.mode === "line" && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-(--tsh-text-secondary)">
            Line Width
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="range"
              min={1}
              max={4}
              step={1}
              value={params.lineWidth}
              onChange={(e) => update({ lineWidth: Number(e.target.value) })}
              aria-label="OI line width"
              className="w-20 accent-(--tsh-accent) cursor-pointer"
            />
            <span className="w-6 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-muted)">
              {params.lineWidth}px
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2 pt-2 border-t border-(--tsh-border)">
        <span className="text-[10px] uppercase text-(--tsh-text-muted)">
          Colors
        </span>
        {COLOR_FIELDS.map((field) => {
          const current = params[field.key];
          return (
            <div
              key={field.key}
              className="flex items-center justify-between gap-2"
            >
              <span className="text-[11px] text-(--tsh-text-secondary)">
                {field.label}
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={current ?? field.fallback}
                  onChange={(e) => update({ [field.key]: e.target.value })}
                  aria-label={field.label}
                  className="w-6 h-5 p-0 border border-(--tsh-border) rounded-(--tsh-radius-control) bg-transparent cursor-pointer"
                />
                <span className="w-13 font-mono text-[10px] text-(--tsh-text-muted) uppercase">
                  {current ?? "Auto"}
                </span>
                <button
                  type="button"
                  disabled={current === null}
                  onClick={() => update({ [field.key]: null })}
                  className="h-5 px-1.5 border border-(--tsh-border) rounded-(--tsh-radius-control) text-[10px] text-(--tsh-text-secondary) hover:text-(--tsh-text-primary) disabled:opacity-40 cursor-pointer disabled:cursor-default"
                >
                  Auto
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
