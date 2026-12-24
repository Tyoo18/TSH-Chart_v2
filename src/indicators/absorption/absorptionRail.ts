import type { ResolvedAbsorptionColors } from "./absorptionMath";
import type { AbsorptionSignal } from "./types";

export const RAIL_WIDTH_PX = 18;
export const RAIL_CLUSTER_BUCKET_PX = 8;

export interface RailSignalEntry {
  sig: AbsorptionSignal;
  y1: number;
  y2: number;
  yCenter: number;
  height: number;
  isPinned: boolean;
  isBroken: boolean;
  strength: number;
}

export interface RailCluster {
  id: string;
  ids: string[];
  signals: AbsorptionSignal[];
  y1: number;
  y2: number;
  yCenter: number;
  dominant: AbsorptionSignal;
  hasPinned: boolean;
  hasBull: boolean;
  hasBear: boolean;
  allBroken: boolean;
  maxTouchCount: number;
  totalStrength: number;
}

function pickDominant(entries: RailSignalEntry[]): RailSignalEntry {
  let best = entries[0];
  for (let i = 1; i < entries.length; i += 1) {
    const cur = entries[i];
    if (cur.isPinned !== best.isPinned) {
      if (cur.isPinned) best = cur;
      continue;
    }
    if (cur.isBroken !== best.isBroken) {
      if (!cur.isBroken) best = cur;
      continue;
    }
    if (cur.strength > best.strength) {
      best = cur;
    }
  }
  return best;
}

function buildCluster(entries: RailSignalEntry[]): RailCluster {
  let y1 = Number.POSITIVE_INFINITY;
  let y2 = Number.NEGATIVE_INFINITY;
  let ySum = 0;
  let hasPinned = false;
  let hasBull = false;
  let hasBear = false;
  let allBroken = true;
  let maxTouchCount = 1;
  let totalStrength = 0;

  const ids: string[] = [];
  const signals: AbsorptionSignal[] = [];

  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    y1 = Math.min(y1, e.y1);
    y2 = Math.max(y2, e.y2);
    ySum += e.yCenter;
    if (e.isPinned) hasPinned = true;
    if (e.sig.side === "bull") hasBull = true;
    if (e.sig.side === "bear") hasBear = true;
    if (!e.isBroken) allBroken = false;
    maxTouchCount = Math.max(maxTouchCount, e.sig.touchCount ?? 1);
    totalStrength += e.strength;
    ids.push(e.sig.id);
    signals.push(e.sig);
  }

  ids.sort();
  signals.sort((a, b) => {
    const sa = a.side === "bull" ? a.sellNotional : a.buyNotional;
    const sb = b.side === "bull" ? b.sellNotional : b.buyNotional;
    return sb - sa;
  });

  const dominant = pickDominant(entries).sig;

  return {
    id: ids.join("|"),
    ids,
    signals,
    y1,
    y2,
    yCenter: ySum / entries.length,
    dominant,
    hasPinned,
    hasBull,
    hasBear,
    allBroken,
    maxTouchCount,
    totalStrength,
  };
}

export function clusterRailEntries(
  entries: RailSignalEntry[],
  bucketPx = RAIL_CLUSTER_BUCKET_PX,
): RailCluster[] {
  if (entries.length === 0) return [];

  const sorted = entries.slice().sort((a, b) => a.yCenter - b.yCenter);
  const clusters: RailCluster[] = [];
  let group: RailSignalEntry[] = [sorted[0]];
  let anchorY = sorted[0].yCenter;

  for (let i = 1; i < sorted.length; i += 1) {
    const entry = sorted[i];
    if (entry.yCenter - anchorY <= bucketPx) {
      group.push(entry);
    } else {
      clusters.push(buildCluster(group));
      group = [entry];
      anchorY = entry.yCenter;
    }
  }
  clusters.push(buildCluster(group));
  return clusters;
}

function traceDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx + radius, cy);
  ctx.lineTo(cx, cy + radius);
  ctx.lineTo(cx - radius, cy);
  ctx.closePath();
}

