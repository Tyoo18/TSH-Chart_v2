import { ColorPicker } from "../../components/ColorPicker";
import { NumberInput } from "../../components/NumberInput";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { IndicatorParams, IndicatorSettingsFormProps } from "../types";
import {
  normalizeVolumeProfileParams,
  type VolumeProfileParams,
  type VpDayAnchor,
  type VpDevelopingAnchor,
  type VpFallbackTimeframe,
  type VpHistogramSide,
  type VpPeriodMode,
  type VpPreviousLevelsMode,
  type VpProfileMode,
  type VpRowStepMode,
  type VpSessionFilter,
} from "./types";
import {
  requestPauseVolumeProfileScan,
  requestResumeVolumeProfileScan,
  requestRetryVolumeProfileScan,
  requestScanOlderVolumeProfile,
  useVolumeProfileFeedMeta,
} from "./useVolumeProfileFeed";

type SettingsTab = "data" | "plot";

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const HEX_6_RE = /^#[0-9a-f]{6}$/i;

function formatSince(oldestTimeMs: number | null): string | null {
  if (oldestTimeMs === null || !Number.isFinite(oldestTimeMs)) return null;
  const d = new Date(oldestTimeMs);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (Date.now() - oldestTimeMs > 20 * 60 * 60 * 1000) {
    const dd = String(d.getDate()).padStart(2, "0");
    const mo = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mo} ${hh}:${mm}`;
  }
  return `${hh}:${mm}`;
}

function formatStep(step: number): string {
  if (!Number.isFinite(step) || step <= 0) return "-";
  if (step >= 10) return step.toFixed(1).replace(/\.0$/, "");
  if (step >= 1) return step.toFixed(2).replace(/\.?0+$/, "");
  return step.toPrecision(4).replace(/\.?0+$/, "");
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

function SegmentedRow<T extends string>({
  label,
  value,
  options,
  onChange,
  rightSlot,
}: {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (next: T) => void;
  rightSlot?: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] tracking-wider text-(--tsh-text-muted) uppercase">
          {label}
        </span>
        {rightSlot}
      </div>
      <div className="flex overflow-hidden border border-(--tsh-border)">
        {options.map((opt, idx) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`flex-1 px-2 py-1 text-[11px] transition-colors ${
                idx > 0 ? "border-l border-(--tsh-border)" : ""
              } ${
                active
                  ? "bg-(--tsh-subtle) font-medium text-(--tsh-text-primary)"
                  : "bg-transparent text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label
      className={`flex items-start justify-between gap-3 ${
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
      }`}
    >
      <div className="space-y-0.5">
        <div className="text-[10px] tracking-wider text-(--tsh-text-muted) uppercase">
          {label}
        </div>
        {hint ? (
          <div className="text-[10px] leading-snug text-(--tsh-text-muted)">
            {hint}
          </div>
        ) : null}
      </div>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-(--tsh-text-primary)"
      />
    </label>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  integer = true,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number | "any";
  integer?: boolean;
  onCommit: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[11px] text-(--tsh-text-secondary)">{label}</span>
      <NumberInput
        value={value}
        min={min}
        max={max}
        integer={integer}
        ariaLabel={label}
        onCommit={onCommit}
        className="w-20 border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 text-right font-mono text-[11px] tabular-nums text-(--tsh-text-primary) focus:outline-none"
      />
    </div>
  );
}

