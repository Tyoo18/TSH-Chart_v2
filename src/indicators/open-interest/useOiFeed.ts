import { useCallback, useEffect, useRef, useState } from "react";
import { fetchOpenInterestHist } from "./oiApi";
import { loadOiPointsFromCache, saveOiPointsToCache } from "./oiCache";
import { mergeOiPoints } from "./oiMath";
import { acquireOiPoller } from "./oiPoller";
import { OI_PERIOD_SECONDS, type OiPeriod, type OiPoint } from "./types";

const MAX_HISTORY_LOOKBACK_MS = 30 * 86_400 * 1000;
const LAZY_BATCH_LIMIT = 500;

export interface OiFeedState {
  points: OiPoint[];
  loading: boolean;
  loadingOlder: boolean;
  error: string | null;
  reachedStart: boolean;
  loadOlder: () => void;
}

export function useOiFeed(
  symbol: string,
  period: OiPeriod,
  pollIntervalSec: number,
  getLatestPrice: () => number | null,
): OiFeedState {
  const sym = symbol.toUpperCase();
  const seriesKey = `${sym}:${period}`;

  const [state, setState] = useState<{
    key: string;
    points: OiPoint[];
    loading: boolean;
    loadingOlder: boolean;
    error: string | null;
    reachedStart: boolean;
  }>({
    key: seriesKey,
    points: [],
    loading: true,
    loadingOlder: false,
    error: null,
    reachedStart: false,
  });

  const activeKeyRef = useRef(seriesKey);
  const pointsRef = useRef<OiPoint[]>([]);
  const loadingOlderRef = useRef(false);
  const reachedStartRef = useRef(false);
  const getLatestPriceRef = useRef(getLatestPrice);
  getLatestPriceRef.current = getLatestPrice;

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    activeKeyRef.current = seriesKey;
    pointsRef.current = [];
    loadingOlderRef.current = false;
    reachedStartRef.current = false;

    setState({
      key: seriesKey,
      points: [],
      loading: true,
      loadingOlder: false,
      error: null,
      reachedStart: false,
    });

    const periodSec = OI_PERIOD_SECONDS[period];

    const bootstrap = async () => {
      // 1. Hydrate from IndexedDB first (allows >1 month accumulated history)
      const cached = await loadOiPointsFromCache(sym, period);
      if (cancelled || activeKeyRef.current !== seriesKey) return;
      if (cached.length > 0) {
        pointsRef.current = cached;
        setState((prev) =>
          prev.key === seriesKey
            ? { ...prev, points: cached, loading: false }
            : prev,
        );
      }

      // 2. Fetch latest 500 records from Binance openInterestHist
      try {
        const fresh = await fetchOpenInterestHist(sym, period, {
          limit: LAZY_BATCH_LIMIT,
          signal: controller.signal,
        });
        if (cancelled || activeKeyRef.current !== seriesKey) return;

        const merged = mergeOiPoints(pointsRef.current, fresh);
        pointsRef.current = merged;
        if (fresh.length > 0) {
          void saveOiPointsToCache(sym, period, fresh);
        }
        setState({
          key: seriesKey,
          points: merged,
          loading: false,
          loadingOlder: false,
          error: null,
          reachedStart: fresh.length < LAZY_BATCH_LIMIT,
        });
      } catch (err) {
        if (cancelled || controller.signal.aborted || activeKeyRef.current !== seriesKey) {
          return;
        }
        const message =
          err instanceof Error ? err.message : "Failed to load Open Interest history";
        setState((prev) =>
          prev.key === seriesKey
            ? { ...prev, loading: false, error: message }
            : prev,
        );
      }
    };

    void bootstrap();

    // 3. Shared singleton live poller per symbol
    const releasePoller = acquireOiPoller(
      sym,
      pollIntervalSec,
      (live) => {
        if (cancelled || activeKeyRef.current !== seriesKey) return;
        const bucketOpenSec =
          Math.floor(live.timeMs / 1000 / periodSec) * periodSec;
        const price = getLatestPriceRef.current();
        const estimatedUsdt =
          price !== null && Number.isFinite(price) && price > 0
            ? live.contracts * price
            : null;

        const livePoint: OiPoint = {
          time: bucketOpenSec,
          contracts: live.contracts,
          valueUsdt: estimatedUsdt,
          isEstimatedUsdt: estimatedUsdt !== null,
          isLive: true,
        };

        const merged = mergeOiPoints(pointsRef.current, [livePoint]);
        pointsRef.current = merged;
        setState((prev) =>
          prev.key === seriesKey ? { ...prev, points: merged, error: null } : prev,
        );
      },
      (err) => {
        if (cancelled || activeKeyRef.current !== seriesKey) return;
        if (pointsRef.current.length === 0) {
          setState((prev) =>
            prev.key === seriesKey ? { ...prev, error: err.message } : prev,
          );
        }
      },
    );

    return () => {
      cancelled = true;
      controller.abort();
      releasePoller();
    };
  }, [sym, period, pollIntervalSec, seriesKey]);

  const loadOlder = useCallback(() => {
    if (loadingOlderRef.current || reachedStartRef.current) return;
    const current = pointsRef.current;
    if (current.length === 0) return;

    const oldestSec = current[0].time;
    const minAllowedMs = Date.now() - MAX_HISTORY_LOOKBACK_MS;
    const periodSec = OI_PERIOD_SECONDS[period];
    const endTimeMs = (oldestSec + periodSec - 1) * 1000;
    if (endTimeMs <= minAllowedMs) {
      reachedStartRef.current = true;
      setState((prev) =>
        prev.key === seriesKey ? { ...prev, reachedStart: true } : prev,
      );
      return;
    }

    loadingOlderRef.current = true;
    const reqKey = seriesKey;
    setState((prev) =>
      prev.key === reqKey ? { ...prev, loadingOlder: true } : prev,
    );

    fetchOpenInterestHist(sym, period, {
      endTimeMs,
      limit: LAZY_BATCH_LIMIT,
    })
      .then((older) => {
        if (activeKeyRef.current !== reqKey) return;
        const freshOlder = older.filter((p) => p.time < oldestSec);
        if (freshOlder.length === 0) {
          reachedStartRef.current = true;
          setState((prev) =>
            prev.key === reqKey
              ? { ...prev, loadingOlder: false, reachedStart: true }
              : prev,
          );
          return;
        }
        const merged = mergeOiPoints(pointsRef.current, freshOlder);
        pointsRef.current = merged;
        void saveOiPointsToCache(sym, period, freshOlder);
        const reached = older.length < LAZY_BATCH_LIMIT;
        reachedStartRef.current = reached;
        setState((prev) =>
          prev.key === reqKey
            ? {
                ...prev,
                points: merged,
                loadingOlder: false,
                reachedStart: reached,
              }
            : prev,
        );
      })
      .catch(() => {
        if (activeKeyRef.current !== reqKey) return;
        setState((prev) =>
          prev.key === reqKey ? { ...prev, loadingOlder: false } : prev,
        );
      })
      .finally(() => {
        if (activeKeyRef.current === reqKey) {
          loadingOlderRef.current = false;
        }
      });
  }, [sym, period, seriesKey]);

  const isCurrent = state.key === seriesKey;
  return {
    points: isCurrent ? state.points : [],
    loading: isCurrent ? state.loading : true,
    loadingOlder: isCurrent ? state.loadingOlder : false,
    error: isCurrent ? state.error : null,
    reachedStart: isCurrent ? state.reachedStart : false,
    loadOlder,
  };
}
