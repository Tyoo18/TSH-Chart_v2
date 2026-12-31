import type { IPaneApi, Time } from "lightweight-charts";

const STORAGE_KEY = "tsh_chart_v2_pane_heights";
const MIN_STRETCH = 0.08;
const MAX_STRETCH = 4;

type StretchMap = Record<string, number>;

function readMap(): StretchMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as StretchMap;
  } catch {
    return {};
  }
}

function writeMap(map: StretchMap): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function clampStretch(val: number): number {
  if (!Number.isFinite(val)) return 0.3;
  return Math.max(MIN_STRETCH, Math.min(MAX_STRETCH, val));
}

export function getSavedPaneStretch(
  paneId: string,
  indicatorKey: string,
  fallback: number,
): number {
  const key = `${paneId}:${indicatorKey}`;
  const map = readMap();
  const saved = map[key];
  if (typeof saved === "number" && Number.isFinite(saved) && saved > 0) {
    return clampStretch(saved);
  }
  return clampStretch(fallback);
}

export function savePaneStretch(
  paneId: string,
  indicatorKey: string,
  stretchFactor: number,
): void {
  const key = `${paneId}:${indicatorKey}`;
  const map = readMap();
  map[key] = clampStretch(stretchFactor);
  writeMap(map);
}

/**
 * Restores a sub-pane's saved stretch factor and observes height changes
 * caused by dragging Lightweight Charts' pane divider so they persist across reloads.
 */
export function bindPaneStretchPersistence(
  pane: IPaneApi<Time>,
  paneId: string,
  indicatorKey: string,
  defaultStretch: number,
): () => void {
  const initialStretch = getSavedPaneStretch(paneId, indicatorKey, defaultStretch);
  pane.setStretchFactor(initialStretch);

  if (typeof window === "undefined" || typeof ResizeObserver === "undefined") {
    return () => {};
  }

  let armed = false;
  let lastStretch = initialStretch;
  let debounceTimer: number | null = null;

  const armTimer = window.setTimeout(() => {
    armed = true;
  }, 400);

  const persist = () => {
    if (!armed) return;
    let next: number;
    try {
      next = pane.getStretchFactor();
    } catch {
      return;
    }
    if (!Number.isFinite(next) || next <= 0) return;
    if (Math.abs(next - lastStretch) < 0.005) return;
    lastStretch = next;
    savePaneStretch(paneId, indicatorKey, next);
  };

  const el = pane.getHTMLElement();
  const observer =
    el !== null
      ? new ResizeObserver(() => {
          if (!armed) return;
          if (debounceTimer !== null) window.clearTimeout(debounceTimer);
          debounceTimer = window.setTimeout(persist, 150);
        })
      : null;

  if (el && observer) {
    observer.observe(el);
  }

  const handlePointerUp = () => {
    if (!armed) return;
    window.setTimeout(persist, 50);
  };
  window.addEventListener("pointerup", handlePointerUp);

  return () => {
    window.clearTimeout(armTimer);
    if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    observer?.disconnect();
    window.removeEventListener("pointerup", handlePointerUp);
  };
}
