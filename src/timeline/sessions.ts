import type {
  SessionId,
  TimelineMaxTimeframe,
  TimelineSettings,
} from "../core/types";

export interface SessionDefinition {
  id: SessionId;
  label: string;
  shortLabel: string;
  fullName: string;
  timeZone: string;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
}

export const SESSION_DEFINITIONS: SessionDefinition[] = [
  {
    id: "asia",
    label: "ASIA",
    shortLabel: "A",
    fullName: "Tokyo",
    timeZone: "Asia/Tokyo",
    startHour: 9,
    startMinute: 0,
    endHour: 18,
    endMinute: 0,
  },
  {
    id: "london",
    label: "LDN",
    shortLabel: "L",
    fullName: "London",
    timeZone: "Europe/London",
    startHour: 8,
    startMinute: 0,
    endHour: 17,
    endMinute: 0,
  },
  {
    id: "ny",
    label: "NY",
    shortLabel: "N",
    fullName: "New York",
    timeZone: "America/New_York",
    startHour: 8,
    startMinute: 0,
    endHour: 17,
    endMinute: 0,
  },
];

export interface RawSessionInterval {
  id: SessionId;
  startSec: number;
  endSec: number;
}

export interface SessionTimeBlock {
  key: string;
  ids: SessionId[];
  startSec: number;
  endSec: number;
  label: string;
  shortLabel: string;
  isOverlap: boolean;
  isHighlighted: boolean;
  title: string;
  subtitle: string;
}

export interface SessionBoundaryLine {
  timeSec: number;
  isOverlap: boolean;
}

const dtfPartsCache = new Map<string, Intl.DateTimeFormat>();
const dtfShortNameCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = dtfPartsCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    dtfPartsCache.set(timeZone, fmt);
  }
  return fmt;
}

function getTzParts(utcSec: number, timeZone: string) {
  const parts = getPartsFormatter(timeZone).formatToParts(
    new Date(utcSec * 1000),
  );
  const map: Record<string, number> = {};
  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i];
    if (p.type !== "literal") {
      map[p.type] = Number(p.value);
    }
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
  };
}

function getTzOffsetSec(utcSec: number, timeZone: string): number {
  const p = getTzParts(utcSec, timeZone);
  const asUtcMs = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second,
  );
  return Math.round(asUtcMs / 1000 - utcSec);
}

function zonedLocalToUtcSec(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const baseUtc = Math.floor(
    Date.UTC(year, month - 1, day, hour, minute, 0) / 1000,
  );
  const offset1 = getTzOffsetSec(baseUtc, timeZone);
  const guess = baseUtc - offset1;
  const offset2 = getTzOffsetSec(guess, timeZone);
  return baseUtc - offset2;
}

export function getTzAbbr(utcSec: number, timeZone: string): string {
  if (timeZone === "Asia/Tokyo") return "JST";
  let fmt = dtfShortNameCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "short",
    });
    dtfShortNameCache.set(timeZone, fmt);
  }
  const part = fmt
    .formatToParts(new Date(utcSec * 1000))
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? "";
}

