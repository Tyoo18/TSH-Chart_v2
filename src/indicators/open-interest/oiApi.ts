import { OI_PERIOD_SECONDS, type OiPeriod, type OiPoint } from "./types";

const FAPI_ORIGIN = "https://fapi.binance.com";

export interface OiLiveResponse {
  symbol: string;
  contracts: number;
  timeMs: number;
}

export interface OiHistOptions {
  endTimeMs?: number;
  startTimeMs?: number;
  limit?: number;
  signal?: AbortSignal;
}

export async function fetchOpenInterestLive(
  symbol: string,
  signal?: AbortSignal,
): Promise<OiLiveResponse> {
  const params = new URLSearchParams({ symbol: symbol.toUpperCase() });
  const res = await fetch(`${FAPI_ORIGIN}/fapi/v1/openInterest?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`Binance OI live error: HTTP ${res.status}`);
  }
  const raw = (await res.json()) as {
    symbol?: string;
    openInterest?: string;
    time?: number;
  };
  const contracts = Number(raw?.openInterest);
  const timeMs = Number(raw?.time);
  if (!Number.isFinite(contracts) || !Number.isFinite(timeMs)) {
    throw new Error("Invalid Binance OI live payload");
  }
  return {
    symbol: (raw.symbol ?? symbol).toUpperCase(),
    contracts,
    timeMs,
  };
}

export async function fetchOpenInterestHist(
  symbol: string,
  period: OiPeriod,
  options: OiHistOptions = {},
): Promise<OiPoint[]> {
  const limit = Math.min(500, Math.max(1, options.limit ?? 500));
  const params = new URLSearchParams({
    symbol: symbol.toUpperCase(),
    period,
    limit: String(limit),
  });
  if (options.startTimeMs !== undefined) {
    params.set("startTime", String(Math.floor(options.startTimeMs)));
  }
  if (options.endTimeMs !== undefined) {
    params.set("endTime", String(Math.floor(options.endTimeMs)));
  }

  const res = await fetch(
    `${FAPI_ORIGIN}/futures/data/openInterestHist?${params.toString()}`,
    { signal: options.signal },
  );
  if (!res.ok) {
    throw new Error(`Binance OI history error: HTTP ${res.status}`);
  }

  const raw = (await res.json()) as Array<{
    sumOpenInterest?: string;
    sumOpenInterestValue?: string;
    timestamp?: number;
  }>;
  if (!Array.isArray(raw)) {
    return [];
  }

  const periodSec = OI_PERIOD_SECONDS[period];
  const points: OiPoint[] = [];

  for (const row of raw) {
    const contracts = Number(row?.sumOpenInterest);
    const valUsdt = Number(row?.sumOpenInterestValue);
    const tsMs = Number(row?.timestamp);
    if (!Number.isFinite(contracts) || !Number.isFinite(tsMs)) {
      continue;
    }
    // Binance openInterestHist timestamp is period END; shift back by periodSec to align with candle OPEN time
    const openTimeSec = Math.floor(tsMs / 1000) - periodSec;
    points.push({
      time: openTimeSec,
      contracts,
      valueUsdt: Number.isFinite(valUsdt) ? valUsdt : null,
    });
  }

  return points.sort((a, b) => a.time - b.time);
}
