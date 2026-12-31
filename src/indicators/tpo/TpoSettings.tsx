import { useMemo, useState } from "react";
import { NumberInput } from "../../components/NumberInput";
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
  return { hour, label: `${utc}:00 UTC (${wib}:00 WIB)` };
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
    <div className="flex flex-col gap-3 text-xs text-(--tsh-text-primary)">
      <div className="grid grid-cols-2 gap-1 p-0.5 border border-(--tsh-border) rounded-(--tsh-radius-control) bg-(--tsh-canvas)">
        {(
          [
            { id: "data", label: "Data" },
            { id: "plot", label: "Plot & Colors" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`h-6 rounded-(--tsh-radius-control) text-[11px] cursor-pointer transition-colors ${
              tab === item.id
                ? "bg-(--tsh-accent) text-(--tsh-accent-fg) font-medium"
                : "text-(--tsh-text-secondary) hover:text-(--tsh-text-primary)"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "data" ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] uppercase text-(--tsh-text-muted)">
              Display Mode
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: "collapsed", label: "Collapsed" },
                  { id: "split", label: "Split (per 30m)" },
                ] as Array<{ id: TpoMode; label: string }>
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
              Direction
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: "left", label: "Open to Right" },
                  { id: "right", label: "Right to Open" },
                ] as Array<{ id: TpoProfileSide; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ profileSide: opt.id })}
                  className={`h-7 px-2 border rounded-(--tsh-radius-control) text-[11px] cursor-pointer transition-colors ${
                    params.profileSide === opt.id
                      ? "bg-(--tsh-accent) text-(--tsh-accent-fg) border-(--tsh-accent) font-medium"
                      : "bg-(--tsh-surface) text-(--tsh-text-secondary) border-(--tsh-border) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 pt-2 border-t border-(--tsh-border)">
            <label className="flex items-center justify-between gap-2 text-[11px] text-(--tsh-text-secondary) cursor-pointer select-none">
              <span>Show Developing Session</span>
              <input
                type="checkbox"
                checked={params.showDeveloping}
                onChange={(e) => update({ showDeveloping: e.target.checked })}
                className="accent-(--tsh-accent)"
              />
            </label>

            {params.showDeveloping && (
              <div className="flex flex-col gap-1">
                <span className="text-[10px] uppercase text-(--tsh-text-muted)">
                  Developing Anchor
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "session_start", label: "Session Start" },
                      { id: "right_edge", label: "Right Edge" },
                    ] as Array<{ id: TpoDevelopingAnchor; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => update({ developingAnchor: opt.id })}
                      className={`h-7 px-2 border rounded-(--tsh-radius-control) text-[11px] cursor-pointer transition-colors ${
                        params.developingAnchor === opt.id
                          ? "bg-(--tsh-accent) text-(--tsh-accent-fg) border-(--tsh-accent) font-medium"
                          : "bg-(--tsh-surface) text-(--tsh-text-secondary) border-(--tsh-border) hover:text-(--tsh-text-primary)"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="tpo-session-start"
              className="text-[10px] uppercase text-(--tsh-text-muted)"
            >
              Session Start
            </label>
            <select
              id="tpo-session-start"
              value={params.sessionStartHourUtc}
              onChange={(e) =>
                update({ sessionStartHourUtc: Number(e.target.value) })
              }
              className="h-7 px-2 border border-(--tsh-border) rounded-(--tsh-radius-control) bg-(--tsh-surface) text-(--tsh-text-primary) text-[11px]"
            >
              {HOUR_OPTIONS.map((opt) => (
                <option key={opt.hour} value={opt.hour}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-[10px] uppercase text-(--tsh-text-muted)">
                Sessions
              </span>
              <NumberInput
                value={params.historySessions}
                min={1}
                max={15}
                integer
                onCommit={(val) => update({ historySessions: Math.round(val) })}
                ariaLabel="Number of TPO sessions"
                className="h-7 w-full px-2 border border-(--tsh-border) rounded-(--tsh-radius-control) bg-(--tsh-surface) font-mono text-[11px] tabular-nums text-right text-(--tsh-text-primary)"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] uppercase text-(--tsh-text-muted)">
                Value Area (%)
              </span>
              <NumberInput
                value={params.valueAreaPct}
                min={50}
                max={90}
                integer
                onCommit={(val) => update({ valueAreaPct: Math.round(val) })}
                ariaLabel="TPO value area percentage"
                className="h-7 w-full px-2 border border-(--tsh-border) rounded-(--tsh-radius-control) bg-(--tsh-surface) font-mono text-[11px] tabular-nums text-right text-(--tsh-text-primary)"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] uppercase text-(--tsh-text-muted)">
              Row Step ({symbol}, tick {spec.tickSize})
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(["auto", "manual"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() =>
                    update({
                      rowStepMode: mode,
                      customRowStep:
                        mode === "manual" && !params.customRowStep
                          ? spec.tickSize * 10
                          : params.customRowStep,
                    })
                  }
                  className={`h-7 px-2 border rounded-(--tsh-radius-control) text-[11px] capitalize cursor-pointer transition-colors ${
                    params.rowStepMode === mode
                      ? "bg-(--tsh-accent) text-(--tsh-accent-fg) border-(--tsh-accent) font-medium"
                      : "bg-(--tsh-surface) text-(--tsh-text-secondary) border-(--tsh-border) hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
            {params.rowStepMode === "manual" && (
              <NumberInput
                value={params.customRowStep ?? spec.tickSize}
                min={spec.tickSize}
                onCommit={(val) => update({ customRowStep: val })}
                ariaLabel="Custom TPO row step"
                className="h-7 w-full px-2 border border-(--tsh-border) rounded-(--tsh-radius-control) bg-(--tsh-surface) font-mono text-[11px] tabular-nums text-right text-(--tsh-text-primary)"
              />
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] uppercase text-(--tsh-text-muted)">
              Levels & Highlights
            </span>
            {(
              [
                { key: "showPoc", label: "Show POC" },
                { key: "extendPoc", label: "Extend POC right" },
                { key: "showValueArea", label: "Show VA Lines (VAH/VAL)" },
                { key: "showIb", label: "Show Initial Balance (A–B)" },
                { key: "showSinglePrints", label: "Highlight Single Prints" },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between gap-2 text-[11px] text-(--tsh-text-secondary) cursor-pointer select-none"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={params[item.key]}
                  onChange={(e) => update({ [item.key]: e.target.checked })}
                  className="accent-(--tsh-accent)"
                />
              </label>
            ))}
          </div>

          <div className="flex flex-col gap-1.5 pt-2 border-t border-(--tsh-border)">
            <label className="flex items-center justify-between gap-2 text-[11px] text-(--tsh-text-secondary) cursor-pointer select-none">
              <span>Letter background</span>
              <input
                type="checkbox"
                checked={params.showLetterBg}
                onChange={(e) => update({ showLetterBg: e.target.checked })}
                className="accent-(--tsh-accent)"
              />
            </label>
            {params.showLetterBg && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-(--tsh-text-secondary)">
                  Background opacity
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={params.letterBgOpacity}
                    onChange={(e) =>
                      update({ letterBgOpacity: Number(e.target.value) })
                    }
                    aria-label="Letter background opacity"
                    className="w-20 accent-(--tsh-accent) cursor-pointer"
                  />
                  <span className="w-8 text-right font-mono text-[10px] tabular-nums text-(--tsh-text-muted)">
                    {Math.round(params.letterBgOpacity * 100)}%
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 pt-2 border-t border-(--tsh-border)">
            <span className="text-[10px] uppercase text-(--tsh-text-muted)">
              Colors
            </span>
            {COLOR_FIELDS.map((field) => {
              const current = params[field.key];
              const displayHex = current ?? field.fallback;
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
                      value={displayHex}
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
      )}
    </div>
  );
}
