import type {
  EconomicNewsEvent,
  NewsCurrency,
  TimelineSettings,
} from "../core/types";
import {
  formatLocalHhMm,
  getTzAbbr,
  getTzParts,
  zonedLocalToUtcSec,
} from "./sessions";

export type HmrSourceKind = "news" | "rollover" | "weekend" | "custom";

export interface HmrRawWindow {
  startSec: number;
  endSec: number;
  source: HmrSourceKind;
  label: string;
  detail?: string;
}

export interface HmrMergedWindow {
  key: string;
  startSec: number;
  endSec: number;
  sources: HmrSourceKind[];
  title: string;
  details: string[];
}

export interface HmrCountdownState {
  mode: "inactive" | "upcoming" | "active";
  remainingSec: number;
  label: string;
  title: string;
  window: HmrMergedWindow | null;
}

export const HMR_NY_TZ = "America/New_York";
export const HMR_WARN_BEFORE_SEC = 15 * 60;

const ROLLOVER_START = { hour: 16, minute: 50 };
const ROLLOVER_END = { hour: 17, minute: 15 };
const WEEKEND_FRI_START = { hour: 15, minute: 0 };
const WEEKEND_FRI_END = { hour: 17, minute: 0 };
const WEEKEND_SUN_START = { hour: 17, minute: 0 };
const WEEKEND_SUN_END = { hour: 18, minute: 0 };

const SOURCE_ORDER: Record<HmrSourceKind, number> = {
  news: 0,
  rollover: 1,
  weekend: 2,
  custom: 3,
};

const SOURCE_LABEL: Record<HmrSourceKind, string> = {
  news: "High Impact News",
  rollover: "Rollover",
  weekend: "Weekend",
  custom: "Custom",
};

