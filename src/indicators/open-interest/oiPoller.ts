import { fetchOpenInterestLive, type OiLiveResponse } from "./oiApi";

interface PollerSubscriber {
  intervalSec: number;
  onData: (res: OiLiveResponse) => void;
  onError?: (err: Error) => void;
}

interface PollerEntry {
  symbol: string;
  subscribers: Set<PollerSubscriber>;
  timer: number | null;
  inFlight: boolean;
  lastResponse: OiLiveResponse | null;
}

const pool = new Map<string, PollerEntry>();

function resolveIntervalMs(entry: PollerEntry): number {
  let minSec = 30;
  entry.subscribers.forEach((sub) => {
    if (sub.intervalSec < minSec) minSec = sub.intervalSec;
  });
  return Math.max(3, minSec) * 1000;
}

async function tick(entry: PollerEntry): Promise<void> {
  if (entry.inFlight || entry.subscribers.size === 0) return;
  entry.inFlight = true;
  try {
    const res = await fetchOpenInterestLive(entry.symbol);
    entry.lastResponse = res;
    entry.subscribers.forEach((sub) => sub.onData(res));
  } catch (err) {
    const error = err instanceof Error ? err : new Error("OI live poll failed");
    entry.subscribers.forEach((sub) => sub.onError?.(error));
  } finally {
    entry.inFlight = false;
  }
}

function restartTimer(entry: PollerEntry): void {
  if (entry.timer !== null) {
    window.clearInterval(entry.timer);
    entry.timer = null;
  }
  if (entry.subscribers.size === 0) return;
  const intervalMs = resolveIntervalMs(entry);
  entry.timer = window.setInterval(() => {
    void tick(entry);
  }, intervalMs);
}

export function acquireOiPoller(
  symbol: string,
  intervalSec: number,
  onData: (res: OiLiveResponse) => void,
  onError?: (err: Error) => void,
): () => void {
  const sym = symbol.toUpperCase();
  let entry = pool.get(sym);
  if (!entry) {
    entry = {
      symbol: sym,
      subscribers: new Set(),
      timer: null,
      inFlight: false,
      lastResponse: null,
    };
    pool.set(sym, entry);
  }

  const sub: PollerSubscriber = { intervalSec, onData, onError };
  entry.subscribers.add(sub);

  if (entry.lastResponse) {
    onData(entry.lastResponse);
  } else {
    void tick(entry);
  }

  restartTimer(entry);

  const active = entry;
  return () => {
    active.subscribers.delete(sub);
    if (active.subscribers.size === 0) {
      if (active.timer !== null) {
        window.clearInterval(active.timer);
        active.timer = null;
      }
      pool.delete(sym);
    } else {
      restartTimer(active);
    }
  };
}
