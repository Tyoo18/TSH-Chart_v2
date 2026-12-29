import { AsyncState } from "../components/AsyncState";
import { useEffect, useRef, useState } from "react";
import type { IChartApi, ISeriesApi } from "lightweight-charts";
import {
  loadTimelineSettings,
  subscribeTimelineSettings,
} from "../core/storage";
import type { TimelineSettings } from "../core/types";
import {
  buildHmrWindows,
  getHmrCountdownState,
  type HmrMergedWindow,
} from "./hmr";
import {
  clusterNewsMarkers,
  fetchNewsFeed,
  filterNewsEvents,
  getNewsFeedState,
  subscribeNewsFeed,
  type NewsFeedState,
  type NewsMarkerCluster,
} from "./news";
import { SessionLinesPrimitive } from "./sessionLinesPrimitive";
import {
  buildSessionBlocks,
  formatLocalHhMm,
  formatLocalOffsetLabel,
  getActiveSessionBlock,
  isWithinMaxTimeframe,
  type SessionTimeBlock,
} from "./sessions";
import {
  createTimeToX,
  detectBarIntervalSec,
  getVisibleTimeBounds,
} from "./timeCoord";
import { TimelineTooltip, type TimelineTooltipData } from "./TimelineTooltip";

interface TimelineStripProps {
  chart: IChartApi | null;
  series: ISeriesApi<"Candlestick"> | null;
}

interface DrawnSegment {
  left: number;
  right: number;
  block: SessionTimeBlock;
}

interface DrawnHmrSegment {
  left: number;
  right: number;
  window: HmrMergedWindow;
}

interface StripPalette {
  canvas: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
}

const STRIP_HEIGHT = 18;
const NEWS_HIT_RADIUS_PX = 12;
const HMR_HIT_PAD_PX = 3;
const HATCH_STEP_PX = 6;
const FONT_MONO =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function readStripPalette(): StripPalette {
  const styles = window.getComputedStyle(document.documentElement);
  const readVar = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  return {
    canvas: readVar("--tsh-canvas", "#09090b"),
    border: readVar("--tsh-border", "#242429"),
    textPrimary: readVar("--tsh-text-primary", "#f4f4f5"),
    textSecondary: readVar("--tsh-text-secondary", "#a1a1aa"),
    textMuted: readVar("--tsh-text-muted", "#71717a"),
    accent: readVar("--tsh-highlight", "#d97706"),
  };
}