function ColorRow({
  label,
  value,
  fallbackHex,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  fallbackHex: string;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(value);
    }
  }, [value, focused]);

  const pickerValue = HEX_6_RE.test(value) ? value : fallbackHex;

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === "" || HEX_COLOR_RE.test(trimmed)) {
      setDraft(trimmed);
      if (trimmed !== value) onChange(trimmed);
    } else {
      setDraft(value);
    }
  };

  return (
    <div
      className={`flex items-center justify-between gap-2 ${
        disabled ? "opacity-45" : ""
      }`}
    >
      <span className="text-[11px] text-(--tsh-text-secondary)">{label}</span>
      <div className="flex items-center gap-1.5">
        <ColorPicker
          disabled={disabled}
          value={pickerValue}
          ariaLabel={label}
          onChange={onChange}
          triggerClassName="flex h-6 w-6 cursor-pointer items-center justify-center border border-(--tsh-border) p-0.5 disabled:cursor-not-allowed disabled:opacity-45"
        />
        <input
          type="text"
          disabled={disabled}
          placeholder="auto"
          value={draft}
          onFocus={() => setFocused(true)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            setFocused(false);
            commit(draft);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          className="w-20 border border-(--tsh-border) bg-(--tsh-canvas) px-1.5 py-0.5 font-mono text-[10px] text-(--tsh-text-primary) outline-none"
        />
        <button
          type="button"
          disabled={disabled || value === ""}
          onClick={() => onChange("")}
          className=" border border-(--tsh-border) px-1.5 py-0.5 text-[10px] text-(--tsh-text-muted) hover:text-(--tsh-text-primary) disabled:opacity-40"
        >
          Auto
        </button>
      </div>
    </div>
  );
}

