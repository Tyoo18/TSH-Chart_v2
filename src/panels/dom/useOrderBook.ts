import { useEffect, useRef, useState } from "react";
import type { ConnectionStatus, SymbolSpec } from "../../core/types";
import {
  fetchOrderBookSnapshot,
  getSymbolSpec,
  subscribeDepthStream,
} from "../../data/binance";
import {
  aggregateOrderBook,
  applyDepthDiff,
  applyOrderBookSnapshot,
  createEmptyOrderBook,
  syncBufferedEvents,
  type AggregatedOrderBook,
} from "./orderbook";

const EMPTY_BOOK: AggregatedOrderBook = {
  asks: [],
  bids: [],
  bestBid: null,
  bestAsk: null,
  spread: null,
  spreadPct: null,
  bidTotalUsdt: 0,
  askTotalUsdt: 0,
  maxLevelUsdt: 0,
};

const DEFAULT_SPEC: SymbolSpec = { tickSize: 0.01, precision: 2 };
const STALE_BOOK_MS = 5000;

export interface UseOrderBookResult {
  book: AggregatedOrderBook;
  spec: SymbolSpec;
  status: ConnectionStatus;
  snapshotState: "loading" | "ready" | "empty" | "error";
  snapshotError: string | null;
  retrySnapshot: () => void;
}

