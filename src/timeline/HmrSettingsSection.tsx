import type { TimelineSettings } from "../core/types";
import {
  getEtSchedulePreview,
  getWeekendSchedulePreview,
} from "./hmr";

interface HmrSettingsSectionProps {
  settings: TimelineSettings;
  checkboxStyle: React.CSSProperties;
  onUpdate: (patch: Partial<TimelineSettings>) => void;
}

const HH_MM_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function HmrSettingsSection({
  settings,
  checkboxStyle,
  onUpdate,
}: HmrSettingsSectionProps) {
  const hmrDisabled = !settings.hmrEnabled;

  const parseOffsetMin = (raw: string, fallback: number): number => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(120, Math.max(0, Math.round(n)));
  };

  return (
    <div className="space-y-2.5 border-t border-(--tsh-border) pt-3.5">
      <div className="text-[10px] font-medium tracking-wider text-(--tsh-text-muted) uppercase">
        HMR Warning Window
      </div>

      <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
        <input
          type="checkbox"
          checked={settings.hmrEnabled}
          onChange={(e) => onUpdate({ hmrEnabled: e.target.checked })}
          style={checkboxStyle}
          className="h-3.5 w-3.5 cursor-pointer"
        />
        <span>Enable HMR window (default On)</span>
      </label>

      <div className="space-y-2.5 pl-6">
        <label
          className={`flex items-center gap-2.5 ${
            hmrDisabled
              ? "cursor-not-allowed text-(--tsh-text-muted)"
              : "cursor-pointer text-(--tsh-text-primary)"
          }`}
        >
          <input
            type="checkbox"
            disabled={hmrDisabled}
            checked={settings.hmrTopbarEnabled}
            onChange={(e) => onUpdate({ hmrTopbarEnabled: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <span>Topbar countdown (&lt; 15m / active)</span>
        </label>

        <div className="space-y-2">
          <label
            className={`flex items-center gap-2.5 ${
              hmrDisabled
                ? "cursor-not-allowed text-(--tsh-text-muted)"
                : "cursor-pointer text-(--tsh-text-primary)"
            }`}
          >
            <input
              type="checkbox"
              disabled={hmrDisabled}
              checked={settings.hmrNewsEnabled}
              onChange={(e) => onUpdate({ hmrNewsEnabled: e.target.checked })}
              style={checkboxStyle}
              className="h-3.5 w-3.5 disabled:cursor-not-allowed"
            />
            <span>Around High Impact News</span>
          </label>

          <div className="flex items-center gap-2 pl-6 font-mono text-[10px]">
            <span className="text-(--tsh-text-muted)">Before</span>
            <input
              type="number"
              min={0}
              max={120}
              disabled={hmrDisabled || !settings.hmrNewsEnabled}
              value={settings.hmrNewsBeforeMin}
              onChange={(e) =>
                onUpdate({
                  hmrNewsBeforeMin: parseOffsetMin(
                    e.target.value,
                    settings.hmrNewsBeforeMin,
                  ),
                })
              }
              className="h-6 w-14 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-1.5 text-center text-[11px] text-(--tsh-text-primary) outline-none disabled:opacity-45"
            />
            <span className="text-(--tsh-text-muted)">m · After</span>
            <input
              type="number"
              min={0}
              max={120}
              disabled={hmrDisabled || !settings.hmrNewsEnabled}
              value={settings.hmrNewsAfterMin}
              onChange={(e) =>
                onUpdate({
                  hmrNewsAfterMin: parseOffsetMin(
                    e.target.value,
                    settings.hmrNewsAfterMin,
                  ),
                })
              }
              className="h-6 w-14 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-1.5 text-center text-[11px] text-(--tsh-text-primary) outline-none disabled:opacity-45"
            />
            <span className="text-(--tsh-text-muted)">m</span>
          </div>
        </div>

        <label
          className={`flex items-start gap-2.5 ${
            hmrDisabled ? "cursor-not-allowed opacity-45" : "cursor-pointer"
          }`}
        >
          <input
            type="checkbox"
            disabled={hmrDisabled}
            checked={settings.hmrRolloverEnabled}
            onChange={(e) => onUpdate({ hmrRolloverEnabled: e.target.checked })}
            style={checkboxStyle}
            className="mt-0.5 h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <div className="min-w-0 leading-tight">
            <div className="text-(--tsh-text-primary)">
              Daily rollover (Mon-Fri)
            </div>
            <div className="font-mono text-[10px] text-(--tsh-text-muted)">
              {getEtSchedulePreview("16:50", "17:15")}
            </div>
          </div>
        </label>

        <label
          className={`flex items-start gap-2.5 ${
            hmrDisabled ? "cursor-not-allowed opacity-45" : "cursor-pointer"
          }`}
        >
          <input
            type="checkbox"
            disabled={hmrDisabled}
            checked={settings.hmrWeekendEnabled}
            onChange={(e) => onUpdate({ hmrWeekendEnabled: e.target.checked })}
            style={checkboxStyle}
            className="mt-0.5 h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <div className="min-w-0 leading-tight">
            <div className="text-(--tsh-text-primary)">
              Weekend close / reopen
            </div>
            <div className="font-mono text-[10px] text-(--tsh-text-muted)">
              {getWeekendSchedulePreview()}
            </div>
          </div>
        </label>

        <div className="space-y-2">
          <label
            className={`flex items-center gap-2.5 ${
              hmrDisabled
                ? "cursor-not-allowed text-(--tsh-text-muted)"
                : "cursor-pointer text-(--tsh-text-primary)"
            }`}
          >
            <input
              type="checkbox"
              disabled={hmrDisabled}
              checked={settings.hmrCustomEnabled}
              onChange={(e) => onUpdate({ hmrCustomEnabled: e.target.checked })}
              style={checkboxStyle}
              className="h-3.5 w-3.5 disabled:cursor-not-allowed"
            />
            <span>Custom window (America/New_York)</span>
          </label>

          <div className="space-y-1.5 pl-6">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={24}
                disabled={hmrDisabled || !settings.hmrCustomEnabled}
                value={settings.hmrCustomLabel}
                onChange={(e) => onUpdate({ hmrCustomLabel: e.target.value })}
                placeholder="NY Open"
                className="h-6 min-w-0 flex-1 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 text-[11px] text-(--tsh-text-primary) outline-none disabled:opacity-45"
              />
              <input
                type="time"
                disabled={hmrDisabled || !settings.hmrCustomEnabled}
                value={settings.hmrCustomStart}
                onChange={(e) => {
                  if (HH_MM_PATTERN.test(e.target.value)) {
                    onUpdate({ hmrCustomStart: e.target.value });
                  }
                }}
                className="h-6 w-22 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-1.5 font-mono text-[10px] text-(--tsh-text-primary) outline-none disabled:opacity-45"
              />
              <span className="font-mono text-[10px] text-(--tsh-text-muted)">
                -
              </span>
              <input
                type="time"
                disabled={hmrDisabled || !settings.hmrCustomEnabled}
                value={settings.hmrCustomEnd}
                onChange={(e) => {
                  if (HH_MM_PATTERN.test(e.target.value)) {
                    onUpdate({ hmrCustomEnd: e.target.value });
                  }
                }}
                className="h-6 w-22 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-1.5 font-mono text-[10px] text-(--tsh-text-primary) outline-none disabled:opacity-45"
              />
            </div>
            <div className="font-mono text-[10px] text-(--tsh-text-muted)">
              {getEtSchedulePreview(
                settings.hmrCustomStart,
                settings.hmrCustomEnd,
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
