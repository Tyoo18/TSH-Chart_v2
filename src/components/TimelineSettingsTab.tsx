import { useEffect, useState } from "react";
import {
  DEFAULT_TIMELINE_SETTINGS,
  loadTimelineSettings,
  saveTimelineSettings,
  subscribeTimelineSettings,
} from "../core/storage";
import type { TimelineMaxTimeframe, TimelineSettings } from "../core/types";
import {
  SESSION_DEFINITIONS,
  getSessionLocalPreview,
} from "../timeline/sessions";

interface TimelineSettingsTabProps {
  checkboxStyle: React.CSSProperties;
}

export function TimelineSettingsTab({
  checkboxStyle,
}: TimelineSettingsTabProps) {
  const [settings, setSettings] =
    useState<TimelineSettings>(loadTimelineSettings);

  useEffect(() => {
    return subscribeTimelineSettings((next) => {
      setSettings(next);
    });
  }, []);

  const update = (patch: Partial<TimelineSettings>) => {
    const next: TimelineSettings = { ...settings, ...patch };
    saveTimelineSettings(next);
  };

  const sessionToggleKey = (id: "asia" | "london" | "ny") =>
    id === "asia" ? "showAsia" : id === "london" ? "showLondon" : "showNy";

  const sessionsDisabled = !settings.stripEnabled || !settings.sessionsEnabled;

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <div className="text-[10px] font-medium tracking-wider text-(--tsh-text-muted) uppercase">
          Timeline Strip
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
          <input
            type="checkbox"
            checked={settings.stripEnabled}
            onChange={(e) => update({ stripEnabled: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 cursor-pointer"
          />
          <span>Show bottom timeline strip</span>
        </label>

        <div className="flex items-center justify-between gap-3 pl-6">
          <span
            className={
              !settings.stripEnabled
                ? "text-(--tsh-text-muted)"
                : "text-(--tsh-text-secondary)"
            }
          >
            Show on timeframes
          </span>
          <select
            disabled={!settings.stripEnabled}
            value={settings.maxTimeframe}
            onChange={(e) =>
              update({
                maxTimeframe: e.target.value as TimelineMaxTimeframe,
              })
            }
            className="h-7 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 font-mono text-[11px] text-(--tsh-text-primary) outline-none disabled:opacity-45"
          >
            <option value="1h">Intraday (&lt;= 1h)</option>
            <option value="4h">Intraday (&lt;= 4h)</option>
            <option value="1d">All (incl. 1d)</option>
          </select>
        </div>
      </div>

      <div className="space-y-2.5 border-t border-(--tsh-border) pt-3.5">
        <div className="text-[10px] font-medium tracking-wider text-(--tsh-text-muted) uppercase">
          Sessions (DST-Aware)
        </div>

        <label
          className={`flex items-center gap-2.5 ${
            !settings.stripEnabled
              ? "cursor-not-allowed text-(--tsh-text-muted)"
              : "cursor-pointer text-(--tsh-text-primary)"
          }`}
        >
          <input
            type="checkbox"
            disabled={!settings.stripEnabled}
            checked={settings.sessionsEnabled}
            onChange={(e) => update({ sessionsEnabled: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <span>Enable session segments</span>
        </label>

        <div className="space-y-2 pl-6">
          {SESSION_DEFINITIONS.map((def) => {
            const key = sessionToggleKey(def.id);
            const checked = settings[key];
            return (
              <label
                key={def.id}
                className={`flex items-start gap-2.5 ${
                  sessionsDisabled
                    ? "cursor-not-allowed opacity-45"
                    : "cursor-pointer"
                }`}
              >
                <input
                  type="checkbox"
                  disabled={sessionsDisabled}
                  checked={checked}
                  onChange={(e) => update({ [key]: e.target.checked })}
                  style={checkboxStyle}
                  className="mt-0.5 h-3.5 w-3.5 disabled:cursor-not-allowed"
                />
                <div className="min-w-0 leading-tight">
                  <div className="text-(--tsh-text-primary)">
                    {def.label} ({def.fullName})
                  </div>
                  <div className="font-mono text-[10px] text-(--tsh-text-muted)">
                    {getSessionLocalPreview(def)}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5 border-t border-(--tsh-border) pt-3.5">
        <div className="text-[10px] font-medium tracking-wider text-(--tsh-text-muted) uppercase">
          Overlaps & Chart Lines
        </div>

        <label
          className={`flex items-center gap-2.5 ${
            sessionsDisabled
              ? "cursor-not-allowed opacity-45"
              : "cursor-pointer text-(--tsh-text-primary)"
          }`}
        >
          <input
            type="checkbox"
            disabled={sessionsDisabled}
            checked={settings.highlightLondonNy}
            onChange={(e) => update({ highlightLondonNy: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <span>Highlight LDN-NY overlap</span>
        </label>

        <label
          className={`flex items-center gap-2.5 ${
            sessionsDisabled
              ? "cursor-not-allowed opacity-45"
              : "cursor-pointer text-(--tsh-text-primary)"
          }`}
        >
          <input
            type="checkbox"
            disabled={sessionsDisabled}
            checked={settings.highlightAsiaLondon}
            onChange={(e) => update({ highlightAsiaLondon: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <span>Highlight ASIA-LDN overlap</span>
        </label>

        <label
          className={`flex items-center gap-2.5 ${
            sessionsDisabled
              ? "cursor-not-allowed opacity-45"
              : "cursor-pointer text-(--tsh-text-primary)"
          }`}
        >
          <input
            type="checkbox"
            disabled={sessionsDisabled}
            checked={settings.showChartLines}
            onChange={(e) => update({ showChartLines: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <span>Vertical break lines on chart</span>
        </label>
      </div>

      <div className="flex items-center justify-between border-t border-(--tsh-border) pt-3.5">
        <span className="font-mono text-[10px] text-(--tsh-text-muted)">
          News (1.7B) &amp; HMR (1.7C) ready for next step
        </span>
        <button
          type="button"
          onClick={() => saveTimelineSettings({ ...DEFAULT_TIMELINE_SETTINGS })}
          className="cursor-pointer rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-1 text-[11px] text-(--tsh-text-secondary) hover:text-(--tsh-text-primary)"
        >
          Reset timeline
        </button>
      </div>
    </div>
  );
}