export function VolumeProfileSettings({
  symbol,
  params: rawParams,
  onChange,
}: IndicatorSettingsFormProps) {
  const [tab, setTab] = useState<SettingsTab>("data");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const params = useMemo(
    () => normalizeVolumeProfileParams(rawParams),
    [rawParams],
  );
  const meta = useVolumeProfileFeedMeta(symbol);

  useEffect(() => {
    if (meta.backoffUntil <= Date.now()) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [meta.backoffUntil]);

  const update = (patch: Partial<VolumeProfileParams>) => {
    onChange({ ...params, ...patch } as unknown as IndicatorParams);
  };

  const backoffSec =
    meta.backoffUntil > nowMs
      ? Math.ceil((meta.backoffUntil - nowMs) / 1000)
      : 0;
  const sinceText = formatSince(meta.oldestTimeMs);
  const isDeltaOnly = params.profileMode === "delta";

  const statusParts: string[] = [
    `${meta.tradeCount.toLocaleString()} trades`,
    `${meta.tickPeriodCount}/${meta.periodCount} tick`,
  ];
  if (meta.fallbackPeriodCount > 0) {
    statusParts.push(`${meta.fallbackPeriodCount} est`);
  }
  if (sinceText) statusParts.push(`since ${sinceText}`);
  if (meta.stoppedByError) {
    statusParts.push("error");
  } else if (backoffSec > 0) {
    statusParts.push(`wait ${backoffSec}s`);
  } else if (meta.paused) {
    statusParts.push("paused");
  } else if (meta.scanning) {
    statusParts.push("scan...");
  } else if (meta.reachedHistoryLimit) {
    statusParts.push("full");
  }

  let actionLabel = "Scan older";
  let onAction = () => requestScanOlderVolumeProfile(symbol);
  if (meta.stoppedByError) {
    actionLabel = "Retry";
    onAction = () => requestRetryVolumeProfileScan(symbol);
  } else if (meta.paused) {
    actionLabel = "Resume";
    onAction = () => requestResumeVolumeProfileScan(symbol);
  } else if (meta.scanning) {
    actionLabel = "Pause";
    onAction = () => requestPauseVolumeProfileScan(symbol);
  }

  return (
    <div className="space-y-4">
      <div className="flex border-b border-(--tsh-border)">
        {(["data", "plot"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3 pb-2 text-[11px] font-medium uppercase ${
              tab === t
                ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "data" ? (
        <div className="space-y-4">
          <div className="space-y-1 border border-(--tsh-border) bg-(--tsh-canvas) px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-mono text-[10px] text-(--tsh-text-secondary)">
                {statusParts.join(" · ")}
              </span>
              <button
                type="button"
                onClick={onAction}
                className="shrink-0 border border-(--tsh-border) px-2 py-0.5 text-[10px] font-medium text-(--tsh-text-primary) hover:bg-(--tsh-subtle)"
              >
                {actionLabel}
              </button>
            </div>
            {meta.errorMessage ? (
              <div className="text-[10px] text-(--tsh-highlight)">
                {meta.errorMessage}
              </div>
            ) : null}
          </div>

          <SegmentedRow<VpPeriodMode>
            label="Period"
            value={params.period}
            options={[
              { value: "daily", label: "Daily" },
              { value: "weekly", label: "Weekly" },
              { value: "monthly", label: "Monthly" },
              { value: "session", label: "Session" },
            ]}
            onChange={(period) => update({ period })}
          />

          {params.period !== "session" ? (
            <SegmentedRow<VpDayAnchor>
              label="Day Anchor"
              value={params.dayAnchor}
              options={[
                { value: "utc", label: "UTC 00:00" },
                { value: "ny", label: "NY 17:00" },
                { value: "asia", label: "Asia Open" },
              ]}
              onChange={(dayAnchor) => update({ dayAnchor })}
            />
          ) : (
            <SegmentedRow<VpSessionFilter>
              label="Session Filter"
              value={params.sessionFilter}
              options={[
                { value: "all", label: "All" },
                { value: "asia", label: "Asia" },
                { value: "london", label: "LDN" },
                { value: "ny", label: "NY" },
              ]}
              onChange={(sessionFilter) => update({ sessionFilter })}
            />
          )}

          <SegmentedRow<VpProfileMode>
            label="Profile Mode"
            value={params.profileMode}
            options={[
              { value: "vol_delta", label: "Vol + Delta" },
              { value: "volume", label: "Volume" },
              { value: "delta", label: "Delta" },
            ]}
            onChange={(profileMode) => update({ profileMode })}
          />

          <SegmentedRow<VpHistogramSide>
            label={
              params.profileMode === "vol_delta"
                ? "Volume Side (Delta Mirrors)"
                : "Histogram Side"
            }
            value={params.histogramSide}
            options={[
              { value: "left", label: "Left" },
              { value: "right", label: "Right" },
            ]}
            onChange={(histogramSide) => update({ histogramSide })}
          />

          <NumberField
            label="History periods (completed)"
            value={params.historyPeriods}
            min={1}
            max={30}
            onCommit={(historyPeriods) => update({ historyPeriods })}
          />

          <ToggleRow
            label="Show Developing"
            hint="Render current active period profile"
            checked={params.showDeveloping}
            onChange={(showDeveloping) => update({ showDeveloping })}
          />

          {params.showDeveloping ? (
            <SegmentedRow<VpDevelopingAnchor>
              label="Developing Anchor"
              value={params.developingAnchor}
              options={[
                { value: "session_start", label: "Session Start" },
                { value: "right_edge", label: "Right Edge" },
              ]}
              onChange={(developingAnchor) => update({ developingAnchor })}
            />
          ) : null}

          {!isDeltaOnly ? (
            <NumberField
              label="Value Area (%)"
              value={params.valueAreaPct}
              min={50}
              max={95}
              onCommit={(valueAreaPct) => update({ valueAreaPct })}
            />
          ) : (
            <div className="text-[10px] text-(--tsh-text-muted)">
              Value Area, POC, and extended levels are hidden in Delta mode.
            </div>
          )}

          <div className="space-y-2 border-t border-(--tsh-border) pt-3">
            <SegmentedRow<VpRowStepMode>
              label={`Row Size / Step (${symbol})`}
              value={params.rowStepMode}
              options={[
                { value: "auto", label: "Auto" },
                { value: "manual", label: "Manual" },
              ]}
              rightSlot={
                <span className="font-mono text-[10px] text-(--tsh-highlight)">
                  size = {formatStep(meta.resolvedRowStep)}
                </span>
              }
              onChange={(rowStepMode) => update({ rowStepMode })}
            />
            {params.rowStepMode === "auto" ? (
              <NumberField
                label="Target active rows"
                value={params.targetRows}
                min={20}
                max={160}
                onCommit={(targetRows) => update({ targetRows })}
              />
            ) : (
              <NumberField
                label="Custom row size (0 = auto)"
                value={params.customRowStep}
                min={0}
                max={1_000_000}
                step="any"
                integer={false}
                onCommit={(customRowStep) => update({ customRowStep })}
              />
            )}
          </div>

          <div className="space-y-2.5 border-t border-(--tsh-border) pt-3">
            <ToggleRow
              label="Kline Fallback (> 7d)"
              hint="Volume estimate only beyond 7-day tick cache (no delta)"
              checked={params.useKlineFallback}
              onChange={(useKlineFallback) => update({ useKlineFallback })}
            />
            {params.useKlineFallback ? (
              <SegmentedRow<VpFallbackTimeframe>
                label="Fallback Timeframe"
                value={params.fallbackTimeframe}
                options={[
                  { value: "5m", label: "5m" },
                  { value: "15m", label: "15m" },
                ]}
                onChange={(fallbackTimeframe) => update({ fallbackTimeframe })}
              />
            ) : null}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {!isDeltaOnly ? (
            <SegmentedRow<VpPreviousLevelsMode>
              label="Previous Levels (POC / VAH / VAL)"
              value={params.previousLevels}
              options={[
                { value: "off", label: "Off" },
                { value: "current_period", label: "Current Period" },
                { value: "until_touched", label: "Until Touched" },
              ]}
              onChange={(previousLevels) => update({ previousLevels })}
            />
          ) : (
            <div className="text-[10px] text-(--tsh-text-muted)">
              Extended POC/VAH/VAL lines are disabled in Delta mode.
            </div>
          )}

          <ToggleRow
            label="Developing Levels"
            hint="Draw internal POC, VAH, and VAL on active period"
            checked={params.showDevelopingLevels}
            disabled={!params.showDeveloping || isDeltaOnly}
            onChange={(showDevelopingLevels) =>
              update({ showDevelopingLevels })
            }
          />

          <ToggleRow
            label="Show Labels"
            hint="VAH, VAL, and POC price tags"
            checked={params.showLabels}
            onChange={(showLabels) => update({ showLabels })}
          />

          <ToggleRow
            label="Show Hover Tooltip"
            checked={params.showTooltip}
            onChange={(showTooltip) => update({ showTooltip })}
          />

          <div className="space-y-2 border-t border-(--tsh-border) pt-3">
            <div className="text-[10px] tracking-wider text-(--tsh-text-muted) uppercase">
              Dimensions & Opacity
            </div>
            <NumberField
              label="Profile width (%)"
              value={params.profileWidthPct}
              min={10}
              max={80}
              onCommit={(profileWidthPct) => update({ profileWidthPct })}
            />
            {!isDeltaOnly ? (
              <NumberField
                label="Volume opacity (%)"
                value={params.volOpacityPct}
                min={10}
                max={100}
                onCommit={(volOpacityPct) => update({ volOpacityPct })}
              />
            ) : null}
            {params.profileMode !== "volume" ? (
              <NumberField
                label="Delta opacity (%)"
                value={params.deltaOpacityPct}
                min={15}
                max={100}
                onCommit={(deltaOpacityPct) => update({ deltaOpacityPct })}
              />
            ) : null}
            {!isDeltaOnly ? (
              <NumberField
                label="Value Area fill (%)"
                value={params.vaFillOpacityPct}
                min={0}
                max={35}
                onCommit={(vaFillOpacityPct) => update({ vaFillOpacityPct })}
              />
            ) : null}
          </div>

          <div className="space-y-2 border-t border-(--tsh-border) pt-3">
            <div className="text-[10px] tracking-wider text-(--tsh-text-muted) uppercase">
              Colors (empty = theme default)
            </div>
            <ColorRow
              label="Volume"
              value={params.volumeColor}
              fallbackHex="#a1a1aa"
              disabled={isDeltaOnly}
              onChange={(volumeColor) => update({ volumeColor })}
            />
            <ColorRow
              label="Delta +"
              value={params.deltaPosColor}
              fallbackHex="#269978"
              disabled={params.profileMode === "volume"}
              onChange={(deltaPosColor) => update({ deltaPosColor })}
            />
            <ColorRow
              label="Delta -"
              value={params.deltaNegColor}
              fallbackHex="#b84a55"
              disabled={params.profileMode === "volume"}
              onChange={(deltaNegColor) => update({ deltaNegColor })}
            />
            <ColorRow
              label="POC"
              value={params.pocColor}
              fallbackHex="#d97706"
              disabled={isDeltaOnly}
              onChange={(pocColor) => update({ pocColor })}
            />
            <ColorRow
              label="VA Line"
              value={params.vaLineColor}
              fallbackHex="#a1a1aa"
              disabled={isDeltaOnly}
              onChange={(vaLineColor) => update({ vaLineColor })}
            />
          </div>

          <div className="space-y-2.5 border-t border-(--tsh-border) pt-3">
            <div className="text-[10px] tracking-wider text-(--tsh-text-muted) uppercase">
              VWAP / Peak (HVN) / Valley (LVN)
            </div>
            {isDeltaOnly ? (
              <div className="text-[10px] text-(--tsh-text-muted)">
                Hanya tampil di histogram volume (nonaktif di mode Delta).
              </div>
            ) : null}

            <ToggleRow
              label="Show VWAP"
              hint="Garis VWAP range profile di dalam bar volume"
              checked={params.showVwap}
              disabled={isDeltaOnly}
              onChange={(showVwap) => update({ showVwap })}
            />
            <ColorRow
              label="VWAP color"
              value={params.vwapColor}
              fallbackHex="#38bdf8"
              disabled={isDeltaOnly || !params.showVwap}
              onChange={(vwapColor) => update({ vwapColor })}
            />
            <NumberField
              label="VWAP width (px)"
              value={params.vwapLineWidth}
              min={1}
              max={5}
              integer={false}
              onCommit={(vwapLineWidth) => update({ vwapLineWidth })}
            />

            <ToggleRow
              label="Show Peak (HVN)"
              hint="Lokal tertinggi volume; dilewati jika jatuh di bar POC"
              checked={params.showPeak}
              disabled={isDeltaOnly}
              onChange={(showPeak) => update({ showPeak })}
            />
            <ColorRow
              label="Peak color"
              value={params.peakColor}
              fallbackHex="#2dd4bf"
              disabled={isDeltaOnly || !params.showPeak}
              onChange={(peakColor) => update({ peakColor })}
            />
            <NumberField
              label="Peak width (px)"
              value={params.peakLineWidth}
              min={1}
              max={5}
              integer={false}
              onCommit={(peakLineWidth) => update({ peakLineWidth })}
            />

            <ToggleRow
              label="Show Valley (LVN)"
              hint="Lokal terendah di antara dua Peak"
              checked={params.showValley}
              disabled={isDeltaOnly}
              onChange={(showValley) => update({ showValley })}
            />
            <ColorRow
              label="Valley color"
              value={params.valleyColor}
              fallbackHex="#fb7185"
              disabled={isDeltaOnly || !params.showValley}
              onChange={(valleyColor) => update({ valleyColor })}
            />
            <NumberField
              label="Valley width (px)"
              value={params.valleyLineWidth}
              min={1}
              max={5}
              integer={false}
              onCommit={(valleyLineWidth) => update({ valleyLineWidth })}
            />

            <NumberField
              label="Smoothing (bars)"
              value={params.nodeSmoothWindow}
              min={1}
              max={21}
              onCommit={(nodeSmoothWindow) => update({ nodeSmoothWindow })}
            />
            <NumberField
              label="Min diff (% of POC)"
              value={params.nodeMinProminencePct}
              min={1}
              max={50}
              integer={false}
              onCommit={(nodeMinProminencePct) =>
                update({ nodeMinProminencePct })
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