export function useOrderBook(
  symbol: string,
  stepMultiplier: number,
  rowCount: number,
): UseOrderBookResult {
  const [book, setBook] = useState<AggregatedOrderBook>(EMPTY_BOOK);
  const [spec, setSpec] = useState<SymbolSpec>(DEFAULT_SPEC);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [snapshotState, setSnapshotState] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const retryFnRef = useRef<(() => void) | null>(null);

  const optionsRef = useRef({ stepMultiplier, rowCount });
  const specRef = useRef<SymbolSpec>(DEFAULT_SPEC);
  const flushNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    optionsRef.current = { stepMultiplier, rowCount };
    flushNowRef.current?.();
  }, [stepMultiplier, rowCount]);

  useEffect(() => {
    let cancelled = false;
    let syncInFlight = false;
    let pendingResync = false;
    let dirty = false;
    let lastDiffAt = 0;
    let isMarkedStale = false;
    let retryTimer: number | null = null;
    let abortController: AbortController | null = null;

    const buffer = createEmptyOrderBook();
    let eventQueue: Parameters<typeof applyDepthDiff>[1][] = [];

    const flushNow = () => {
      if (cancelled || !buffer.hasSnapshot) return;
      dirty = false;
      const { stepMultiplier: mult, rowCount: rows } = optionsRef.current;
      setBook(aggregateOrderBook(buffer, specRef.current.tickSize, mult, rows));
    };

    flushNowRef.current = flushNow;
    setBook(EMPTY_BOOK);
    setStatus("connecting");

    const scheduleRetry = (delayMs: number) => {
      if (cancelled || retryTimer !== null) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        void loadSnapshot();
      }, delayMs);
    };

    const loadSnapshot = async () => {
      if (cancelled) return;
      if (syncInFlight) {
        pendingResync = true;
        return;
      }
      syncInFlight = true;
      pendingResync = false;
      buffer.synced = false;
      if (!buffer.hasSnapshot) {
        setSnapshotState("loading");
        setSnapshotError(null);
      }

      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }

      abortController?.abort();
      const controller = new AbortController();
      abortController = controller;

      try {
        const [nextSpec, snap] = await Promise.all([
          getSymbolSpec(symbol),
          fetchOrderBookSnapshot(symbol, 1000, controller.signal),
        ]);
        if (cancelled || abortController !== controller) return;

        specRef.current = nextSpec;
        setSpec(nextSpec);
        applyOrderBookSnapshot(buffer, snap);
        setSnapshotError(null);
        setSnapshotState(
          snap.bids.length === 0 && snap.asks.length === 0 ? "empty" : "ready",
        );

        const replay = eventQueue;
        eventQueue = [];

        const result = syncBufferedEvents(buffer, replay);
        if (result.status === "resync") {
          eventQueue = [...result.remaining, ...eventQueue];
          if (eventQueue.length > 500) {
            eventQueue.splice(0, eventQueue.length - 500);
          }
          setStatus("reconnecting");
          flushNow();
          scheduleRetry(500);
          return;
        }

        flushNow();
        if (result.status === "synced") {
          lastDiffAt = Date.now();
          isMarkedStale = false;
          setStatus("live");
        } else {
          setStatus("connecting");
        }
      } catch {
        if (
          cancelled ||
          abortController !== controller ||
          controller.signal.aborted
        ) {
          return;
        }
        setStatus("reconnecting");
        setSnapshotState("error");
        setSnapshotError("Snapshot failed");
        scheduleRetry(2000);
      } finally {
        if (abortController === controller) {
          syncInFlight = false;
          if (pendingResync && !cancelled) {
            pendingResync = false;
            scheduleRetry(100);
          }
        }
      }
    };

    const unsubscribe = subscribeDepthStream(symbol, {
      onDiff: (event) => {
        if (cancelled) return;

        if (!buffer.hasSnapshot) {
          eventQueue.push(event);
          if (eventQueue.length > 500) {
            eventQueue.splice(0, eventQueue.length - 500);
          }
          return;
        }

        if (!buffer.synced) {
          if (event.u < buffer.lastUpdateId) return;
          const bridges =
            (event.U <= buffer.lastUpdateId &&
              event.u >= buffer.lastUpdateId) ||
            event.pu === buffer.lastUpdateId;
          if (!bridges) {
            buffer.hasSnapshot = false;
            buffer.synced = false;
            lastDiffAt = 0;
            isMarkedStale = false;
            eventQueue = [event];
            setStatus("reconnecting");
            void loadSnapshot();
            return;
          }
          applyDepthDiff(buffer, event);
          buffer.synced = true;
          lastDiffAt = Date.now();
          isMarkedStale = false;
          setStatus("live");
          dirty = true;
          return;
        }

        if (event.u <= buffer.lastUpdateId) return;
        if (event.pu !== buffer.lastUpdateId) {
          buffer.hasSnapshot = false;
          buffer.synced = false;
          lastDiffAt = 0;
          isMarkedStale = false;
          eventQueue = [event];
          setStatus("reconnecting");
          void loadSnapshot();
          return;
        }

        applyDepthDiff(buffer, event);
        lastDiffAt = Date.now();
        if (isMarkedStale) {
          isMarkedStale = false;
          setStatus("live");
        }
        dirty = true;
      },
      onStatus: (wsStatus) => {
        if (cancelled) return;
        if (wsStatus === "live" && !buffer.synced) {
          setStatus("connecting");
          return;
        }
        setStatus(wsStatus);
      },
      onReconnect: () => {
        if (cancelled) return;
        abortController?.abort();
        abortController = null;
        syncInFlight = false;
        pendingResync = false;
        lastDiffAt = 0;
        isMarkedStale = false;
        buffer.hasSnapshot = false;
        buffer.synced = false;
        buffer.bids.clear();
        buffer.asks.clear();
        eventQueue = [];
        setStatus("reconnecting");
        void loadSnapshot();
      },
    });

    retryFnRef.current = () => { void loadSnapshot(); };
    void loadSnapshot();

    const flushTimer = window.setInterval(() => {
      if (dirty) flushNow();
    }, 150);

    const staleTimer = window.setInterval(() => {
      if (cancelled || !buffer.synced || lastDiffAt <= 0) return;
      if (Date.now() - lastDiffAt > STALE_BOOK_MS && !isMarkedStale) {
        isMarkedStale = true;
        setStatus("reconnecting");
      }
    }, 2000);

    return () => {
      cancelled = true;
      flushNowRef.current = null;
      abortController?.abort();
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
      window.clearInterval(flushTimer);
      window.clearInterval(staleTimer);
      unsubscribe();
    };
  }, [symbol]);

  const retrySnapshot = () => { retryFnRef.current?.(); };
  return { book, spec, status, snapshotState, snapshotError, retrySnapshot };
}