export function drawAbsorptionRailCanvas(
  canvas: HTMLCanvasElement | null,
  plotHeight: number,
  clusters: RailCluster[],
  hoveredClusterId: string | null,
  colors: ResolvedAbsorptionColors,
): void {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = RAIL_WIDTH_PX;
  const cssH = Math.max(1, Math.round(canvas.clientHeight || plotHeight || 1));
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = colors.surface;
  ctx.fillRect(0, 0, cssW, cssH);

  const safePlotH = Math.max(0, Math.min(cssH, plotHeight));
  const cx = cssW * 0.5;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, cssW, safePlotH);
  ctx.clip();

  // Pass 1: thin vertical band strips behind diamonds for tall price zones
  for (let i = 0; i < clusters.length; i += 1) {
    const cluster = clusters[i];
    const span = cluster.y2 - cluster.y1;
    if (span <= 9) continue;

    const isHovered = cluster.id === hoveredClusterId;
    const bandTop = Math.max(0, cluster.y1);
    const bandBot = Math.min(safePlotH, cluster.y2);
    const bandH = bandBot - bandTop;
    if (bandH <= 1) continue;

    ctx.save();
    ctx.globalAlpha = isHovered
      ? 0.9
      : cluster.hasPinned
        ? 0.72
        : cluster.allBroken
          ? 0.25
          : 0.45;

    if (cluster.hasBull && cluster.hasBear) {
      ctx.fillStyle = colors.bull;
      ctx.fillRect(cx - 2, bandTop, 2, bandH);
      ctx.fillStyle = colors.bear;
      ctx.fillRect(cx, bandTop, 2, bandH);
    } else {
      ctx.fillStyle = cluster.hasBull ? colors.bull : colors.bear;
      ctx.fillRect(cx - 2, bandTop, 4, bandH);
    }
    ctx.restore();
  }

  // Pass 2: sharp diamond markers
  for (let i = 0; i < clusters.length; i += 1) {
    const cluster = clusters[i];
    const cy = cluster.yCenter;
    if (cy < -8 || cy > safePlotH + 8) continue;

    const isHovered = cluster.id === hoveredClusterId;
    const isMixed = cluster.hasBull && cluster.hasBear;
    const mainColor = cluster.hasBull ? colors.bull : colors.bear;
    const r = isHovered ? 5.25 : cluster.hasPinned ? 4.75 : 4;

    if (cluster.signals.length >= 2) {
      ctx.save();
      ctx.globalAlpha = isHovered ? 0.85 : 0.45;
      ctx.strokeStyle = isMixed ? colors.textMuted : mainColor;
      ctx.lineWidth = 0.75;
      traceDiamond(ctx, cx, cy, r + 2.1);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    if (cluster.allBroken && !cluster.hasPinned) {
      ctx.globalAlpha = isHovered ? 0.9 : 0.55;
      ctx.setLineDash([2, 1.5]);
    } else if (!cluster.hasPinned && !isHovered) {
      ctx.globalAlpha = 0.92;
    }

    if (isMixed) {
      const fillLeft = cluster.hasPinned ? colors.bull : colors.surface;
      const fillRight = cluster.hasPinned ? colors.bear : colors.surface;
      const strokeLeft = cluster.hasPinned ? colors.surface : colors.bull;
      const strokeRight = cluster.hasPinned ? colors.surface : colors.bear;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, cx, safePlotH);
      ctx.clip();
      traceDiamond(ctx, cx, cy, r);
      ctx.fillStyle = fillLeft;
      ctx.fill();
      ctx.strokeStyle = strokeLeft;
      ctx.lineWidth = cluster.hasPinned ? 1 : isHovered ? 1.5 : 1.25;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(cx, 0, cssW - cx, safePlotH);
      ctx.clip();
      traceDiamond(ctx, cx, cy, r);
      ctx.fillStyle = fillRight;
      ctx.fill();
      ctx.strokeStyle = strokeRight;
      ctx.lineWidth = cluster.hasPinned ? 1 : isHovered ? 1.5 : 1.25;
      ctx.stroke();
      ctx.restore();
    } else {
      traceDiamond(ctx, cx, cy, r);
      ctx.fillStyle = cluster.hasPinned ? mainColor : colors.surface;
      ctx.fill();
      ctx.strokeStyle = cluster.hasPinned ? colors.surface : mainColor;
      ctx.lineWidth = cluster.hasPinned ? 1 : isHovered ? 1.75 : 1.25;
      ctx.stroke();
    }

    ctx.restore();
  }

  ctx.restore();

  // Horizontal divider lining up with the chart time-axis seam
  if (safePlotH > 0 && safePlotH < cssH - 1) {
    const lineY = Math.floor(safePlotH) + 0.5;
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, lineY);
    ctx.lineTo(cssW, lineY);
    ctx.stroke();
  }
}

export function findRailClusterAt(
  clusters: RailCluster[],
  y: number,
): RailCluster | null {
  let bestCenter: RailCluster | null = null;
  let bestDist = 7.5;

  for (let i = 0; i < clusters.length; i += 1) {
    const c = clusters[i];
    const dist = Math.abs(y - c.yCenter);
    if (dist <= bestDist) {
      bestDist = dist;
      bestCenter = c;
    }
  }
  if (bestCenter) return bestCenter;

  let bestBand: RailCluster | null = null;
  let bestSpan = Number.POSITIVE_INFINITY;
  for (let i = 0; i < clusters.length; i += 1) {
    const c = clusters[i];
    if (y >= c.y1 - 3 && y <= c.y2 + 3) {
      const span = c.y2 - c.y1;
      if (span < bestSpan) {
        bestSpan = span;
        bestBand = c;
      }
    }
  }
  return bestBand;
}
