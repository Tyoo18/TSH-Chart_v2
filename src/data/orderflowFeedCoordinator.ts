import type { AggTrade, ConnectionStatus, PairSymbol } from "../core/types";
import {
  fetchAggTradesPage,
  getServerNowMs,
  getSymbolSpec,
  subscribeAggTradeStream,
} from "./binance";
import {
  clearOrderflowSymbol,
  loadOrderflowCoverage,
  loadOrderflowMinuteRange,
  pruneExpiredOrderflowBuckets,
  putOrderflowMinutes,
  saveOrderflowCoverage,
} from "./orderflowBucketStore";
import {
  ORDERFLOW_RETENTION_SEC,
  addCoverageRange,
  clampCoverageRanges,
  findMissingCoverageRanges,
  floorMinuteFromSec,
  floorMinuteSec,
  getCoverageStats,
  isSameTickSize,
  type CoverageRange,
  type OrderflowMinuteEntry,
} from "./orderflowBucketTypes";
import {
  createHotMinute,
  foldTradeIntoHotMinute,
  packHotMinute,
  type HotMinuteBucket,
  type OrderflowFeedHandle,
  type OrderflowFeedMeta,
} from "./orderflowFeedTypes";

const FLUSH_INTERVAL_MS = 8_000;
const NOTIFY_THROTTLE_MS = 250;
const DISPOSE_GRACE_MS = 3_000;
const MAX_PACKED_MINUTES = 2_880;
const HOT_KEEP_SEC = 180;
const FAST_WINDOW_LIMIT = 20;
const FAST_PACING_MS = 300;
const STEADY_PACING_MS = 1_000;
const BACKOFF_429_MS = 15_000;
const BACKOFF_418_MS = 60_000;
const AGG_TRADES_MAX_WINDOW_SEC = 2 * 24 * 60 * 60 - 120;
const MAX_CONSECUTIVE_ERRORS = 5;
const FORWARD_PROBE_WINDOW_MS = 30 * 60_000;
const FLUSH_EVERY_N_PAGES = 6;

interface ConsumerState {
  startSec: number | null;
  endSec: number | null;
  autoBackfill: boolean;
  onUpdate: () => void;
}

interface ForwardFillState {
  nextFromId: number;
  stopBeforeId: number | null;
  startSec: number;
  endSec: number;
}

interface ForwardGapCursor {
  gapStartSec: number;
  nextFromId: number;
  lastSec: number;
  targetEndSec: number;
}

class SymbolOrderflowCoordinator {
  readonly symbol: PairSymbol;

  private consumers = new Map<symbol, ConsumerState>();
  private hotMinutes = new Map<number, HotMinuteBucket>();
  private packedWindow = new Map<number, OrderflowMinuteEntry>();
  private checkedIdbMinutes = new Set<number>();

  private baseTick = 0;
  private hydrated = false;
  private disposed = false;
  private wsStatus: ConnectionStatus = "connecting";
  private wsUnsub: (() => void) | null = null;
  private disposeTimer: number | null = null;
  private flushTimer: number | null = null;
  private notifyTimer: number | null = null;
  private notifyRaf: number | null = null;
  private initPromise: Promise<void> | null = null;

  private coverageRanges: CoverageRange[] = [];
  private coverageMinTradeId: number | null = null;
  private coverageMaxTradeId: number | null = null;
  private coverageDirty = false;

  private liveAnchored = false;
  private liveContinuous = false;
  private firstWsTradeId: number | null = null;
  private firstWsTradeTimeMs: number | null = null;
  private lastWsTradeId: number | null = null;
  private lastContinuousId: number | null = null;
  private lastContinuousTimeMs: number | null = null;
  private reconnectNeedsBridge = false;

  private pendingForwardFill: ForwardFillState | null = null;
  private backwardCursor: { id: number; timeMs: number } | null = null;
  private forwardGapCursor: ForwardGapCursor | null = null;

  private extraOlderTargetSec: number | null = null;
  private unionStartSec: number | null = null;
  private unionEndSec: number | null = null;
  private autoBackfillEnabled = true;

  private loopActive = false;
  private loopAbort: AbortController | null = null;
  private loopWakeResolver: (() => void) | null = null;
  private paused = false;
  private reachedHistoryStart = false;
  private backoffUntil = 0;
  private stoppedByError = false;
  private errorMessage: string | null = null;
  private consecutiveErrors = 0;
  private recentRequests: number[] = [];
  private pagesSinceFlush = 0;

  private metaCache: OrderflowFeedMeta | null = null;
  private metaDirty = true;

  constructor(symbol: PairSymbol) {
    this.symbol = symbol;
  }

  addConsumer(onUpdate: () => void): symbol {
    if (this.disposeTimer !== null) {
      window.clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }

    const token = Symbol("orderflow-consumer");
    this.consumers.set(token, {
      startSec: null,
      endSec: null,
      autoBackfill: true,
      onUpdate,
    });

    if (!this.initPromise) {
      this.initPromise = this.start();
    }

    return token;
  }