function parseHhMm(value: string): { hour: number; minute: number } | null {
  const match = value.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

function getNextUtcDayParts(year: number, month: number, day: number) {
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

function formatCompactDuration(sec: number): string {
  const totalMin = Math.max(1, Math.ceil(sec / 60));
  if (totalMin < 60) return `${totalMin}M`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h}H` : `${h}H${m}M`;
}

function formatWindowTitle(
  sources: HmrSourceKind[],
  customLabel: string,
): string {
  const ordered = [...sources].sort(
    (a, b) => SOURCE_ORDER[a] - SOURCE_ORDER[b],
  );
  const labels = ordered.map((s) =>
    s === "custom"
      ? customLabel.trim() || SOURCE_LABEL.custom
      : SOURCE_LABEL[s],
  );
  return `HMR · ${labels.join(" + ")}`;
}

export function buildHmrWindows(
  rangeStartSec: number,
  rangeEndSec: number,
  newsEvents: EconomicNewsEvent[],
  settings: TimelineSettings,
): HmrMergedWindow[] {
  if (!settings.hmrEnabled) return [];
  if (!Number.isFinite(rangeStartSec) || !Number.isFinite(rangeEndSec)) {
    return [];
  }
  if (rangeEndSec <= rangeStartSec) return [];

  const raw: HmrRawWindow[] = [];

  if (settings.hmrNewsEnabled && settings.newsCurrencies.length > 0) {
    const allowed = new Set<NewsCurrency>(settings.newsCurrencies);
    const beforeSec = Math.max(0, settings.hmrNewsBeforeMin) * 60;
    const afterSec = Math.max(0, settings.hmrNewsAfterMin) * 60;

    if (beforeSec > 0 || afterSec > 0) {
      for (let i = 0; i < newsEvents.length; i += 1) {
        const ev = newsEvents[i];
        if (ev.impact !== "high") continue;
        if (!allowed.has(ev.currency)) continue;

        const startSec = ev.timeSec - beforeSec;
        const endSec = ev.timeSec + afterSec;
        if (endSec <= startSec) continue;
        if (endSec < rangeStartSec || startSec > rangeEndSec) continue;

        raw.push({
          startSec,
          endSec,
          source: "news",
          label: SOURCE_LABEL.news,
          detail: `${ev.currency} ${ev.title} (${formatLocalHhMm(ev.timeSec)})`,
        });
      }
    }
  }

  const hasSchedule =
    settings.hmrRolloverEnabled ||
    settings.hmrWeekendEnabled ||
    settings.hmrCustomEnabled;

  if (hasSchedule) {
    const clampedStart = Math.max(rangeStartSec, rangeEndSec - 86400 * 120);
    const startDayMs =
      Math.floor((clampedStart - 86400) / 86400) * 86400 * 1000;
    const endDayMs = Math.floor((rangeEndSec + 86400) / 86400) * 86400 * 1000;

    const customStart = parseHhMm(settings.hmrCustomStart);
    const customEnd = parseHhMm(settings.hmrCustomEnd);
    const customStartMin = customStart
      ? customStart.hour * 60 + customStart.minute
      : 0;
    const customEndMin = customEnd ? customEnd.hour * 60 + customEnd.minute : 0;
    const customValid =
      settings.hmrCustomEnabled &&
      customStart !== null &&
      customEnd !== null &&
      customStartMin !== customEndMin;

    const customTitle = settings.hmrCustomLabel.trim() || "Custom Window";

    for (let dayMs = startDayMs; dayMs <= endDayMs; dayMs += 86400 * 1000) {
      const dayDate = new Date(dayMs);
      const year = dayDate.getUTCFullYear();
      const month = dayDate.getUTCMonth() + 1;
      const day = dayDate.getUTCDate();
      const weekday = dayDate.getUTCDay();

      if (settings.hmrRolloverEnabled && weekday >= 1 && weekday <= 5) {
        const startSec = zonedLocalToUtcSec(
          year,
          month,
          day,
          ROLLOVER_START.hour,
          ROLLOVER_START.minute,
          HMR_NY_TZ,
        );
        const endSec = zonedLocalToUtcSec(
          year,
          month,
          day,
          ROLLOVER_END.hour,
          ROLLOVER_END.minute,
          HMR_NY_TZ,
        );
        if (endSec > rangeStartSec && startSec < rangeEndSec) {
          raw.push({
            startSec,
            endSec,
            source: "rollover",
            label: SOURCE_LABEL.rollover,
            detail: "Daily rollover (16:50-17:15 ET)",
          });
        }
      }

      if (settings.hmrWeekendEnabled) {
        if (weekday === 5) {
          const startSec = zonedLocalToUtcSec(
            year,
            month,
            day,
            WEEKEND_FRI_START.hour,
            WEEKEND_FRI_START.minute,
            HMR_NY_TZ,
          );
          const endSec = zonedLocalToUtcSec(
            year,
            month,
            day,
            WEEKEND_FRI_END.hour,
            WEEKEND_FRI_END.minute,
            HMR_NY_TZ,
          );
          if (endSec > rangeStartSec && startSec < rangeEndSec) {
            raw.push({
              startSec,
              endSec,
              source: "weekend",
              label: SOURCE_LABEL.weekend,
              detail: "Friday pre-close (15:00-17:00 ET)",
            });
          }
        } else if (weekday === 0) {
          const startSec = zonedLocalToUtcSec(
            year,
            month,
            day,
            WEEKEND_SUN_START.hour,
            WEEKEND_SUN_START.minute,
            HMR_NY_TZ,
          );
          const endSec = zonedLocalToUtcSec(
            year,
            month,
            day,
            WEEKEND_SUN_END.hour,
            WEEKEND_SUN_END.minute,
            HMR_NY_TZ,
          );
          if (endSec > rangeStartSec && startSec < rangeEndSec) {
            raw.push({
              startSec,
              endSec,
              source: "weekend",
              label: SOURCE_LABEL.weekend,
              detail: "Sunday reopen (17:00-18:00 ET)",
            });
          }
        }
      }

      if (
        customValid &&
        customStart &&
        customEnd &&
        weekday >= 1 &&
        weekday <= 5
      ) {
        const startSec = zonedLocalToUtcSec(
          year,
          month,
          day,
          customStart.hour,
          customStart.minute,
          HMR_NY_TZ,
        );
        const endDate =
          customEndMin > customStartMin
            ? { year, month, day }
            : getNextUtcDayParts(year, month, day);
        const endSec = zonedLocalToUtcSec(
          endDate.year,
          endDate.month,
          endDate.day,
          customEnd.hour,
          customEnd.minute,
          HMR_NY_TZ,
        );
        if (
          endSec > startSec &&
          endSec > rangeStartSec &&
          startSec < rangeEndSec
        ) {
          raw.push({
            startSec,
            endSec,
            source: "custom",
            label: customTitle,
            detail: `${customTitle} (${settings.hmrCustomStart}-${settings.hmrCustomEnd} ET)`,
          });
        }
      }
    }
  }

  if (raw.length === 0) return [];
  raw.sort((a, b) => a.startSec - b.startSec || b.endSec - a.endSec);

  const merged: HmrMergedWindow[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    const prev = merged[merged.length - 1];
    if (prev && item.startSec <= prev.endSec) {
      prev.endSec = Math.max(prev.endSec, item.endSec);
      if (!prev.sources.includes(item.source)) {
        prev.sources.push(item.source);
      }
      if (item.detail && !prev.details.includes(item.detail)) {
        prev.details.push(item.detail);
      }
      prev.title = formatWindowTitle(prev.sources, settings.hmrCustomLabel);
    } else {
      merged.push({
        key: `${item.source}:${item.startSec}:${item.endSec}`,
        startSec: item.startSec,
        endSec: item.endSec,
        sources: [item.source],
        title: formatWindowTitle([item.source], settings.hmrCustomLabel),
        details: item.detail ? [item.detail] : [],
      });
    }
  }

  return merged;
}

export function getHmrCountdownState(
  nowSec: number,
  newsEvents: EconomicNewsEvent[],
  settings: TimelineSettings,
): HmrCountdownState {
  if (!settings.hmrEnabled) {
    return {
      mode: "inactive",
      remainingSec: 0,
      label: "",
      title: "",
      window: null,
    };
  }

  const windows = buildHmrWindows(
    nowSec - 7200,
    nowSec + 7200,
    newsEvents,
    settings,
  );

  for (let i = 0; i < windows.length; i += 1) {
    const w = windows[i];
    if (w.startSec <= nowSec && nowSec < w.endSec) {
      const remainingSec = w.endSec - nowSec;
      const span = `${formatLocalHhMm(w.startSec)}-${formatLocalHhMm(w.endSec)}`;
      const reasons = w.details.length > 0 ? ` — ${w.details.join("; ")}` : "";
      return {
        mode: "active",
        remainingSec,
        label: `HMR ON ${formatCompactDuration(remainingSec)}`,
        title: `${w.title} active (${span} local)${reasons}`,
        window: w,
      };
    }
  }

  let nextWindow: HmrMergedWindow | null = null;
  for (let i = 0; i < windows.length; i += 1) {
    const w = windows[i];
    const diff = w.startSec - nowSec;
    if (diff > 0 && diff <= HMR_WARN_BEFORE_SEC) {
      if (!nextWindow || w.startSec < nextWindow.startSec) {
        nextWindow = w;
      }
    }
  }

  if (nextWindow) {
    const remainingSec = nextWindow.startSec - nowSec;
    const span = `${formatLocalHhMm(nextWindow.startSec)}-${formatLocalHhMm(nextWindow.endSec)}`;
    const reasons =
      nextWindow.details.length > 0
        ? ` — ${nextWindow.details.join("; ")}`
        : "";
    return {
      mode: "upcoming",
      remainingSec,
      label: `HMR ${formatCompactDuration(remainingSec)}`,
      title: `${nextWindow.title} starts in ${formatCompactDuration(remainingSec).toLowerCase()} (${span} local)${reasons}`,
      window: nextWindow,
    };
  }

  return {
    mode: "inactive",
    remainingSec: 0,
    label: "",
    title: "",
    window: null,
  };
}

export function getEtSchedulePreview(
  startHhMm: string,
  endHhMm: string,
  nowSec = Math.floor(Date.now() / 1000),
): string {
  const start = parseHhMm(startHhMm);
  const end = parseHhMm(endHhMm);
  if (!start || !end) return "Invalid time (HH:MM)";

  const p = getTzParts(nowSec, HMR_NY_TZ);
  const startSec = zonedLocalToUtcSec(
    p.year,
    p.month,
    p.day,
    start.hour,
    start.minute,
    HMR_NY_TZ,
  );
  const startMin = start.hour * 60 + start.minute;
  const endMin = end.hour * 60 + end.minute;
  const endDate =
    endMin > startMin
      ? { year: p.year, month: p.month, day: p.day }
      : getNextUtcDayParts(p.year, p.month, p.day);
  const endSec = zonedLocalToUtcSec(
    endDate.year,
    endDate.month,
    endDate.day,
    end.hour,
    end.minute,
    HMR_NY_TZ,
  );

  const abbr = getTzAbbr(startSec, HMR_NY_TZ);
  return `${formatLocalHhMm(startSec)}-${formatLocalHhMm(endSec)} local (${startHhMm}-${endHhMm} ${abbr})`;
}

export function getWeekendSchedulePreview(
  nowSec = Math.floor(Date.now() / 1000),
): string {
  const p = getTzParts(nowSec, HMR_NY_TZ);
  const weekday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  const daysToFri = (5 - weekday + 7) % 7;
  const fri = new Date(Date.UTC(p.year, p.month - 1, p.day + daysToFri));
  const friStart = zonedLocalToUtcSec(
    fri.getUTCFullYear(),
    fri.getUTCMonth() + 1,
    fri.getUTCDate(),
    WEEKEND_FRI_START.hour,
    WEEKEND_FRI_START.minute,
    HMR_NY_TZ,
  );
  const friEnd = zonedLocalToUtcSec(
    fri.getUTCFullYear(),
    fri.getUTCMonth() + 1,
    fri.getUTCDate(),
    WEEKEND_FRI_END.hour,
    WEEKEND_FRI_END.minute,
    HMR_NY_TZ,
  );
  const sun = new Date(Date.UTC(p.year, p.month - 1, p.day + daysToFri + 2));
  const sunStart = zonedLocalToUtcSec(
    sun.getUTCFullYear(),
    sun.getUTCMonth() + 1,
    sun.getUTCDate(),
    WEEKEND_SUN_START.hour,
    WEEKEND_SUN_START.minute,
    HMR_NY_TZ,
  );
  const sunEnd = zonedLocalToUtcSec(
    sun.getUTCFullYear(),
    sun.getUTCMonth() + 1,
    sun.getUTCDate(),
    WEEKEND_SUN_END.hour,
    WEEKEND_SUN_END.minute,
    HMR_NY_TZ,
  );
  const abbr = getTzAbbr(friStart, HMR_NY_TZ);
  return `Fri ${formatLocalHhMm(friStart)}-${formatLocalHhMm(friEnd)} · Sun ${formatLocalHhMm(sunStart)}-${formatLocalHhMm(sunEnd)} local (${abbr})`;
}
