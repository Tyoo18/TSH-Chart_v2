import type { VpRow } from "./types";

export const DEFAULT_VP_SMOOTH_WINDOW = 5;
export const DEFAULT_VP_MIN_PROMINENCE_PCT = 10;
export const DEFAULT_NODE_LINE_WIDTH = 1.5;

export interface VpNodeDisplayDefaults {
  vwapColor: string;
  peakColor: string;
  valleyColor: string;
}

export function getDefaultVpNodeColors(isLight: boolean): VpNodeDisplayDefaults {
  if (isLight) {
    return {
      vwapColor: "#0284c7",
      peakColor: "#0d9488",
      valleyColor: "#e11d48",
    };
  }
  return {
    vwapColor: "#38bdf8",
    peakColor: "#2dd4bf",
    valleyColor: "#fb7185",
  };
}

export interface VpNodeOverlayConfig {
  showVwap: boolean;
  showPeak: boolean;
  showValley: boolean;
  vwapColor?: string;
  peakColor?: string;
  valleyColor?: string;
  vwapWidth: number;
  peakWidth: number;
  valleyWidth: number;
  smoothWindow: number;
  minProminencePct: number;
}

export interface DetectedVolumeNodes {
  peakBucketIndices: number[];
  valleyBucketIndices: number[];
}

export function clampSmoothWindow(value: unknown, fallback = DEFAULT_VP_SMOOTH_WINDOW): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(21, Math.max(1, Math.round(value)));
}

export function clampMinProminencePct(
  value: unknown,
  fallback = DEFAULT_VP_MIN_PROMINENCE_PCT,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(50, Math.max(1, value));
}

export function clampNodeLineWidth(value: unknown, fallback = DEFAULT_NODE_LINE_WIDTH): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(5, Math.max(1, Math.round(value * 2) / 2));
}

/**
 * Computes volume-weighted average price from the profile's own rows:
 * sum(priceMid * volume) / sum(volume).
 */
export function computeVwapFromRows(rows: readonly VpRow[]): number | null {
  let sumPV = 0;
  let sumV = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (r.totalNotional <= 0 || !Number.isFinite(r.priceMid)) continue;
    sumPV += r.priceMid * r.totalNotional;
    sumV += r.totalNotional;
  }
  if (sumV <= 0) return null;
  return sumPV / sumV;
}

/**
 * Finds the row containing a given price (rows are ordered descending by price).
 * Falls back to the nearest row if price falls in a small gap between buckets.
 */
export function findRowByPrice(
  rows: readonly VpRow[],
  price: number,
): VpRow | null {
  if (rows.length === 0 || !Number.isFinite(price)) return null;
  let nearest = rows[0];
  let bestDist = Math.abs(rows[0].priceMid - price);

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (price >= r.priceLow && price <= r.priceHigh) {
      return r;
    }
    const dist = Math.abs(r.priceMid - price);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = r;
    }
  }
  return nearest;
}

function smoothVolumes(raw: readonly number[], windowSize: number): number[] {
  const n = raw.length;
  const w = clampSmoothWindow(windowSize);
  if (w <= 1 || n <= 1) return raw.slice();

  const half = Math.floor(w / 2);
  const out = new Array<number>(n);

  for (let i = 0; i < n; i += 1) {
    const start = Math.max(0, i - half);
    const end = Math.min(n - 1, i + half);
    let sum = 0;
    let count = 0;
    for (let j = start; j <= end; j += 1) {
      sum += raw[j];
      count += 1;
    }
    out[i] = count > 0 ? sum / count : raw[i];
  }
  return out;
}

interface Extremum {
  idx: number;
  kind: "peak" | "valley";
  val: number;
}

/**
 * Detects HVN (Peaks) and LVN (Valleys) on smoothed volume data while preserving
 * raw row volumes for rendering. Valleys must sit strictly between two Peaks,
 * and every Valley-to-nearest-lower-Peak prominence must meet minProminencePct
 * of the POC volume. Any Peak falling on the POC bucket is excluded from output
 * so only POC is drawn there.
 */