  removeConsumer(token: symbol): void {
    this.consumers.delete(token);
    this.recomputeDemand();

    if (this.consumers.size === 0 && this.disposeTimer === null) {
      this.disposeTimer = window.setTimeout(() => {
        this.disposeTimer = null;
        if (this.consumers.size === 0) {
          this.dispose();
        }
      }, DISPOSE_GRACE_MS);
    }
  }

  ensureRange(token: symbol, startSec: number, endSec: number): void {
    const c = this.consumers.get(token);
    if (!c) return;
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec)) return;

    const minAllowed =
      Math.floor(getServerNowMs() / 1000) - ORDERFLOW_RETENTION_SEC;
    const s = Math.max(minAllowed, Math.floor(Math.min(startSec, endSec)));
    const e = Math.floor(Math.max(startSec, endSec));

    c.startSec = s;
    c.endSec = e;
    this.recomputeDemand();

    if (this.hydrated) {
      void this.hydrateWindowFromIdb(s, e);
      this.wakeLoop();
    }
  }

  setAutoBackfill(token: symbol, enabled: boolean): void {
    const c = this.consumers.get(token);
    if (!c) return;
    c.autoBackfill = enabled;
    this.recomputeDemand();
    this.wakeLoop();
  }

  requestOlder(extraSec: number): void {
    if (!Number.isFinite(extraSec) || extraSec <= 0) return;
    const minAllowed =
      Math.floor(getServerNowMs() / 1000) - ORDERFLOW_RETENTION_SEC;
    const stats = getCoverageStats(this.coverageRanges);
    const base =
      this.extraOlderTargetSec ??
      stats.oldestSec ??
      this.unionStartSec ??
      Math.floor(getServerNowMs() / 1000);
    this.extraOlderTargetSec = Math.max(
      minAllowed,
      Math.floor(base - extraSec),
    );
    this.paused = false;
    this.stoppedByError = false;
    this.errorMessage = null;
    this.metaDirty = true;
    this.scheduleNotify(true);
    this.wakeLoop();
  }

  pause(): void {
    this.paused = true;
    this.loopAbort?.abort();
    this.metaDirty = true;
    this.scheduleNotify(true);
  }

  resume(): void {
    this.paused = false;
    this.stoppedByError = false;
    this.errorMessage = null;
    this.consecutiveErrors = 0;
    this.metaDirty = true;
    this.scheduleNotify(true);
    this.wakeLoop();
  }

  retry(): void {
    this.backoffUntil = 0;
    this.paused = false;
    this.stoppedByError = false;
    this.errorMessage = null;
    this.consecutiveErrors = 0;
    this.reachedHistoryStart = false;
    this.metaDirty = true;
    this.scheduleNotify(true);
    this.wakeLoop();
  }

  getMinuteEntry(minuteSec: number): OrderflowMinuteEntry | null {
    const min = floorMinuteFromSec(minuteSec);
    const hot = this.hotMinutes.get(min);
    if (hot) return packHotMinute(hot);
    return this.packedWindow.get(min) ?? null;
  }

  getEntriesInRange(startSec: number, endSec: number): OrderflowMinuteEntry[] {
    const startMin = floorMinuteFromSec(startSec);
    const endMin = floorMinuteFromSec(endSec);
    if (endMin < startMin) return [];

    const out: OrderflowMinuteEntry[] = [];
    for (let m = startMin; m <= endMin; m += 60) {
      const entry = this.getMinuteEntry(m);
      if (entry) out.push(entry);
    }
    return out;
  }

  getMeta(): OrderflowFeedMeta {
    if (!this.metaDirty && this.metaCache) return this.metaCache;

    const stats = getCoverageStats(this.coverageRanges);
    let minuteCount = this.packedWindow.size;
    for (const min of this.hotMinutes.keys()) {
      if (!this.packedWindow.has(min)) minuteCount += 1;
    }

    const meta: OrderflowFeedMeta = {
      symbol: this.symbol,
      wsStatus: this.wsStatus,
      baseTick: this.baseTick,
      hydrated: this.hydrated,
      minuteCount,
      oldestTimeMs: stats.oldestSec !== null ? stats.oldestSec * 1000 : null,
      newestTimeMs: stats.newestSec !== null ? stats.newestSec * 1000 : null,
      coveredSec: stats.coveredSec,
      scanning: this.loopActive && !this.paused && !this.stoppedByError,
      paused: this.paused,
      reachedHistoryStart: this.reachedHistoryStart,
      backoffUntil: this.backoffUntil,
      stoppedByError: this.stoppedByError,
      errorMessage: this.errorMessage,
      coverageRanges: this.coverageRanges.slice(),
    };

    this.metaCache = meta;
    this.metaDirty = false;
    return meta;
  }

  async flushNow(): Promise<void> {
    if (this.baseTick <= 0) return;

    const nowSec = Math.floor(getServerNowMs() / 1000);
    if (
      this.wsStatus === "live" &&
      this.liveContinuous &&
      !this.pendingForwardFill &&
      this.lastContinuousTimeMs !== null
    ) {
      const lastLiveSec = Math.floor(this.lastContinuousTimeMs / 1000);
      const safeEnd = Math.min(nowSec - 2, lastLiveSec);
      const prevEnd =
        this.coverageRanges.length > 0
          ? this.coverageRanges[this.coverageRanges.length - 1].endSec
          : lastLiveSec - 1;
      const startSec =
        prevEnd < safeEnd && lastLiveSec - prevEnd <= 120
          ? prevEnd + 1
          : lastLiveSec;
      if (safeEnd >= startSec) {
        this.addCoverage(startSec, safeEnd);
      }
    }

    const dirtyEntries: OrderflowMinuteEntry[] = [];
    const dirtyKeys: number[] = [];
    const evictKeys: number[] = [];
    const keepHotFloor = nowSec - HOT_KEEP_SEC;
    const cursorMin = this.backwardCursor
      ? floorMinuteSec(this.backwardCursor.timeMs)
      : null;

    for (const [min, hot] of this.hotMinutes) {
      if (hot.dirty) {
        const packed = packHotMinute(hot);
        dirtyEntries.push(packed);
        dirtyKeys.push(min);
        this.packedWindow.set(min, packed);
        this.checkedIdbMinutes.add(min);
        hot.dirty = false;
      }
      if (min < keepHotFloor && min !== cursorMin) {
        evictKeys.push(min);
      }
    }

    const evictIdleHot = () => {
      for (let i = 0; i < evictKeys.length; i += 1) {
        const key = evictKeys[i];
        const hot = this.hotMinutes.get(key);
        if (hot && !hot.dirty) {
          this.hotMinutes.delete(key);
        }
      }
      this.evictPackedWindowIfNeeded();
    };

    const shouldSaveCov = this.coverageDirty && this.coverageRanges.length > 0;
    if (dirtyEntries.length === 0 && !shouldSaveCov) {
      evictIdleHot();
      return;
    }

    this.coverageDirty = false;
    try {
      await Promise.all([
        dirtyEntries.length > 0
          ? putOrderflowMinutes(this.symbol, dirtyEntries)
          : Promise.resolve(),
        shouldSaveCov
          ? saveOrderflowCoverage({
              symbol: this.symbol,
              baseTick: this.baseTick,
              ranges: this.coverageRanges,
              minTradeId: this.coverageMinTradeId,
              maxTradeId: this.coverageMaxTradeId,
              updatedAt: getServerNowMs(),
            })
          : Promise.resolve(),
      ]);
      evictIdleHot();
    } catch (err) {
      if (shouldSaveCov) {
        this.coverageDirty = true;
      }
      for (let i = 0; i < dirtyKeys.length; i += 1) {
        const hot = this.hotMinutes.get(dirtyKeys[i]);
        if (hot) hot.dirty = true;
      }
      this.errorMessage =
        err instanceof Error ? err.message : "Orderflow cache write failed";
      this.metaDirty = true;
      this.scheduleNotify(true);
    }
  }

  private async start(): Promise<void> {
    if (!globalPruneStarted) {
      globalPruneStarted = true;
      void pruneExpiredOrderflowBuckets(Math.floor(getServerNowMs() / 1000));
    }

    const spec = await getSymbolSpec(this.symbol);
    if (this.disposed) return;

    this.baseTick = spec.tickSize;

    const storedCov = await loadOrderflowCoverage(this.symbol);
    if (this.disposed) return;

    if (storedCov) {
      if (isSameTickSize(storedCov.baseTick, this.baseTick)) {
        const minAllowed =
          Math.floor(getServerNowMs() / 1000) - ORDERFLOW_RETENTION_SEC;
        this.coverageRanges = clampCoverageRanges(storedCov.ranges, minAllowed);
        this.coverageMinTradeId = storedCov.minTradeId;
        this.coverageMaxTradeId = storedCov.maxTradeId;
      } else {
        await clearOrderflowSymbol(this.symbol);
      }
    }

    this.hydrated = true;
    this.metaDirty = true;

    const target = this.getActiveRange();
    if (target) {
      await this.hydrateWindowFromIdb(target.startSec, target.endSec);
    }

    this.startWebSocket();

    this.flushTimer = window.setInterval(() => {
      void this.flushNow();
    }, FLUSH_INTERVAL_MS);

    this.scheduleNotify(true);
    void this.runBackfillLoop();
  }

  private startWebSocket(): void {
    if (this.wsUnsub || this.disposed) return;

    this.wsUnsub = subscribeAggTradeStream(this.symbol, {
      onTrade: (trade) => {
        if (this.disposed || this.baseTick <= 0) return;

        const isFirstWsTrade = this.firstWsTradeId === null;
        if (isFirstWsTrade) {
          this.firstWsTradeId = trade.id;
          this.firstWsTradeTimeMs = trade.time;
        }
        this.lastWsTradeId =
          this.lastWsTradeId === null
            ? trade.id
            : Math.max(this.lastWsTradeId, trade.id);

        if (this.reconnectNeedsBridge) {
          this.reconnectNeedsBridge = false;
          if (
            this.lastContinuousId !== null &&
            trade.id > this.lastContinuousId + 1
          ) {
            this.pendingForwardFill = {
              nextFromId: this.lastContinuousId + 1,
              stopBeforeId: trade.id,
              startSec: Math.floor(
                (this.lastContinuousTimeMs ?? trade.time) / 1000,
              ),
              endSec: Math.floor(trade.time / 1000),
            };
            this.liveContinuous = false;
            this.wakeLoop();
          } else {
            this.liveContinuous = true;
          }
        } else if (
          isFirstWsTrade &&
          this.liveAnchored &&
          !this.pendingForwardFill &&
          this.lastContinuousId !== null &&
          trade.id > this.lastContinuousId + 1
        ) {
          this.pendingForwardFill = {
            nextFromId: this.lastContinuousId + 1,
            stopBeforeId: trade.id,
            startSec: Math.floor(
              (this.lastContinuousTimeMs ?? trade.time) / 1000,
            ),
            endSec: Math.floor(trade.time / 1000),
          };
          this.liveContinuous = false;
          this.wakeLoop();
        }

        if (this.liveContinuous && !this.pendingForwardFill) {
          if (
            this.lastContinuousId === null ||
            trade.id >= this.lastContinuousId
          ) {
            this.lastContinuousId = trade.id;
            this.lastContinuousTimeMs = trade.time;
          }
        }

        if (this.foldTrade(trade)) {
          this.metaDirty = true;
          this.scheduleNotify(false);
        }
      },
      onStatus: (status) => {
        this.wsStatus = status;
        if (status === "reconnecting" || status === "disconnected") {
          this.liveContinuous = false;
        }
        this.metaDirty = true;
        this.scheduleNotify(true);
      },
      onReconnect: () => {
        this.reconnectNeedsBridge = true;
        if (this.liveAnchored && this.lastContinuousId !== null) {
          this.pendingForwardFill = {
            nextFromId: this.lastContinuousId + 1,
            stopBeforeId: null,
            startSec: Math.floor(
              (this.lastContinuousTimeMs ?? getServerNowMs()) / 1000,
            ),
            endSec: Math.floor(getServerNowMs() / 1000),
          };
          this.liveContinuous = false;
          this.wakeLoop();
        }
      },
    });
  }

  private foldTrade(trade: AggTrade): boolean {
    const min = floorMinuteSec(trade.time);
    let hot = this.hotMinutes.get(min);
    if (!hot) {
      const packed = this.packedWindow.get(min);
      hot = createHotMinute(min, this.baseTick, packed);
      this.hotMinutes.set(min, hot);
    }

    const added = foldTradeIntoHotMinute(hot, trade);
    if (added) {
      if (
        this.coverageMinTradeId === null ||
        trade.id < this.coverageMinTradeId
      ) {
        this.coverageMinTradeId = trade.id;
        this.coverageDirty = true;
      }
      if (
        this.coverageMaxTradeId === null ||
        trade.id > this.coverageMaxTradeId
      ) {
        this.coverageMaxTradeId = trade.id;
        this.coverageDirty = true;
      }
    }
    return added;
  }

  private foldTrades(trades: readonly AggTrade[]): number {
    let added = 0;
    for (let i = 0; i < trades.length; i += 1) {
      if (this.foldTrade(trades[i])) added += 1;
    }
    return added;
  }

  private addCoverage(startSec: number, endSec: number): void {
    const prev = this.coverageRanges;
    const minAllowed =
      Math.floor(getServerNowMs() / 1000) - ORDERFLOW_RETENTION_SEC;
    const next = clampCoverageRanges(
      addCoverageRange(prev, startSec, endSec),
      minAllowed,
    );
    if (
      next.length !== prev.length ||
      next.some(
        (r, i) =>
          r.startSec !== prev[i]?.startSec || r.endSec !== prev[i]?.endSec,
      )
    ) {
      this.coverageRanges = next;
      this.coverageDirty = true;
      this.metaDirty = true;
    }
  }

  private recomputeDemand(): void {
    let minS: number | null = null;
    let maxE: number | null = null;
    let anyAuto = false;

    for (const c of this.consumers.values()) {
      if (c.autoBackfill) anyAuto = true;
      if (c.startSec !== null) {
        minS = minS === null ? c.startSec : Math.min(minS, c.startSec);
      }
      if (c.endSec !== null) {
        maxE = maxE === null ? c.endSec : Math.max(maxE, c.endSec);
      }
    }

    if (this.extraOlderTargetSec !== null) {
      minS =
        minS === null
          ? this.extraOlderTargetSec
          : Math.min(minS, this.extraOlderTargetSec);
    }

    this.unionStartSec = minS;
    this.unionEndSec = maxE;
    this.autoBackfillEnabled = anyAuto;
  }

  private getActiveRange(): CoverageRange | null {
    const nowSec = Math.floor(getServerNowMs() / 1000);
    const minAllowed = nowSec - ORDERFLOW_RETENTION_SEC;
    if (this.unionStartSec === null) return null;
    return {
      startSec: Math.max(minAllowed, this.unionStartSec),
      endSec: Math.min(nowSec, this.unionEndSec ?? nowSec),
    };
  }

  private getBackfillRange(): CoverageRange | null {
    const nowSec = Math.floor(getServerNowMs() / 1000);
    const minAllowed = nowSec - ORDERFLOW_RETENTION_SEC;
    if (this.unionStartSec === null || this.coverageRanges.length === 0) {
      return null;
    }

    const lastCoveredEnd =
      this.coverageRanges[this.coverageRanges.length - 1].endSec;
    const endSec = Math.min(
      lastCoveredEnd,
      nowSec - 5,
      this.unionEndSec ?? lastCoveredEnd,
    );
    const startSec = Math.max(minAllowed, this.unionStartSec);
    if (endSec < startSec) return null;

    return { startSec, endSec };
  }

  private async hydrateWindowFromIdb(
    startSec: number,
    endSec: number,
  ): Promise<void> {
    if (this.disposed || this.baseTick <= 0) return;

    const startMin = floorMinuteFromSec(startSec);
    const endMin = floorMinuteFromSec(endSec);
    let missingMin: number | null = null;
    let missingMax: number | null = null;

    for (let m = startMin; m <= endMin; m += 60) {
      if (
        !this.checkedIdbMinutes.has(m) &&
        !this.packedWindow.has(m) &&
        !this.hotMinutes.has(m)
      ) {
        if (missingMin === null) missingMin = m;
        missingMax = m;
      }
    }

    if (missingMin === null || missingMax === null) return;

    for (let m = missingMin; m <= missingMax; m += 60) {
      this.checkedIdbMinutes.add(m);
    }

    const entries = await loadOrderflowMinuteRange(
      this.symbol,
      missingMin,
      missingMax,
    );
    if (this.disposed || entries.length === 0) return;

    let loadedAny = false;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (!isSameTickSize(entry.baseTick, this.baseTick)) continue;
      if (this.hotMinutes.has(entry.minuteSec)) continue;
      if (!this.packedWindow.has(entry.minuteSec)) {
        this.packedWindow.set(entry.minuteSec, entry);
        loadedAny = true;
      }
    }

    if (loadedAny) {
      this.evictPackedWindowIfNeeded();
      this.metaDirty = true;
      this.scheduleNotify(true);
    }
  }

  private evictPackedWindowIfNeeded(): void {
    if (this.packedWindow.size <= MAX_PACKED_MINUTES) return;

    const keepStart =
      this.unionStartSec !== null
        ? floorMinuteFromSec(this.unionStartSec) - 600
        : Number.POSITIVE_INFINITY;
    const keepEnd =
      this.unionEndSec !== null
        ? floorMinuteFromSec(this.unionEndSec) + 600
        : Number.NEGATIVE_INFINITY;

    const candidates = Array.from(this.packedWindow.keys()).filter(
      (m) => m < keepStart || m > keepEnd,
    );
    candidates.sort((a, b) => a - b);

    let toRemove = this.packedWindow.size - MAX_PACKED_MINUTES;
    for (let i = 0; i < candidates.length && toRemove > 0; i += 1) {
      this.packedWindow.delete(candidates[i]);
      this.checkedIdbMinutes.delete(candidates[i]);
      toRemove -= 1;
    }
  }

  private async findBackwardAnchor(
    gapEndSec: number,
  ): Promise<{ id: number; timeMs: number } | null> {
    const rightSec = gapEndSec + 1;
    if (this.backwardCursor) {
      const cursorSec = Math.floor(this.backwardCursor.timeMs / 1000);
      if (cursorSec >= rightSec - 1 && cursorSec <= rightSec + 120) {
        return this.backwardCursor;
      }
    }

    const startMin = floorMinuteFromSec(rightSec);
    const searchEndMin = startMin + 600;
    for (let m = startMin; m <= searchEndMin; m += 60) {
      const entry = this.getMinuteEntry(m);
      if (entry && entry.minTradeId !== null) {
        return { id: entry.minTradeId, timeMs: entry.minuteSec * 1000 };
      }
    }

    const rows = await loadOrderflowMinuteRange(
      this.symbol,
      startMin,
      searchEndMin,
    );
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (
        isSameTickSize(row.baseTick, this.baseTick) &&
        row.minTradeId !== null
      ) {
        return { id: row.minTradeId, timeMs: row.minuteSec * 1000 };
      }
    }

    if (
      this.coverageRanges.length > 0 &&
      Math.abs(this.coverageRanges[0].startSec - rightSec) <= 2 &&
      this.coverageMinTradeId !== null
    ) {
      return {
        id: this.coverageMinTradeId,
        timeMs: this.coverageRanges[0].startSec * 1000,
      };
    }

    return null;
  }

  private computeNextPacingDelay(): number {
    const now = Date.now();
    this.recentRequests = this.recentRequests.filter((t) => now - t < 60_000);
    return this.recentRequests.length < FAST_WINDOW_LIMIT
      ? FAST_PACING_MS
      : STEADY_PACING_MS;
  }

  private waitInterruptible(ms: number): Promise<void> {
    if (ms <= 0 || this.disposed) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = window.setTimeout(() => {
        if (this.loopWakeResolver === wake) this.loopWakeResolver = null;
        resolve();
      }, ms);
      const wake = () => {
        window.clearTimeout(timer);
        if (this.loopWakeResolver === wake) this.loopWakeResolver = null;
        resolve();
      };
      this.loopWakeResolver = wake;
    });
  }

  private wakeLoop(): void {
    if (this.loopWakeResolver) {
      this.loopWakeResolver();
    } else if (this.hydrated && !this.disposed && !this.loopActive) {
      void this.runBackfillLoop();
    }
  }

  private async runBackfillLoop(): Promise<void> {
    if (this.loopActive || this.disposed) return;
    this.loopActive = true;
    this.metaDirty = true;
    this.scheduleNotify(true);

    try {
      while (!this.disposed) {
        if (this.paused || this.stoppedByError) {
          await this.waitInterruptible(15_000);
          continue;
        }

        const nowMs = Date.now();
        if (this.backoffUntil > nowMs) {
          this.metaDirty = true;
          this.scheduleNotify(true);
          await this.waitInterruptible(this.backoffUntil - nowMs);
          this.backoffUntil = 0;
          this.metaDirty = true;
          this.scheduleNotify(true);
          continue;
        }

        const needsWork = this.hasPendingWork();
        if (!needsWork) {
          if (this.pagesSinceFlush > 0) {
            this.pagesSinceFlush = 0;
            await this.flushNow();
          }
          break;
        }

        const controller = new AbortController();
        this.loopAbort = controller;
        const ok = await this.runOneStep(controller.signal);
        this.loopAbort = null;

        if (!ok || this.disposed) continue;

        this.pagesSinceFlush += 1;
        if (this.pagesSinceFlush >= FLUSH_EVERY_N_PAGES) {
          this.pagesSinceFlush = 0;
          await this.flushNow();
        }

        this.metaDirty = true;
        this.scheduleNotify(false);
        await this.waitInterruptible(this.computeNextPacingDelay());
      }
    } finally {
      this.loopActive = false;
      this.loopAbort = null;
      this.metaDirty = true;
      this.scheduleNotify(true);
    }
  }

  private hasPendingWork(): boolean {
    if (!this.liveAnchored) return true;
    if (this.pendingForwardFill !== null) return true;
    if (!this.autoBackfillEnabled || this.reachedHistoryStart) return false;
    const range = this.getBackfillRange();
    if (!range) return false;
    const missing = findMissingCoverageRanges(
      this.coverageRanges,
      range.startSec,
      range.endSec,
    );
    return missing.length > 0;
  }

  private async runOneStep(signal: AbortSignal): Promise<boolean> {
    this.recentRequests.push(Date.now());
    try {
      if (!this.liveAnchored) {
        await this.stepInitialAnchor(signal);
      } else if (this.pendingForwardFill) {
        await this.stepForwardFill(signal);
      } else {
        await this.stepMissingRange(signal);
      }
      this.consecutiveErrors = 0;
      this.errorMessage = null;
      return true;
    } catch (err) {
      if (this.disposed || (err as { name?: string })?.name === "AbortError") {
        return false;
      }
      const status = (err as { status?: number })?.status;
      const code = (err as { code?: number })?.code;
      if (
        status === 400 &&
        code === -4166 &&
        this.liveAnchored &&
        !this.pendingForwardFill
      ) {
        this.reachedHistoryStart = true;
        this.forwardGapCursor = null;
        this.consecutiveErrors = 0;
        this.backoffUntil = 0;
        this.stoppedByError = false;
        this.errorMessage = null;
        this.metaDirty = true;
        this.scheduleNotify(true);
        return true;
      }
      if (status === 429) {
        this.backoffUntil = Date.now() + BACKOFF_429_MS;
        this.errorMessage = "Rate limited (429), auto-resuming";
      } else if (status === 418) {
        this.backoffUntil = Date.now() + BACKOFF_418_MS;
        this.errorMessage = "Temporary IP ban (418), cooling down";
      } else {
        this.consecutiveErrors += 1;
        this.errorMessage =
          err instanceof Error ? err.message : "Backfill error";
        if (this.consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
          this.stoppedByError = true;
        } else {
          const delay = Math.min(16_000, 1_000 * 2 ** this.consecutiveErrors);
          this.backoffUntil = Date.now() + delay;
        }
      }
      this.metaDirty = true;
      this.scheduleNotify(true);
      return false;
    }
  }

  private async stepInitialAnchor(signal: AbortSignal): Promise<void> {
    const page = await fetchAggTradesPage(this.symbol, { limit: 1000 }, signal);
    if (page.length === 0) {
      this.liveAnchored = true;
      this.liveContinuous = true;
      this.reachedHistoryStart = true;
      return;
    }

    this.foldTrades(page);
    const oldest = page[0];
    const newest = page[page.length - 1];
    this.addCoverage(
      Math.floor(oldest.time / 1000),
      Math.floor(newest.time / 1000),
    );
    this.backwardCursor = { id: oldest.id, timeMs: oldest.time };
    this.liveAnchored = true;

    if (this.firstWsTradeId !== null && newest.id < this.firstWsTradeId - 1) {
      this.pendingForwardFill = {
        nextFromId: newest.id + 1,
        stopBeforeId: this.firstWsTradeId,
        startSec: Math.floor(newest.time / 1000),
        endSec: Math.floor((this.firstWsTradeTimeMs ?? newest.time) / 1000),
      };
      this.liveContinuous = false;
    } else {
      this.liveContinuous = true;
      this.lastContinuousId = Math.max(newest.id, this.lastWsTradeId ?? 0);
      this.lastContinuousTimeMs = newest.time;
    }
  }

  private async stepForwardFill(signal: AbortSignal): Promise<void> {
    const pf = this.pendingForwardFill;
    if (!pf) return;

    const page = await fetchAggTradesPage(
      this.symbol,
      { fromId: pf.nextFromId, limit: 1000 },
      signal,
    );
    if (page.length === 0) {
      this.pendingForwardFill = null;
      this.liveContinuous = true;
      return;
    }

    this.foldTrades(page);
    const last = page[page.length - 1];
    const lastSec = Math.floor(last.time / 1000);
    this.addCoverage(pf.startSec, lastSec);

    const reachedStop =
      (pf.stopBeforeId !== null && last.id >= pf.stopBeforeId - 1) ||
      page.length < 1000 ||
      last.id < pf.nextFromId;

    if (reachedStop) {
      this.lastContinuousId = Math.max(
        this.lastContinuousId ?? 0,
        last.id,
        this.lastWsTradeId ?? 0,
      );
      this.lastContinuousTimeMs = last.time;
      this.pendingForwardFill = null;
      this.liveContinuous = true;
    } else {
      pf.nextFromId = last.id + 1;
      pf.startSec = lastSec;
    }
  }

  private async stepMissingRange(signal: AbortSignal): Promise<void> {
    const range = this.getBackfillRange();
    if (!range) return;

    const missing = findMissingCoverageRanges(
      this.coverageRanges,
      range.startSec,
      range.endSec,
    );
    if (missing.length === 0) return;

    const gap = missing[missing.length - 1];
    const anchor = await this.findBackwardAnchor(gap.endSec);

    if (anchor && anchor.id > 0) {
      const fromId = Math.max(0, anchor.id - 1000);
      const page = await fetchAggTradesPage(
        this.symbol,
        { fromId, limit: 1000 },
        signal,
      );
      if (page.length === 0 || page[0].id >= anchor.id) {
        if (fromId === 0 || page.length === 0) {
          this.reachedHistoryStart = true;
          return;
        }
        await this.stepForwardGap(gap, signal);
        return;
      }

      this.foldTrades(page);
      const oldest = page[0];
      const newest = page[page.length - 1];
      const pageMinSec = Math.floor(oldest.time / 1000);
      const covEnd =
        newest.id >= anchor.id - 1
          ? gap.endSec
          : Math.floor(newest.time / 1000);

      this.addCoverage(pageMinSec, Math.max(pageMinSec, covEnd));
      this.backwardCursor = { id: oldest.id, timeMs: oldest.time };

      if (oldest.id === 0) {
        this.reachedHistoryStart = true;
      }
      return;
    }

    await this.stepForwardGap(gap, signal);
  }

  private async stepForwardGap(
    gap: CoverageRange,
    signal: AbortSignal,
  ): Promise<void> {
    const cur = this.forwardGapCursor;
    const isSameGap = cur !== null && cur.gapStartSec === gap.startSec;

    if (isSameGap) {
      const page = await fetchAggTradesPage(
        this.symbol,
        { fromId: cur.nextFromId, limit: 1000 },
        signal,
      );
      if (page.length === 0) {
        this.addCoverage(cur.lastSec, cur.targetEndSec);
        this.forwardGapCursor = null;
        return;
      }

      this.foldTrades(page);
      const last = page[page.length - 1];
      const lastSec = Math.floor(last.time / 1000);
      this.addCoverage(cur.lastSec, Math.min(cur.targetEndSec, lastSec));

      if (
        lastSec >= cur.targetEndSec ||
        page.length < 1000 ||
        last.id < cur.nextFromId
      ) {
        this.forwardGapCursor = null;
      } else {
        cur.nextFromId = last.id + 1;
        cur.lastSec = lastSec;
      }
      return;
    }

    const minWindowSec =
      Math.floor(getServerNowMs() / 1000) - AGG_TRADES_MAX_WINDOW_SEC;
    if (gap.endSec < minWindowSec) {
      this.reachedHistoryStart = true;
      this.forwardGapCursor = null;
      return;
    }

    const effectiveStartSec = Math.max(gap.startSec, minWindowSec);
    const startMs = effectiveStartSec * 1000;
    const endMs = Math.min(
      gap.endSec * 1000 + 999,
      startMs + FORWARD_PROBE_WINDOW_MS - 1,
    );
    const page = await fetchAggTradesPage(
      this.symbol,
      { startTime: startMs, endTime: endMs, limit: 1000 },
      signal,
    );

    if (page.length === 0) {
      this.addCoverage(
        effectiveStartSec,
        Math.min(gap.endSec, Math.floor(endMs / 1000)),
      );
      if (effectiveStartSec > gap.startSec) {
        this.reachedHistoryStart = true;
      }
      this.forwardGapCursor = null;
      return;
    }

    this.foldTrades(page);
    const last = page[page.length - 1];
    const lastSec = Math.floor(last.time / 1000);
    if (page.length < 1000) {
      this.addCoverage(
        effectiveStartSec,
        Math.min(gap.endSec, Math.floor(endMs / 1000)),
      );
      if (effectiveStartSec > gap.startSec) {
        this.reachedHistoryStart = true;
      }
      this.forwardGapCursor = null;
    } else {
      this.addCoverage(effectiveStartSec, Math.min(gap.endSec, lastSec));
      this.forwardGapCursor = {
        gapStartSec: gap.startSec,
        nextFromId: last.id + 1,
        lastSec,
        targetEndSec: gap.endSec,
      };
    }
  }

  private clearPendingNotify(): void {
    if (this.notifyRaf !== null) {
      window.cancelAnimationFrame(this.notifyRaf);
      this.notifyRaf = null;
    }
    if (this.notifyTimer !== null) {
      window.clearTimeout(this.notifyTimer);
      this.notifyTimer = null;
    }
  }

  private scheduleNotify(immediate: boolean): void {
    if (this.consumers.size === 0) return;

    if (immediate) {
      this.clearPendingNotify();
      this.emitUpdate();
      return;
    }

    if (this.notifyRaf !== null || this.notifyTimer !== null) return;
    if (document.visibilityState === "hidden") {
      this.notifyTimer = window.setTimeout(() => {
        this.notifyTimer = null;
        this.emitUpdate();
      }, NOTIFY_THROTTLE_MS);
      return;
    }

    this.notifyRaf = window.requestAnimationFrame(() => {
      this.notifyRaf = null;
      this.emitUpdate();
    });
  }

  private emitUpdate(): void {
    for (const c of this.consumers.values()) {
      c.onUpdate();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.loopAbort?.abort();
    this.loopWakeResolver?.();

    if (this.wsUnsub) {
      this.wsUnsub();
      this.wsUnsub = null;
    }
    if (this.flushTimer !== null) {
      window.clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this.clearPendingNotify();
    if (this.disposeTimer !== null) {
      window.clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }

    void this.flushNow();
    coordinators.delete(this.symbol);
  }
}

const coordinators = new Map<PairSymbol, SymbolOrderflowCoordinator>();
let globalPruneStarted = false;
let globalLifecycleAttached = false;

function flushAllCoordinators(): void {
  for (const coord of coordinators.values()) {
    void coord.flushNow();
  }
}

function attachGlobalLifecycle(): void {
  if (globalLifecycleAttached || typeof window === "undefined") return;
  globalLifecycleAttached = true;

  window.addEventListener("pagehide", flushAllCoordinators);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushAllCoordinators();
    }
  });
}

export function acquireOrderflowFeed(
  symbol: PairSymbol,
  onUpdate: () => void,
): OrderflowFeedHandle {
  attachGlobalLifecycle();

  let coord = coordinators.get(symbol);
  if (!coord) {
    coord = new SymbolOrderflowCoordinator(symbol);
    coordinators.set(symbol, coord);
  }

  const token = coord.addConsumer(onUpdate);
  let released = false;

  return {
    symbol,
    ensureRange: (startSec, endSec) =>
      coord.ensureRange(token, startSec, endSec),
    setAutoBackfill: (enabled) => coord.setAutoBackfill(token, enabled),
    pause: () => coord.pause(),
    resume: () => coord.resume(),
    retry: () => coord.retry(),
    requestOlder: (extraSec) => coord.requestOlder(extraSec),
    getMinuteEntry: (minuteSec) => coord.getMinuteEntry(minuteSec),
    getEntriesInRange: (startSec, endSec) =>
      coord.getEntriesInRange(startSec, endSec),
    getMeta: () => coord.getMeta(),
    release: () => {
      if (released) return;
      released = true;
      coord.removeConsumer(token);
    },
  };
}
