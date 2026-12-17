import {
  ALL_NEWS_CURRENCIES,
  type EconomicNewsEvent,
  type NewsCurrency,
  type NewsImpact,
  type TimelineSettings,
} from "../core/types";
import { formatLocalHhMm } from "./sessions";

export type NewsFeedStatus = "idle" | "loading" | "ready" | "error";

export interface NewsFeedState {
  events: EconomicNewsEvent[];
  status: NewsFeedStatus;
  lastFetchedAt: number | null;
  error: string | null;
  endpoint: string;
}

export interface NewsMarkerCluster {
  x: number;
  timeSec: number;
  highestImpact: NewsImpact;
  events: EconomicNewsEvent[];
}

interface StoredNewsCache {
  version: 1;
  endpoint: string;
  fetchedAt: number;
  events: EconomicNewsEvent[];
}

const NEWS_CACHE_KEY = "tsh_chart_v2_news_cache";
const CACHE_TTL_MS = 30 * 60 * 1000;
const ERROR_RETRY_COOLDOWN_MS = 2 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

const VALID_CURRENCIES = new Set<NewsCurrency>(ALL_NEWS_CURRENCIES);
const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

let feedState: NewsFeedState = {
  events: [],
  status: "idle",
  lastFetchedAt: null,
  error: null,
  endpoint: "",
};

let cacheHydrated = false;
let inFlightPromise: Promise<void> | null = null;
let inFlightEndpoint = "";
let lastErrorAt = 0;

const listeners = new Set<(state: NewsFeedState) => void>();

export function resolveNewsEndpoint(customEndpoint: string): string {
  const custom = customEndpoint.trim();
  if (custom) return custom;

  const envUrl = (
    import.meta as ImportMeta & { env?: Record<string, string | undefined> }
  ).env?.VITE_NEWS_API_URL?.trim();
  return envUrl || "/api/news";
}

function emitState(): void {
  const snapshot: NewsFeedState = { ...feedState };
  listeners.forEach((listener) => listener(snapshot));
}

function hydrateCache(endpoint: string): void {
  if (typeof window === "undefined") return;
  if (cacheHydrated && feedState.endpoint === endpoint) return;
  cacheHydrated = true;

  try {
    const raw = window.localStorage.getItem(NEWS_CACHE_KEY);
    if (!raw) {
      feedState = {
        events: [],
        status: "idle",
        lastFetchedAt: null,
        error: null,
        endpoint,
      };
      return;
    }

    const parsed = JSON.parse(raw) as Partial<StoredNewsCache>;
    if (
      parsed.version !== 1 ||
      parsed.endpoint !== endpoint ||
      !Array.isArray(parsed.events) ||
      typeof parsed.fetchedAt !== "number"
    ) {
      feedState = {
        events: [],
        status: "idle",
        lastFetchedAt: null,
        error: null,
        endpoint,
      };
      return;
    }

    const events = normalizeNewsPayload(parsed.events);
    feedState = {
      events,
      status: "ready",
      lastFetchedAt: parsed.fetchedAt,
      error: null,
      endpoint,
    };
  } catch {
    feedState = {
      events: [],
      status: "idle",
      lastFetchedAt: null,
      error: null,
      endpoint,
    };
  }
}

function persistCache(
  endpoint: string,
  fetchedAt: number,
  events: EconomicNewsEvent[],
): void {
  if (typeof window === "undefined") return;
  try {
    const payload: StoredNewsCache = {
      version: 1,
      endpoint,
      fetchedAt,
      events,
    };
    window.localStorage.setItem(NEWS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Abaikan jika storage penuh atau diblokir browser
  }
}

function normalizeImpact(raw: unknown): NewsImpact | null {
  if (typeof raw === "number") {
    if (raw === 3) return "high";
    if (raw === 2) return "medium";
    return null;
  }
  if (typeof raw !== "string") return null;
  const val = raw.trim().toLowerCase();
  if (val === "high" || val === "red" || val === "3") return "high";
  if (val === "medium" || val === "med" || val === "orange" || val === "2") {
    return "medium";
  }
  return null;
}

function normalizeTimeSec(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw > 1e12 ? Math.floor(raw / 1000) : Math.floor(raw);
  }
  if (typeof raw !== "string" || !raw.trim()) return null;
  const ms = Date.parse(raw.trim());
  if (!Number.isFinite(ms)) return null;
  return Math.floor(ms / 1000);
}

function cleanOptionalMetric(raw: unknown): string | undefined {
  if (typeof raw !== "string" && typeof raw !== "number") return undefined;
  const str = String(raw).trim();
  return str.length > 0 ? str : undefined;
}

export function normalizeNewsPayload(payload: unknown): EconomicNewsEvent[] {
  let list: unknown[] | null = null;
  if (Array.isArray(payload)) {
    list = payload;
  } else if (payload && typeof payload === "object") {
    const rec = payload as Record<string, unknown>;
    if (Array.isArray(rec.events)) list = rec.events;
    else if (Array.isArray(rec.data)) list = rec.data;
  }
  if (!list) return [];

  const dedupe = new Map<string, EconomicNewsEvent>();

  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;

    const rawCurrency = rec.currency ?? rec.country;
    if (typeof rawCurrency !== "string") continue;
    const currency = rawCurrency.trim().toUpperCase() as NewsCurrency;
    if (!VALID_CURRENCIES.has(currency)) continue;

    const impact = normalizeImpact(rec.impact);
    if (!impact) continue;

    const timeSec = normalizeTimeSec(
      rec.timeSec ?? rec.date ?? rec.time ?? rec.timestamp,
    );
    if (timeSec === null) continue;

    const rawTitle = rec.title ?? rec.event;
    if (typeof rawTitle !== "string" || !rawTitle.trim()) continue;
    const title = rawTitle.trim();

    const id = `${currency}:${timeSec}:${title.toLowerCase()}`;
    dedupe.set(id, {
      id,
      title,
      currency,
      impact,
      timeSec,
      forecast: cleanOptionalMetric(rec.forecast),
      previous: cleanOptionalMetric(rec.previous),
      actual: cleanOptionalMetric(rec.actual),
    });
  }

  return Array.from(dedupe.values()).sort((a, b) => a.timeSec - b.timeSec);
}

