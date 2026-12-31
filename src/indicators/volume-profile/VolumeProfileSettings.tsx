import { useEffect, useMemo, useState } from "react";
import {
  ColorField,
  NumberField,
  SegmentedField,
  SettingsTabs,
  SliderField,
  ToggleField,
} from "../../components/ui";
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
      <SettingsTabs
        tabs={[
          { id: "data", label: "Data" },
          { id: "plot", label: "Plot" },
        ]}
        activeTab={tab}
        onChange={setTab}
      />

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

          <SegmentedField<VpPeriodMode>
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
            <SegmentedField<VpDayAnchor>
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
            <SegmentedField<VpSessionFilter>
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

          <SegmentedField<VpProfileMode>
            label="Profile Mode"
            value={params.profileMode}
            options={[
              { value: "vol_delta", label: "Vol + Delta" },
              { value: "volume", label: "Volume" },
              { value: "delta", label: "Delta" },
            ]}
            onChange={(profileMode) => update({ profileMode })}
          />

          <SegmentedField<VpHistogramSide>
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

          <ToggleField
            label="Show Developing"
            hint="Render current active period profile"
            checked={params.showDeveloping}
            onChange={(showDeveloping) => update({ showDeveloping })}
          />

          {params.showDeveloping ? (
            <SegmentedField<VpDevelopingAnchor>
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
            <SegmentedField<VpRowStepMode>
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
                integer={false}
                onCommit={(customRowStep) => update({ customRowStep })}
              />
            )}
          </div>

          <div className="space-y-2.5 border-t border-(--tsh-border) pt-3">
            <ToggleField
              label="Kline Fallback (> 7d)"
              hint="Volume estimate only beyond 7-day tick cache (no delta)"
              checked={params.useKlineFallback}
              onChange={(useKlineFallback) => update({ useKlineFallback })}
            />
            {params.useKlineFallback ? (
              <SegmentedField<VpFallbackTimeframe>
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
            <SegmentedField<VpPreviousLevelsMode>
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

          <ToggleField
            label="Developing Levels"
            hint="Draw internal POC, VAH, and VAL on active period"
            checked={params.showDevelopingLevels}
            disabled={!params.showDeveloping || isDeltaOnly}
            onChange={(showDevelopingLevels) =>
              update({ showDevelopingLevels })
            }
          />

          <ToggleField
            label="Show Labels"
            hint="VAH, VAL, and POC price tags"
            checked={params.showLabels}
            onChange={(showLabels) => update({ showLabels })}
          />

          <ToggleField
            label="Show Hover Tooltip"
            checked={params.showTooltip}
            onChange={(showTooltip) => update({ showTooltip })}
          />

          <div className="space-y-2 border-t border-(--tsh-border) pt-3">
            <div className="text-[10px] tracking-wider text-(--tsh-text-muted) uppercase">
              Dimensions & Opacity
            </div>
            <SliderField
              label="Profile width"
              value={params.profileWidthPct}
              min={10}
              max={80}
              step={5}
              formatValue={(v) => `${v}%`}
              onChange={(profileWidthPct) => update({ profileWidthPct })}
            />
            {!isDeltaOnly ? (
              <SliderField
                label="Volume opacity"
                value={params.volOpacityPct}
                min={10}
                max={100}
                step={5}
                formatValue={(v) => `${v}%`}
                onChange={(volOpacityPct) => update({ volOpacityPct })}
              />
            ) : null}
            {params.profileMode !== "volume" ? (
              <SliderField
                label="Delta opacity"
                value={params.deltaOpacityPct}
                min={15}
                max={100}
                step={5}
                formatValue={(v) => `${v}%`}
                onChange={(deltaOpacityPct) => update({ deltaOpacityPct })}
              />
            ) : null}
            {!isDeltaOnly ? (
              <SliderField
                label="Value Area fill"
                value={params.vaFillOpacityPct}
                min={0}
                max={35}
                step={1}
                formatValue={(v) => `${v}%`}
                onChange={(vaFillOpacityPct) => update({ vaFillOpacityPct })}
              />
            ) : null}
          </div>

          <div className="space-y-2 border-t border-(--tsh-border) pt-3">
            <div className="text-[10px] tracking-wider text-(--tsh-text-muted) uppercase">
              Colors (empty = theme default)
            </div>
            <ColorField
              label="Volume"
              value={params.volumeColor}
              fallbackHex="#a1a1aa"
              isAuto={params.volumeColor === ""}
              disabled={isDeltaOnly}
              onChange={(volumeColor) => update({ volumeColor })}
              onResetAuto={() => update({ volumeColor: "" })}
            />
            <ColorField
              label="Delta +"
              value={params.deltaPosColor}
              fallbackHex="#269978"
              isAuto={params.deltaPosColor === ""}
              disabled={params.profileMode === "volume"}
              onChange={(deltaPosColor) => update({ deltaPosColor })}
              onResetAuto={() => update({ deltaPosColor: "" })}
            />
            <ColorField
              label="Delta -"
              value={params.deltaNegColor}
              fallbackHex="#b84a55"
              isAuto={params.deltaNegColor === ""}
              disabled={params.profileMode === "volume"}
              onChange={(deltaNegColor) => update({ deltaNegColor })}
              onResetAuto={() => update({ deltaNegColor: "" })}
            />
            <ColorField
              label="POC"
              value={params.pocColor}
              fallbackHex="#d97706"
              isAuto={params.pocColor === ""}
              disabled={isDeltaOnly}
              onChange={(pocColor) => update({ pocColor })}
              onResetAuto={() => update({ pocColor: "" })}
            />
            <ColorField
              label="VA Line"
              value={params.vaLineColor}
              fallbackHex="#a1a1aa"
              isAuto={params.vaLineColor === ""}
              disabled={isDeltaOnly}
              onChange={(vaLineColor) => update({ vaLineColor })}
              onResetAuto={() => update({ vaLineColor: "" })}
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

            <ToggleField
              label="Show VWAP"
              hint="Garis VWAP range profile di dalam bar volume"
              checked={params.showVwap}
              disabled={isDeltaOnly}
              onChange={(showVwap) => update({ showVwap })}
            />
            <ColorField
              label="VWAP color"
              value={params.vwapColor}
              fallbackHex="#38bdf8"
              isAuto={params.vwapColor === ""}
              disabled={isDeltaOnly || !params.showVwap}
              onChange={(vwapColor) => update({ vwapColor })}
              onResetAuto={() => update({ vwapColor: "" })}
            />
            <SliderField
              label="VWAP width"
              value={params.vwapLineWidth}
              min={1}
              max={5}
              step={0.5}
              formatValue={(v) => `${v}px`}
              onChange={(vwapLineWidth) => update({ vwapLineWidth })}
            />

            <ToggleField
              label="Show Peak (HVN)"
              hint="Lokal tertinggi volume; dilewati jika jatuh di bar POC"
              checked={params.showPeak}
              disabled={isDeltaOnly}
              onChange={(showPeak) => update({ showPeak })}
            />
            <ColorField
              label="Peak color"
              value={params.peakColor}
              fallbackHex="#2dd4bf"
              isAuto={params.peakColor === ""}
              disabled={isDeltaOnly || !params.showPeak}
              onChange={(peakColor) => update({ peakColor })}
              onResetAuto={() => update({ peakColor: "" })}
            />
            <SliderField
              label="Peak width"
              value={params.peakLineWidth}
              min={1}
              max={5}
              step={0.5}
              formatValue={(v) => `${v}px`}
              onChange={(peakLineWidth) => update({ peakLineWidth })}
            />

            <ToggleField
              label="Show Valley (LVN)"
              hint="Lokal terendah di antara dua Peak"
              checked={params.showValley}
              disabled={isDeltaOnly}
              onChange={(showValley) => update({ showValley })}
            />
            <ColorField
              label="Valley color"
              value={params.valleyColor}
              fallbackHex="#fb7185"
              isAuto={params.valleyColor === ""}
              disabled={isDeltaOnly || !params.showValley}
              onChange={(valleyColor) => update({ valleyColor })}
              onResetAuto={() => update({ valleyColor: "" })}
            />
            <SliderField
              label="Valley width"
              value={params.valleyLineWidth}
              min={1}
              max={5}
              step={0.5}
              formatValue={(v) => `${v}px`}
              onChange={(valleyLineWidth) => update({ valleyLineWidth })}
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