export function detectVolumeNodes(
  rows: readonly VpRow[],
  pocVolume: number,
  pocBucketIdx: number | null,
  smoothWindow = DEFAULT_VP_SMOOTH_WINDOW,
  minProminencePct = DEFAULT_VP_MIN_PROMINENCE_PCT,
): DetectedVolumeNodes {
  const n = rows.length;
  if (n < 3 || pocVolume <= 0) {
    return { peakBucketIndices: [], valleyBucketIndices: [] };
  }

  const raw = new Array<number>(n);
  for (let i = 0; i < n; i += 1) {
    raw[i] = rows[i].totalNotional;
  }

  const smoothed = smoothVolumes(raw, smoothWindow);

  // Collect alternating local extrema with plateau handling
  const extrema: Extremum[] = [];
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && smoothed[j + 1] === smoothed[i]) {
      j += 1;
    }

    const leftLower = i > 0 && smoothed[i] > smoothed[i - 1];
    const rightLower = j < n - 1 && smoothed[j] > smoothed[j + 1];
    const leftHigher = i > 0 && smoothed[i] < smoothed[i - 1];
    const rightHigher = j < n - 1 && smoothed[j] < smoothed[j + 1];

    const isPeak = (leftLower || i === 0) && (rightLower || j === n - 1) && (leftLower || rightLower);
    const isValley = leftHigher && rightHigher;

    if (isPeak) {
      let bestIdx = i;
      for (let k = i + 1; k <= j; k += 1) {
        if (raw[k] > raw[bestIdx]) bestIdx = k;
      }
      extrema.push({ idx: bestIdx, kind: "peak", val: smoothed[i] });
    } else if (isValley) {
      let bestIdx = i;
      for (let k = i + 1; k <= j; k += 1) {
        if (raw[k] < raw[bestIdx]) bestIdx = k;
      }
      extrema.push({ idx: bestIdx, kind: "valley", val: smoothed[i] });
    }

    i = j + 1;
  }

  // Trim leading/trailing valleys so every valley sits strictly between two peaks
  while (extrema.length > 0 && extrema[0].kind === "valley") {
    extrema.shift();
  }
  while (extrema.length > 0 && extrema[extrema.length - 1].kind === "valley") {
    extrema.pop();
  }

  // Enforce strict alternation (keep higher peak / lower valley if adjacent duplicates exist)
  const seq: Extremum[] = [];
  for (const ex of extrema) {
    const prev = seq[seq.length - 1];
    if (!prev || prev.kind !== ex.kind) {
      seq.push(ex);
    } else if (ex.kind === "peak" && ex.val > prev.val) {
      seq[seq.length - 1] = ex;
    } else if (ex.kind === "valley" && ex.val < prev.val) {
      seq[seq.length - 1] = ex;
    }
  }

  const threshold = (clampMinProminencePct(minProminencePct) / 100) * pocVolume;

  // Iteratively prune the weakest valley together with the lower of its two bounding peaks
  while (seq.length >= 3) {
    let minProm = Number.POSITIVE_INFINITY;
    let minValleyPos = -1;

    for (let pos = 1; pos < seq.length - 1; pos += 2) {
      const leftPeak = seq[pos - 1];
      const valley = seq[pos];
      const rightPeak = seq[pos + 1];
      const prom = Math.min(leftPeak.val, rightPeak.val) - valley.val;
      if (prom < minProm) {
        minProm = prom;
        minValleyPos = pos;
      }
    }

    if (minValleyPos === -1 || minProm >= threshold) {
      break;
    }

    const leftPeak = seq[minValleyPos - 1];
    const rightPeak = seq[minValleyPos + 1];
    if (leftPeak.val <= rightPeak.val) {
      // Remove leftPeak and valley; rightPeak stays
      seq.splice(minValleyPos - 1, 2);
    } else {
      // Remove valley and rightPeak; leftPeak stays
      seq.splice(minValleyPos, 2);
    }
  }

  const peakBucketIndices: number[] = [];
  const valleyBucketIndices: number[] = [];

  for (const ex of seq) {
    const row = rows[ex.idx];
    if (!row || row.totalNotional <= 0) continue;

    if (ex.kind === "peak") {
      if (row.isPoc || (pocBucketIdx !== null && row.bucketIdx === pocBucketIdx)) {
        continue;
      }
      peakBucketIndices.push(row.bucketIdx);
    } else {
      valleyBucketIndices.push(row.bucketIdx);
    }
  }

  return { peakBucketIndices, valleyBucketIndices };
}
