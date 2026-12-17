import { useEffect, useRef, useState } from "react";
import type { IChartApi, ISeriesApi } from "lightweight-charts";
import {
  loadTimelineSettings,
  subscribeTimelineSettings,
} from "../core/storage";
import type { TimelineSettings } from "../core/types";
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

interface TimelineStripProps {
  chart: IChartApi | null;
  series: ISeriesApi<"Candlestick"> | null;
}

interface DrawnSegment {
  left: number;
  right: number;
  block: SessionTimeBlock;
}

interface HoverTooltip {
  x: number;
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
  const [tooltip, setTooltip] = useState<HoverTooltip | null>(null);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef<TimelineSettings>(settings);
  const drawnSegmentsRef = useRef<DrawnSegment[]>([]);
  const primitiveRef = useRef<SessionLinesPrimitive | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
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
      const shouldShowStrip =
        currentSettings.stripEnabled &&
        currentSettings.sessionsEnabled &&
        (barIntervalSec === null || allowByTf);

      setVisible(shouldShowStrip);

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
        return;
      }

      const totalWidth = wrapper.clientWidth;
      if (totalWidth <= 0) {
        drawnSegmentsRef.current = [];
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

      if (barIntervalSec !== null && allowByTf && plotWidth > 0) {
        const bounds = getVisibleTimeBounds(chart, series, barIntervalSec);
        const timeToX = createTimeToX(chart, series, barIntervalSec);

        if (bounds && timeToX) {
          const blocks = buildSessionBlocks(
            bounds.startSec,
            bounds.endSec,
            currentSettings,
          );

          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, plotWidth, STRIP_HEIGHT);
          ctx.clip();

          ctx.font = `500 9px ${FONT_MONO}`;
          ctx.textBaseline = "middle";
          ctx.textAlign = "center";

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

            if (rawLeft >= 0 && rawLeft <= plotWidth) {
              ctx.fillStyle = block.isHighlighted
                ? colorWithAlpha(palette.accent, 0.7)
                : colorWithAlpha(palette.textMuted, 0.42);
              ctx.fillRect(Math.round(rawLeft), 1, 1, STRIP_HEIGHT - 1);
            }
            if (rawRight >= 0 && rawRight <= plotWidth) {
              ctx.fillStyle = block.isHighlighted
                ? colorWithAlpha(palette.accent, 0.7)
                : colorWithAlpha(palette.textMuted, 0.42);
              ctx.fillRect(Math.round(rawRight), 1, 1, STRIP_HEIGHT - 1);
            }

            const centerX = (left + right) / 2;
            const fullW = ctx.measureText(block.label).width;
            const shortW = ctx.measureText(block.shortLabel).width;

            if (width >= fullW + 10) {
              ctx.fillStyle = block.isHighlighted
                ? palette.accent
                : block.ids[0] === "asia" && !block.isOverlap
                  ? palette.textMuted
                  : palette.textSecondary;
              ctx.fillText(block.label, centerX, STRIP_HEIGHT / 2 + 0.5);
            } else if (width >= shortW + 6) {
              ctx.fillStyle = block.isHighlighted
                ? palette.accent
                : palette.textMuted;
              ctx.fillText(block.shortLabel, centerX, STRIP_HEIGHT / 2 + 0.5);
            }
          }

          ctx.restore();
        }
      }

      // Garis pembatas atas & gutter kanan (sejajar dengan kolom price scale)
      ctx.fillStyle = palette.border;
      ctx.fillRect(0, 0, totalWidth, 1);

      const gutterWidth = totalWidth - plotWidth;
      if (gutterWidth >= 24) {
        ctx.fillRect(Math.round(plotWidth), 0, 1, STRIP_HEIGHT);

        const activeBlock = getActiveSessionBlock(
          Math.floor(Date.now() / 1000),
          currentSettings,
        );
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

    const clockTimer = window.setInterval(scheduleDraw, 60_000);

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
      window.clearInterval(clockTimer);
      detachPrimitive();
    };
  }, [chart, series]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const hit = drawnSegmentsRef.current.find(
      (seg) => x >= seg.left && x <= seg.right,
    );
    if (!hit) {
      if (tooltip !== null) setTooltip(null);
      return;
    }
    const clampedX = Math.min(Math.max(x, 76), Math.max(76, rect.width - 90));
    setTooltip({ x: clampedX, block: hit.block });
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
          ? "relative w-full h-4.5 shrink-0 select-none bg-(--tsh-canvas)"
          : "hidden"
      }
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      {tooltip && visible && (
        <div
          style={{ left: `${tooltip.x}px` }}
          className="pointer-events-none absolute bottom-full mb-1 -translate-x-1/2 z-30 whitespace-nowrap rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 font-mono text-[10px] leading-tight"
        >
          <div
            className={
              tooltip.block.isHighlighted
                ? "font-semibold text-(--tsh-accent)"
                : "font-semibold text-(--tsh-text-primary)"
            }
          >
            {tooltip.block.title}
          </div>
          <div className="text-(--tsh-text-muted)">
            {tooltip.block.subtitle}
          </div>
        </div>
      )}
    </div>
  );
}
