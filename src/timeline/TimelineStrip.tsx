import { useEffect, useRef, useState } from "react";
import type { IChartApi, ISeriesApi } from "lightweight-charts";
import {
  loadTimelineSettings,
  subscribeTimelineSettings,
} from "../core/storage";
import type { TimelineSettings } from "../core/types";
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

interface StripPalette {
  canvas: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
}

const STRIP_HEIGHT = 18;
const NEWS_HIT_RADIUS_PX = 7;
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
    accent: readVar("--tsh-accent", "#d97706"),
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

export function TimelineStrip({ chart, series }: TimelineStripProps) {
  const [settings, setSettings] =
    useState<TimelineSettings>(loadTimelineSettings);
  const [visible, setVisible] = useState(true);
  const [tooltip, setTooltip] = useState<TimelineTooltipData | null>(null);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef<TimelineSettings>(settings);
  const newsRef = useRef<NewsFeedState>(
    getNewsFeedState(settings.newsEndpoint),
  );
  const drawnSegmentsRef = useRef<DrawnSegment[]>([]);
  const drawnNewsRef = useRef<NewsMarkerCluster[]>([]);
  const primitiveRef = useRef<SessionLinesPrimitive | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
    newsRef.current = getNewsFeedState(settings.newsEndpoint);
    if (settings.stripEnabled && settings.newsEnabled) {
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
        currentSettings.sessionsEnabled || currentSettings.newsEnabled;
      const shouldShowStrip =
        currentSettings.stripEnabled &&
        hasAnyLayer &&
        (barIntervalSec === null || allowByTf);

      setVisible(shouldShowStrip);
      if (!shouldShowStrip) {
        setTooltip(null);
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
        drawnNewsRef.current = [];
        return;
      }

      const totalWidth = wrapper.clientWidth;
      if (totalWidth <= 0) {
        drawnSegmentsRef.current = [];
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

          // Layer 1: Background & border segmen sesi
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
              ctx.fillStyle = colorWithAlpha(palette.accent, 0.16);
            } else if (block.isOverlap) {
              ctx.fillStyle = colorWithAlpha(palette.textPrimary, 0.11);
            } else if (block.ids[0] === "london") {
              ctx.fillStyle = colorWithAlpha(palette.textSecondary, 0.11);
            } else if (block.ids[0] === "ny") {
              ctx.fillStyle = colorWithAlpha(palette.textPrimary, 0.08);
            } else {
              ctx.fillStyle = colorWithAlpha(palette.textMuted, 0.08);
            }
            ctx.fillRect(left, 1, width, STRIP_HEIGHT - 1);

            if (block.isHighlighted) {
              ctx.fillStyle = colorWithAlpha(palette.accent, 0.85);
              ctx.fillRect(left, 1, width, 1);
              ctx.fillRect(left, STRIP_HEIGHT - 1, width, 1);
            }

            const borderColor = block.isHighlighted
              ? colorWithAlpha(palette.accent, 0.7)
              : colorWithAlpha(palette.textMuted, 0.42);
            ctx.fillStyle = borderColor;
            if (rawLeft >= 0 && rawLeft <= plotWidth) {
              ctx.fillRect(Math.round(rawLeft), 1, 1, STRIP_HEIGHT - 1);
            }
            if (rawRight >= 0 && rawRight <= plotWidth) {
              ctx.fillRect(Math.round(rawRight), 1, 1, STRIP_HEIGHT - 1);
            }
          }

          // Layer 2: Tick vertikal news di belakang label teks sesi
          for (let i = 0; i < newsMarkers.length; i += 1) {
            const m = newsMarkers[i];
            const stemX = Math.round(m.x);
            ctx.fillStyle =
              m.highestImpact === "high"
                ? colorWithAlpha(palette.accent, 0.55)
                : colorWithAlpha(palette.textMuted, 0.45);
            ctx.fillRect(stemX, 1, 1, STRIP_HEIGHT - 1);
          }

          // Layer 3: Label sesi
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

      // Layer 4: Titik penanda news di tepi atas (di atas border agar tajam)
      if (newsMarkers.length > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, plotWidth, STRIP_HEIGHT);
        ctx.clip();

        for (let i = 0; i < newsMarkers.length; i += 1) {
          const m = newsMarkers[i];
          const dotX = Math.round(m.x) + 0.5;
          const dotY = 3.5;
          const radius = m.events.length > 1 ? 2.6 : 2.2;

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

        const activeBlock = currentSettings.sessionsEnabled
          ? getActiveSessionBlock(
              Math.floor(Date.now() / 1000),
              currentSettings,
            )
          : null;
        const gutterLabel = activeBlock
          ? activeBlock.label
          : formatLocalOffsetLabel();

        ctx.font = `${activeBlock ? "600" : "400"} 9px ${FONT_MONO}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = activeBlock?.isHighlighted
          ? palette.accent
          : activeBlock
            ? palette.textSecondary
            : palette.textMuted;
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
      scheduleDraw();
    });

    const clockTimer = window.setInterval(() => {
      if (settingsRef.current.stripEnabled && settingsRef.current.newsEnabled) {
        void fetchNewsFeed(settingsRef.current.newsEndpoint);
      }
      scheduleDraw();
    }, 60_000);

    scheduleDraw();

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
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

    // Prioritaskan hit-test marker news sebelum blok sesi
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
      const pad = Math.min(136, rect.width / 2 - 4);
      const clampedX = Math.min(
        Math.max(closestNews.x, Math.max(4, pad)),
        Math.max(4, rect.width - pad),
      );
      setTooltip({ kind: "news", x: clampedX, cluster: closestNews });
      return;
    }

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
          ? "relative h-4.5 w-full shrink-0 select-none bg-(--tsh-canvas)"
          : "hidden"
      }
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      {tooltip && visible && <TimelineTooltip tooltip={tooltip} />}
    </div>
  );
}