export function getNewsFeedState(customEndpoint = ""): NewsFeedState {
  const endpoint = resolveNewsEndpoint(customEndpoint);
  hydrateCache(endpoint);
  return { ...feedState };
}

export function subscribeNewsFeed(
  listener: (state: NewsFeedState) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function fetchNewsFeed(
  customEndpoint: string,
  options?: { force?: boolean },
): Promise<void> {
  const endpoint = resolveNewsEndpoint(customEndpoint);
  const force = Boolean(options?.force);

  hydrateCache(endpoint);

  if (inFlightPromise && inFlightEndpoint === endpoint) {
    return inFlightPromise;
  }

  const now = Date.now();
  if (
    !force &&
    feedState.endpoint === endpoint &&
    feedState.lastFetchedAt !== null &&
    now - feedState.lastFetchedAt < CACHE_TTL_MS
  ) {
    return;
  }

  if (
    !force &&
    feedState.endpoint === endpoint &&
    feedState.status === "error" &&
    now - lastErrorAt < ERROR_RETRY_COOLDOWN_MS
  ) {
    return;
  }

  inFlightEndpoint = endpoint;
  feedState = {
    ...feedState,
    endpoint,
    status: "loading",
    error: null,
  };
  emitState();

  const controller = new AbortController();
  const timeoutId = window.setTimeout(
    () => controller.abort(),
    FETCH_TIMEOUT_MS,
  );

  inFlightPromise = (async () => {
    try {
      const res = await fetch(endpoint, {
        method: "GET",
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("text/html")) {
        throw new Error("Proxy returned HTML instead of JSON");
      }

      const payload: unknown = await res.json();
      const events = normalizeNewsPayload(payload);
      const fetchedAt = Date.now();

      persistCache(endpoint, fetchedAt, events);
      feedState = {
        events,
        status: "ready",
        lastFetchedAt: fetchedAt,
        error: null,
        endpoint,
      };
      emitState();
    } catch (err) {
      lastErrorAt = Date.now();
      const message =
        err instanceof Error && err.name === "AbortError"
          ? "Request timed out"
          : err instanceof Error
            ? err.message
            : "Failed to load news feed";
      feedState = {
        ...feedState,
        endpoint,
        status: "error",
        error: message,
      };
      emitState();
    } finally {
      window.clearTimeout(timeoutId);
      inFlightPromise = null;
      inFlightEndpoint = "";
    }
  })();

  return inFlightPromise;
}

export function filterNewsEvents(
  events: EconomicNewsEvent[],
  rangeStartSec: number,
  rangeEndSec: number,
  settings: TimelineSettings,
): EconomicNewsEvent[] {
  if (!settings.newsEnabled || settings.newsCurrencies.length === 0) {
    return [];
  }

  const allowed = new Set<NewsCurrency>(settings.newsCurrencies);
  const includeMedium = settings.newsImpactFilter === "medium_high";

  return events.filter((ev) => {
    if (ev.timeSec < rangeStartSec || ev.timeSec > rangeEndSec) return false;
    if (!allowed.has(ev.currency)) return false;
    if (!includeMedium && ev.impact !== "high") return false;
    return true;
  });
}

export function clusterNewsMarkers(
  events: EconomicNewsEvent[],
  timeToX: (timeSec: number) => number | null,
  plotWidth: number,
  minPixelGap = 8,
): NewsMarkerCluster[] {
  if (events.length === 0 || plotWidth <= 0) return [];

  const positioned: Array<{ x: number; event: EconomicNewsEvent }> = [];
  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    const x = timeToX(ev.timeSec);
    if (x === null || x < -6 || x > plotWidth + 6) continue;
    positioned.push({ x, event: ev });
  }

  if (positioned.length === 0) return [];
  positioned.sort((a, b) => a.x - b.x || a.event.timeSec - b.event.timeSec);

  const clusters: NewsMarkerCluster[] = [];
  for (let i = 0; i < positioned.length; i += 1) {
    const item = positioned[i];
    const prev = clusters[clusters.length - 1];
    if (prev && item.x - prev.x <= minPixelGap) {
      prev.events.push(item.event);
      if (item.event.impact === "high") {
        prev.highestImpact = "high";
      }
    } else {
      clusters.push({
        x: item.x,
        timeSec: item.event.timeSec,
        highestImpact: item.event.impact,
        events: [item.event],
      });
    }
  }

  return clusters;
}

export function formatNewsLocalDateTime(timeSec: number): string {
  const d = new Date(timeSec * 1000);
  const day = d.getDate();
  const month = MONTHS_SHORT[d.getMonth()];
  return `${day} ${month} ${formatLocalHhMm(timeSec)}`;
}