function colorWithAlpha(color: string, alpha: number): string {
  const trimmed = color.trim();
  if (trimmed.startsWith("#")) {
    let hex = trimmed.slice(1);
    if (hex.length === 3) {
      hex = hex
        .split("")
        .map((ch) => ch + ch)
        .join("");
    }
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
    }
  }
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*[\d.]+)?\s*\)$/,
  );
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${alpha})`;
  }
  return trimmed;
}

function markerKey(cluster: NewsMarkerCluster): string {
  return `${cluster.timeSec}:${cluster.events.length}`;
}

export function TimelineStrip({ chart, series }: TimelineStripProps) {
  const [settings, setSettings] =
    useState<TimelineSettings>(loadTimelineSettings);
  const [visible, setVisible] = useState(true);
  const [hoveringNews, setHoveringNews] = useState(false);
  const [tooltip, setTooltip] = useState<TimelineTooltipData | null>(null);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef<TimelineSettings>(settings);
  const newsRef = useRef<NewsFeedState>(
    getNewsFeedState(settings.newsEndpoint),
  );
  const [newsState, setNewsState] = useState<NewsFeedState>(() =>
    getNewsFeedState(settings.newsEndpoint),
  );
  const drawnSegmentsRef = useRef<DrawnSegment[]>([]);
  const drawnHmrRef = useRef<DrawnHmrSegment[]>([]);
  const drawnNewsRef = useRef<NewsMarkerCluster[]>([]);
  const hoveredNewsKeyRef = useRef<string | null>(null);
  const primitiveRef = useRef<SessionLinesPrimitive | null>(null);
  const rafRef = useRef<number | null>(null);
  const scheduleDrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
    newsRef.current = getNewsFeedState(settings.newsEndpoint);
    const needsNewsFeed =
      settings.newsEnabled || (settings.hmrEnabled && settings.hmrNewsEnabled);
    if (needsNewsFeed) {
      void fetchNewsFeed(settings.newsEndpoint);
    }
  }, [settings]);

  useEffect(() => {
    return subscribeTimelineSettings((next) => {
      setSettings(next);
    });
  }, []);

  useEffect(() => {
    if (!chart || !series) return;

    const detachPrimitive = () => {
      if (primitiveRef.current) {
        try {
          series.detachPrimitive(primitiveRef.current);
        } catch {
          // Abaikan jika series sudah dilepas
        }
        primitiveRef.current = null;
      }
    };

    const drawFrame = () => {
      rafRef.current = null;
      const currentSettings = settingsRef.current;
      const palette = readStripPalette();

      const barIntervalSec = detectBarIntervalSec(series);
      const allowByTf = isWithinMaxTimeframe(
        barIntervalSec,
        currentSettings.maxTimeframe,
      );
      const hasAnyLayer =
        currentSettings.sessionsEnabled ||
        currentSettings.newsEnabled ||
        currentSettings.hmrEnabled;
      const shouldShowStrip =
        currentSettings.stripEnabled &&
        hasAnyLayer &&
        (barIntervalSec === null || allowByTf);

      setVisible(shouldShowStrip);
      if (!shouldShowStrip) {
        setTooltip(null);
        setHoveringNews(false);
        hoveredNewsKeyRef.current = null;
      }

      const shouldAttachLines =
        currentSettings.stripEnabled &&
        currentSettings.sessionsEnabled &&
        currentSettings.showChartLines &&
        allowByTf;

      if (shouldAttachLines) {
        const lineColors = {
          normalLine: colorWithAlpha(palette.textMuted, 0.35),
          overlapLine: colorWithAlpha(palette.accent, 0.5),
        };
        if (!primitiveRef.current) {
          const primitive = new SessionLinesPrimitive(
            currentSettings,
            lineColors,
          );
          series.attachPrimitive(primitive);
          primitiveRef.current = primitive;
        } else {
          primitiveRef.current.updateConfig(currentSettings, lineColors);
        }
      } else {
        detachPrimitive();
      }

      const wrapper = wrapperRef.current;
      const canvas = canvasRef.current;
      if (!wrapper || !canvas || !shouldShowStrip) {
        drawnSegmentsRef.current = [];
        drawnHmrRef.current = [];
        drawnNewsRef.current = [];
        return;
      }

      const totalWidth = wrapper.clientWidth;
      if (totalWidth <= 0) {
        drawnSegmentsRef.current = [];
        drawnHmrRef.current = [];
        drawnNewsRef.current = [];
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(totalWidth * dpr);
      const targetH = Math.round(STRIP_HEIGHT * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, totalWidth, STRIP_HEIGHT);
      ctx.fillStyle = palette.canvas;
      ctx.fillRect(0, 0, totalWidth, STRIP_HEIGHT);

      const plotWidth = Math.min(
        totalWidth,
        Math.max(0, chart.timeScale().width()),
      );

      drawnSegmentsRef.current = [];
      drawnHmrRef.current = [];
      drawnNewsRef.current = [];

      let newsMarkers: NewsMarkerCluster[] = [];

      if (barIntervalSec !== null && allowByTf && plotWidth > 0) {
        const bounds = getVisibleTimeBounds(chart, series, barIntervalSec);
        const timeToX = createTimeToX(chart, series, barIntervalSec);

        if (bounds && timeToX) {
          const blocks = currentSettings.sessionsEnabled
            ? buildSessionBlocks(
                bounds.startSec,
                bounds.endSec,
                currentSettings,
              )
            : [];

          const hmrWindows = currentSettings.hmrEnabled
            ? buildHmrWindows(
                bounds.startSec - 3600,
                bounds.endSec + 3600,
                newsRef.current.events,
                currentSettings,
              )
            : [];

          if (currentSettings.newsEnabled) {
            const visibleNews = filterNewsEvents(
              newsRef.current.events,
              bounds.startSec - 600,
              bounds.endSec + 600,
              currentSettings,
            );
            newsMarkers = clusterNewsMarkers(visibleNews, timeToX, plotWidth);
            drawnNewsRef.current = newsMarkers;
          }

          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, plotWidth, STRIP_HEIGHT);
          ctx.clip();

          // Layer 1: Segmen sesi
          for (let i = 0; i < blocks.length; i += 1) {
            const block = blocks[i];
            const rawLeft = timeToX(block.startSec);
            const rawRight = timeToX(block.endSec);
            if (rawLeft === null || rawRight === null) continue;

            const left = Math.max(0, rawLeft);
            const right = Math.min(plotWidth, rawRight);
            const width = right - left;
            if (width < 1) continue;

            drawnSegmentsRef.current.push({ left, right, block });

            if (block.isHighlighted) {
              ctx.fillStyle = colorWithAlpha(palette.accent, 0.14);
            } else if (block.isOverlap) {
              ctx.fillStyle = colorWithAlpha(palette.textPrimary, 0.1);
            } else if (block.ids[0] === "london") {
              ctx.fillStyle = colorWithAlpha(palette.textSecondary, 0.1);
            } else if (block.ids[0] === "ny") {
              ctx.fillStyle = colorWithAlpha(palette.textPrimary, 0.08);
            } else {
              ctx.fillStyle = colorWithAlpha(palette.textMuted, 0.08);
            }
            ctx.fillRect(left, 1, width, STRIP_HEIGHT - 1);

            if (block.isHighlighted) {
              ctx.fillStyle = colorWithAlpha(palette.accent, 0.78);
              ctx.fillRect(left, 1, width, 1);
              ctx.fillRect(left, STRIP_HEIGHT - 1, width, 1);
            }

            ctx.fillStyle = block.isHighlighted
              ? colorWithAlpha(palette.accent, 0.65)
              : colorWithAlpha(palette.textMuted, 0.42);
            if (rawLeft >= 0 && rawLeft <= plotWidth) {
              ctx.fillRect(Math.round(rawLeft), 1, 1, STRIP_HEIGHT - 1);
            }
            if (rawRight >= 0 && rawRight <= plotWidth) {
              ctx.fillRect(Math.round(rawRight), 1, 1, STRIP_HEIGHT - 1);
            }
          }

          // Layer 2: Arsiran diagonal HMR
          for (let i = 0; i < hmrWindows.length; i += 1) {
            const win = hmrWindows[i];
            const rawLeft = timeToX(win.startSec);
            const rawRight = timeToX(win.endSec);
            if (rawLeft === null || rawRight === null) continue;

            const left = Math.max(0, rawLeft);
            const right = Math.min(plotWidth, rawRight);
            const width = right - left;
            if (width < 1) continue;

            drawnHmrRef.current.push({ left, right, window: win });

            ctx.save();
            ctx.beginPath();
            ctx.rect(left, 1, width, STRIP_HEIGHT - 1);
            ctx.clip();

            ctx.fillStyle = colorWithAlpha(palette.accent, 0.14);
            ctx.fillRect(left, 1, width, STRIP_HEIGHT - 1);

            ctx.strokeStyle = colorWithAlpha(palette.accent, 0.34);
            ctx.lineWidth = 1;
            ctx.beginPath();
            const startHatch =
              Math.floor((left - STRIP_HEIGHT) / HATCH_STEP_PX) * HATCH_STEP_PX;
            for (
              let hx = startHatch;
              hx <= right + STRIP_HEIGHT;
              hx += HATCH_STEP_PX
            ) {
              const snapped = Math.round(hx) + 0.5;
              ctx.moveTo(snapped, STRIP_HEIGHT);
              ctx.lineTo(snapped + STRIP_HEIGHT, 0);
            }
            ctx.stroke();

            ctx.fillStyle = colorWithAlpha(palette.accent, 0.9);
            ctx.fillRect(left, 1, width, 1);
            ctx.fillRect(left, STRIP_HEIGHT - 1, width, 1);
            ctx.restore();

            ctx.fillStyle = colorWithAlpha(palette.accent, 0.8);
            if (rawLeft >= 0 && rawLeft <= plotWidth) {
              ctx.fillRect(Math.round(rawLeft), 1, 1, STRIP_HEIGHT - 1);
            }
            if (rawRight >= 0 && rawRight <= plotWidth) {
              ctx.fillRect(Math.round(rawRight), 1, 1, STRIP_HEIGHT - 1);
            }
          }

          // Layer 3: Tick vertikal news di belakang label teks
          const activeNewsKey = hoveredNewsKeyRef.current;
          for (let i = 0; i < newsMarkers.length; i += 1) {
            const m = newsMarkers[i];
            const isHovered =
              activeNewsKey !== null && markerKey(m) === activeNewsKey;
            const stemX = Math.round(m.x);
            ctx.fillStyle = isHovered
              ? palette.textPrimary
              : m.highestImpact === "high"
                ? colorWithAlpha(palette.accent, 0.65)
                : colorWithAlpha(palette.textMuted, 0.45);
            ctx.fillRect(stemX, 1, 1, STRIP_HEIGHT - 1);
          }

          // Layer 4: Label sesi
          ctx.font = `500 9px ${FONT_MONO}`;
          ctx.textBaseline = "middle";
          ctx.textAlign = "center";

          for (let i = 0; i < drawnSegmentsRef.current.length; i += 1) {
            const seg = drawnSegmentsRef.current[i];
            const width = seg.right - seg.left;
            const centerX = (seg.left + seg.right) / 2;
            const fullW = ctx.measureText(seg.block.label).width;
            const shortW = ctx.measureText(seg.block.shortLabel).width;

            if (width >= fullW + 10) {
              ctx.fillStyle = seg.block.isHighlighted
                ? palette.accent
                : seg.block.ids[0] === "asia" && !seg.block.isOverlap
                  ? palette.textMuted
                  : palette.textSecondary;
              ctx.fillText(seg.block.label, centerX, STRIP_HEIGHT / 2 + 0.5);
            } else if (width >= shortW + 6) {
              ctx.fillStyle = seg.block.isHighlighted
                ? palette.accent
                : palette.textMuted;
              ctx.fillText(
                seg.block.shortLabel,
                centerX,
                STRIP_HEIGHT / 2 + 0.5,
              );
            }
          }

          ctx.restore();
        }
      }

      // Garis pembatas atas strip
      ctx.fillStyle = palette.border;
      ctx.fillRect(0, 0, totalWidth, 1);

      // Layer 5: Titik penanda news di tepi atas
      if (newsMarkers.length > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, plotWidth, STRIP_HEIGHT);
        ctx.clip();

        const activeNewsKey = hoveredNewsKeyRef.current;
        for (let i = 0; i < newsMarkers.length; i += 1) {
          const m = newsMarkers[i];
          const isHovered =
            activeNewsKey !== null && markerKey(m) === activeNewsKey;
          const dotX = Math.round(m.x) + 0.5;
          const dotY = 4.5;
          const radius = m.events.length > 1 ? 3 : 2.6;

          if (isHovered) {
            ctx.beginPath();
            ctx.arc(dotX, dotY, radius + 2, 0, Math.PI * 2);
            ctx.strokeStyle = palette.textPrimary;
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(dotX, dotY, radius, 0, Math.PI * 2);
          ctx.fillStyle =
            m.highestImpact === "high" ? palette.accent : palette.textSecondary;
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = palette.canvas;
          ctx.stroke();
        }

        ctx.restore();
      }

      // Gutter kanan (sejajar dengan kolom price scale)
      const gutterWidth = totalWidth - plotWidth;
      if (gutterWidth >= 24) {
        ctx.fillStyle = palette.border;
        ctx.fillRect(Math.round(plotWidth), 0, 1, STRIP_HEIGHT);

        const nowSec = Math.floor(Date.now() / 1000);
        const hmrNow = currentSettings.hmrEnabled
          ? getHmrCountdownState(
              nowSec,
              newsRef.current.events,
              currentSettings,
            )
          : null;
        const activeBlock = currentSettings.sessionsEnabled
          ? getActiveSessionBlock(nowSec, currentSettings)
          : null;

        let gutterLabel = formatLocalOffsetLabel();
        let gutterColor = palette.textMuted;
        let gutterWeight = "400";

        if (hmrNow?.mode === "active") {
          gutterLabel = "HMR";
          gutterColor = palette.accent;
          gutterWeight = "600";
        } else if (activeBlock) {
          gutterLabel = activeBlock.label;
          gutterColor = activeBlock.isHighlighted
            ? palette.accent
            : palette.textSecondary;
          gutterWeight = "600";
        }

        ctx.font = `${gutterWeight} 9px ${FONT_MONO}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = gutterColor;
        ctx.fillText(
          gutterLabel,
          plotWidth + gutterWidth / 2,
          STRIP_HEIGHT / 2 + 0.5,
        );
      }
    };

    const scheduleDraw = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(drawFrame);
    };
    scheduleDrawRef.current = scheduleDraw;

    const timeScale = chart.timeScale();
    timeScale.subscribeVisibleLogicalRangeChange(scheduleDraw);

    const hasDataChanged = typeof series.subscribeDataChanged === "function";
    if (hasDataChanged) {
      series.subscribeDataChanged(scheduleDraw);
    }

    const resizeObserver = new ResizeObserver(scheduleDraw);
    if (wrapperRef.current) {
      resizeObserver.observe(wrapperRef.current);
    }

    const themeObserver = new MutationObserver(scheduleDraw);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "class", "data-theme"],
    });

    const settingsUnsub = subscribeTimelineSettings(() => {
      scheduleDraw();
    });

    const newsUnsub = subscribeNewsFeed((next) => {
      newsRef.current = next;
      setNewsState(next);
      scheduleDraw();
    });

    const clockTimer = window.setInterval(() => {
      const s = settingsRef.current;
      if (s.newsEnabled || (s.hmrEnabled && s.hmrNewsEnabled)) {
        void fetchNewsFeed(s.newsEndpoint);
      }
      scheduleDraw();
    }, 30_000);

    scheduleDraw();

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      scheduleDrawRef.current = null;
      timeScale.unsubscribeVisibleLogicalRangeChange(scheduleDraw);
      if (hasDataChanged) {
        series.unsubscribeDataChanged(scheduleDraw);
      }
      resizeObserver.disconnect();
      themeObserver.disconnect();
      settingsUnsub();
      newsUnsub();
      window.clearInterval(clockTimer);
      detachPrimitive();
    };
  }, [chart, series]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    const x = e.clientX - rect.left;

    // 1. Prioritas: marker news (area tangkap diperlebar +-12px)
    let closestNews: NewsMarkerCluster | null = null;
    let closestDist = NEWS_HIT_RADIUS_PX + 1;
    const markers = drawnNewsRef.current;
    for (let i = 0; i < markers.length; i += 1) {
      const dist = Math.abs(x - markers[i].x);
      if (dist <= NEWS_HIT_RADIUS_PX && dist < closestDist) {
        closestDist = dist;
        closestNews = markers[i];
      }
    }

    if (closestNews) {
      const nextKey = markerKey(closestNews);
      if (hoveredNewsKeyRef.current !== nextKey) {
        hoveredNewsKeyRef.current = nextKey;
        setHoveringNews(true);
        scheduleDrawRef.current?.();
      }

      let hmrSpan: string | undefined;
      const s = settingsRef.current;
      if (
        s.hmrEnabled &&
        s.hmrNewsEnabled &&
        closestNews.highestImpact === "high"
      ) {
        const beforeSec = Math.max(0, s.hmrNewsBeforeMin) * 60;
        const afterSec = Math.max(0, s.hmrNewsAfterMin) * 60;
        if (beforeSec > 0 || afterSec > 0) {
          hmrSpan = `${formatLocalHhMm(closestNews.timeSec - beforeSec)}-${formatLocalHhMm(closestNews.timeSec + afterSec)}`;
        }
      }

      const pad = Math.min(136, rect.width / 2 - 4);
      const clampedX = Math.min(
        Math.max(closestNews.x, Math.max(4, pad)),
        Math.max(4, rect.width - pad),
      );
      setTooltip({ kind: "news", x: clampedX, cluster: closestNews, hmrSpan });
      return;
    }

    if (hoveredNewsKeyRef.current !== null) {
      hoveredNewsKeyRef.current = null;
      setHoveringNews(false);
      scheduleDrawRef.current?.();
    }

    // 2. Band HMR
    const hmrHit = drawnHmrRef.current.find(
      (seg) =>
        x >= seg.left - HMR_HIT_PAD_PX && x <= seg.right + HMR_HIT_PAD_PX,
    );
    if (hmrHit) {
      const pad = Math.min(136, rect.width / 2 - 4);
      const clampedX = Math.min(
        Math.max(x, Math.max(4, pad)),
        Math.max(4, rect.width - pad),
      );
      setTooltip({ kind: "hmr", x: clampedX, window: hmrHit.window });
      return;
    }

    // 3. Blok sesi
    const hit = drawnSegmentsRef.current.find(
      (seg) => x >= seg.left && x <= seg.right,
    );
    if (!hit) {
      if (tooltip !== null) setTooltip(null);
      return;
    }
    const clampedX = Math.min(Math.max(x, 76), Math.max(76, rect.width - 90));
    setTooltip({ kind: "session", x: clampedX, block: hit.block });
  };

  const handleMouseLeave = () => {
    if (hoveredNewsKeyRef.current !== null) {
      hoveredNewsKeyRef.current = null;
      setHoveringNews(false);
      scheduleDrawRef.current?.();
    }
    setTooltip(null);
  };

  return (
    <div
      ref={wrapperRef}
      data-timeline-strip
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={
        visible
          ? `relative h-4.5 w-full shrink-0 select-none bg-(--tsh-canvas) ${
              hoveringNews ? "cursor-pointer" : "cursor-default"
            }`
          : "hidden"
      }
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      {visible && settings.newsEnabled && (
        <AsyncState
          status={
            newsState.status === "error"
              ? "error"
              : newsState.status === "loading"
                ? "loading"
                : newsState.status === "ready" && newsState.events.length === 0
                  ? "empty"
                  : "ready"
          }
          label="Loading news..."
          emptyLabel="No news"
          errorMessage={newsState.error ?? "News error"}
          onRetry={() => void fetchNewsFeed(settings.newsEndpoint, { force: true })}
          compact
          className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 z-10"
        />
      )}
      {tooltip && visible && <TimelineTooltip tooltip={tooltip} />}
    </div>
  );
}