export function formatLocalHhMm(utcSec: number): string {
  const d = new Date(utcSec * 1000);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function formatLocalOffsetLabel(): string {
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0
    ? `UTC${sign}${h}`
    : `UTC${sign}${h}:${String(m).padStart(2, "0")}`;
}

export function isWithinMaxTimeframe(
  barIntervalSec: number | null,
  maxTimeframe: TimelineMaxTimeframe,
): boolean {
  if (barIntervalSec === null || !Number.isFinite(barIntervalSec)) return false;
  const maxSec =
    maxTimeframe === "1h" ? 3600 : maxTimeframe === "4h" ? 14400 : 86400;
  return barIntervalSec <= maxSec;
}

function getEnabledDefinitions(
  settings: TimelineSettings,
): SessionDefinition[] {
  if (!settings.sessionsEnabled) return [];
  return SESSION_DEFINITIONS.filter((def) => {
    if (def.id === "asia") return settings.showAsia;
    if (def.id === "london") return settings.showLondon;
    return settings.showNy;
  });
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatSessionWindowLabel(
  def: SessionDefinition,
  startSec: number,
  endSec: number,
): string {
  const abbr = getTzAbbr(startSec, def.timeZone);
  const localSpan = `${formatLocalHhMm(startSec)}-${formatLocalHhMm(endSec)}`;
  const srcSpan = `${pad2(def.startHour)}:${pad2(def.startMinute)}-${pad2(def.endHour)}:${pad2(def.endMinute)}`;
  return `${localSpan} local (${srcSpan} ${abbr})`;
}

export function getRawSessionIntervals(
  rangeStartSec: number,
  rangeEndSec: number,
  settings: TimelineSettings,
): RawSessionInterval[] {
  const enabledDefs = getEnabledDefinitions(settings);
  if (enabledDefs.length === 0) return [];
  if (!Number.isFinite(rangeStartSec) || !Number.isFinite(rangeEndSec)) {
    return [];
  }
  if (rangeEndSec <= rangeStartSec) return [];

  // Batasi agar zoom ekstrem tidak memicu iterasi ratusan hari
  const clampedStart = Math.max(rangeStartSec, rangeEndSec - 86400 * 120);
  const startDayMs = Math.floor((clampedStart - 86400) / 86400) * 86400 * 1000;
  const endDayMs = Math.floor((rangeEndSec + 86400) / 86400) * 86400 * 1000;

  const intervals: RawSessionInterval[] = [];

  for (let dayMs = startDayMs; dayMs <= endDayMs; dayMs += 86400 * 1000) {
    const dayDate = new Date(dayMs);
    const weekday = dayDate.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;

    const year = dayDate.getUTCFullYear();
    const month = dayDate.getUTCMonth() + 1;
    const day = dayDate.getUTCDate();

    for (let i = 0; i < enabledDefs.length; i += 1) {
      const def = enabledDefs[i];
      const startSec = zonedLocalToUtcSec(
        year,
        month,
        day,
        def.startHour,
        def.startMinute,
        def.timeZone,
      );
      const endSec = zonedLocalToUtcSec(
        year,
        month,
        day,
        def.endHour,
        def.endMinute,
        def.timeZone,
      );
      if (endSec > clampedStart - 86400 && startSec < rangeEndSec + 86400) {
        intervals.push({ id: def.id, startSec, endSec });
      }
    }
  }

  return intervals;
}

const DEF_BY_ID: Record<SessionId, SessionDefinition> = {
  asia: SESSION_DEFINITIONS[0],
  london: SESSION_DEFINITIONS[1],
  ny: SESSION_DEFINITIONS[2],
};

export function buildSessionBlocks(
  rangeStartSec: number,
  rangeEndSec: number,
  settings: TimelineSettings,
): SessionTimeBlock[] {
  const raw = getRawSessionIntervals(rangeStartSec, rangeEndSec, settings);
  if (raw.length === 0) return [];

  const edgeSet = new Set<number>();
  for (let i = 0; i < raw.length; i += 1) {
    edgeSet.add(raw[i].startSec);
    edgeSet.add(raw[i].endSec);
  }
  const edges = Array.from(edgeSet).sort((a, b) => a - b);
  const blocks: SessionTimeBlock[] = [];

  for (let i = 0; i < edges.length - 1; i += 1) {
    const startSec = edges[i];
    const endSec = edges[i + 1];
    if (endSec <= startSec) continue;
    if (endSec < rangeStartSec || startSec > rangeEndSec) continue;

    const mid = (startSec + endSec) / 2;
    const active: RawSessionInterval[] = [];
    for (let j = 0; j < raw.length; j += 1) {
      if (raw[j].startSec <= mid && raw[j].endSec >= mid) {
        active.push(raw[j]);
      }
    }
    if (active.length === 0) continue;

    const order: Record<SessionId, number> = { asia: 0, london: 1, ny: 2 };
    active.sort((a, b) => order[a.id] - order[b.id]);
    const ids = active.map((item) => item.id);
    const isOverlap = ids.length > 1;
    const hasAsiaLondon = ids.includes("asia") && ids.includes("london");
    const hasLondonNy = ids.includes("london") && ids.includes("ny");

    const isHighlighted =
      (hasLondonNy && settings.highlightLondonNy) ||
      (hasAsiaLondon && settings.highlightAsiaLondon);

    if (isOverlap) {
      const label = ids.map((id) => DEF_BY_ID[id].label).join("-");
      const shortLabel = ids.map((id) => DEF_BY_ID[id].shortLabel).join("/");
      const span = `${formatLocalHhMm(startSec)}-${formatLocalHhMm(endSec)} local`;
      blocks.push({
        key: `${ids.join("-")}:${startSec}`,
        ids,
        startSec,
        endSec,
        label,
        shortLabel,
        isOverlap: true,
        isHighlighted,
        title: `${label} OVERLAP`,
        subtitle: span,
      });
    } else {
      const single = active[0];
      const def = DEF_BY_ID[single.id];
      blocks.push({
        key: `${single.id}:${startSec}`,
        ids,
        startSec,
        endSec,
        label: def.label,
        shortLabel: def.shortLabel,
        isOverlap: false,
        isHighlighted: false,
        title: `${def.label} (${def.fullName})`,
        subtitle: formatSessionWindowLabel(def, single.startSec, single.endSec),
      });
    }
  }

  return blocks;
}

export function buildSessionBoundaries(
  rangeStartSec: number,
  rangeEndSec: number,
  settings: TimelineSettings,
): SessionBoundaryLine[] {
  const blocks = buildSessionBlocks(rangeStartSec, rangeEndSec, settings);
  if (blocks.length === 0) return [];

  const map = new Map<number, boolean>();
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    const prevStart = map.get(b.startSec) ?? false;
    map.set(b.startSec, prevStart || b.isHighlighted);
    if (b.isHighlighted) {
      const prevEnd = map.get(b.endSec) ?? false;
      map.set(b.endSec, prevEnd || true);
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([timeSec, isOverlap]) => ({ timeSec, isOverlap }));
}

export function getActiveSessionBlock(
  nowSec: number,
  settings: TimelineSettings,
): SessionTimeBlock | null {
  const blocks = buildSessionBlocks(nowSec - 3600, nowSec + 3600, settings);
  for (let i = 0; i < blocks.length; i += 1) {
    if (blocks[i].startSec <= nowSec && blocks[i].endSec > nowSec) {
      return blocks[i];
    }
  }
  return null;
}

export function getSessionLocalPreview(
  def: SessionDefinition,
  nowSec = Math.floor(Date.now() / 1000),
): string {
  const p = getTzParts(nowSec, def.timeZone);
  const startSec = zonedLocalToUtcSec(
    p.year,
    p.month,
    p.day,
    def.startHour,
    def.startMinute,
    def.timeZone,
  );
  const endSec = zonedLocalToUtcSec(
    p.year,
    p.month,
    p.day,
    def.endHour,
    def.endMinute,
    def.timeZone,
  );
  return formatSessionWindowLabel(def, startSec, endSec);
}
